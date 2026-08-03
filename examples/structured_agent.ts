import 'dotenv/config';
import { Agent, Runner, groq } from '../src/index.js';
import { z } from 'zod';

const UserProfileSchema = z.object({
    name: z.string(),
    age: z.number(),
    hobbies: z.array(z.string()),
    isEmployed: z.boolean()
});

async function main() {
    const extractionAgent = Agent.builder()
        .name("ExtractionAgent")
        .instructions("Extract the user's profile information from the text.")
        .model(groq("llama-3.1-8b-instant"))
        .outputSchema(UserProfileSchema)
        .build();

    const runner = new Runner(extractionAgent, { maxTurns: 5 });
    
    const text = "Hi, my name is John Doe. I'm 28 years old, I work as a software engineer, and I love hiking, reading, and coding.";
    console.log(`Analyzing: "${text}"\n`);
    
    const result = await runner.run(text);
    
    if (result.success) {
        console.log("\n--- Structured Output ---");
        console.log("Raw text output:", result.output);
        console.log("Structured data:", result.data);
    } else {
        console.error("Failed:", result.error);
    }
}

main().catch(console.error);
