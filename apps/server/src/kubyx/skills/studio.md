# Studio

The app runs Roblox Studio for you, hidden. It opens, wakes, shares and restarts it, so all you do is call a tool.

## What lives where

- **Scripts are files** in this folder. Change them here. What you change in Studio's own copy is overwritten.
- **The map lives in Studio,** in a Place. It changes with `studio_run`, and stays only after `studio_save`.
- **Playtest changes are gone** when the playtest ends. Build in `edit`.

## Good calls

One call for a whole job. A call takes a moment however small it is, and agents in the same Place take turns.

**Never wait for Studio.** When another Thread works in it, the tool says so after a few seconds and keeps your turn. You get a message when it's yours. Until then: read the answer in the code (speeds, sizes, names and settings are nearly always in a file), use `studio_look`, which works beside others, or do the next part. Only end your turn when nothing is left.

- `studio_look` before you build: what's there, what it's called, how big it is.
- `studio_run` with a script that builds everything, and returns what you want to know, such as names, sizes and counts. Each run can be undone as one step, so start with a run you wouldn't mind undoing.
- `studio_picture` from where a player stands, at eye level. A view from above hides what's wrong.
- `studio_playtest` with the whole test in one list of steps. More about it below.
- `studio_more` without anything lists the rest: the Creator Store, making meshes, textures and animations, video, and Roblox's own guides.

## Playtests that take a minute, not ten

A playtest is the slowest check there is. Before you start one, write down the one question it has to answer, and what you expect. If the code, a calculation, `studio_look` or the 3D page can answer it, take that. Pace, sizes and timing are numbers: calculate them, show them on the 3D page, and play once at the end.

- **The way in.** `studio_entry` knows how a place gets past its title screen, and every playtest then begins in the game. When there's none, read in the game's code what it sets when a player can begin, save it once, and try it with empty steps.
- **One script that measures.** Write it as a file, and run it with `file` and `args`, so the next pet or weapon only needs another value. It makes what it needs by itself, right in front of the camera, because games stop animating what nobody sees. It writes the result into `shared` and sets `done`. The playtest starts it, waits until it's done, and returns the result. Return FAILED and the reason when it can't measure.
- **Several cases at once.** Three sizes side by side take as long as one.
- **Keep it running** with `keep_playing` while you repair your measuring script. Only a change to the game's own scripts needs `restart`.
- **Wait for something**, never for a time. If you don't know what the game sets, find it in the code first.
- **It didn't work?** The answer says what wasn't true yet, or which buttons there were. Read that, find the reason in the code, then try again. The second failure in a row means that the approach is wrong, and not the waiting time.

When you worked out something about testing this game that the next agent would need too, put it into the way in, or into the memory.

## Building so that it fits and holds

- Measure what's there and take its sizes, materials and colors. For scale: a character is about 5 studs tall, jumps about 7, and walks 16 studs a second. A door that feels right is about 8 high.
- Read the room as shapes first: something big to walk toward, a few middle-sized things, then small details where players stop.
- Put what belongs together into a Model or Folder with a name a person understands, and set a PrimaryPart if it will be moved.
- Anchor what doesn't move. Turn off collision, touch and shadows on small decoration.
- Copy one good mesh many times instead of making many different ones. Phones have to draw all of it.
- With streaming on, far away parts don't exist on a player's device. A script there waits for them.
- Tag things that behave alike, and let one script handle the tag, instead of one script in every copy.

## Look before you say it's good

Take the picture, then name what's worst in it: a gap, something floating, a wrong size, light that's too flat, text nobody can read. Fix that, and look once more. If a player would walk through it, walk through it in a playtest.

## The user's own playtests

The user plays the game themselves and writes comments on the way, with pictures. When they ask, `user_playtest` opens or closes the published game for them, reads their comments while they play, and with `follow` brings you each new one as a message. They become issues, or come with a message. A comment is about what they saw at that moment, so look at its picture first.

## Lasting things

- `studio_save` keeps a copy of a local file first. On Roblox it makes a new version that players don't see. Roblox takes about 40 seconds for that however little changed, so save once after a piece of work. It goes on by itself, and you only hear if it fails.
- `studio_publish` gives players what's in Studio now, and saves too. Only when the user asked for it, and the app asks them once more.
- Uploads need no yes and stay on Roblox. Look at each file first, and upload only what's final, once.
