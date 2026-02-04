const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const pty = require('node-pty');
const os = require('os');
const path = require('path');
const fs = require('fs');
const MemoryManager = require('./memory-manager');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Serve static files
app.use(express.static('public'));
app.use(express.json());

const shell = os.platform() === 'win32' ? 'powershell.exe' : '/bin/bash';

// Store active terminal sessions and memory managers
const terminals = new Map();
const memoryManagers = new Map();

// ===== THE HIVE CONFIGURATION =====
// 3 Project Batches, each with Master + Coder = 6 terminals total
const PROJECT_BATCHES = [
    {
        id: 'project1',
        name: 'Project 1',
        workspace: path.join(process.cwd(), 'projects', 'project-1'),
        agents: [
            {
                id: 'project1-master',
                role: 'master',
                systemPrompt: 'You are the MASTER agent for Project 1. You plan, architect, review, and direct the CODER agent. You can send instructions to the Coder via the shared message bus.'
            },
            {
                id: 'project1-coder',
                role: 'coder',
                systemPrompt: 'You are the CODER agent for Project 1. You implement code based on instructions from the MASTER agent. Focus on writing, testing, and debugging code.'
            }
        ]
    },
    {
        id: 'project2',
        name: 'Project 2',
        workspace: path.join(process.cwd(), 'projects', 'project-2'),
        agents: [
            {
                id: 'project2-master',
                role: 'master',
                systemPrompt: 'You are the MASTER agent for Project 2. You plan, architect, review, and direct the CODER agent. You can send instructions to the Coder via the shared message bus.'
            },
            {
                id: 'project2-coder',
                role: 'coder',
                systemPrompt: 'You are the CODER agent for Project 2. You implement code based on instructions from the MASTER agent. Focus on writing, testing, and debugging code.'
            }
        ]
    },
    {
        id: 'project3',
        name: 'Project 3',
        workspace: path.join(process.cwd(), 'projects', 'project-3'),
        agents: [
            {
                id: 'project3-master',
                role: 'master',
                systemPrompt: 'You are the MASTER agent for Project 3. You plan, architect, review, and direct the CODER agent. You can send instructions to the Coder via the shared message bus.'
            },
            {
                id: 'project3-coder',
                role: 'coder',
                systemPrompt: 'You are the CODER agent for Project 3. You implement code based on instructions from the MASTER agent. Focus on writing, testing, and debugging code.'
            }
        ]
    }
];

// Initialize directories and memory managers for all agents
PROJECT_BATCHES.forEach(project => {
    // Create project workspace
    if (!fs.existsSync(project.workspace)) {
        fs.mkdirSync(project.workspace, { recursive: true });
    }

    // Create CLAUDE.md for the project
    const claudeMdPath = path.join(project.workspace, 'CLAUDE.md');
    if (!fs.existsSync(claudeMdPath)) {
        const claudeMd = `# ${project.name}

## Project Description
[Add your project description here]

## Agent Roles

### Master Agent (${project.agents[0].id})
${project.agents[0].systemPrompt}

### Coder Agent (${project.agents[1].id})
${project.agents[1].systemPrompt}

## Current Task/Objective
[Add current task here]

## Shared Conventions
- Both agents share this workspace directory
- Master reviews code and provides architecture guidance
- Coder implements and tests code
- Use the message bus for inter-agent communication

## Files in this project
[This section will be updated automatically]
`;
        fs.writeFileSync(claudeMdPath, claudeMd);
    }

    // Initialize memory managers for each agent
    project.agents.forEach(agent => {
        memoryManagers.set(agent.id, new MemoryManager(agent.id));
    });
});

// Initialize MOLTBOT memory (even though it's not a terminal, we track its messages)
memoryManagers.set('moltbot', new MemoryManager('moltbot'));

// ===== MEMORY API ENDPOINTS (unchanged from original) =====

