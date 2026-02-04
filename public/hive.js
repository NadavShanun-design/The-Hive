// THE HIVE - Multi-Agent Terminal Orchestration System
// WebSocket + xterm.js client for 6 terminals + MOLTBOT

const WS_URL = window.location.protocol === 'https:'
    ? `wss://${window.location.host}`
    : `ws://${window.location.host}`;

const terminals = new Map();
const fitAddons = new Map();
const sockets = new Map();

// All 6 agent IDs
const AGENTS = [
    'project1-master',
    'project1-coder',
    'project2-master',
    'project2-coder',
    'project3-master',
    'project3-coder'
];

// Initialize all terminals
function initializeTerminals() {
    AGENTS.forEach(agentId => {
        const container = document.getElementById(`terminal-${agentId}`);
        if (!container) {
            console.error(`Container not found for ${agentId}`);
            return;
        }

        // Create xterm.js instance
        const term = new Terminal({
            cursorBlink: true,
            fontSize: 13,
            fontFamily: 'JetBrains Mono, monospace',
            theme: {
                background: '#050505',
                foreground: '#e0e0e0',
                cursor: '#00ff41',
                black: '#0a0a0a',
                red: '#ff006e',
                green: '#00ff41',
                yellow: '#ffbe0b',
                blue: '#00d4ff',
                magenta: '#ff006e',
                cyan: '#00d4ff',
                white: '#e0e0e0',
                brightBlack: '#666666',
                brightRed: '#ff006e',
                brightGreen: '#00ff41',
                brightYellow: '#ffbe0b',
                brightBlue: '#00d4ff',
                brightMagenta: '#ff006e',
                brightCyan: '#00d4ff',
                brightWhite: '#ffffff'
            },
            allowTransparency: true,
            scrollback: 10000
        });

        const fitAddon = new FitAddon.FitAddon();
        term.loadAddon(fitAddon);
        term.open(container);
        fitAddon.fit();

        terminals.set(agentId, term);
        fitAddons.set(agentId, fitAddon);

        // Connect to WebSocket
        connectTerminal(agentId, term, fitAddon);
    });

    // Handle window resize
    window.addEventListener('resize', () => {
        fitAddons.forEach(fitAddon => fitAddon.fit());
    });

    updateTerminalCount();
}

// Connect a terminal to its WebSocket
function connectTerminal(agentId, term, fitAddon) {
    const ws = new WebSocket(`${WS_URL}?agent=${agentId}`);

    ws.addEventListener('open', () => {
        console.log(`✅ Connected: ${agentId}`);
        updateStatus(agentId, 'Connected');
        updateTerminalCount();

        // Send initial resize
        const { cols, rows } = term;
        ws.send(JSON.stringify({
            type: 'resize',
            cols,
            rows
        }));
    });

    ws.addEventListener('message', (event) => {
        try {
            const msg = JSON.parse(event.data);

            if (msg.type === 'output') {
                term.write(msg.data);
            }
        } catch (error) {
            console.error(`Error handling message for ${agentId}:`, error);
        }
    });

    ws.addEventListener('close', () => {
        console.log(`❌ Disconnected: ${agentId}`);
        updateStatus(agentId, 'Disconnected');
        updateTerminalCount();

        // Attempt reconnection after 3 seconds
        setTimeout(() => {
            console.log(`🔄 Reconnecting: ${agentId}`);
            connectTerminal(agentId, term, fitAddon);
        }, 3000);
    });

    ws.addEventListener('error', (error) => {
        console.error(`WebSocket error for ${agentId}:`, error);
        updateStatus(agentId, 'Error');
    });

    // Handle user input
    term.onData((data) => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'input',
                data
            }));
        }
    });

    // Handle terminal resize
    term.onResize(({ cols, rows }) => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'resize',
                cols,
                rows
            }));
        }
    });

    sockets.set(agentId, ws);
}

// Update terminal status indicator
function updateStatus(agentId, status) {
    const statusEl = document.getElementById(`status-${agentId}`);
    if (statusEl) {
        statusEl.textContent = status;
    }
}

// Update terminal count in header
function updateTerminalCount() {
    const connectedCount = Array.from(sockets.values())
        .filter(ws => ws.readyState === WebSocket.OPEN)
        .length;

    const countEl = document.getElementById('terminal-count');
    if (countEl) {
        countEl.textContent = `${connectedCount}/6 terminals`;
    }
}

// ===== QUICK IDEAS =====

