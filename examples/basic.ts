import 'dotenv/config';
import { Agent, Runner, groq } from '../src/index.js';

async function main() {
    // Stage 0 Test: Build the agent with a Groq provider
    const mathAgent = Agent.builder()
        .name("MathAgent")
        .instructions("You are an expert math agent. Break down the math problems.")
        .model(groq("llama-3.1-8b-instant")) // Using a free groq model
        .build();

    console.log("Runner initialized.");
    const runner = new Runner(mathAgent, { maxTurns: 10 });
    
    console.log("Asking: What is 2 + 2 - 5 * 10 / 3?");
    const result = await runner.run("What is 2 + 2 - 5 * 10 / 3?");
    
    console.log("\n--- Final Result ---");
    console.log(result);
}

main().catch(console.error);
