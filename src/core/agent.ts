import { ModelProvider } from '../providers/index.js';
import { Tool } from './tools.js';
import { InputGuardrail, OutputGuardrail } from './guardrails.js';

export class AgentBuilder {
    public instructionsText: string | undefined;
    public modelProvider: ModelProvider | undefined;
    public agentName: string | undefined;
    public agentTools: Tool[] = [];
    public inGuardrails: InputGuardrail[] = [];
    public outGuardrails: OutputGuardrail[] = [];

    constructor() {}

    public instructions(instructions: string) {
        this.instructionsText = instructions;
        return this;
    }

    public model(provider: ModelProvider) {
        this.modelProvider = provider;
        return this;
    }

    public name(name: string) {
        this.agentName = name;
        return this;
    }

    public tools(tools: Tool[]) {
        this.agentTools = tools;
        return this;
    }

    public inputGuardrails(guardrails: InputGuardrail[]) {
        this.inGuardrails = guardrails;
        return this;
    }

    public outputGuardrails(guardrails: OutputGuardrail[]) {
        this.outGuardrails = guardrails;
        return this;
    }

    public build() {
        if (!this.modelProvider) {
            throw new Error("Model provider is required to build an Agent.");
        }
        return new Agent(this);
    }
}

export class Agent {
    public instructions: string;
    public modelProvider: ModelProvider;
    public name: string;
    public tools: Map<string, Tool>;
    public inputGuardrails: InputGuardrail[];
    public outputGuardrails: OutputGuardrail[];

    constructor(builder: AgentBuilder) { 
        this.instructions = builder.instructionsText ?? '';
        this.modelProvider = builder.modelProvider!;
        this.name = builder.agentName ?? 'Agent';
        
        this.tools = new Map();
        for (const tool of builder.agentTools) {
            this.tools.set(tool.name, tool);
        }
        this.inputGuardrails = builder.inGuardrails;
        this.outputGuardrails = builder.outGuardrails;
    }

    static builder() {
        return new AgentBuilder();
    }
}
