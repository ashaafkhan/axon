import 'dotenv/config';
import { Agent, Runner, groq } from '../src/index.js';
import { fetchWeatherInfo, execCli } from './tools.js';

async function main() {
    // Stage 1 Test: Build the agent with tools
    const weatherAgent = Agent.builder()
        .name("WeatherAgent")
        .instructions("You are a helpful assistant. Use tools if necessary to fetch real-world data or execute commands.")
        .model(groq("llama-3.1-8b-instant")) // Using a free groq model
        .tools([fetchWeatherInfo, execCli])
        .build();

    console.log("Runner initialized with Tools:", Array.from(weatherAgent.tools.keys()));
    const runner = new Runner(weatherAgent, { maxTurns: 10 });
    
    const query = "Can you fetch the weather for Goa?";
    console.log(`\nAsking: ${query}`);
    const result = await runner.run(query);
    
    console.log("\n--- Final Result ---");
    console.log(result);
}

main().catch(console.error);
