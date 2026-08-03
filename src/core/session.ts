import { IMessage } from './types.js';

export interface SessionStore {
    getMessages(sessionId: string): Promise<IMessage[]>;
    saveMessages(sessionId: string, messages: IMessage[]): Promise<void>;
    clearSession(sessionId: string): Promise<void>;
}
