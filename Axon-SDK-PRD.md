# PRD — Axon: An Open-Source TypeScript Agent SDK

> **Status:** Draft v1.0
> **Owner:** _[Ashaaf Khan — swap "Axon" for a name inspired by your own identity if you'd like, see note

 in §1]_
> **Source of truth:** This PRD is a direct evolution of the `agent-sdk-scratch` proof‑of‑concept (`Agent`, `AgentBuilder`, `ITool`, `HARNESS_PROMPT`) already in the repo. Nothing here is invented from scratch — every stage below takes something that already exists in the POC and hardens it into a real SDK.

---

## 1. One-line pitch

**Axon is a lightweight, provider-agnostic TypeScript SDK for building tool-using, multi-agent LLM applications — with a real runtime loop, real guardrails, and a real trace/debug UI — instead of a prompt-stuffed wrapper around one API.**

> Naming note: the assignment asks for a name "inspired by your name or identity." `Axon` (the part of a neuron that passes signals between nodes) is used as a placeholder throughout this PRD because it mirrors the SDK's core idea — messages/signals passing between agents, tools, and the model. Swap in your own personalized name before publishing; every reference below is a simple find-and-replace.

---

## 2. Why this exists (problem statement)

The uploaded POC already proves the hard part is *possible*: a `Agent.builder().setIntructions(...).tool(...).build()` API, a text-based `HARNESS_PROMPT` pipeline (`INITIAL → THINK → ANALYSE → TOOL_REQUEST → OUTPUT`), and an `attachInterceptor` hook for observing messages. But as-is it is a **single-file proof of concept**, not an SDK a stranger could adopt:

| What the POC does today | Why it's a problem |
|---|---|
| `this.openai = new Openai({ apiKey: '' })` hardcoded inside `Agent` | No provider abstraction, no key safety, locked to one vendor |
| `JSON.parse(rawLLMResponse)` on raw model text | One malformed token = crash; no repair, no validation |
| `cliAccessTool` executes **any shell command** with no approval step | Unsafe tool execution, no guardrails, real security risk |
| `MAX_LOOP = 30` hardcoded | No real stopping conditions, no timeout, no cost ceiling |
| No `Session`/persistence — `messageHistory` lives and dies with the process | No multi-turn continuity across restarts |
| `xyzAgent` / `weatherAgent` are built but never handed off to | No real multi-agent delegation, despite multiple agents existing |
| Console-only interceptor | No structured tracing, no UI, no way to debug a run after the fact |

**The gap Axon fills:** developers currently choose between (a) heavyweight frameworks (LangChain/LlamaIndex) that hide the loop behind abstraction soup, or (b) hand-rolling the exact fragile pattern seen in this POC. Axon keeps the POC's simplicity (a builder, a loop, a tool map) while making it production-safe.

---

## 3. Who it's for

- **Indie/startup developers** shipping a tool-using assistant who don't want a 40-dependency framework.
- **Backend teams** who need multi-agent handoff (support bot → billing agent → escalation agent) without building their own router.
- **Teams already burned by unsafe tool execution** (see `cliAccessTool` above) who need guardrails and approval steps by default, not as an afterthought.

**Non-goals:** Axon is not a RAG framework, not a vector-DB wrapper, and not a hosted platform. It is a runtime + SDK, full stop.

---

## 4. Differentiation

| | LangChain.js | OpenAI Agents SDK | **Axon** |
|---|---|---|---|
| Core loop transparency | Hidden in chains/graphs | Good, but OpenAI-first | Fully inspectable, ~same shape as the original POC loop |
| Provider lock-in | Partial | Yes (OpenAI) | No — provider interface from day one |
| Tool safety by default | Manual | Manual | Guardrails + approval hook built into the tool-call path |
| Learning curve | Steep | Medium | Builder pattern devs already recognize from the POC |
| Trace/debug UI | External (LangSmith, paid) | External | Shipped in the SDK, free, local-first |

---

## 5. Roadmap — 6 build stages

Each stage is scoped to ship independently, in order, so the SDK is demoable after every stage.

```mermaid
flowchart LR
    S0[Stage 0\nCore Runtime] --> S1[Stage 1\nTools & Validation]
    S1 --> S2[Stage 2\nGuardrails]
    S2 --> S3[Stage 3\nMemory & Sessions]
    S3 --> S4[Stage 4\nHandoffs & Structured Output]
    S4 --> S5[Stage 5\nStreaming, Tracing, UI & Ship]
```

### Stage 0 — Core Runtime & Provider Abstraction
**Grounded in:** `Agent`, `AgentBuilder`, `this.openai = new Openai(...)`, the raw `for (i < MAX_LOOP)` loop.

