# 🧠 AXON SDK: Advanced Agentic Orchestration Framework

<div align="center">
    <h3>RAW. AGENTIC. EXECUTION.</h3>
    <p>A highly modular, type-safe, and robust framework for building, orchestrating, and observing autonomous AI agents in Node.js.</p>
</div>

---

## 📸 The Axon Playground

Axon comes with a built-in "Playground" showcasing a stunning **Brutalism** aesthetic. It provides a split-view interactive terminal and a real-time event pipeline for complete observability of the agent's thought process.

| User Terminal | Agent Pipeline |
| :---: | :---: |
| ![Playground UI 1](./ui01.png) | ![Playground UI 2](./ui02.png) |

---

## 🌟 Table of Contents
1. [Introduction & Philosophy](#-introduction--philosophy)
2. [Core Features](#-core-features)
3. [Architecture Overview](#-architecture-overview)
4. [Getting Started](#-getting-started)
    - [Prerequisites](#prerequisites)
    - [Installation](#installation)
    - [Environment Setup](#environment-setup)
5. [The Agent Builder (Deep Dive)](#-the-agent-builder-deep-dive)
6. [Creating Tools & Zod Validation](#-creating-tools--zod-validation)
7. [Guardrails & Human-in-the-Loop](#-guardrails--human-in-the-loop)
8. [Session Management & Memory](#-session-management--memory)
9. [Multi-Agent Orchestration (Handoffs)](#-multi-agent-orchestration-handoffs)
10. [Structured Output](#-structured-output)
11. [Tracing & Telemetry (Events)](#-tracing--telemetry-events)
12. [Axon Playground (UI Server)](#-axon-playground-ui-server)
13. [Customizing the Model Provider](#-customizing-the-model-provider)
14. [Troubleshooting & FAQ](#-troubleshooting--faq)
15. [Future Roadmap](#-future-roadmap)
16. [License](#-license)

---

## 📖 Introduction & Philosophy

As Large Language Models (LLMs) evolve from simple chat interfaces into autonomous problem solvers, developers need frameworks that prioritize **reliability**, **observability**, and **composability**.

**Axon SDK** was built from the ground up to solve the hardest problems in agentic software:
- **Type Safety**: Everything from tool inputs to final agent outputs is validated rigorously using `zod`. This ensures that your application logic never crashes due to unexpected LLM hallucinations.
- **Determinism**: The core `Runner` loop forces the LLM into a strict `INITIAL -> THINK -> ANALYSE -> TOOL_REQUEST -> OUTPUT` pipeline, preventing chaotic hallucinatory loops and enforcing a chain-of-thought process that vastly improves reasoning capabilities.
- **Persistence**: Memory isn't an afterthought. With built-in adapters for SQLite, Redis, and the File System, your agents can pause and resume seamlessly across processes, simulating long-term memory.
- **Safety First**: With Input/Output Guardrails and Human-in-the-loop Approval Hooks, you never have to blindly trust the model. You can intercept dangerous commands before they are executed.

---

## ✨ Core Features

- **Fluent Builder Pattern:** Cleanly construct complex agents with `Agent.builder()`.
- **Provider Agnostic:** Native support for Groq and Gemini, with an extensible `ModelProvider` interface allowing you to plug in OpenAI, Anthropic, or local HuggingFace/Ollama models easily.
- **Dynamic Context Switching:** Agents can dynamically hand off conversations to specialized sub-agents mid-loop without losing history or breaking the execution cycle.
- **Strict JSON Pipelines:** The SDK automatically retries and fixes malformed JSON outputs, ensuring that the Runner engine only processes structurally sound data.
- **Live Telemetry:** The `AxonEmitter` broadcasts every thought, tool call, and guardrail block, enabling live UIs like the Axon Playground or integration into APM tools like Datadog or Sentry.

---

## 🏗 Architecture Overview

The Axon SDK is built around a centralized `Runner` loop that acts as the brain of the agent.

```mermaid
graph TD
    User([User Query]) --> Runner
    Runner --> InputGuardrail{Input Guardrails}
    InputGuardrail -- Pass --> SessionStore[(Session Store)]
    InputGuardrail -- Fail --> Blocked[Blocked Request]
    
    SessionStore --> PromptEngine
    PromptEngine --> LLM[LLM Provider]
    LLM --> PipelineParser[JSON Schema Validator]
    
    PipelineParser -- Invalid --> LLM
    PipelineParser -- Valid --> StepRouter{Step Type}
    
    StepRouter -- INITIAL/THINK/ANALYSE --> PromptEngine
    
    StepRouter -- TOOL_REQUEST --> ToolEngine[Tool Execution]
    ToolEngine --> HumanApproval{Requires Approval?}
    HumanApproval -- Yes --> UserApproval([User Approves?])
    UserApproval -- Approved --> Exec[Execute Logic]
    UserApproval -- Denied --> ToolEngine
    HumanApproval -- No --> Exec
    Exec --> PromptEngine
    
    StepRouter -- OUTPUT --> OutputGuardrail{Output Guardrails}
    OutputGuardrail -- Fail --> PromptEngine
    OutputGuardrail -- Pass --> FinalData[Structured Data Validation]
    
    FinalData -- Valid --> SessionStore2[(Save History)]
    SessionStore2 --> FinalResult([Final Response])
```

The flow guarantees that memory state is perfectly synchronized with execution state. If a crash happens midway through a thought cycle, the `try...finally` memory block ensures the conversation is safely persisted up to the last successful action.

---

## 🚀 Getting Started

### Prerequisites
- Node.js v18 or higher (v20+ recommended for native fetch performance).
- TypeScript 5.0 or higher.
- Basic familiarity with modern asynchronous JavaScript (`Promises`, `async/await`).

### Installation
Clone the repository and install the dependencies:
```bash
git clone https://github.com/ashaafkhan/axon.git
cd axon
npm install
npm run build
```

The project utilizes `npm` for dependency management. Major dependencies include:
- `zod` and `zod-to-json-schema` for runtime validation.
- `@google/genai` and `openai` (for Groq compatibility) as LLM drivers.
- `express` for the Playground Server.

### Environment Setup
Create a `.env` file at the root of the project to store your LLM API keys:
```env
GROQ_API_KEY="gsk_your_groq_api_key_here"
GEMINI_API_KEY="AIza_your_gemini_api_key_here"
```

To run TypeScript files directly without compiling, we recommend using `tsx`:
```bash
npx tsx examples/basic.ts
```

---

## 🤖 The Agent Builder (Deep Dive)

The core entity of the SDK is the `Agent`. It binds together the LLM provider, instructions, tools, and constraints. The SDK leverages a fluent Builder pattern to make instantiation clean and readable.

```typescript
import { Agent, groq, gemini } from 'axon';

const myAgent = Agent.builder()
    .name("SupportBot")
    .instructions(`
        You are a highly skilled IT support assistant.
        Always be polite, concise, and helpful.
        If a user asks about something outside of IT, politely decline to answer.
    `)
    .model(groq("llama-3.1-8b-instant"))
    .build();
```

### Changing Providers easily
Because Axon abstracts the model behind a unified `ModelProvider` interface, switching from Groq to Gemini is as simple as changing one line of code:

```typescript
    // Switch to Gemini instantly
    .model(gemini("gemini-1.5-flash"))
```

---

## 🛠 Creating Tools & Zod Validation

Tools are the hands and eyes of your agent, allowing it to interact with the outside world. Using Zod, the SDK dynamically translates your Typescript schemas into JSON Schemas that are injected into the LLM's system prompt.

### Defining a Tool
```typescript
import { Tool } from 'axon';
import { z } from 'zod';

const weatherTool = Tool.define({
    name: "get_weather",
    description: "Gets the current weather for a specific city.",
    inputSchema: z.object({
        city: z.string().describe("The name of the city, e.g. London")
    }),
    execute: async ({ city }) => {
        // You could use fetch() to hit a real API here
        console.log(`Fetching weather for ${city}...`);
        return `The weather in ${city} is currently 72°F.`;
    }
});
```

### Self-Healing Tool Inputs
If the LLM attempts to call `get_weather` with an invalid payload (e.g., passing a number instead of a string, or missing the `city` parameter entirely), the SDK catches the Zod parsing error before it crashes your backend. It then silently feeds the error back to the LLM, instructing it to correct its formatting.

```typescript
const agent = Agent.builder()
    .name("WeatherBot")
    .tools([weatherTool])
    .model(groq("llama-3.1-8b-instant"))
    .build();
```

---

## 🛡 Guardrails & Human-in-the-Loop

Safety is paramount in agentic design. You cannot always predict what an LLM will generate. Axon provides synchronous and asynchronous guardrails to filter inputs and outputs, as well as approval hooks to block dangerous tool executions.

### 1. Input Guardrails
Intercept user queries before they even reach the LLM.

```typescript
const filterProfanity: InputGuardrail = async (text) => {
    const forbiddenWords = ["badword", "hack", "exploit"];
    if (forbiddenWords.some(word => text.toLowerCase().includes(word))) {
        return { pass: false, reason: "Inappropriate language or malicious intent detected." };
    }
    return { pass: true };
};

const agent = Agent.builder()
    .inputGuardrails([filterProfanity])
    .build();
```

### 2. Output Guardrails
Intercept the LLM's final response before it is returned to the user.

```typescript
const protectPII: OutputGuardrail = async (text) => {
    // Regex to match fake Social Security Numbers
    const ssnRegex = /\d{3}-\d{2}-\d{4}/g;
    if (ssnRegex.test(text)) {
        // We can modify the content instead of failing outright
        const redacted = text.replace(ssnRegex, "[REDACTED]");
        return { pass: true, modifiedContent: redacted };
    }
    return { pass: true };
};
```

### 3. Human Approval Hooks
Some tools are too dangerous to run autonomously (e.g., executing a database DROP, sending an email, charging a credit card). You can flag a tool with `requiresApproval: true`.

```typescript
const deleteDatabaseTool = Tool.define({
    name: "delete_db",
    description: "Deletes a database.",
    inputSchema: z.object({ dbName: z.string() }),
    requiresApproval: true, // <--- CRITICAL FLAG
    execute: async ({ dbName }) => {
        return `Deleted ${dbName}.`;
    }
});

const runner = new Runner(agent, {
    onApprovalRequired: async (toolName, input) => {
        console.warn(`⚠️ AGENT WANTS TO RUN: ${toolName}`);
        console.warn(`Payload: ${JSON.stringify(input)}`);
        
        // In a real app, you might hook this up to a WebSocket event 
        // that prompts the user in a React UI to click "Approve" or "Deny".
        // For CLI, you could use a readline prompt.
        
        return false; // Deny by default for this example
    }
});
```

---

## 💾 Session Management & Memory

Without memory, an agent is just an expensive, stateless function. Axon SDK comes with a powerful `SessionStore` interface to maintain conversation history.

We provide 4 out-of-the-box adapters:
1. **`InMemorySession`**: Stores data ephemerally in RAM using a Map. Great for testing.
2. **`FileSession`**: Persists JSON files directly to a local directory. Great for small local scripts.
3. **`SQLiteSession`**: Stores history relationally on disk using `better-sqlite3`. Excellent for local production apps.
4. **`RedisSession`**: Connects to a Redis cluster. Mandatory for distributed, serverless, or horizontally scaled environments.

### Example: SQLite Memory
```typescript
import { Runner, SQLiteSession } from 'axon';

const dbSession = new SQLiteSession('./mydb.sqlite');
const sessionId = "user_12345"; // Unique ID for this specific user/chat

const runner = new Runner(agent, {
    sessionId,
    sessionStore: dbSession
});

// Run 1 (Saved to DB automatically)
await runner.run("Hi, my name is Ashaaf.");

// The Node process crashes, or the server restarts...
// Run 2 (Loads from DB automatically)
const res = await runner.run("What is my name?");
console.log(res.output); // "Your name is Ashaaf."
```
The SDK utilizes a `try...finally` block inside the Runner to guarantee memory is saved even if execution fails midway (e.g. due to a timeout or a token limit).

---

## 🔄 Multi-Agent Orchestration (Handoffs)

Complex tasks shouldn't be handled by a single massive prompt. Axon allows you to register specialized sub-agents and route between them dynamically. 

```typescript
const billingAgent = Agent.builder()
    .name("Billing")
    .instructions("Handle payments and refunds.")
    .build();
    
const techAgent = Agent.builder()
    .name("Tech")
    .instructions("Handle software bugs and crashes.")
    .build();

const triageAgent = Agent.builder()
    .name("Triage")
    .instructions("Determine user intent and route to the correct agent using your tools.")
    .handoffs([billingAgent, techAgent])
    .build();
```
Under the hood, this injects a special `transfer_to_agent` tool into the prompt. When called, the `Runner` intercepts it, dynamically replaces the system prompt, switches the active agent context, and seamlessly continues the loop without dropping any conversation history!

---

## 🧩 Structured Output

Sometimes you don't want a friendly chat message; you want a strictly typed JSON object to insert into a database or pass to another system.

```typescript
const UserSchema = z.object({
    name: z.string(),
    age: z.number(),
    hobbies: z.array(z.string()),
    isEmployed: z.boolean()
});

const extractorAgent = Agent.builder()
    .instructions("Extract user details from the text.")
    .outputSchema(UserSchema) // <--- Bind the schema
    .build();

const runner = new Runner(extractorAgent);
const result = await runner.run("I am Bob. I'm 40. I like fishing, and I work at Google.");

if (result.success) {
    // result.data is strongly typed and guaranteed to match UserSchema!
    console.log(result.data.name); // "Bob"
    console.log(result.data.isEmployed); // true
}
```
The `Runner` modifies the harness prompt to force the LLM to emit a `data` field matching the `outputSchema`. If it fails, the Runner will prompt the LLM to fix it up to `maxTurns` times.

---

## 📡 Tracing & Telemetry (Events)

Because the LLM is running autonomously, you need x-ray vision into its internal monologue. The `AxonEmitter` broadcasts the internal state of the `Runner` in real-time.

```typescript
import { AxonEmitter, Runner } from 'axon';

const emitter = new AxonEmitter();

emitter.on('run:start', (query) => console.log("Run started with:", query));
emitter.on('step', (step, agentName) => {
    console.log(`[${agentName}] ${step.step}: ${step.text}`);
});
emitter.on('tool:request', (name, input) => console.log(`Requesting ${name}...`));
emitter.on('tool:result', (name, result) => console.log(`Result of ${name}:`, result));
emitter.on('handoff', (from, to) => console.log(`Swapping from ${from} to ${to}`));
emitter.on('guardrail:blocked', (reason) => console.warn("BLOCKED:", reason));
emitter.on('run:end', (result) => console.log("Run finished.", result.success));

const runner = new Runner(agent, { emitter });
await runner.run("Do something complex.");
```
This telemetry pipeline is exactly what powers the Axon Playground UI.

---

## 🎮 Axon Playground (UI Server)

We built a local Server-Sent Events (SSE) server utilizing Express, paired with a stunning Brutalism frontend to visualize agent behavior.

### To start the Playground:
1. Ensure your `.env` file has the necessary API keys.
2. Run the server:
```bash
npx tsx examples/playground.ts
```
3. Navigate to `http://localhost:3000` in your browser.

### Features of the Playground:
- **Server-Sent Events:** Real-time streaming of telemetry from the Node backend to the browser.
- **Split View:** The left panel serves as the user input terminal, while the right panel renders the Agent Pipeline step-by-step with micro-animations.
- **Aesthetic:** A raw, stark design meant to evoke the feeling of interacting directly with bare-metal machine intelligence.

---

## 🔧 Customizing the Model Provider

Axon relies on the `ModelProvider` interface. If you want to use a model other than Groq or Gemini (e.g. Anthropic Claude, or a local LLaMA instance via Ollama), you simply implement the interface:

```typescript
import { ModelProvider, IMessage } from 'axon';

export class CustomOllamaProvider implements ModelProvider {
    constructor(private modelName: string) {}

    async complete(messages: IMessage[]): Promise<string> {
        const response = await fetch('http://localhost:11434/api/chat', {
            method: 'POST',
            body: JSON.stringify({
                model: this.modelName,
                messages: messages,
                stream: false
            })
        });
        const data = await response.json();
        return data.message.content;
    }
}

// Usage
const localAgent = Agent.builder()
    .model(new CustomOllamaProvider("llama3"))
    .build();
```
Because the entire framework is provider-agnostic, memory, tools, handoffs, and schemas will work seamlessly with your custom provider, provided the underlying LLM is smart enough to follow the JSON harness instructions.

---

## 🛠 Troubleshooting & FAQ

**Q: My agent is stuck in an infinite loop!**
A: This happens if the LLM refuses to use the `OUTPUT` step and keeps calling tools or thinking. You can mitigate this by passing `maxTurns: 10` in the `RunnerOptions`. The Runner will forcibly terminate the run and return a `max_turns` error if the agent exceeds this limit.

**Q: I'm getting `Missing credentials` when running the examples.**
A: Ensure you have created a `.env` file in the root directory and populated it with `GROQ_API_KEY`. The Groq provider uses the official OpenAI SDK under the hood, which throws if the key is missing.

**Q: Can I use this in the browser (frontend)?**
A: Axon is primarily designed as a backend Node.js framework due to its reliance on persistent storage adapters (SQLite, FileSystem) and secure API key management. For frontend applications, we recommend setting up an Express or Next.js API route that runs Axon, and connecting to it via Server-Sent Events (SSE) or WebSockets, exactly like the Axon Playground does.

**Q: Why does the model sometimes output invalid JSON?**
A: Smaller models (like 8B parameter variants) may occasionally fail to format their JSON correctly, especially if the schema is extremely complex. Axon handles this gracefully by catching the `JSON.parse` error and automatically prompting the model to correct itself in the next turn.

---

## 🔮 Future Roadmap

- **Streaming Tokens**: Implementing proper chunked token streaming for the `OUTPUT` step to reduce perceived latency for end-users.
- **Graph State**: Allowing agents to pass complex JSON objects (state payloads) between handoffs instead of just appending to the message history.
- **Tool Servers (MCP)**: Native integration with the Model Context Protocol to share tools across separate processes and standardized environments.

---

---

## ⚙️ Deep Dive: The Deterministic Engine

One of the biggest issues with building LLM-based agents is that the model's output can be highly unpredictable. Most frameworks use fuzzy parsing, Regex, or XML tags to parse the model's intent. 

Axon SDK takes a fundamentally different approach. It enforces a strict, deterministic, and rigorously typed JSON pipeline on the LLM using the `StepSchema`.

### The StepSchema
Every single response from the LLM must conform to this Zod schema:

```typescript
const StepSchema = z.discriminatedUnion("step", [
    z.object({
        step: z.literal("INITIAL"),
        text: z.string().describe("Initial thought process.")
    }),
    z.object({
        step: z.literal("THINK"),
        text: z.string().describe("Internal reasoning or planning step.")
    }),
    z.object({
        step: z.literal("ANALYSE"),
        text: z.string().describe("Data analysis and breakdown of the user request.")
    }),
    z.object({
        step: z.literal("TOOL_REQUEST"),
        functionName: z.string(),
        input: z.record(z.any()),
        text: z.string().optional()
    }),
    z.object({
        step: z.literal("OUTPUT"),
        text: z.string().describe("The final response to the user."),
        data: z.any().optional().describe("Optional structured data payload.")
    })
]);
```

### The System Prompt Injection
When an `Agent` is instantiated, the SDK injects this schema into the system prompt using `zod-to-json-schema`. The LLM is given strict instructions that it is operating inside an automated pipeline and must *only* reply with valid JSON matching that exact shape.

If the LLM generates a response like:
```json
{
  "step": "TOOL_REQUEST",
  "functionName": "get_weather",
  "text": "I'll check the weather now."
}
```
...but forgets the `input` field, the `Runner` catches this immediately. Instead of crashing, it feeds the Zod validation error back to the LLM:
> *"Invalid schema: Required at \"input\". Please reply with valid JSON matching the Step schema."*

This creates a highly robust, self-healing loop that vastly improves the reliability of the agent, even when using smaller, less capable open-source models.

---

## 🤝 Contributing

We welcome contributions from the community! Whether it's adding new SessionStore adapters, improving the Playground UI, or optimizing the Prompt Harness.

### Development Setup
1. Fork the repository on GitHub.
2. Clone your fork locally.
3. Install dependencies: `npm install`
4. Run the TypeScript compiler in watch mode:
   ```bash
   npm run watch
   ```
5. Test your changes using the Playground:
   ```bash
   npx tsx examples/playground.ts
   ```

### Code Style
- Use strict TypeScript formatting.
- Ensure all new features are backed by `zod` schemas.
- Do not introduce breaking changes to the `ModelProvider` interface without prior discussion in an Issue.

### Pull Requests
1. Create a new branch: `git checkout -b feature/my-new-feature`
2. Commit your changes: `git commit -m "Add some feature"`
3. Push to the branch: `git push origin feature/my-new-feature`
4. Open a Pull Request against the `main` branch.

---


<div align="center">
    <i>Built by Ashaaf Khan</i>
</div>
