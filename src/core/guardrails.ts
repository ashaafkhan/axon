export interface GuardrailResult {
    pass: boolean;
    modifiedContent?: string;
    reason?: string;
}

export type InputGuardrail = (input: string) => Promise<GuardrailResult>;
export type OutputGuardrail = (output: string) => Promise<GuardrailResult>;

export class GuardrailViolation extends Error {
    constructor(message: string, public reason?: string) {
        super(message);
        this.name = 'GuardrailViolation';
    }
}