- Extract a `ModelProvider` interface (`complete()`, `stream()`) so `Agent` never talks to `openai` directly again — first-class adapters for **OpenAI, Claude, Gemini**, matching item 10 of the assignment.
- Replace the free-text `HARNESS_PROMPT` JSON contract with a validated step schema (zod) so `JSON.parse(rawLLMResponse)` can never crash the loop — parse failures become a retry, not an exception.
- Turn `MAX_LOOP = 30` into configurable **stopping conditions**: max turns, max tokens, wall-clock timeout, and an explicit `AgentRunError` on limit-hit instead of a silent `undefined` return (today `run()` falls through with no return value if the loop exhausts).
- Fix the builder typo (`setIntructions` → `instructions`) and make `Agent.builder()` chainable exactly as in the POC, just typed end-to-end.

**Deliverable:** `new Runner(agent).run(input)` returns a typed `RunResult` every time — success, tool-loop, or graceful failure. No unhandled exceptions.

### Stage 1 — Tools, Validation & Async Execution
**Grounded in:** `ITool`, `weatherTool`, `cliAccessTool`.

- `Tool.define({ name, description, inputSchema, execute })` with a zod schema replacing the current untyped `input: string` — invalid tool input is rejected *before* `executor()` runs, not inside it.
- Typed results (`Result<T, ToolError>`) so a failed tool (like the POC's `execCli` swallowing errors into a string) surfaces as a structured error, not a stringified exception.
- Native async support (the POC already awaits `executor`, we formalize timeouts + cancellation on top).
- Ship the POC's two example tools (`fetchWeatherInfo`, `execCli`) as reference tools in `/examples`, but the CLI tool now **requires a guardrail approval** (see Stage 2) before it's allowed to run — turning the POC's biggest safety gap into the guardrail system's flagship example.

### Stage 2 — Guardrails
**New, directly motivated by `cliAccessTool`'s unrestricted shell access.**

- **Input guardrails:** reject/redirect user input before it reaches the model (e.g. reject empty input, PII in disallowed contexts).
- **Tool guardrails:** a `requiresApproval` flag per tool; when set, the run pauses and emits a `guardrail:approval_required` event instead of executing — exactly the control the POC's `execCli` was missing.
- **Output guardrails:** validate/redact model output before it's returned (e.g. strip secrets, enforce schema — see Stage 4).
- Guardrail failures are a controlled `GuardrailViolation` result, never a thrown exception that kills the process.

### Stage 3 — Memory & Sessions
**Grounded in:** `this.messageHistory: IMessage[]` (currently in-memory only, dies with the process).

- Split three concerns the POC currently conflates in one `Agent` instance:
  - **Agent config** (instructions, tools, model) — static, reusable.
  - **Run state** (current loop's messages, step count) — ephemeral, one call.
  - **Session state** (persisted conversation) — durable, keyed by session id.
- `SessionStore` interface with adapters: `InMemorySession` (POC parity), `FileSession`, `SQLiteSession`, `RedisSession`, plus a `CustomSession` extension point.
- `IMessage` (already defined in the POC) becomes the shared wire format between run state and session storage.

### Stage 4 — Handoffs & Structured Output
**Grounded in:** the POC already instantiates `weatherAgent` and `xyzAgent` side-by-side but never routes between them — this stage makes that routing real.

- `agent.handoffTo(otherAgent, { reason })` — preserves message history and instructions context across the handoff.
- Loop-guard: a `handoffChain` visited-set prevents A → B → A infinite delegation (the POC has no such protection today since it has no handoff at all).
- Every handoff emits a trace event (`handoff:started`, `handoff:completed`) so delegation is visible, not implicit.
- `Agent.builder().outputSchema(zodSchema)` — validates the final `OUTPUT` step's payload against a schema, with one automatic **repair retry** (re-prompt the model with the validation error) before failing typed.

### Stage 5 — Streaming, Tracing, Reliability & the UI layer
**Grounded in:** `attachInterceptor` — today a single console.log callback. This stage turns it into the full observability + UI layer.

- Promote `Interceptor` into a typed `EventEmitter`: `text`, `tool:started`, `tool:completed`, `handoff:started`, `guardrail:triggered`, `run:completed`, `run:failed`.
- `Trace` object per run: run ID, agent name, every model call, every tool call, every handoff, retries, timing, token usage, final output — exportable as JSON.
- Retries with backoff on transient provider errors; explicit timeouts per model call and per tool call; secrets (API keys) never enter the trace log.
- **Ship the Playground** — a local web UI (see §6) that consumes the event stream live. This is the "good UI" layer end-to-end: not just docs, an actual tool developers open to *watch an agent think*.
- Package for npm, generate hosted docs, record the pitch demo, cut the release.

---

## 6. The UI layer (this is the part most SDKs skip)

Two UI surfaces ship, both consuming the Stage-5 event stream — neither is cosmetic, both are debugging tools developers will actually open.

### 6.1 Axon Playground (local web app)

```
┌─────────────────────────────────────────────────────────────────┐
│  Axon Playground                              ● connected (ws)  │
├───────────────────────────────┬───────────────────────────────────┤
│  Chat                         │  Trace timeline                  │
│  ────────────────────────     │  ─────────────────────────────   │
│  > what's the weather in Goa? │  ▸ 00:00.00  run:started         │
│                                │  ▸ 00:00.42  model:call (gpt-4o) │
│  ● WeatherAgent is thinking…   │  ▸ 00:01.10  tool:started        │
│    [THINK] breaking down…     │       fetchWeatherInfo("goa")    │
│                                │  ▸ 00:01.65  tool:completed  ✓   │
│  ● The weather in Goa is      │  ▸ 00:01.80  model:call          │
│    sunny, 30°C.               │  ▸ 00:02.10  run:completed  ✓    │
│                                │                                   │
│  [ type a message...      ➤ ] │  Tokens: 812 in / 140 out         │
└───────────────────────────────┴───────────────────────────────────┘
```

- **Left pane:** the chat, streaming tokens live as they arrive.
- **Right pane:** the trace timeline, built directly from the `Trace` events in Stage 5 — every tool call is clickable and shows input/output/duration.
- **Approval modal:** when a `requiresApproval` tool (e.g. `execCli`) fires, a modal blocks the run and asks the developer to approve/deny — the exact safety gap in the original POC, now made visible instead of silently executed.
- Built with a small Vite + React app, talking to the SDK over a local WebSocket bridge — no external services required to run it.

### 6.2 Documentation site

- Static site (Nextra/Docusaurus-style) with a clean, high-contrast theme — sidebar nav matching the sections in §7 below (Installation → Quick Start → Tools → Handoffs → Guardrails → Memory → Structured Output → Streaming → Tracing → Error Handling → Examples → API Reference).
- Every code sample on the docs site is runnable copy-paste, sourced from `/examples` so docs never drift from working code.

---

## 7. Target developer-facing API (illustrative)

```ts
import { Agent, Tool, Runner, SQLiteSession } from "axon-sdk";
import { openai } from "axon-sdk/providers/openai";
import { z } from "zod";

const weatherTool = Tool.define({
  name: "fetchWeatherInfo",
  description: "Fetches realtime weather data by city name",
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => ({ city, forecast: await getWeather(city) }),
});

const weatherAgent = Agent.builder()
  .name("WeatherAgent")
  .instructions("You are an expert weather agent")
  .model(openai("gpt-4o"))
  .tools([weatherTool])
  .outputSchema(z.object({ summary: z.string(), tempC: z.number() }))
  .build();

const runner = new Runner(weatherAgent, {
  session: new SQLiteSession({ id: "user-123", path: "./sessions.db" }),
});

runner.on("tool:started", (e) => console.log("tool ->", e.name));

const result = await runner.run("what's the weather in Goa?");
// result.output is typed: { summary: string; tempC: number }
```

---

## 8. Assignment rubric → PRD stage mapping

| Rubric item | Marks | Delivered in |
|---|---|---|
| Agent Runtime | 15 | Stage 0 |
| Tools | 10 | Stage 1 |
| Handoffs | 10 | Stage 4 |
| Guardrails | 10 | Stage 2 |
| Memory & Sessions | 10 | Stage 3 |
| Structured Output & Streaming | 10 | Stage 4 + Stage 5 |
| Reliability | 10 | Stage 0 + Stage 5 |
| Tracing | 5 | Stage 5 |
| Developer Experience | 10 | All stages (builder API kept from POC throughout) |
| Documentation & Examples | 10 | Stage 5 (§6.2) |
| Product Thinking | 10 | §2–§4 |
| Demo & Pitch | 10 | Stage 5 (Playground demo video) |

---

## 9. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Free-text step protocol (`INITIAL/THINK/ANALYSE/...`) is brittle across models | Move to native provider tool-calling where available; keep the text protocol as a fallback for providers without it |
| Unsafe example tool (`execCli`) ships in `/examples` | Gate it behind the Stage 2 approval guardrail by default; document the risk explicitly in the tool's own description |
| Scope creep across 6 stages | Each stage ends with a runnable demo; no stage starts before the previous one's demo works |

## 10. Submission checklist

- [ ] Public GitHub repo (this PRD lives at `/docs/PRD.md`)
- [ ] Hosted documentation site (§6.2)
- [ ] npm package published
- [ ] Playground demo link (§6.1)
- [ ] Pitch/demo video posted publicly, face on camera, walking through Stages 0→5
