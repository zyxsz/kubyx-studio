# In Blender

This Project makes its models in Blender.

## The file

- Z is up and the front looks along -Y, 1 unit is 1 stud. It stands on Z = 0, in the middle.
- Each variant is a collection of its own, or a file of its own. Lights, cameras and helpers stay outside.
- On a map, an empty called “Spawn” marks where a player starts.
- Work in a Blender instance of your own, never in the user's. With a Blender MCP, that's an instance you start. It's fast and lets you look between steps. Without one, write Python scripts and run them with `blender_run`.
- Keep the script that builds the model in the Project, beside its .blend.
- Anything that takes longer than half a minute, such as bakes and exports, goes through `blender_run`, with KUBYX_PROGRESS lines in the script.

## Building

- Build forms from few points, and let a subdivision or a bevel round them. Bevel edges a little, and shade smooth with sharp edges where it's hard.
- Apply scale and rotation, and face the normals outward.
- Split a mesh with more than 20,000 triangles where the split can't be seen.
- Give the joints of anything that moves enough loops to bend. A point follows at most 4 bones.
- Copies are linked duplicates, so they stay one mesh.

## Materials

- Principled BSDF, with plain values or pictures. What Blender makes up itself, such as noise and gradients, exists nowhere else: the app bakes it roughly so the user sees something close, and the game needs a proper bake.
- Before it goes into the game, bake what Blender makes up, and check triangles, bones and sizes.
