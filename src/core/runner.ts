import { Agent } from './agent.js';
import { IMessage, RunResult, AgentRunError } from './types.js';
import { StepSchema } from './schema.js';
import { buildHarnessPrompt } from '../config.js';
import { GuardrailViolation } from './guardrails.js';
import { SessionStore } from './session.js';
import { AxonEmitter } from './events.js';

export interface RunnerOptions {
    maxTurns?: number;
    timeoutMs?: number;
    onApprovalRequired?: (toolName: string, input: any) => Promise<boolean>;
    sessionId?: string;
    sessionStore?: SessionStore;
    emitter?: AxonEmitter;
}

export class Runner {
    private agent: Agent;
    private options: RunnerOptions;
    private messageHistory: IMessage[];
    private systemPrompt: string;
    private emitter?: AxonEmitter;

    constructor(agent: Agent, options?: RunnerOptions) {
        this.agent = agent;
        this.options = {
            maxTurns: options?.maxTurns || 30,
            timeoutMs: options?.timeoutMs || 60000,
            onApprovalRequired: options?.onApprovalRequired,
            sessionId: options?.sessionId,
            sessionStore: options?.sessionStore,
            emitter: options?.emitter,
        };
        this.emitter = this.options.emitter;
        const prompt = buildHarnessPrompt(this.agent);
        this.systemPrompt = prompt + `\n\nAgent Instructions:\n${this.agent.instructions}`;
        this.messageHistory = [];
    }

    private async loadSession(): Promise<void> {
        if (this.options.sessionId && this.options.sessionStore) {
            this.messageHistory = await this.options.sessionStore.getMessages(this.options.sessionId);
        }
        
        // Ensure system prompt is always the first message and up-to-date
        if (this.messageHistory.length === 0 || this.messageHistory[0].role !== 'system') {
            this.messageHistory.unshift({ role: 'system', content: this.systemPrompt });
        } else {
            this.messageHistory[0].content = this.systemPrompt;
        }
    }

    private async saveSession(): Promise<void> {
        if (this.options.sessionId && this.options.sessionStore) {
            await this.options.sessionStore.saveMessages(this.options.sessionId, this.messageHistory);
        }
    }

