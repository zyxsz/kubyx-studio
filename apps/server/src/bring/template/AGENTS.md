# {name}

- [How it's built](docs/architecture.md): folders, services, messages between players and the server. Read it before you change code.
- [How it's kept safe](docs/security.md): what a player's device may and may not do.
- After a change to code, run `lune run check`. Try what players see in Studio.
- Scripts are files here, and Rojo brings them into Studio. The map lives in the place, and is saved from Studio.
- What a player owns is never lost: don't rename data stores or fields of saves without moving the old ones over.
- Uploads, purchases and publishing can't be undone. Ask the user first.

<!-- Add only what an agent couldn't find out by looking: decisions, traps, and what the user wants. -->
