import { SessionStore } from '../core/session.js';
import { IMessage } from '../core/types.js';

export class InMemorySession implements SessionStore {
    private store = new Map<string, IMessage[]>();

    async getMessages(sessionId: string): Promise<IMessage[]> {
        return this.store.get(sessionId) || [];
    }

    async saveMessages(sessionId: string, messages: IMessage[]): Promise<void> {
        this.store.set(sessionId, [...messages]);
    }

    async clearSession(sessionId: string): Promise<void> {
        this.store.delete(sessionId);
    }
}
