# Bringing the game's interface into the app

The game already has menus and a HUD. This makes them Designs, so the user can see every one in the app, in any situation, and change them there. It's done when they open one and recognize their game.

A Design that was brought in isn't a copy. It requires the game's own components and gives them something to show. When the game changes, the Design changes with it. So never copy a screen's code, and don't change the game to make a Design work. If a screen can't be opened without a change, say what's in the way.

## See what's been done

Do this first, because each step only has to be done once per game:

1. Search the memory for `designs`. An earlier agent may have saved what works in this game and what doesn't.
2. `design_list` shows which screens are there already, and whether there's a kit. Leave those as they are, unless the user asks.
3. `design_pictures` finds out the real sizes of the game's pictures. Roblox only gives out smaller copies, and without the real size, sprite sheets and stretched borders are cut wrong. It measures them in Studio, keeps them in the Project, and skips every picture it knows. When it says that all are known, go on.

When it measured new ones, save one memory about it: that this game's picture sizes are in `.kubyx-studio/design-kit/pictures.json`, and that `design_pictures` is only needed again after new art was uploaded. The numbers stay in the file.

## Choose the screens

Find where the game keeps its interface, and what opens each screen. If the user named some, take those. Otherwise, ask with your question tool which ones to bring, with `several` on: the HUD and the screens players see most come first. Bring the rest later. Two that are right are worth more than ten that nearly work.

## Make them run

Read `design_guide` once. Then:

1. **Stand-ins first.** Most screens need the player's save and answers from the server. Write them once for all screens in `.kubyx-studio/design-kit/stand-ins.luau`. Make the save with the game's own code for a new player, so it's always complete, and set the language players use.
2. **One Design for each screen.** `design.luau` requires the real component and gives it its props, with the backdrop a player would see behind it.
3. **Situations a player really is in:** new, usual, rich, full, empty, can't afford it, not unlocked, the longest name. Each control changes the data and not the look, so the screen shows what the game would show.
4. **Actions** for what happens while it's open: coins come in, a level goes up, a notice appears.
5. **Parts**, so the user can work on one piece of a large screen.

Look at each one with `design_look`, in its usual and its fullest situation. When it breaks, the error names the file and line. When nothing is on screen, it names the module that still waits, which is what to repair. What's `missing` in its notes is usually one more stand-in. If you can't tell whether something looks right, compare it once with a picture from Studio. Two rounds for each screen are enough.

## Tell the user

Say which screens are there now, what doesn't work yet and why, and which pictures couldn't be measured. Save to the memory what was hard to find out about this game, such as a service that needs a special stand-in.

If there's no design kit yet, offer to make one from these screens. That's the best moment for it, because you've just read them all.
