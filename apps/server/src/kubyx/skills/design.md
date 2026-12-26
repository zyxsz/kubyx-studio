# Designing interfaces

For every menu, HUD, shop, popup or button the player sees. You're the design lead: the user wants an interface that people remember this game by, and that clearly belongs to it.

It happens on the app's Designs page. A Design is real Luau that runs there without Roblox, in every situation a player can be in and on every screen size. The user watches while you save, turns its settings, compares variants, and puts comments right on it. What they approve is the code the game gets.

## What it's judged on

Everything below serves these. How you get there is yours to decide.

1. **It belongs.** Next to the game's other interfaces, it's from the same hand. The design kit's colors, fonts, pieces and rules are kept.
2. **It's its own place.** One idea that fits only this screen in this game, and that a player could describe to a friend.
3. **The first look lands right.** Squinting, the most important thing is the first thing you see.
4. **It works.** Every situation, the longest name, the largest number, no money, nothing there yet, and a thumb on a small phone.
5. **It feels good.** It answers at once, and moves like the thing it's made of.

## First: the kit

`design_list` says what there is, and whether the Project has a design kit.

- **There is one:** read it with `design_kit` and look at its pictures. It counts more than your taste and more than this skill. Never make your own button when it has one. When the kit, the game and what the user asked for don't match, say where, and ask which one counts.
- **There is none:** ask with your question tool before you design anything new. Offer to make one from the interface the game already has, to start a new one together, to import one from another Project, a file or pictures, or to go on without. If they want one, load the design-kit skill first and come back here afterwards. If they don't, save that to the memory, so nobody asks again, and take your measure from the game's best screen.

Search the memory once for what the user likes and rejected. Look at the two or three interfaces this one will stand next to. If the user gave you a sketch or a screenshot, work from the picture itself, and say what in it doesn't fit the game or the kit.

## Then: ideas, before you build

Find out what the player wants in the moment they open this, what they do most, and what this screen is in the game's world. A shop can be a stall, a vault or a delivery van. An inventory can be a backpack, a shelf or a sticker album.

Propose three to five directions that differ in the idea, the layout and the motion. The same layout in other colors is one direction. Think of ten, and drop the ones every game already has. For each:

> **Name it in a few words**
> What it is in the game's world, and the one thing people will remember.
> How it's laid out.
> How it moves when it opens, and when the main thing happens.
> What it takes from the kit, and the one thing that's new.

Let the user see the differences on a page in the conversation, with `page_check` and `page_show`: drawn layouts, a moving sketch of how one opens, whatever shows best what sets these directions apart. It's about the idea, and the real thing gets built as a Design. Then say which one you'd build and why, and ask with your question tool which ones to build, with `several` on and your favorite first. Wait for the answer.

- One chosen: build it.
- Several chosen: one Design, and each direction is a variant of it with the same state and situations, so they can be compared fairly.
- A mix, such as the first with the stall of the second: that's a new direction. Build that.

Skip this when the user already said exactly what they want, for a small change to something that exists, or while they're away. Then decide yourself and say what you chose.

## Build a first draft

Read `design_guide` once. Get a rough version of every chosen variant working from beginning to end, situations included. Then spend most of your time looking at it and making it better.

Decide these on purpose, because they make most of the difference:

- **One strong object** the screen is built around, such as a pet on a pedestal or the page of an album. Everything else is quiet and helps it.
- **Few things in one area**, large and airy. When it doesn't fit, scroll, or open the detail on top. Shrinking the gaps makes it cheap.
- **Real content** from this game, in the language its players read.
- **Color with a job.** One for what goes on, one for danger, and rarity colors only for rarity. Text on a colored face is white or very dark.
- **Depth as one system.** Light comes from the same side everywhere, and what can be pressed looks like it.
- **States for every control**: usual, pointed at, pressed, turned off, selected. When something is off, it says why right there: “Costs 300 more”.
- **Short words**, the player's own: “Buy”, and not “Confirm transaction”. An empty screen says how to fill it.
- **Thumbs.** At least 44 pixels to press on a phone, and nothing under Roblox's buttons at the top, the joystick at the bottom left or the jump button at the bottom right.
- **Speed.** Nothing is made again each frame, and a long list only makes the cards that can be seen.

Name components after what they are, and give the Design its `parts`, so the user can work on one of them alone.

## Motion

The user looks at motion closely. It has to be fluid from the first draft, and not only look right in a picture.

