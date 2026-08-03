const form = document.getElementById('chat-form');
const input = document.getElementById('query-input');
const chatHistory = document.getElementById('chat-history');
const pipelineView = document.getElementById('pipeline-view');

let currentEventSource = null;

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = input.value.trim();
    if (!query) return;

    input.value = '';
    appendChat('USER', query);
    pipelineView.innerHTML = ''; // clear pipeline

    if (currentEventSource) {
        currentEventSource.close();
    }

    // Connect SSE
    currentEventSource = new EventSource('/api/stream');
    
    currentEventSource.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        
        if (data.type === 'connected') {
            const clientId = data.clientId;
            // Kick off the run
            await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ clientId, query })
            });
        }
        
        else if (data.type === 'step') {
            appendPipelineStep(`[${data.agentName}] ${data.step.step}`, data.step.text);
        }
        
        else if (data.type === 'tool:request') {
            appendPipelineStep(`[TOOL REQUEST] ${data.name}`, JSON.stringify(data.input));
        }

        else if (data.type === 'tool:result') {
            const color = data.success ? '#0f0' : '#f00';
            appendPipelineStep(`[TOOL RESULT] ${data.name}`, `<span style="color:${color}">${JSON.stringify(data.result)}</span>`);
        }

        else if (data.type === 'handoff') {
            appendPipelineStep(`[HANDOFF]`, `Transferring from ${data.from} to ${data.to}...`);
        }

        else if (data.type === 'guardrail:blocked') {
            appendPipelineStep(`[GUARDRAIL BLOCKED]`, `<span style="color:#f00">${data.reason}</span>`);
        }
        
        else if (data.type === 'run:end') {
            if (data.result.success) {
                appendChat('AGENT', data.result.output);
            } else {
                appendChat('SYSTEM_ERROR', data.result.error.message || 'Unknown error');
            }
            currentEventSource.close();
            currentEventSource = null;
            appendPipelineStep(`[END]`, `Run finished. Status: ${data.result.success ? 'SUCCESS' : 'FAILED'}`);
        }
    };

    currentEventSource.onerror = () => {
        currentEventSource.close();
        currentEventSource = null;
    };
});

function appendChat(role, text) {
    const div = document.createElement('div');
    div.className = `chat-msg ${role === 'USER' ? 'msg-user' : 'msg-agent'}`;
    div.innerHTML = `<strong>${role}:</strong><br/>${text.replace(/\n/g, '<br/>')}`;
    chatHistory.appendChild(div);
    chatHistory.scrollTop = chatHistory.scrollHeight;
}

function appendPipelineStep(label, content) {
    const div = document.createElement('div');
    div.className = 'pipeline-step';
    div.innerHTML = `
        <div class="step-label">${label}</div>
        <div class="step-content">${content || ''}</div>
    `;
    pipelineView.appendChild(div);
    pipelineView.scrollTop = pipelineView.scrollHeight;
}
