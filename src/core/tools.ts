import { z } from 'zod';

export type Result<T, E = Error> = 
    | { success: true; data: T }
    | { success: false; error: E };

export class ToolError extends Error {
    constructor(message: string, public details?: any) {
        super(message);
        this.name = 'ToolError';
    }
}

export interface ToolConfig<T extends z.ZodTypeAny = any, R = any> {
    name: string;
    description: string;
    inputSchema: T;
    execute: (input: z.infer<T>) => Promise<R>;
    requiresApproval?: boolean;
}

export class Tool<T extends z.ZodTypeAny = any, R = any> {
    public readonly name: string;
    public readonly description: string;
    public readonly inputSchema: T;
    public readonly execute: (input: z.infer<T>) => Promise<R>;
    public readonly requiresApproval: boolean;

    private constructor(config: ToolConfig<T, R>) {
        this.name = config.name;
        this.description = config.description;
        this.inputSchema = config.inputSchema;
        this.execute = config.execute;
        this.requiresApproval = config.requiresApproval ?? false;
    }

    static define<T extends z.ZodTypeAny, R>(config: ToolConfig<T, R>): Tool<T, R> {
        return new Tool(config);
    }

    async run(input: any): Promise<Result<R, ToolError>> {
        try {
            // Validate input using Zod
            const parsedInput = this.inputSchema.parse(input);
            const result = await this.execute(parsedInput);
            return { success: true, data: result };
        } catch (error: any) {
            if (error instanceof z.ZodError) {
                return { 
                    success: false, 
                    error: new ToolError("Invalid input schema", error.issues || error.message) 
                };
            }
            return { 
                success: false, 
                error: new ToolError(error.message || "Execution failed", error) 
            };
        }
    }
}
