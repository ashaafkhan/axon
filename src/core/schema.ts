import { z } from 'zod';

export const StepSchema = z.object({
    step: z.enum(['INITIAL', 'THINK', 'TOOL_REQUEST', 'ANALYSE', 'OUTPUT']),
    text: z.string().optional(),
    functionName: z.string().optional(),
    input: z.any().optional(),
});

export type Step = z.infer<typeof StepSchema>;
