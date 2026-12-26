# A Delegate is a Thread, and its report wakes the agent that started it

An agent can hand a task to an agent from any Provider. That Delegate is an ordinary Thread with a parent, so the user can write to it, stop it and answer its questions, and it needs no second kind of conversation. The tool that starts it returns right away. Its report arrives later as a message, which continues the parent if it was waiting. The alternative, a tool call that waits for the result, would hit the Providers' time limits, block the parent, and be lost with every restart.

Both Providers get the same tools from inside the app's own process (an SDK MCP server for Claude, dynamic tools for Codex), so nothing has to listen on the network. A Provider's own subagents also become Threads, but only to read, because the Provider controls them.

## Consequences

- Delegates work in the same folder as their parent. Nothing but the instructions stops two agents from changing the same file.
- Delegates can't start more of them, and never get more access than their parent.
- If the app closes, nobody reports anymore, and the parent is shown as interrupted.
