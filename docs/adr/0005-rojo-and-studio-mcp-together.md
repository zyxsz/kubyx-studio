# Connect to Roblox Studio through both Rojo and its built-in MCP server

Rojo syncs scripts from the Project folder into Studio, and Studio's built-in MCP server handles the world, playtests, logs and screenshots. Rojo can't sync everything in the world, such as terrain, and the MCP server doesn't keep a folder in sync, so neither covers the job alone. The app presents the two as a single connection status.

## Consequences

- Users must install the Rojo plugin and enable Studio's MCP server once, so the app needs guided setup.
- One Thread at a time controls each place. How that works is in ADR 0008.
