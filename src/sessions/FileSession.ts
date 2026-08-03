import { SessionStore } from '../core/session.js';
import { IMessage } from '../core/types.js';
import { promises as fs } from 'fs';
import * as path from 'path';

export class FileSession implements SessionStore {
    private dirPath: string;

    constructor(dirPath: string = './sessions') {
        this.dirPath = dirPath;
    }

    private getFilePath(sessionId: string) {
        return path.join(this.dirPath, `${sessionId}.json`);
    }

    private async ensureDir() {
        try {
            await fs.mkdir(this.dirPath, { recursive: true });
        } catch (e) {
            // ignore
        }
    }

    async getMessages(sessionId: string): Promise<IMessage[]> {
        try {
            const data = await fs.readFile(this.getFilePath(sessionId), 'utf-8');
            return JSON.parse(data) as IMessage[];
        } catch (error: any) {
            if (error.code === 'ENOENT') {
                return [];
            }
            throw error;
        }
    }

    async saveMessages(sessionId: string, messages: IMessage[]): Promise<void> {
        await this.ensureDir();
        await fs.writeFile(this.getFilePath(sessionId), JSON.stringify(messages, null, 2), 'utf-8');
    }

    async clearSession(sessionId: string): Promise<void> {
        try {
            await fs.unlink(this.getFilePath(sessionId));
        } catch (error: any) {
            if (error.code !== 'ENOENT') throw error;
        }
    }
}