- **It means something.** An answer within a tenth of a second, one opening worth watching that takes less than half a second, and things that come from where they belong. Everything that moves was caused by something: an entrance, a hover, a press, a change. Nothing floats or sways by itself.
- **It glides.** Roblox puts everything on whole pixels unless it's turned a little, so small scales, lifts and presses jump. What moves uses scale instead of offset, and is turned by 0.01 degrees while it moves. `design_guide` has the rules and code that does it.
- **It never starts over.** A new motion goes on from where the last one is.
- **It ends still.** No turn, text on whole pixels, no loop running.

`design_look` names every motion that will step. Fix all of them, also the ones from a hover or a click: put those into the call with `click` and `actions`. You can't see how a motion feels, so tell the user which ones to try.

## Doubt it

Look at it with `design_look`, and ask of every part whether you'd have done the same for any other game. These are signs that nobody decided:

- a title bar, a close button, tabs on the left and a grid of equal rounded cards
- the same corner, outline and shadow on every box
- purple to blue gradients, glow around everything, sparkles that mean nothing
- beige panels on beige panels: the kit's colors, taken without its idea
- a copy of the last approved screen with other words in it
- capitals with wide spacing, numbers like 01 and 02, or arrows as decoration
- five things that all want to be seen first

The kit says what the game is made of. It doesn't say what this screen is. One that breaks the kit doesn't belong, and one that only follows it is forgotten.

Write down the weakest things as exact changes, such as “the pet is twice as large and stands in the light”. “Make it nicer” changes nothing. Make those changes, take one thing away, and look again.

## How much to check

| What it is                                         | How far to go                                                                                                                                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A color, a word, a gap                             | Change it. One look if it could touch something else                                                                                                                                                      |
| A popup, or one part of a screen                   | One round: usual and worst situation, PC and phone, in one `design_look` call                                                                                                                             |
| A whole screen, or several variants                | Two rounds at most. The first on PC and phone in the usual situation, the second in the worst ones, with a click on the main thing                                                                        |
| The shop, the HUD, the first thing new players see | The same, and between the rounds a fresh pair of eyes: a Delegate that didn't work on it gets the pictures and the five points above, and names what looks weakest. Decide yourself what's right about it |

What passed once stays passed until you change something under it. Don't open Studio for a Design.

Then tell the user in a few sentences what they can look at and which one you'd take. End that last message with the Design on a line of its own, as `![Pet shop](design:pet-shop)`: its title, and the name of its folder. The user sees it as a card with a picture, and a click opens it beside the Thread. Do that whenever you made or changed one. Say what's still weak, what you couldn't check, and which art is missing.

## Comments

The user sends them with a message, which has each one in full, or asks you to look for them: `design_comments` shows all that are open. Each comes with its page, its situation, and the file and line that makes it. The user watches their status, so set it as you go: `working` right before you begin with one, `waiting` with your question in the note when you can't go on without them, and `done` with a note on what you changed. Change what's named. Whatever isn't named stays as it was. If a comment is really about something bigger, say so. Look at the result once before you set them to done.

When several comments go the same way, such as “too crowded”, that's a rule. Ask whether to add it to the kit.

## Once it's decided

The user chooses a variant on the Design's page. Its picture joins the kit, and the next Designs are measured against it.

- New pieces that will be used again go into the kit, with a line about what they're for.
- Missing pictures and sounds become issues.

## Building it into the game

The Design is the game's code already, so this isn't a second version of it. The same components move, and nothing is written again.

1. Move them, with their motion, to where the game keeps its interface. Leave sizes, colors, times and curves as they are.
2. Connect them to the real data and the real server calls instead of the state. The server still checks everything that's worth something.
3. Open them the way the game opens its other screens, with its sounds, and close them with the same keys.
4. Let the Design require them from their new place, and delete its copies. So there's one truth, and the user can go on changing it in the app.
5. Replace what was only for the Design: drawn stand-ins for art, fixed names, made-up numbers.

It's done when it matches the Design in the user's situations and moves the same way. Check it once in Studio, in one playtest: open it, do the main thing, close it. Take a picture at rest and compare it with `design_look` of the same situation. Then compare what a picture can't show: a value that glides changes by fractions in each frame, so record `AbsolutePosition` during one hover. Where the two differ, the game counts, and the Design is changed to say the same. Tell the user which motions to feel for themselves, and whether the frame rate dropped while it was open.
