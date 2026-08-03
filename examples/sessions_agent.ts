import 'dotenv/config';
import { Agent, Runner, groq, FileSession } from '../src/index.js';

async function main() {
    const memoryAgent = Agent.builder()
        .name("MemoryAgent")
        .instructions("You are a helpful assistant with a great memory.")
        .model(groq("llama-3.1-8b-instant"))
        .build();

    const fileSession = new FileSession('./my-sessions');
    const sessionId = "user-123";

    // Run 1
    console.log("--- Turn 1 ---");
    const runner1 = new Runner(memoryAgent, { sessionId, sessionStore: fileSession });
    const res1 = await runner1.run("Hi, my name is Ashaaf and my favorite color is blue.");
    console.log(res1);

    // Run 2 (Simulating a new process/request)
    console.log("\n--- Turn 2 ---");
    const runner2 = new Runner(memoryAgent, { sessionId, sessionStore: fileSession });
    const res2 = await runner2.run("Do you remember my name and my favorite color?");
    console.log(res2);
    
    // Cleanup
    await fileSession.clearSession(sessionId);
}

main().catch(console.error);
