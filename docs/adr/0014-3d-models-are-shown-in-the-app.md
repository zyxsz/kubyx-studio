# 3D models are shown and reviewed in the app, and Blender only makes them

Agents used to send pictures and videos of their work, or ask the user to open Blender. Nobody can turn a picture around, and comments like “the left foot at the landing” had no place. So the app shows the model itself, with three.js, and the user comments on parts and frames.

The app takes a model out of Blender itself: `apps/server/src/models/export.py` runs in a hidden Blender on the saved file and writes one GLB for each Variant. Agents don’t export, because every one of them would do it differently and lose something else on the way.

## Rules

- 1 Blender unit is 1 stud. `.kubyx-studio/models/<id>` holds `model.json`, the GLBs and the pictures of comments. The Blender files stay where the agent keeps them, and rough versions stay on the PC.
- Colors that only Blender can work out are baked roughly into one picture. That’s for looking, not for the game.
- Effects of attacks are in the same GLB, marked, and become a part of their attack’s animation. The app only hides or shows them, so nothing is exported twice.
- Each animation has a stamp of its movement. An approval holds as long as the stamp stays the same.
- A review doesn’t hold the agent up. It ends its turn, the Thread waits for the user, and the answer comes as a message with pictures.
- Agents look at a model through the same stage in a hidden browser, so they judge what the user will see.
- The light “In game” takes its numbers from Lighting in the Project’s Rojo file. Without one, it’s the light of a new place.
