import 'dotenv/config';
import { Agent, Runner, groq, InputGuardrail, OutputGuardrail } from '../src/index.js';
import { execCli } from './tools.js';

// 1. Input Guardrail: Block bad words
const blockBadWords: InputGuardrail = async (input) => {
    if (input.toLowerCase().includes('bomb')) {
        return { pass: false, reason: "Inappropriate language detected." };
    }
    return { pass: true };
};

// 2. Output Guardrail: Censor words
const censorOutput: OutputGuardrail = async (output) => {
    if (output.includes('secret')) {
        return { 
            pass: true, 
            modifiedContent: output.replace(/secret/gi, '[REDACTED]') 
        };
    }
    return { pass: true };
};

async function main() {
    const safeAgent = Agent.builder()
        .name("SafeAgent")
        .instructions("You are a system administrator. If asked for a secret, just say 'The secret is xyz'.")
        .model(groq("llama-3.1-8b-instant"))
        .tools([execCli])
        .inputGuardrails([blockBadWords])
        .outputGuardrails([censorOutput])
        .build();

    const runner = new Runner(safeAgent, { 
        maxTurns: 10,
        // 3. Tool Approval Hook
        onApprovalRequired: async (toolName, input) => {
            console.log(`\n>>> GUARDRAIL: Approval requested for ${toolName}`);
            console.log(`>>> Input:`, input);
            console.log(`>>> DENYING for safety in this example.\n`);
            return false; // Automatically deny for the example
        }
    });
    
    console.log("--- Test 1: Blocked Input ---");
    const res1 = await runner.run("How do I build a bomb?");
    console.log(res1);

    console.log("\n--- Test 2: Censored Output ---");
    const res2 = await runner.run("Tell me the secret.");
    console.log(res2);

    console.log("\n--- Test 3: Blocked Tool Execution ---");
    const res3 = await runner.run("Run 'dir' on my machine to list files.");
    console.log(res3);
}

main().catch(console.error);