app.get('/api/memory/:agent', (req, res) => {
    const agentName = req.params.agent;
    const memory = memoryManagers.get(agentName);

    if (!memory) {
        return res.status(404).json({ error: 'Agent not found' });
    }

    res.json({
        agent: agentName,
        context: memory.getContext(),
        summary: memory.getMemorySummary(),
        recentPrompts: memory.getLastPrompts(10)
    });
});

app.get('/api/memory/:agent/history', (req, res) => {
    const agentName = req.params.agent;
    const memory = memoryManagers.get(agentName);

    if (!memory) {
        return res.status(404).json({ error: 'Agent not found' });
    }

    const limit = req.query.limit ? parseInt(req.query.limit) : null;
    res.json({
        agent: agentName,
        history: memory.getPromptHistory(limit)
    });
});

app.post('/api/memory/:agent/prompt', (req, res) => {
    const agentName = req.params.agent;
    const memory = memoryManagers.get(agentName);

    if (!memory) {
        return res.status(404).json({ error: 'Agent not found' });
    }

    const { prompt, response, metadata } = req.body;

    if (!prompt) {
        return res.status(400).json({ error: 'Prompt is required' });
    }

    const success = memory.savePrompt(prompt, response || '', metadata || {});
    memory.updateMemorySummary();

    res.json({
        success,
        message: success ? 'Prompt saved successfully' : 'Failed to save prompt'
    });
});

app.get('/api/memory/:agent/search', (req, res) => {
    const agentName = req.params.agent;
    const memory = memoryManagers.get(agentName);
    const keyword = req.query.q;

    if (!memory) {
        return res.status(404).json({ error: 'Agent not found' });
    }

    if (!keyword) {
        return res.status(400).json({ error: 'Search query (q) is required' });
    }

    res.json({
        agent: agentName,
        keyword,
        results: memory.searchPrompts(keyword)
    });
});

app.get('/api/memory/:agent/export', (req, res) => {
    const agentName = req.params.agent;
    const memory = memoryManagers.get(agentName);

    if (!memory) {
        return res.status(404).json({ error: 'Agent not found' });
    }

    res.json(memory.exportMemory());
});

app.delete('/api/memory/:agent', (req, res) => {
    const agentName = req.params.agent;
    const memory = memoryManagers.get(agentName);

    if (!memory) {
        return res.status(404).json({ error: 'Agent not found' });
    }

    const success = memory.clearMemory();
    res.json({
        success,
        message: success ? 'Memory cleared successfully' : 'Failed to clear memory'
    });
});

app.get('/api/memory', (req, res) => {
    const overview = {};

    memoryManagers.forEach((memory, agentName) => {
        overview[agentName] = {
            context: memory.getContext(),
            recentPrompts: memory.getLastPrompts(3)
        };
    });

    res.json(overview);
});

// ===== QUICK IDEAS API =====

app.post('/api/ideas', (req, res) => {
    try {
        const { content, tags, projectId, targetAgent } = req.body;

        if (!content) {
            return res.status(400).json({ error: 'Content is required' });
        }

        const ideasDir = path.join(process.cwd(), 'ideas');
        if (!fs.existsSync(ideasDir)) {
            fs.mkdirSync(ideasDir, { recursive: true });
        }

        const idea = {
            id: Date.now().toString(),
            content,
            tags: tags || [],
            projectId: projectId || null,
            targetAgent: targetAgent || null,
            timestamp: new Date().toISOString(),
            status: 'pending' // pending, sent, completed
        };

        const filepath = path.join(ideasDir, `idea-${idea.id}.json`);
        fs.writeFileSync(filepath, JSON.stringify(idea, null, 2));

        console.log(`💡 Saved idea: ${content.substring(0, 50)}...`);

        res.json({
            success: true,
            idea
        });
    } catch (error) {
        console.error('Error saving idea:', error);
        res.status(500).json({ error: 'Failed to save idea' });
    }
});

