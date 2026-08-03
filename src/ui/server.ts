import express from 'express';
import path from 'path';
import { Agent, Runner, groq, AxonEmitter, Tool } from '../index.js';
import { z } from 'zod';

const app = express();
app.use(express.json());
// When compiled, this file will be in dist/ui/server.js
// so __dirname will be dist/ui. The public folder is at src/ui/public (we need to copy it or serve from src)
// For simplicity since we run this locally via ts-node or run from project root:
app.use(express.static(path.join(process.cwd(), 'src/ui/public')));

// Create an interesting agent for the Playground
const weatherTool = Tool.define({
    name: "get_weather",
    description: "Gets the current weather for a location",
    inputSchema: z.object({ location: z.string() }),
    execute: async ({ location }: any) => {
        // Mock delay for UI effect
        await new Promise(r => setTimeout(r, 1000));
        return `The weather in ${location} is 72°F and sunny.`;
    }
});

const calculatorTool = Tool.define({
    name: "calculate",
    description: "Evaluates a mathematical expression",
    inputSchema: z.object({ expression: z.string() }),
    execute: async ({ expression }: any) => {
        await new Promise(r => setTimeout(r, 800));
        return `Result: ${eval(expression)}`;
    }
});

const playgroundAgent = Agent.builder()
    .name("PlaygroundAgent")
    .instructions("You are a helpful assistant with tools to check weather and calculate math.")
    .tools([weatherTool, calculatorTool])
    .model(groq("llama-3.1-8b-instant"))
    .build();

// Store active SSE connections
const clients = new Map<string, express.Response>();

app.get('/api/stream', (req, res) => {
    const clientId = Date.now().toString();
    
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    
    clients.set(clientId, res);
    
    // Tell client their ID
    res.write(`data: ${JSON.stringify({ type: 'connected', clientId })}\n\n`);
    
    req.on('close', () => {
        clients.delete(clientId);
    });
});

app.post('/api/chat', async (req, res) => {
    const { clientId, query } = req.body;
    
    if (!clientId || !clients.has(clientId)) {
        return res.status(400).json({ error: "Invalid client ID" });
    }
    
    const clientRes = clients.get(clientId)!;
    
    // Create an emitter for this run
    const emitter = new AxonEmitter();
    
    // Wire emitter to SSE
    emitter.on('run:start', (q) => clientRes.write(`data: ${JSON.stringify({ type: 'run:start', query: q })}\n\n`));
    emitter.on('step', (step, agentName) => clientRes.write(`data: ${JSON.stringify({ type: 'step', step, agentName })}\n\n`));
    emitter.on('tool:request', (name, input) => clientRes.write(`data: ${JSON.stringify({ type: 'tool:request', name, input })}\n\n`));
    emitter.on('tool:result', (name, result, success) => clientRes.write(`data: ${JSON.stringify({ type: 'tool:result', name, result, success })}\n\n`));
    emitter.on('handoff', (from, to) => clientRes.write(`data: ${JSON.stringify({ type: 'handoff', from, to })}\n\n`));
    emitter.on('guardrail:blocked', (reason) => clientRes.write(`data: ${JSON.stringify({ type: 'guardrail:blocked', reason })}\n\n`));
    emitter.on('run:end', (result) => {
        const payload = { 
            type: 'run:end', 
            result: { 
                ...result, 
                error: result.error ? { message: result.error.message } : undefined 
            } 
        };
        clientRes.write(`data: ${JSON.stringify(payload)}\n\n`);
    });

    res.json({ success: true, message: "Run started" });

    // Start runner in background
    const runner = new Runner(playgroundAgent, { emitter });
    try {
        await runner.run(query);
    } catch (e) {
        console.error("Run error:", e);
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n🚀 Axon Playground running at http://localhost:${PORT}`);
});
