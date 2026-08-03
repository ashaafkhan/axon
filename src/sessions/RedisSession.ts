import { SessionStore } from '../core/session.js';
import { IMessage } from '../core/types.js';
import { createClient, RedisClientType } from 'redis';

export class RedisSession implements SessionStore {
    private client: RedisClientType;
    private prefix: string;

    constructor(redisUrl: string = 'redis://localhost:6379', prefix: string = 'axon:session:') {
        this.client = createClient({ url: redisUrl });
        this.prefix = prefix;
        this.client.connect().catch(console.error); // in a real SDK, we'd manage connections more gracefully
    }

    private getKey(sessionId: string) {
        return `${this.prefix}${sessionId}`;
    }

    async getMessages(sessionId: string): Promise<IMessage[]> {
        const data = await this.client.get(this.getKey(sessionId));
        if (!data) return [];
        try {
            return JSON.parse(data);
        } catch (e) {
            return [];
        }
    }

    async saveMessages(sessionId: string, messages: IMessage[]): Promise<void> {
        await this.client.set(this.getKey(sessionId), JSON.stringify(messages));
    }

    async clearSession(sessionId: string): Promise<void> {
        await this.client.del(this.getKey(sessionId));
    }
}
