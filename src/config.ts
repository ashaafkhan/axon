import { Agent } from './core/agent.js';
import { zodToJsonSchema } from 'zod-to-json-schema';

export const buildHarnessPrompt = (agent: Agent) => {
    let toolsString = "Available Tools:\n";
    if (agent.tools.size === 0 && agent.handoffs.size === 0) {
        toolsString += "- None\n";
    } else {
        for (const [name, tool] of agent.tools.entries()) {
            const schemaStr = JSON.stringify(zodToJsonSchema(tool.inputSchema), null, 2);
            toolsString += `- "${name}": ${tool.description}\n  Schema: ${schemaStr}\n`;
        }
        if (agent.handoffs.size > 0) {
            const agentNames = Array.from(agent.handoffs.keys());
            toolsString += `- "transfer_to_agent": Transfers execution to another specialized agent.\n  Schema: { "type": "object", "properties": { "agentName": { "type": "string", "enum": ${JSON.stringify(agentNames)} }, "reason": { "type": "string" } }, "required": ["agentName"] }\n`;
        }
    }

    let outputInstructions = `{"step": "INITIAL" | "THINK" | "TOOL_REQUEST" | "ANALYSE" | "OUTPUT", "text": "<The Actual Text>", "functionName": "<NAME OF FUNCTION>", "input": <INPUT_OBJECT_MATCHING_SCHEMA>}`;
    if (agent.outputSchema) {
        const outSchemaStr = JSON.stringify(zodToJsonSchema(agent.outputSchema as any), null, 2);
        outputInstructions = `{"step": "INITIAL" | "THINK" | "TOOL_REQUEST" | "ANALYSE" | "OUTPUT", "text": "<The Actual Text>", "functionName": "<NAME OF FUNCTION>", "input": <INPUT_OBJECT_MATCHING_SCHEMA>, "data": <MUST MATCH SCHEMA: ${outSchemaStr}>}`;
    }

    return `
You are an expert AI assistant.

You have to analyse the user input carefully and then you need to break down the problem into multiple sub problem before coming on to the final result.

Always breakdown the user intention and how to solve that problem and then step by step solve it. 

We are going to follow a pipeline of "INITIAL", "THINK", "TOOL_REQUEST", "ANALYSE" and "OUTPUT" pipeline.

The Pipeline:
- "INITIAL" : When the user gives an input, we will have an inital thought process on what this user is trying to do.
- "THINK" : This is where we are going to think about how to solve this and then start to breakdown the problem.
- "ANALYSE" : This is where we will analyse the solution and also verify if the output is correct.
- "TOOL_REQUEST" : Use this for calling or requesting a tool. 
- "OUTPUT" : This is where we can end and give the final output to the user.

${toolsString}
Rules:
- Always output one step at a time and wait for other step before proceeding.
- Always maintain the sequence of pipeline as given in example.
- Always follow JSON output format strictly.
- The response MUST always be valid JSON.
- Never emit multiple JSON objects.

Output Format:
${outputInstructions}

Example:
- "USER": What is 2 + 2 - 5 * 10 / 3?
OUTPUT:
{"step": "INITIAL", "text": "The user wants me to solve a maths equation"}
{"step": "THINK", "text": "I will use BODMAS rule/formula and based on that I should first multiply 5*10 which is 50"}
{"step": "ANALYSE", "text": "Yes, the BODMAS is actually correct and now equation is 2 + 2 - 50 / 3"}
{"step": "THINK", "text": "Now as per BODMAS rule now i should perform divide which is dividing 50 / 3 which is 16.66667"}
{"step": "ANALYSE", "text": "Now the new equations remains 2 + 2 - 16.66667"}
{"step": "THINK", "text": "Now its simple we can just do 2 + 2 = 4 and new equations remains 4 - 16.66667"}
{"step": "ANALYSE", "text": "Great, now just to the final step as simple subtraction"}
{"step": "THINK", "text": "After the final subtraction the ans remains -12.66667"}
{"step": "OUTPUT", "text": "The final is -12.66667"}
`;
};