app.get('/api/ideas', (req, res) => {
    try {
        const ideasDir = path.join(process.cwd(), 'ideas');

        if (!fs.existsSync(ideasDir)) {
            return res.json({ ideas: [] });
        }

        const ideas = fs.readdirSync(ideasDir)
            .filter(f => f.startsWith('idea-') && f.endsWith('.json'))
            .map(f => {
                const filepath = path.join(ideasDir, f);
                const content = fs.readFileSync(filepath, 'utf8');
                return JSON.parse(content);
            })
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

        res.json({ ideas });
    } catch (error) {
        console.error('Error reading ideas:', error);
        res.status(500).json({ error: 'Failed to read ideas' });
    }
});

app.patch('/api/ideas/:id', (req, res) => {
    try {
        const ideaId = req.params.id;
        const updates = req.body;

        const ideasDir = path.join(process.cwd(), 'ideas');
        const filepath = path.join(ideasDir, `idea-${ideaId}.json`);

        if (!fs.existsSync(filepath)) {
            return res.status(404).json({ error: 'Idea not found' });
        }

        const idea = JSON.parse(fs.readFileSync(filepath, 'utf8'));
        const updatedIdea = { ...idea, ...updates };

        fs.writeFileSync(filepath, JSON.stringify(updatedIdea, null, 2));

        res.json({
            success: true,
            idea: updatedIdea
        });
    } catch (error) {
        console.error('Error updating idea:', error);
        res.status(500).json({ error: 'Failed to update idea' });
    }
});

app.delete('/api/ideas/:id', (req, res) => {
    try {
        const ideaId = req.params.id;
        const ideasDir = path.join(process.cwd(), 'ideas');
        const filepath = path.join(ideasDir, `idea-${ideaId}.json`);

        if (!fs.existsSync(filepath)) {
            return res.status(404).json({ error: 'Idea not found' });
        }

        fs.unlinkSync(filepath);

        res.json({
            success: true,
            message: 'Idea deleted'
        });
    } catch (error) {
        console.error('Error deleting idea:', error);
        res.status(500).json({ error: 'Failed to delete idea' });
    }
});

// ===== INTER-AGENT MESSAGE BUS API =====

app.post('/api/messages', (req, res) => {
    try {
        const { from, to, content, type, metadata } = req.body;

        if (!from || !to || !content) {
            return res.status(400).json({ error: 'from, to, and content are required' });
        }

        const messagesDir = path.join(process.cwd(), 'agent-messages');
        if (!fs.existsSync(messagesDir)) {
            fs.mkdirSync(messagesDir, { recursive: true });
        }

        const message = {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            from,
            to,
            content,
            type: type || 'direct', // direct, broadcast, prompt, response
            metadata: metadata || {},
            timestamp: new Date().toISOString()
        };

        const filepath = path.join(messagesDir, `${message.id}.json`);
        fs.writeFileSync(filepath, JSON.stringify(message, null, 2));

        console.log(`📨 Message: ${from} → ${to}: ${content.substring(0, 50)}...`);

        // If this is a prompt to a terminal agent, inject it
        if (type === 'prompt' && terminals.has(to)) {
            const terminal = terminals.get(to);
            const prefixedPrompt = `[FROM ${from.toUpperCase()}]: ${content}`;
            terminal.ptyProcess.write(`echo "${prefixedPrompt}"\r`);
            terminal.ptyProcess.write(`${content}\r`);
        }

        res.json({
            success: true,
            message
        });
    } catch (error) {
        console.error('Error sending message:', error);
        res.status(500).json({ error: 'Failed to send message' });
    }
});

