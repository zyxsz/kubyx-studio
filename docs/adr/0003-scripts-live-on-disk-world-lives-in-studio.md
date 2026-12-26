# Scripts live on disk, the world lives in Roblox Studio

The Project folder is authoritative for scripts, so agents edit ordinary files with git history. Roblox Studio is authoritative for the 3D world: terrain, placed parts and lighting. If a script differs between the two, the folder wins.

## Consequences

Script edits made directly in Studio can be overwritten, so the app must make such conflicts visible.
