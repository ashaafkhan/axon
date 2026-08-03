import { z } from 'zod';

export const StepSchema = z.discriminatedUnion('step', [
    z.object({
        step: z.literal('TOOL_REQUEST'),
        text: z.string().optional().describe("Optional reasoning text"),
        functionName: z.string().describe("The name of the tool to execute"),
        input: z.any().describe("The JSON input payload to pass to the tool")
    }),
    z.object({
        step: z.literal('OUTPUT'),
        text: z.string().describe("The final response to the user"),
        data: z.any().optional().describe("The structured JSON data if required")
    })
]);

export type Step = z.infer<typeof StepSchema>;
