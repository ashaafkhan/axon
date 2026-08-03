import 'dotenv/config';
import { Agent, Runner, groq } from '../src/index.js';

async function main() {
    // 1. Create specialized child agents
    const billingAgent = Agent.builder()
        .name("BillingAgent")
        .instructions("You are a billing specialist. Help the user with their payment issues. Once you provide a solution, end with the OUTPUT step.")
        .model(groq("llama-3.1-8b-instant"))
        .build();

    const techSupportAgent = Agent.builder()
        .name("TechSupportAgent")
        .instructions("You are a technical support specialist. Help the user with their software bugs. Once you provide a solution, end with the OUTPUT step.")
        .model(groq("llama-3.1-8b-instant"))
        .build();

    // 2. Create the main Triage agent and register the handoffs
    const triageAgent = Agent.builder()
        .name("TriageAgent")
        .instructions("You are a customer service receptionist. Your ONLY job is to figure out if the user needs Billing or TechSupport, and use the 'transfer_to_agent' tool to send them there. Do not try to solve the issue yourself.")
        .model(groq("llama-3.1-8b-instant"))
        .handoffs([billingAgent, techSupportAgent]) // <--- Register Handoffs here
        .build();

    console.log("--- Starting Agent Handoff Test ---\n");
    const runner = new Runner(triageAgent, { maxTurns: 10 });
    
    // We expect TriageAgent to receive this, realize it's a bug, call transfer_to_agent(TechSupportAgent),
    // then TechSupportAgent takes over, thinks about it, and provides an output.
    const result = await runner.run("Hello, my app keeps crashing when I click the login button.");
    
    console.log("\n--- Final Result ---");
    console.log("Success:", result.success);
    console.log("Final Output:", result.output);
}

main().catch(console.error);
