# The design kit

The kit is what every interface of this game has in common, written down once: what it's made of, its colors, fonts, pieces and rules. Agents read it before they design, and the user sees it on the Designs page. Its files are in `.kubyx-studio/design-kit`, and `design_guide` says how they're written.

It's good when an agent that never saw this game can design a screen with it that the user recognizes as theirs, and that still isn't a copy of another one. So each rule says why, and leaves room.

## Where it comes from

**From the game's own interface.** In this order, because each step makes the next one quick:

1. **Ask** which two or three screens the user likes best. The most common way of doing something isn't always the one they want.
2. **Open those screens as Designs**, before you write any page of your own. It takes one small `design.luau` for each, which requires the real screen, and the stand-ins below. Now you see what you're describing, and everything that the pieces need runs already. They stay: next to them, the user sees whether something new belongs.
3. **Read what you see.** The shared pieces whole, because the kit is about them. In the screens, search for values and read only the lines around them: colors, corners, outlines, shadows, text sizes, times. A few screens in full are easily a hundred thousand tokens, and every later step pays for them again. If the game has its own design rules in a file, start there.
4. **Show what doesn't match** between the screens: one page in `kit-pieces` with the ways side by side, numbered like the answers of your question. Ask which one counts, and take the page out again.

Take real values from the code, use the game's own pieces by their path, and don't copy them.

**New, together with the user.** Talk about the game first: its world, who plays it, how it should feel. Then propose three directions the way the design skill says, each as a variant of one Design called `kit-pieces`, with a button, a card, a title, a bar and a tab. Those are quick to judge. The kit is made from the one they choose. Pieces the game doesn't have yet go into `pieces/`.

**Imported.** From another Project of this app, the user does it with one click on the Designs page. Its pieces may need modules that game had, so run them once and repair what's missing. From a file, a website or pictures, take the values you can read, say which ones you guessed, and have the user confirm those.

## What belongs in it

The facts at the top of `kit.md`:

- **Colors**, 6 to 12 of them, each with a job. “Grass, for the one button that goes on” helps, “Green 500” doesn't.
- **Fonts**, one or two, and what each is for.
- **Pieces**: every ready part, its path, and when to use it.

Below them, in Markdown, short and with numbers where there are any:

- **Direction.** What the interface is made of in the game's world, such as painted wood or stickers on paper, how it feels, and three words it must never be.
- **What makes it ours.** The two or three details people recognize it by.
- **Shape and depth.** Corners, outlines, shadows, where the light comes from.
- **Space and sizes.** Gaps, text sizes, the smallest thing to press, how it adapts to a phone.
- **Motion.** How things open, close, answer a press and celebrate. Times and easing, and the module that moves things so they glide, as `design_guide` describes. If the game has none, put one into `pieces/`.
- **Words.** The language, the tone, how prices and large numbers are written.
- **Every screen gets its own.** What a new screen should invent, such as its central object. Without this, every screen becomes a copy of the first one.
- **Never.** What the user rejected, with the reason.

Write a rule when the user decided it, or when two good screens already follow it. Anything else is only your taste. Take the user's own words where you can.

## The pictures

Call `design_pictures` once, before you look at anything as a Design. It measures the real sizes of the game's pictures in Studio and keeps them, so sprite sheets and stretched borders aren't cut wrong. It says so when they're all known, and then there's nothing to do. When it measured new ones, save one memory that this is done, and that it's only needed again after new art was uploaded.

## The stand-ins

If the game's screens need data from the server, write `stand-ins.luau` too: the player's save, made by the game's own code if possible, and answers for the services that screens ask. Then any screen can be opened as a Design. Try them on one real screen with one picture, and go on when it's there. When something is missing or nothing is on screen, `design_look` says which module it is, so repair that one in the stand-ins instead of trying modules one by one. A screen that needs more than two rounds can wait: say so, and go on with the others. To bring in the rest of the game's screens, load the bring-designs skill.

## Show it

Make the Design `kit-pieces`: every piece in every state, side by side, with situations such as turned off and very long text. Look at every page of it once with `design_look`, on a PC and on a phone, and fix what's wrong. Then ask the user to look at the kit on the Designs page before anything is designed with it.

It's done when the kit reads without a problem in `design_kit`, its pieces are right on both sizes, and the favorite screens open beside it. Tell the user where the game differs from the kit now, and leave those screens as they are until they ask.

## Keep it true

When the user corrects the same thing twice, decides between variants, or a new piece turns out useful, change the kit in the same turn and say so. When the game and the kit disagree, find out which one is right, and fix the other.
