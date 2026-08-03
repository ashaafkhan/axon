import { Agent } from './agent.js';
import { IMessage, RunResult, AgentRunError } from './types.js';
import { StepSchema } from './schema.js';
import { buildHarnessPrompt } from '../config.js';
import { GuardrailViolation } from './guardrails.js';

export interface RunnerOptions {
    maxTurns?: number;
    timeoutMs?: number;
    onApprovalRequired?: (toolName: string, input: any) => Promise<boolean>;
}

export class Runner {
    private agent: Agent;
    private options: RunnerOptions;
    private messageHistory: IMessage[];

    constructor(agent: Agent, options?: RunnerOptions) {
        this.agent = agent;
        this.options = {
            maxTurns: options?.maxTurns || 30,
            timeoutMs: options?.timeoutMs || 60000,
            onApprovalRequired: options?.onApprovalRequired,
        };
        const prompt = buildHarnessPrompt(this.agent.tools);
        this.messageHistory = [
            { role: 'system', content: prompt + `\n\nAgent Instructions:\n${this.agent.instructions}` }
        ];
    }

    public async run(query: string): Promise<RunResult> {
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
                    return { success: true, output: finalOutput, reason: 'success' };
                }

                if (step.step === 'TOOL_REQUEST') {
                    const toolName = step.functionName;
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
    }
}
