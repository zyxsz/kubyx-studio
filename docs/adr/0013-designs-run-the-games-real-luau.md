# Designs run the game's real Luau outside Roblox

This replaces 0004, where agents would have written a limited HTML that somebody ports later. A port is a second truth: it takes time, and it never comes out the same. So a Design is the Luau the game gets. The app runs it with the real Luau engine (`luau-web`, WebAssembly) and a stand-in for Roblox's interface, and draws the result as HTML. A game's existing screens run unchanged, with its own components, and React too.

A prototype proved it first (`.scratch/design-tool/prototype`). A real game's Time menu had 664 of 668 objects in the same place as in Studio, and three more were one pixel off. A frame takes 1 to 1.5 ms.

## How it's built

- `packages/design/src/luau` stands in for Roblox: types, instances, layout, input, services, tweens. Classes, properties and enums come from Roblox's API dump, and defaults from Studio (`api.luau`), so a name Roblox would refuse is refused here.
- It runs in a worker. A loop that never ends is stopped after a few seconds, and the app doesn't notice.
- Each frame sends what changed, and `painter.ts` draws it, inside a shadow root, so the app's own style can't reach it.
- `apps/server/src/designs` offers the files, fonts and pictures, below an address nobody can guess. A Design can only read scripts Rojo knows, its own folder, and the kit's pieces.
- Agents get pictures from a hidden Edge that opens the same engine (`design_look`). It works while the app shows something else, and doesn't need Studio.

## Where things are

Designs are files in the Project's `.kubyx-studio/designs`, and the design kit is in `.kubyx-studio/design-kit`. Agents write them with their normal file tools. Unlike issues and memories (0012), the files are the only copy, and the app just watches them. `apps/server/src/designs/guide.md` describes the format, and agents read the same text.

## Measured in Studio, and easy to break

- Letters are drawn one pixel larger than the text size, in a line as tall as the size, one pixel below the middle. A line's width is rounded.
- Pictures are painted on a canvas in the monitor's own pixels, exactly where they belong between two of them. Without that, outlines get uneven.
- What isn't turned is drawn on whole pixels, both edges rounded to the closest one, and text on a whole pixel inside its box. Turned by even 0.01 degrees, it's drawn exactly where it is. The painter does the same, and counts what steps because of it.
- A gradient's transparency and that of what has it both count. Between two colors, Roblox mixes their squares, so the middle is brighter than in a browser. Of siblings with the same ZIndex, the one that arrived last lies on top. `.scratch/design-tool/board.luau` holds 30 such combinations, and all of them match Studio.
- Outlined text is painted too from two pixels on, because a browser can't round its corners.

## What keeps it fast, and easy to break

- Nothing in the stand-in calls `getfenv`. Once is enough for Luau to stop trusting its globals, and then all code runs two to five times slower. In return, Luau looks globals up only when a script loads, so what's replaced (`type`, `typeof`) or changes (`workspace`, `shared`) is given to each script as a local.
- Painting costs far more than moving what's painted. While something moves fast, or once a frame has painted enough, pictures and letters are moved and stretched, and painted again as they slow down.
- What moves is painted by the graphics card. What rests is painted without it, because that's what was compared with Studio, and their smoothing differs.
- Rojo reads every script for its map, so the map is kept until files come, go or change that it depends on (`markOf`). The scripts a Design used are kept too and sent all at once. Asked for one by one, they took most of the time to open.
- `.scratch/design-tool/bench.ts` and `bench-luau.ts` measure it. With `SAME=old` and `SAME=new`, the first one takes pictures after the same number of steps, to compare two versions.

## What's missing

- 3D in a ViewportFrame, the colors of a CanvasGroup's gradient, gradients on pictures that aren't linear, Path2D, particles, video, page and table layouts, StyleSheets, and typing into a TextBox.
- Roblox only gives out smaller copies of uploaded pictures. 9-slices and sprite sheets need the original size, which comes from the kit's `pictures.json`. `design_pictures` fills it from Studio with `CreateEditableImageAsync`, which works for pictures the signed-in user may use. With more than 16 at a time, Studio soon refuses them for a while, with an error that says nothing about the picture.
- Font files that Studio doesn't ship come from Google Fonts, if they exist there.
- Phone and tablet sizes weren't compared with Studio.
- `luau-web` is one person's package. The engine in it is Luau itself, so the Rust side could run it instead.
- The page for the hidden browser is built from its source at runtime. A packaged app has to bring it ready-made.
