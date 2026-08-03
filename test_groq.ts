import 'dotenv/config';
import { Agent, Runner, groq, Tool } from './src/index.js';
import { z } from 'zod';

const calculatorTool = Tool.define({
    name: "calculate",
    description: "Evaluates a mathematical expression",
    inputSchema: z.object({ expression: z.string() }),
    execute: async ({ expression }: any) => {
        return `Result: ${eval(expression)}`;
    }
});

const playgroundAgent = Agent.builder()
    .name("PlaygroundAgent")
    .instructions("You are a helpful assistant with tools to check weather and calculate math.")
    .tools([calculatorTool])
    .model(groq("llama-3.1-8b-instant"))
    .build();

const runner = new Runner(playgroundAgent);

runner.run("Calculate 25 * 40").then(console.log).catch(console.error);
