import { Agent } from './agent.js';
import { IMessage, RunResult, AgentRunError } from './types.js';
import { StepSchema } from './schema.js';
import { HARNESS_PROMPT } from '../config.js';

export interface RunnerOptions {
    maxTurns?: number;
    timeoutMs?: number;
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
        };
        this.messageHistory = [
            { role: 'system', content: HARNESS_PROMPT + `\n\nAgent Instructions:\n${this.agent.instructions}` }
        ];
    }

    public async run(query: string): Promise<RunResult> {
        this.messageHistory.push({ role: 'user', content: query });
        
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
                    // Re-prompt the model if JSON is malformed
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
                    return { success: true, output: step.text, reason: 'success' };
                }

                if (step.step === 'TOOL_REQUEST') {
                    // tools implementation will be in stage 1. 
                    // for now, we just mock the failure or success
                    console.log(`🛠️ [${this.agent.name}] Requested Tool: ${step.functionName} with input:`, step.input);
                    
                    // Since tools are not fully implemented yet, we return a generic message to keep the loop going.
                    this.messageHistory.push({
                        role: 'developer',
                        content: JSON.stringify({
                            step: 'TOOL_OUTPUT',
                            output: `Mock response for tool ${step.functionName}. Tool execution will be fully implemented in Stage 1.`
                        })
                    });
                }
                
                turns++;
            } catch (error: any) {
                return { success: false, reason: 'error', error: new AgentRunError(error.message || "Unknown error", 'error') };
            }
        }
    }
}