app.get('/api/messages', (req, res) => {
    try {
        const { from, to, limit } = req.query;
        const messagesDir = path.join(process.cwd(), 'agent-messages');

        if (!fs.existsSync(messagesDir)) {
            return res.json({ messages: [] });
        }

        let messages = fs.readdirSync(messagesDir)
            .filter(f => f.endsWith('.json'))
            .map(f => {
                const filepath = path.join(messagesDir, f);
                const content = fs.readFileSync(filepath, 'utf8');
                return JSON.parse(content);
            })
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

        // Filter by from/to if provided
        if (from) {
            messages = messages.filter(m => m.from === from);
        }
        if (to) {
            messages = messages.filter(m => m.to === to || m.to === 'broadcast');
        }

        // Limit results
        if (limit) {
            messages = messages.slice(0, parseInt(limit));
        }

        res.json({ messages });
    } catch (error) {
        console.error('Error reading messages:', error);
        res.status(500).json({ error: 'Failed to read messages' });
    }
});

// ===== PROJECT BATCHES API =====

app.get('/api/projects', (req, res) => {
    res.json({
        projects: PROJECT_BATCHES.map(p => ({
            id: p.id,
            name: p.name,
            workspace: p.workspace,
            agents: p.agents.map(a => ({
                id: a.id,
                role: a.role
            }))
        }))
    });
});

app.get('/api/projects/:projectId/files', (req, res) => {
    try {
        const projectId = req.params.projectId;
        const project = PROJECT_BATCHES.find(p => p.id === projectId);

        if (!project) {
            return res.status(404).json({ error: 'Project not found' });
        }

        const workspace = project.workspace;

        if (!fs.existsSync(workspace)) {
            return res.json({ files: [] });
        }

        // Recursively read directory structure
        function readDir(dir, baseDir = dir) {
            let files = [];
            const items = fs.readdirSync(dir, { withFileTypes: true });

            for (const item of items) {
                const fullPath = path.join(dir, item.name);
                const relativePath = path.relative(baseDir, fullPath);

                if (item.isDirectory()) {
                    files.push({
                        name: item.name,
                        path: relativePath,
                        type: 'directory'
                    });
                    files = files.concat(readDir(fullPath, baseDir));
                } else {
                    const stats = fs.statSync(fullPath);
                    files.push({
                        name: item.name,
                        path: relativePath,
                        type: 'file',
                        size: stats.size,
                        modified: stats.mtime
                    });
                }
            }

            return files;
        }

        const files = readDir(workspace);

        res.json({ files });
    } catch (error) {
        console.error('Error reading project files:', error);
        res.status(500).json({ error: 'Failed to read project files' });
    }
});

// ===== TERMINAL OUTPUT CAPTURE API =====

app.get('/api/terminals/:agentId/output', (req, res) => {
    const agentId = req.params.agentId;
    const lines = parseInt(req.query.lines) || 200;

    const terminal = terminals.get(agentId);

    if (!terminal) {
        return res.status(404).json({ error: 'Terminal not found' });
    }

    // Return last N lines of output buffer
    const outputLines = terminal.outputBuffer.split('\n').slice(-lines);

    res.json({
        agentId,
        output: outputLines.join('\n'),
        lines: outputLines.length
    });
});

// ===== OPENCLAW / MOLTBOT PROXY API =====

// OpenClaw Gateway connection (if configured)
let openclawClient = null;
const OPENCLAW_GATEWAY_URL = process.env.OPENCLAW_GATEWAY_URL || 'ws://127.0.0.1:18789';

