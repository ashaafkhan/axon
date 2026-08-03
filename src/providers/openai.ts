import { OpenAI as OpenAIApi } from 'openai';
import { ModelProvider } from './index.js';
import { IMessage } from '../core/types.js';

export interface OpenAIConfig {
    apiKey?: string;
    baseURL?: string;
    model?: string;
}

export class OpenAIProvider implements ModelProvider {
    private client: OpenAIApi;
    private model: string;

    constructor(config: OpenAIConfig = {}) {
        this.client = new OpenAIApi({
            apiKey: config.apiKey || process.env.OPENAI_API_KEY || process.env.GROQ_API_KEY,
            baseURL: config.baseURL,
        });
        this.model = config.model || "gpt-3.5-turbo";
    }

    async complete(messages: IMessage[]): Promise<string> {
        const response = await this.client.chat.completions.create({
            model: this.model,
            // mapping 'developer' to 'system' or 'assistant' based on standard mapping if needed, 
            // but OpenAI handles 'developer' as 'system' in newer models, or we can map it here.
            // For now, we will pass it mostly as is and map developer -> system for compatibility.
            messages: messages.map(m => ({
                role: m.role === 'developer' ? 'system' : m.role,
                content: m.content
            })) as any,
        });

        return response.choices[0]?.message?.content || "";
    }
}

export function openai(model: string, config?: Omit<OpenAIConfig, 'model'>) {
    return new OpenAIProvider({ model, ...config });
}

export function groq(model: string, config?: Omit<OpenAIConfig, 'model'>) {
    return new OpenAIProvider({ 
        model, 
        baseURL: "https://api.groq.com/openai/v1", 
        apiKey: process.env.GROQ_API_KEY,
        ...config 
    });
}
