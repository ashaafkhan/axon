import { SessionStore } from '../core/session.js';
import { IMessage } from '../core/types.js';
import Database from 'better-sqlite3';

export class SQLiteSession implements SessionStore {
    private db: Database.Database;

    constructor(dbPath: string = './sessions.db') {
        this.db = new Database(dbPath);
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                data TEXT NOT NULL
            )
        `);
    }

    async getMessages(sessionId: string): Promise<IMessage[]> {
        const stmt = this.db.prepare('SELECT data FROM sessions WHERE id = ?');
        const row = stmt.get(sessionId) as { data: string } | undefined;
        if (!row) return [];
        try {
            return JSON.parse(row.data);
        } catch (e) {
            return [];
        }
    }

    async saveMessages(sessionId: string, messages: IMessage[]): Promise<void> {
        const stmt = this.db.prepare(`
            INSERT INTO sessions (id, data) 
            VALUES (?, ?) 
            ON CONFLICT(id) DO UPDATE SET data = excluded.data
        `);
        stmt.run(sessionId, JSON.stringify(messages));
    }

    async clearSession(sessionId: string): Promise<void> {
        const stmt = this.db.prepare('DELETE FROM sessions WHERE id = ?');
        stmt.run(sessionId);
    }
}