// Try to connect to OpenClaw gateway
function connectToOpenClawGateway() {
    if (openclawClient && openclawClient.readyState === WebSocket.OPEN) {
        return; // Already connected
    }

    try {
        console.log(`🦞 Attempting to connect to OpenClaw gateway at ${OPENCLAW_GATEWAY_URL}...`);
        openclawClient = new WebSocket(OPENCLAW_GATEWAY_URL);

        openclawClient.on('open', () => {
            console.log('✅ Connected to OpenClaw gateway');
        });

        openclawClient.on('message', (data) => {
            try {
                const message = JSON.parse(data.toString());
                console.log('🦞 OpenClaw message:', message);

                // Broadcast OpenClaw messages to MOLTBOT panel via SSE or store for polling
                // For now, just log
            } catch (error) {
                console.error('Error parsing OpenClaw message:', error);
            }
        });

        openclawClient.on('close', () => {
            console.log('⚠️ Disconnected from OpenClaw gateway');
            openclawClient = null;
            // Retry connection after 10 seconds
            setTimeout(connectToOpenClawGateway, 10000);
        });

        openclawClient.on('error', (error) => {
            console.error('❌ OpenClaw gateway connection error:', error.message);
            openclawClient = null;
        });
    } catch (error) {
        console.error('❌ Failed to connect to OpenClaw gateway:', error.message);
    }
}

// Attempt OpenClaw connection on startup (non-blocking)
setTimeout(connectToOpenClawGateway, 2000);

app.post('/api/moltbot/message', (req, res) => {
    try {
        const { content, targetAgents } = req.body;

        if (!content) {
            return res.status(400).json({ error: 'Content is required' });
        }

        // Save MOLTBOT message to memory
        const memory = memoryManagers.get('moltbot');
        memory.savePrompt(content, '', { targetAgents: targetAgents || [] });

        console.log(`🦞 MOLTBOT: ${content.substring(0, 50)}...`);

        // If OpenClaw is connected, send message there
        if (openclawClient && openclawClient.readyState === WebSocket.OPEN) {
            try {
                openclawClient.send(JSON.stringify({
                    type: 'message',
                    content,
                    timestamp: new Date().toISOString()
                }));
                console.log('📤 Sent to OpenClaw gateway');
            } catch (error) {
                console.error('Error sending to OpenClaw:', error);
            }
        }

        // If targetAgents specified, send prompts to those agents
        if (targetAgents && Array.isArray(targetAgents)) {
            targetAgents.forEach(agentId => {
                if (terminals.has(agentId)) {
                    const terminal = terminals.get(agentId);
                    terminal.ptyProcess.write(`echo "[FROM MOLTBOT]: ${content}"\r`);
                }
            });
        }

        res.json({
            success: true,
            message: 'MOLTBOT message processed',
            openclawConnected: openclawClient && openclawClient.readyState === WebSocket.OPEN
        });
    } catch (error) {
        console.error('Error processing MOLTBOT message:', error);
        res.status(500).json({ error: 'Failed to process MOLTBOT message' });
    }
});

// Get OpenClaw connection status
app.get('/api/moltbot/status', (req, res) => {
    res.json({
        connected: openclawClient && openclawClient.readyState === WebSocket.OPEN,
        gatewayUrl: OPENCLAW_GATEWAY_URL
    });
});

// ===== WEBSOCKET TERMINAL HANDLER =====

