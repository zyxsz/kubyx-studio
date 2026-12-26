# Bringing a game from Roblox Studio into a structured project

The game was built in Studio. This turns it into files that Rojo syncs, with a clear place for everything, checks, tests, Git, and a server that doesn't trust players' devices. It's done when every script of the original has exactly one row in `docs/port.md`, `lune run check` is fine, the working copy plays like the game did, and the user has played it.

Three things hold the whole way:

- **The real game stays as it is.** `studio_pull` only reads it. Everything else happens in a working copy from `studio_copy`. People may be playing the real one, or building in it together right now. So the numbers of the real places go into a Rojo project (`servePlaceIds`) only at the very end, because the app syncs into those by itself.
- **It plays the same.** Move first, improve later. What you'd like to change goes on a list for the user.
- **Nobody loses anything.** Names and keys of data stores, the shape of saves, and the ids of products, passes and badges stay exactly as they are.

## 1. Look

1. Read what the user chose in their message, and search the memory.
2. `studio_pull` for each place. It names the largest scripts, copies, and scripts that look like they don't belong there.
3. Read `tree.txt` and `index.json`, then the scripts that start things, save, sell, and listen to remotes. You know enough when you can say in five sentences what players do, what is saved, what costs Robux, and how the scripts reach each other.
4. Read every script that was named as suspicious. Free models often bring ones that let strangers in. A real one is left out and named to the user, with what it could do.
5. If the user named a folder they worked in until now, look through it as in part 6, but only look.
6. Check that `git` and `rokit` are there. If one is missing, say what it's for and offer to install it (`winget install Git.Git`; Rokit from github.com/rojo-rbx/rokit, then `rokit self-install`).

## 2. Ask, once

Use your question tool, with everything in one go, your suggestion first, and only what the message and the game don't already answer:

- **One place or several?** Suggest `several` when the game has more than one place, or teleports between them. Suggest `single` for everything else. `several` is worth its extra folders only when places share code.
- **Which old tools can go?** With `several` on, and only those you found. The app does these itself:

| In the old folder                                                      | In the app                 |
| ---------------------------------------------------------------------- | -------------------------- |
| MCP servers for Studio, scripts that press keys or take pictures there | The studio_ tools          |
| Starting Rojo by hand, watchers around it                              | Happens when a place opens |
| Pages or mockups to try out menus                                      | The Designs page           |
| Viewers and rendered pictures of models                                | The 3D page                |
| Lists of tasks, notes about progress                                   | Issues and plans           |
| Files with notes for agents                                            | The memory                 |

Scripts that make something, such as the map, models or sounds, aren't replaced by anything. They come along.

- **Decisions the code leaves open**, such as a feature that's half built or switched off: keep it, or leave it out?

## 3. The base

1. `studio_setup`, then `rokit install` and `lune run check`. In a folder that has files already, it leaves those alone, so bring them together by hand.
2. `git init -b main` if there's no repository. If Git doesn't know a name and email, ask the user. Everyone who gets the repository later sees both in every commit, so suggest an address that keeps theirs private first: GitHub's own (`<id>+<login>@users.noreply.github.com`, `gh api user` knows both) if they're signed in there, or else `<name>@localhost`.
3. Commit the base together with `original/`. From then on the history has the whole game as it was.
4. `studio_copy` for each place, beside its Rojo project: `copy.rbxl`, or `places/<folder>/<folder>-copy.rbxl`.

## 4. The map of the move

Fill the table in `docs/port.md` with a small script from `index.json`, so no script is forgotten. Then decide for each where it goes, by what it does and not by where it was:

| It                                            | Goes to                                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| decides, saves, gives or takes something      | `server/services`, one service for each feature                                                                                |
| shows something, or reacts to keys and clicks | `client/services`, and screens in `client/ui`                                                                                  |
| is a number, a list or a rule both sides need | `common/modules`, by topic                                                                                                     |
| is only used by one place of several          | the same folders in `places/<folder>/src`                                                                                      |
| is the same script in many parts              | one service, and a tag on the parts (CollectionService)                                                                        |
| is a library someone else wrote               | `wally.toml` if that version is there and nobody changed it, or else `common/modules/vendor` with a line about where it's from |
| is off, empty, or used by nothing             | nowhere, with the reason                                                                                                       |

With more than about forty scripts, make a plan with issues, one for each feature, and give features that don't touch each other to Delegates if you have them. Tell the user in a few sentences what the project will look like before you move the first one.

## 5. Move it, one feature at a time

Begin with saving, then money and items, then what stands on them, and menus last. For each feature:

