import { Agent } from './agent.js';
import { IMessage, RunResult, AgentRunError } from './types.js';
import { StepSchema } from './schema.js';
import { buildHarnessPrompt } from '../config.js';
import { GuardrailViolation } from './guardrails.js';
import { SessionStore } from './session.js';

export interface RunnerOptions {
    maxTurns?: number;
    timeoutMs?: number;
    onApprovalRequired?: (toolName: string, input: any) => Promise<boolean>;
    sessionId?: string;
    sessionStore?: SessionStore;
}

export class Runner {
    private agent: Agent;
    private options: RunnerOptions;
    private messageHistory: IMessage[];
    private systemPrompt: string;

    constructor(agent: Agent, options?: RunnerOptions) {
        this.agent = agent;
        this.options = {
            maxTurns: options?.maxTurns || 30,
            timeoutMs: options?.timeoutMs || 60000,
            onApprovalRequired: options?.onApprovalRequired,
            sessionId: options?.sessionId,
            sessionStore: options?.sessionStore,
        };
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
        await this.loadSession();
        let currentQuery = query;
        // Input Guardrails
        for (const guardrail of this.agent.inputGuardrails) {
            const result = await guardrail(currentQuery);
            if (!result.pass) {
                return { success: false, reason: 'error', error: new GuardrailViolation(`Input rejected: ${result.reason || 'No reason provided'}`, result.reason) };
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
                    return { success: false, reason: 'max_turns', error: new AgentRunError("Max turns exceeded", 'max_turns') };
                }
                if (Date.now() - startTime > this.options.timeoutMs!) {
                    return { success: false, reason: 'timeout', error: new AgentRunError("Timeout exceeded", 'timeout') };
                }

                try {
                    const rawResponse = await this.agent.modelProvider.complete(this.messageHistory);
                    this.messageHistory.push({ role: 'assistant', content: rawResponse });
                    
                    // Try to parse as JSON first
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

                    // Validate with Zod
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

                    if (step.step === 'OUTPUT') {
                        let finalOutput = step.text || '';
                        let outputData = step.data;

                        // Structured Output Validation
                        if (this.agent.outputSchema) {
                            const dataValidation = this.agent.outputSchema.safeParse(outputData);
                            if (!dataValidation.success) {
                                this.messageHistory.push({
                                    role: 'user',
                                    content: `The 'data' field does not match the required schema: ${dataValidation.error.message}. Please correct it and output again.`
                                });
                                turns++;
                                continue; // force the model to rethink
                            }
                            outputData = dataValidation.data; // cleaned/typed data
                        }

                        // Output Guardrails
                        for (const guardrail of this.agent.outputGuardrails) {
                            const result = await guardrail(finalOutput);
                            if (!result.pass) {
                                return { success: false, reason: 'error', error: new GuardrailViolation(`Output rejected: ${result.reason || 'No reason provided'}`, result.reason) };
                            }
                            if (result.modifiedContent) {
                                finalOutput = result.modifiedContent;
                            }
                        }
                        return { success: true, output: finalOutput, data: outputData, reason: 'success' };
                    }

                    if (step.step === 'TOOL_REQUEST') {
                        const toolName = step.functionName;
                        
                        // Agent Handoff Handler
                        if (toolName === 'transfer_to_agent' && this.agent.handoffs.size > 0) {
                            const targetAgentName = step.input?.agentName;
                            if (targetAgentName && this.agent.handoffs.has(targetAgentName)) {
                                console.log(`🔄 [${this.agent.name}] Transferring control to: ${targetAgentName}`);
                                
                                // Swap Active Agent
                                this.agent = this.agent.handoffs.get(targetAgentName)!;
                                
                                // Update System Prompt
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
                                turns++;
                                continue;
                            } else {
                                this.messageHistory.push({
                                    role: 'user',
                                    content: JSON.stringify({
                                        step: 'TOOL_OUTPUT',
                                        error: `Agent '${targetAgentName}' not found or not registered for handoff.`
                                    })
                                });
                                turns++;
                                continue;
                            }
                        }

                        if (!toolName || !this.agent.tools.has(toolName)) {
                            this.messageHistory.push({
                                role: 'user',
                                content: JSON.stringify({
                                    step: 'TOOL_OUTPUT',
                                    error: `Tool '${toolName}' not found.`
                                })
                            });
                        } else {
                            const tool = this.agent.tools.get(toolName)!;
                            console.log(`🛠️ [${this.agent.name}] Running tool: ${toolName} with input:`, step.input);
                            
                            if (tool.requiresApproval) {
                                if (!this.options.onApprovalRequired) {
                                    return { success: false, reason: 'error', error: new GuardrailViolation(`Tool ${toolName} requires approval but no onApprovalRequired handler was provided.`, 'Approval required') };
                                }
                                const approved = await this.options.onApprovalRequired(toolName, step.input);
                                if (!approved) {
                                    return { success: false, reason: 'error', error: new GuardrailViolation(`Tool ${toolName} execution was denied by the user.`, 'Approval denied') };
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
                            } else {
                                this.messageHistory.push({
                                    role: 'developer',
                                    content: JSON.stringify({
                                        step: 'TOOL_OUTPUT',
                                        error: result.error.message,
                                        details: (result.error as any).details
                                    })
                                });
                            }
                        }
                    }
                    
                    turns++;
                } catch (error: any) {
                    return { success: false, reason: 'error', error: new AgentRunError(error.message || "Unknown error", 'error') };
                }
            }
        } finally {
            await this.saveSession();
        }
    }
}