async function saveQuickIdea() {
    const input = document.getElementById('quick-idea-input');
    const target = document.getElementById('idea-target');
    const content = input.value.trim();

    if (!content) {
        alert('Please enter an idea');
        return;
    }

    const targetAgent = target.value;

    try {
        const response = await fetch('/api/ideas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                content,
                targetAgent: targetAgent || null,
                timestamp: new Date().toISOString()
            })
        });

        const result = await response.json();

        if (result.success) {
            console.log('💡 Idea saved:', result.idea);

            // If target agent specified, send the prompt
            if (targetAgent) {
                if (targetAgent === 'moltbot') {
                    sendMoltbotMessage(content);
                } else {
                    sendPromptToAgent(targetAgent, content);
                }
            }

            // Clear input
            input.value = '';
            target.value = '';

            // Flash success
            input.style.borderColor = '#00ff41';
            setTimeout(() => {
                input.style.borderColor = '';
            }, 500);
        }
    } catch (error) {
        console.error('Error saving idea:', error);
        alert('Failed to save idea');
    }
}

// Send prompt to specific agent
async function sendPromptToAgent(agentId, prompt) {
    try {
        const response = await fetch('/api/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: 'user',
                to: agentId,
                content: prompt,
                type: 'prompt'
            })
        });

        const result = await response.json();

        if (result.success) {
            console.log(`📨 Sent to ${agentId}: ${prompt}`);
        }
    } catch (error) {
        console.error('Error sending prompt:', error);
    }
}

// ===== MOLTBOT =====

async function sendMoltbotMessage(messageContent) {
    const input = document.getElementById('moltbot-input');
    const content = messageContent || input.value.trim();

    if (!content) {
        alert('Please enter a message');
        return;
    }

    try {
        // Add user message to chat
        addMoltbotMessage('USER', content, true);

        // Send to API
        const response = await fetch('/api/moltbot/message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                content,
                timestamp: new Date().toISOString()
            })
        });

        const result = await response.json();

        if (result.success) {
            console.log('🦞 MOLTBOT message processed');

            // Add MOLTBOT response
            addMoltbotMessage('MOLTBOT', 'Message processed. Orchestrating agents...', false);
        }

        // Clear input if not called programmatically
        if (!messageContent) {
            input.value = '';
        }
    } catch (error) {
        console.error('Error sending MOLTBOT message:', error);
        addMoltbotMessage('ERROR', 'Failed to send message', false);
    }
}

function addMoltbotMessage(from, content, isUser) {
    const messagesContainer = document.getElementById('moltbot-messages');

    const messageEl = document.createElement('div');
    messageEl.className = isUser ? 'moltbot-message moltbot-message-user' : 'moltbot-message';

    const headerEl = document.createElement('div');
    headerEl.className = 'moltbot-message-header';
    headerEl.textContent = `${from} • ${new Date().toLocaleTimeString()}`;

    const contentEl = document.createElement('div');
    contentEl.textContent = content;

    messageEl.appendChild(headerEl);
    messageEl.appendChild(contentEl);
    messagesContainer.appendChild(messageEl);

    // Auto-scroll to bottom
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// ===== KEYBOARD SHORTCUTS =====

document.addEventListener('keydown', (e) => {
    // Quick Ideas: Ctrl+I or Cmd+I
    if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
        e.preventDefault();
        document.getElementById('quick-idea-input').focus();
    }

    // MOLTBOT: Ctrl+M or Cmd+M
    if ((e.ctrlKey || e.metaKey) && e.key === 'm') {
        e.preventDefault();
        document.getElementById('moltbot-input').focus();
    }

    // Submit on Ctrl+Enter / Cmd+Enter
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (document.activeElement.id === 'quick-idea-input') {
            saveQuickIdea();
        } else if (document.activeElement.id === 'moltbot-input') {
            sendMoltbotMessage();
        }
    }
});

// ===== INITIALIZATION =====

document.addEventListener('DOMContentLoaded', () => {
    console.log('🐝 THE HIVE is initializing...');
    initializeTerminals();
    console.log('✅ All 6 terminals initialized');

    // Simulate MOLTBOT connection check
    setTimeout(() => {
        document.getElementById('moltbot-status').textContent = 'MOLTBOT online';
    }, 1000);
});

// ===== PERIODIC UPDATES =====

// Update terminal count every 5 seconds
setInterval(updateTerminalCount, 5000);

// Log active connections
setInterval(() => {
    const connections = Array.from(sockets.entries())
        .filter(([_, ws]) => ws.readyState === WebSocket.OPEN)
        .map(([id, _]) => id);

    console.log(`🔌 Active connections (${connections.length}/6):`, connections);
}, 30000);
