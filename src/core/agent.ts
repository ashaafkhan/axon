import { ModelProvider } from '../providers/index.js';

export class AgentBuilder {
    public instructionsText: string | undefined;
    public modelProvider: ModelProvider | undefined;
    public agentName: string | undefined;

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

    constructor(builder: AgentBuilder) { 
        this.instructions = builder.instructionsText ?? '';
        this.modelProvider = builder.modelProvider!;
        this.name = builder.agentName ?? 'Agent';
    }

    static builder() {
        return new AgentBuilder();
    }
}
