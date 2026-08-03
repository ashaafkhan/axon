import { EventEmitter } from 'events';
import { Step } from './schema.js';

export class AxonEmitter extends EventEmitter {
    // Strongly typed emit methods can be defined here, but keeping it flexible
    public emit(event: 'run:start', query: string): boolean;
    public emit(event: 'step', step: Step, agentName: string): boolean;
    public emit(event: 'tool:request', toolName: string, input: any): boolean;
    public emit(event: 'tool:result', toolName: string, result: any, success: boolean): boolean;
    public emit(event: 'handoff', fromAgent: string, toAgent: string): boolean;
    public emit(event: 'guardrail:blocked', reason: string): boolean;
    public emit(event: 'run:end', result: any): boolean;
    public emit(event: string, ...args: any[]): boolean {
        return super.emit(event, ...args);
    }
}
