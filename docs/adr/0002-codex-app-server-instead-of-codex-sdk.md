# Codex App Server instead of the Codex SDK

Threads need full Codex support, including steering, approvals, images and usage limits. We connect to Codex through its App Server, which OpenAI recommends for custom clients, and not through the TypeScript SDK, which is aimed at automation. Claude uses the Claude Agent SDK, so the app must translate two different protocols into one Thread experience.