    public async run(query: string): Promise<RunResult> {
        this.emitter?.emit('run:start', query);
        await this.loadSession();
        let currentQuery = query;
        // Input Guardrails
        for (const guardrail of this.agent.inputGuardrails) {
            const result = await guardrail(currentQuery);
            if (!result.pass) {
                this.emitter?.emit('guardrail:blocked', `Input rejected: ${result.reason || 'No reason provided'}`);
                const runRes: RunResult = { success: false, reason: 'error', error: new GuardrailViolation(`Input rejected: ${result.reason || 'No reason provided'}`, result.reason) };
                this.emitter?.emit('run:end', runRes);
                return runRes;
            }
            if (result.modifiedContent) {
                currentQuery = result.modifiedContent;
            }
        }

        this.messageHistory.push({ role: 'user', content: currentQuery });
        
        let turns = 0;
        const startTime = Date.now();

        try {
            while (true) {
                if (turns >= this.options.maxTurns!) {
                    const runRes: RunResult = { success: false, reason: 'max_turns', error: new AgentRunError("Max turns exceeded", 'max_turns') };
                    this.emitter?.emit('run:end', runRes);
                    return runRes;
                }
                if (Date.now() - startTime > this.options.timeoutMs!) {
                    const runRes: RunResult = { success: false, reason: 'timeout', error: new AgentRunError("Timeout exceeded", 'timeout') };
                    this.emitter?.emit('run:end', runRes);
                    return runRes;
                }

                try {
                    // Streaming support conceptually starts here. 
                    // To fully support it, complete() would need a callback or stream.
                    const rawResponse = await this.agent.modelProvider.complete(this.messageHistory);
                    this.messageHistory.push({ role: 'assistant', content: rawResponse });
                    
                    let parsedResult;
                    try {
                        parsedResult = JSON.parse(rawResponse);
                    } catch (e) {
                        this.messageHistory.push({ 
                            role: 'user', 
                            content: 'Your last response was not valid JSON. Please reply with valid JSON matching the schema.' 
                        });
                        turns++;
                        continue;
                    }

                    const validation = StepSchema.safeParse(parsedResult);
                    
                    if (!validation.success) {
                        this.messageHistory.push({ 
                            role: 'user', 
                            content: `Invalid schema: ${validation.error.message}. Please reply with valid JSON matching the Step schema.` 
                        });
                        turns++;
                        continue;
                    }

                    const step = validation.data;
                    console.log(`🤖 [${this.agent.name}] (${step.step}): ${step.text || ''}`);
                    this.emitter?.emit('step', step, this.agent.name);

                    if (step.step === 'OUTPUT') {
                        let finalOutput = step.text || '';
                        let outputData = step.data;

                        if (this.agent.outputSchema) {
                            const dataValidation = this.agent.outputSchema.safeParse(outputData);
                            if (!dataValidation.success) {
                                this.messageHistory.push({
                                    role: 'user',
                                    content: `The 'data' field does not match the required schema: ${dataValidation.error.message}. Please correct it and output again.`
                                });
                                turns++;
                                continue;
                            }
                            outputData = dataValidation.data;
                        }

                        for (const guardrail of this.agent.outputGuardrails) {
                            const result = await guardrail(finalOutput);
                            if (!result.pass) {
                                this.emitter?.emit('guardrail:blocked', `Output rejected: ${result.reason || 'No reason provided'}`);
                                const runRes: RunResult = { success: false, reason: 'error', error: new GuardrailViolation(`Output rejected: ${result.reason || 'No reason provided'}`, result.reason) };
                                this.emitter?.emit('run:end', runRes);
                                return runRes;
                            }
                            if (result.modifiedContent) {
                                finalOutput = result.modifiedContent;
                            }
                        }
                        const runRes: RunResult = { success: true, output: finalOutput, data: outputData, reason: 'success' };
                        this.emitter?.emit('run:end', runRes);
                        return runRes;
                    }

                    if (step.step === 'TOOL_REQUEST') {
                        const toolName = step.functionName;
                        this.emitter?.emit('tool:request', toolName, step.input);
                        
                        if (toolName === 'transfer_to_agent' && this.agent.handoffs.size > 0) {
                            const targetAgentName = step.input?.agentName;
                            if (targetAgentName && this.agent.handoffs.has(targetAgentName)) {
                                console.log(`🔄 [${this.agent.name}] Transferring control to: ${targetAgentName}`);
                                this.emitter?.emit('handoff', this.agent.name, targetAgentName);
                                
                                this.agent = this.agent.handoffs.get(targetAgentName)!;
                                const prompt = buildHarnessPrompt(this.agent);
                                this.systemPrompt = prompt + `\n\nAgent Instructions:\n${this.agent.instructions}`;
                                
                                if (this.messageHistory.length > 0 && this.messageHistory[0].role === 'system') {
                                    this.messageHistory[0].content = this.systemPrompt;
                                }
                                
                                this.messageHistory.push({
                                    role: 'developer',
                                    content: JSON.stringify({
                                        step: 'TOOL_OUTPUT',
                                        output: `Successfully transferred control to ${targetAgentName}. You are now ${targetAgentName}. Please proceed.`
                                    })
                                });
                                this.emitter?.emit('tool:result', toolName, `Transferred to ${targetAgentName}`, true);
                                turns++;
                                continue;
                            } else {
                                const errorMsg = `Agent '${targetAgentName}' not found or not registered for handoff.`;
                                this.messageHistory.push({
                                    role: 'user',
                                    content: JSON.stringify({ step: 'TOOL_OUTPUT', error: errorMsg })
                                });
                                this.emitter?.emit('tool:result', toolName, errorMsg, false);
                                turns++;
                                continue;
                            }
                        }

                        if (!toolName || !this.agent.tools.has(toolName)) {
                            const errorMsg = `Tool '${toolName}' not found.`;
                            this.messageHistory.push({
                                role: 'user',
                                content: JSON.stringify({ step: 'TOOL_OUTPUT', error: errorMsg })
                            });
                            this.emitter?.emit('tool:result', toolName, errorMsg, false);
                        } else {
                            const tool = this.agent.tools.get(toolName)!;
                            console.log(`🛠️ [${this.agent.name}] Running tool: ${toolName} with input:`, step.input);
                            
                            if (tool.requiresApproval) {
                                if (!this.options.onApprovalRequired) {
                                    this.emitter?.emit('guardrail:blocked', `Tool ${toolName} requires approval but no onApprovalRequired handler was provided.`);
                                    const runRes: RunResult = { success: false, reason: 'error', error: new GuardrailViolation(`Tool ${toolName} requires approval but no onApprovalRequired handler was provided.`, 'Approval required') };
                                    this.emitter?.emit('run:end', runRes);
                                    return runRes;
                                }
                                const approved = await this.options.onApprovalRequired(toolName, step.input);
                                if (!approved) {
                                    this.emitter?.emit('guardrail:blocked', `Tool ${toolName} execution was denied by the user.`);
                                    const runRes: RunResult = { success: false, reason: 'error', error: new GuardrailViolation(`Tool ${toolName} execution was denied by the user.`, 'Approval denied') };
                                    this.emitter?.emit('run:end', runRes);
                                    return runRes;
                                }
                            }

                            const result = await tool.run(step.input);
                            
                            if (result.success) {
                                this.messageHistory.push({
                                    role: 'developer', 
                                    content: JSON.stringify({
                                        step: 'TOOL_OUTPUT',
                                        output: result.data
                                    })
                                });
                                this.emitter?.emit('tool:result', toolName, result.data, true);
                            } else {
                                this.messageHistory.push({
                                    role: 'developer',
                                    content: JSON.stringify({
                                        step: 'TOOL_OUTPUT',
                                        error: result.error.message,
                                        details: (result.error as any).details
                                    })
                                });
                                this.emitter?.emit('tool:result', toolName, result.error.message, false);
                            }
                        }
                    }
                    
                    turns++;
                } catch (error: any) {
                    console.error("Fatal error inside Runner loop:", error);
                    const runRes: RunResult = { success: false, reason: 'error', error: new AgentRunError(error.message || "Unknown error", 'error') };
                    this.emitter?.emit('run:end', runRes);
                    return runRes;
                }
            }
        } finally {
            await this.saveSession();
        }
    }
}
