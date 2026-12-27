# Gemini works through Antigravity's own agent

Gemini is a Provider like Claude and Codex. Its agents run in Google's own command line, `agy`, which speaks the Agent Client Protocol (`agy acp`). One process serves all Threads, as with Codex.

- **Why not the Gemini API.** It needs a key that is paid for each token, and the app would have to build the agent itself. Google's terms allow wrapping the unmodified program, and forbid using its sign-in anywhere else. So the app never reads the token. People sign in with `agy` in a terminal.
- **The app's tools come from an MCP server** on this PC, at an address only one agent knows (`agents/app-mcp.ts`). The Agent Client Protocol has no other way to add tools. Rare ones sit on a second server, whose tools Gemini only looks up when it needs them.
- **Gemini gives up on a tool after 3 minutes**, and the protocol has no setting for that. After 150 seconds the app answers that it's still running, and Gemini goes on waiting with `tool_wait`. The user sees one step.
- **Questions use Gemini's own tool**, which waits for as long as it takes. The app shows them like those of every other agent, and offers no `ask_user` of its own.
- **Access Modes.** Ask and Full Access use Gemini's `default` mode, where it asks before edits and commands. With Full Access the app answers yes to everything. Auto uses Gemini's own `auto`, which judges its own commands.
- **No fastsh in Auto.** Gemini can't judge the commands of another program, so it would ask about each one, or the app would have to allow all of them. It uses its own shell there. Changing the mode opens the conversation again with the other set of servers.
- **Servers that are turned off** in the app can't be left out of a conversation. The app refuses calls to them, and tells Gemini so. The user's own settings stay as they are.
- **Goals are kept by the app.** Gemini has a `/goal` too, but doesn't say how it stands. The app asks after each turn, and Gemini answers with `goal_check`. After three checks in which it did nothing, the turn ends.
- **Going back to a message.** `session/fork` only copies whole conversations in a way that's documented. So a copy up to a message is a new conversation, and its first message carries what was said before it. The original stays untouched.
- **What was said, and what its sub-agents do**, is read from the files Antigravity writes for each conversation. Another version may write them differently. Then the app shows what it kept itself.
- **Models of other companies** that a Google plan includes are offered too. Their ids begin with `antigravity/`, because Claude itself has one with the same name.
- Conversations the app only makes for itself, such as for the name of a Thread, are deleted from Antigravity's list a minute later.

T3 Code does it the same way, and its source answered several questions that Google's documentation doesn't.