1. Move its code. Keep names a player or a save knows. Then make it fit:
   - `script.Parent` and long paths become a tag, or one module that knows where things are.
   - `_G` and `shared` become modules with one owner.
   - Remotes become messages of `Net`: a check for each argument and a limit. Both sides are yours, so choose names that say what the player wants.
   - `wait`, `spawn` and `delay` become `task.wait`, `task.spawn` and `task.delay`. Loops that ask again and again become events where Roblox has one.
   - Rules without anything from Roblox (prices, chances, levels, moving old saves over) go into modules of their own, with a test.
2. Bring along what it needs. Menus from StarterGui, and models that scripts copy, are saved with `studio_pull` and `models` into `assets/`, with a line for them in the Rojo project. A menu stays a model for now. The map, its lighting and terrain stay in the place.
3. Take the old scripts out of the working copy. Write what you remove, tag or move in the place into `tools/place-changes.luau` (one for each place), in a way that can run twice. The real place needs exactly the same at the end.
4. `lune run check fast`, then one playtest of this feature in the working copy, the whole way a player goes. Data stores don't answer there, so saving needs a stand-in while the game isn't on Roblox. A library may have one.
5. Fill in its rows in `docs/port.md`, and commit.

When something behaves differently and has to, write it under “Behaves differently now”.

## 6. What was in the old folder

The message lists what the app found there, also outside the folder. The old folder itself stays as it is.

- **Notes and instructions** (Claude's memory, CLAUDE.md, AGENTS.md): read each one, and check it against the new project. What's still true becomes a memory with `memory_save`, with the new paths, one thing each: a rule, a fact or a plan. Only what every agent needs in every Thread goes into `AGENTS.md`. Leave out what the code says, and what's over.
- **Scripts that make things**: put them in `tools/<topic>/`, with new paths, and a line on top about what they make and how to run them. Two that do the same become one.
- **Things agents wrote for a moment**: most of it is waste. Look for what built something that's still in the game, above all the map. Code that only ever ran in Studio is in the conversations: search their folder for `execute_luau` and for names from the tree. If you can't tell whether one is worth keeping, ask about all of those at once.
- **Skills and ways of working** they used again and again: offer to save them as workflows of the app.
- **Models and their sources**: load the bring-3d skill, which writes down how models are made here.
- **Keys and passwords** never go into the project, a memory or a commit. Tell the user where you saw them.

## 7. The review for cheaters

After everything moved, go through it once more only for this, best with a fresh pair of eyes: a Delegate that didn't write it. Think like someone who can send any message, at any time, with any value, and who reads all code and values on their device. Go through every `Net.listen` and `Net.answer`, and every place where coins, items or progress change:

- Does a message say what the player wants, or what happens? A price, a reward, damage or an amount from a device is a hole.
- Does the server check that this player owns it, can pay, is close enough, and may do it now? Twice in the same moment too, and with something they just gave away?
- Is it paid before it's given, with nothing that waits in between? Can a number get negative, NaN or endless?
- Are purchases given in `ProcessReceipt`, once for each purchase id, and confirmed only after they're saved?
- What happens to a save when it didn't load, when someone leaves in the middle, or joins another server? A save that couldn't be read is never written over.
- Are chances rolled on the server? Are secrets, admin commands and unreleased things out of what players get?
- Can someone move, break or claim parts because their device simulates them? What decides about position and speed?
- Does text of players go through Roblox's filter before others see it?

Close every hole that doesn't change how the game plays. Ask about the others. Write what was looked at and what was found into `docs/security.md`, then try the worst ones in a playtest: send the forged message from the client, and see that nothing happens.

## 8. Finish

1. `lune run check`, all of it, and one playtest of the first five minutes of a new player.
2. No row in `docs/port.md` is empty. Every script in `index.json` is there.
3. Fill in `README.md`: what the game is, how to start, what's where. `AGENTS.md` keeps only what an agent couldn't find out by looking.
4. Take `original/` out in a commit of its own. The history still has it.
5. Tell the user, in plain words: what's where now, what was left out and why, what plays differently, which holes were closed, and what's still open. Say which copy to play, and what to try in it.

Offer what comes next: their menus on the Designs page, how their models are made, a private repository on GitHub.

## 9. Going live, only when the user says so

1. Everyone who builds in Studio has to know: scripts are changed in the files from now on, and whatever is typed in Studio is overwritten.
2. Run `tools/place-changes.luau` in the real place, add its number to `servePlaceIds`, and see that Rojo brought in every script.
3. One playtest there, with a test save. `studio_save` makes a version that players don't see.
4. The user publishes. Old servers keep the old code until they're restarted, and two versions that save differently must never run side by side.
5. Say how to go back: Roblox keeps every earlier version of the place.
