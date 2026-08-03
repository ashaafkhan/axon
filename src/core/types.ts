export interface IMessage {
    role: 'user' | 'assistant' | 'developer' | 'system';
    content: string; 
}

export interface RunResult<T = any> {
    success: boolean;
    output?: T;
    data?: any;
    error?: Error;
    reason?: 'success' | 'max_turns' | 'timeout' | 'max_tokens' | 'error';
}

export class AgentRunError extends Error {
    constructor(message: string, public reason: string) {
        super(message);
        this.name = 'AgentRunError';
    }
}