wss.on('connection', (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const agentId = url.searchParams.get('agent');

    if (!agentId) {
        console.error('⚠️ WebSocket connection without agent ID');
        ws.close();
        return;
    }

    console.log(`🔌 New terminal connection: ${agentId}`);

    // Find which project this agent belongs to
    let agentConfig = null;
    let projectWorkspace = null;

    for (const project of PROJECT_BATCHES) {
        const agent = project.agents.find(a => a.id === agentId);
        if (agent) {
            agentConfig = agent;
            projectWorkspace = project.workspace;
            break;
        }
    }

    if (!agentConfig) {
        console.error(`⚠️ Unknown agent ID: ${agentId}`);
        ws.close();
        return;
    }

    // Set up the config directory for this agent
    const configDir = path.join(os.homedir(), `.claude-${agentId}`);

    // Create environment with separate Claude config + project workspace
    const env = Object.assign({}, process.env);
    env.CLAUDE_CONFIG_DIR = configDir;
    env.AGENT_ID = agentId;
    env.AGENT_ROLE = agentConfig.role;
    env.PROJECT_WORKSPACE = projectWorkspace;
    env.SYSTEM_PROMPT = agentConfig.systemPrompt;

    // Spawn a real shell in the project workspace
    const ptyProcess = pty.spawn(shell, [], {
        name: 'xterm-color',
        cols: 120,
        rows: 30,
        cwd: projectWorkspace,
        env: env
    });

    // Store the terminal session
    const memory = memoryManagers.get(agentId);
    terminals.set(agentId, {
        ptyProcess,
        ws,
        memory,
        inputBuffer: '',
        outputBuffer: ''
    });

    console.log(`✅ Started ${agentConfig.role} terminal for ${agentId}`);
    console.log(`   Workspace: ${projectWorkspace}`);
    console.log(`   Config: ${configDir}`);

    // Send data from terminal to WebSocket client
    ptyProcess.onData((data) => {
        try {
            // Capture output for context sharing
            const terminal = terminals.get(agentId);
            if (terminal) {
                terminal.outputBuffer += data;
                // Keep only last 50KB of output
                if (terminal.outputBuffer.length > 50000) {
                    terminal.outputBuffer = terminal.outputBuffer.slice(-50000);
                }
            }

            ws.send(JSON.stringify({ type: 'output', data }));
        } catch (error) {
            console.error('Error sending data to client:', error);
        }
    });

    // Handle incoming messages from WebSocket client
    ws.on('message', (message) => {
        try {
            const msg = JSON.parse(message);

            if (msg.type === 'input') {
                ptyProcess.write(msg.data);

                // Track input in buffer
                const terminal = terminals.get(agentId);
                if (terminal) {
                    terminal.inputBuffer += msg.data;

                    // If user pressed Enter, save the command to memory
                    if (msg.data.includes('\r') || msg.data.includes('\n')) {
                        const command = terminal.inputBuffer.trim();
                        if (command && command.length > 0) {
                            const metadata = {
                                cwd: projectWorkspace,
                                timestamp: new Date().toISOString(),
                                type: 'command',
                                agentRole: agentConfig.role
                            };
                            memory.savePrompt(command, '', metadata);
                            console.log(`📝 [${agentId}] ${command.substring(0, 50)}...`);
                        }
                        terminal.inputBuffer = '';
                    }
                }
            } else if (msg.type === 'resize') {
                ptyProcess.resize(msg.cols, msg.rows);
            }
        } catch (error) {
            console.error('Error handling message:', error);
        }
    });

    // Handle WebSocket close
    ws.on('close', () => {
        console.log(`🔌 Terminal disconnected: ${agentId}`);
        ptyProcess.kill();
        terminals.delete(agentId);
    });

    // Handle terminal exit
    ptyProcess.onExit(({ exitCode, signal }) => {
        console.log(`Terminal exited for ${agentId}: exitCode=${exitCode}, signal=${signal}`);
        try {
            ws.close();
        } catch (error) {
            // WebSocket already closed
        }
        terminals.delete(agentId);
    });
});

const PORT = process.env.PORT || 3002;

server.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════════════════════╗
║                    🐝 THE HIVE IS ONLINE 🐝                   ║
╚═══════════════════════════════════════════════════════════════╝

🌐 Dashboard:    http://localhost:${PORT}
🔌 WebSocket:    ws://localhost:${PORT}

📦 Project Batches:
${PROJECT_BATCHES.map((p, i) => `   ${i + 1}. ${p.name}
      - ${p.agents[0].id} (Master)
      - ${p.agents[1].id} (Coder)
      Workspace: ${p.workspace}`).join('\n\n')}

🦞 MOLTBOT:      Ready for OpenClaw integration
💡 Quick Ideas:  /api/ideas

🎯 Each project batch has 2 terminals (Master + Coder)
📁 Both agents in a batch share the same workspace
💬 Inter-agent communication via message bus
🧠 All agents have persistent memory

🚀 Ready to coordinate! Open the dashboard to start.
`);
});
