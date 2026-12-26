# 3D models are made in Blender or as a script, and each Project chooses

A Project makes its 3D models in Blender, or with native code: a script with three.js and the app's own library (`packages/modeling`). The choice is `.kubyx-studio/3d.json`, so everyone who works on the Project has it. The app writes a rule into the memory together with it, always at the same place. Only `model_way` and the window that asks change it.

`model_start` refuses to begin until someone chose, and tells the agent how to ask. A prompt alone would be forgotten. A Project that already has models from .blend files counts as Blender without being asked.

Both ways end in a GLB, so everything after that is the same: the 3D page, comments, animations, reviews. A comment says a place along the axes of whatever the model was made with.

three.js is no third way. Scripts can use all of it, and what they give back becomes a real model.

## Into the game

Roblox loses materials, movement and copies when it imports a GLB. So `model_publish` uploads each different mesh once, in one file, and puts the model together in Studio from a plan. Colors are written as they look (sRGB), because Roblox takes them as they are. Movements become Luau files in the Project, with a small player that the game owns from then on. Animation assets would have to be published by hand from Studio, and scripts live on disk anyway (0003). Models whose skin bends with bones don't go this way.

## Consequences

- Scripts run in a process of their own, with a time limit, and are asked for like commands in the Access Mode “Ask”. Tail calls are turned off there, or the line that failed would be missing from errors.
- The installed app needs a program that runs .ts files, with `packages/modeling` and three.js beside it.
- rust-blender-mcp is only installed when the user says so, after its checksum was compared. Agents inside the app get it when the user has nothing else for Blender and the Project doesn't use native code. The user's own Claude and Codex settings are never changed.
