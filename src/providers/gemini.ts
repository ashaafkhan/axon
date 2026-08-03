import { GoogleGenerativeAI } from '@google/generative-ai';
import { ModelProvider } from './index.js';
import { IMessage } from '../core/types.js';

export interface GeminiConfig {
    apiKey?: string;
    model?: string;
}

export class GeminiProvider implements ModelProvider {
    private client: GoogleGenerativeAI;
    private model: string;

    constructor(config: GeminiConfig = {}) {
        this.client = new GoogleGenerativeAI(config.apiKey || process.env.GEMINI_API_KEY || '');
        this.model = config.model || "gemini-1.5-pro";
    }

    async complete(messages: IMessage[]): Promise<string> {
        const genModel = this.client.getGenerativeModel({ model: this.model });
        
        // Convert to Gemini format
        const history = messages.map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user', // gemini uses 'model' and 'user'
            parts: [{ text: m.content }],
        }));

        // Remove the last message to send it as the current message
        const lastMessage = history.pop();
        if (!lastMessage) return "";

        const chat = genModel.startChat({
            history: history,
        });

        const result = await chat.sendMessage(lastMessage.parts[0].text);
        return result.response.text();
    }
}

export function gemini(model: string, config?: Omit<GeminiConfig, 'model'>) {
    return new GeminiProvider({ model, ...config });
}
