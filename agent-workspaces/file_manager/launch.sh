#!/bin/bash
# Launcher for FILE_MANAGER Agent
# This will start Claude Code CLI for this agent

echo "🤖 Starting FILE_MANAGER Agent..."
echo "📁 Workspace: /Users/nadavshanun/Downloads/Vibe-coder/agent-workspaces/file_manager"
echo ""
echo "⚠️  IMPORTANT: You need to authenticate with Claude Code CLI"
echo "   Run 'claude auth' if you haven't already"
echo ""
echo "This agent will:"
echo "  - Listen for messages from other agents"
echo "  - Communicate with the master agent"
echo "  - Have access to files in: /Users/nadavshanun/Downloads/Vibe-coder/agent-workspaces/file_manager"
echo ""
echo "Press Enter to start Claude Code CLI..."
read

cd "/Users/nadavshanun/Downloads/Vibe-coder/agent-workspaces/file_manager"

# Start Claude Code in this directory
claude
