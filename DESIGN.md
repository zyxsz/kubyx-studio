# DESIGN.md · Kubyx Studio

> Design system source: `packages/ui`. See every component in Storybook with `bun run storybook`, at http://localhost:6006. The approved Thread screen is the "Pages/Thread" story. The Penpot file and `.scratch/core-app/prototype` are earlier versions, kept for reference.

## Product

A Windows desktop app where people create Roblox games by directing AI agents, alongside Roblox Studio. The most-used screen is the Thread. Its main job: tell an agent what to build, follow what it does, and step in when needed.

Terms are defined in `GLOSSARY.md`. Features are in `.scratch/core-app/spec.md`.

## Audience and voice

- Built for the author first, then other Roblox creators.
- The interface is in English and Brazilian Portuguese, with sentence case and plain, short words. Texts are written in English in the code; `packages/ui/src/languages/pt-BR.json` has the others, and `bun run texts` lists what's missing (`docs/adr/0017-texts-are-translated-in-the-build.md`). Agents talk in the app's language, unless the user writes to them in another.
- Say what happened and what to do next: "Studio closed. Open it to keep building."
- Name buttons after the action: "Delete Place", not "Confirm".

## Mood

Words: calm, compact, premium.

Never like: boxy or blocky interfaces, or a copy of the reference app.

## Brand

- No separate accent color. Pale lavender-white (`#CFCBD8`) is the signature, used for switches that are on, usage, and keyboard focus. The main button is near-white (`#F7F5FB`) and turns lavender-white on hover.
- Near-black charcoal surfaces with a slight violet tint. Green, amber and red only for status.
- Fonts: Geist for the interface, Geist Mono for code and values. Regular and medium weights only.
- Dithered pixels are the app's texture, used three ways: agent icons, usage meters, and soft background light. The light is lavender-white, drifts while an agent works, and thins out behind text. Agent icons are 16 px: comet (working, or stopped when still), amber warning triangle (waiting for you), grey hourglass (waiting for Studio or subagents).
- Buttons are 28 px pills. They start bright, and get darker on hover and darker again when pressed. A solid red button always has white text.
- The sign of the app is an isometric cube: the top is one plain white face, the sides are dithered pixels. `bun apps/web/icon/draw.ts` draws the app's icon from it, each size on its own whole pixels.

## References

- `.scratch/core-app/references/chat-panel.png` and `command-menu.png`. Take: soft charcoal layers, thin borders, large corners, compact rows, lavender-white controls, the font. Avoid: the dithered sphere icon, or anything that looks like it.
- Linear and Raycast. Take: dark monochrome minimalism.

## Constraints

- Windows desktop only, dark only in v1.
- Designed at 1440 px wide. Smallest window: 960 x 640. Below 1200 px, the side panel covers the Thread. The details beside a Thread are 304 px wide, and need 1210 px with the sidebar, or 946 without it.
- Readable text keeps at least 4.5:1 contrast. Status never relies on color alone. Everything works from the keyboard.
- Motion is 100 to 200 ms, or a soft spring of about 380 ms when something changes size or place. It's built with Motion (motion.dev), except inside the conversation, which has its own engine in `conversation-motion.ts`. The three pixel icons loop slowly: the comet circles, a ripple crosses the triangle and then rests, and the hourglass sand falls and flips. With Windows animations off, only fades remain and the pixel icons hold still.
- Interface icons: things (pages, tool steps, states, files) have the app's own two-tone icons (`duo-icons.ts`, and larger ones for the rail in `rail-icon.tsx`). Controls such as arrows, close and copy are HugeIcons, and agent activity stays pixelated. An icon moves once when you point at the button or tool call it's in, always finishes, and never moves by itself in a conversation. In the rail: Those move once when the app opens and once when you point at them, always finish, and stay still on the page you're on.

## Decisions log

- 2026-12-23: Foundations approved, with Geist and no separate accent color.
- 2026-12-23: Comet, warning triangle and hourglass replace the dithered sphere. The sphere looked too much like the reference images.
- 2026-12-23: Buttons went from 32 to 28 px high, with stronger hover and pressed states. The user wanted them friendlier and easier to tell apart.

- 2026-12-23: Mood set to "calm, compact, premium", in the user's words.
- 2026-12-23: Interface icons always come from HugeIcons, instead of the template's Lucide. The user's rule.

- 2026-12-23: The triangle and hourglass are animated like the comet. The user approved the preview.

- 2026-12-23: The first Thread screen was too simple. The user wants a rich, detailed, premium look, close to the final result.
- 2026-12-23: The message box is smoked glass: lighter than the background, but not bright, and translucent enough to see the conversation blur behind it. The sidebar and the user's own messages are flat, with no glass, rims or gradients. The user's rules.
- 2026-12-23: The user likes the direction of the richer Thread screen in `.scratch/core-app/prototype/thread.html`.
- 2026-12-23: Agent steps must never cause a layout shift. Every kind of tool call uses one row structure with a fixed height and reserved slots, live output scrolls inside a fixed-height window, and anything that adds height grows in smoothly. The user's rule.
- 2026-12-23: A Thread in the sidebar shows its Provider icon, branch, status and time. The user's rule.

- 2026-12-23: Glass is only for the message box, the Queued Message behind it, and the side panel. Everything else is flat. The user found glass on the tool calls too much.
- 2026-12-23: Tool calls have no card. They sit on the page as a timeline, and only real content, such as images and code, gets a frame. The user disliked both a glass card and a flat card.
- 2026-12-23: The side panel is a neutral grey with a simple glass effect, so it stands apart from the dark app. Never tint it: the user strongly disliked a blue version. (Darker since 2026-12-24, see below.)
- 2026-12-23: Soft pixel light appears across the app, not only behind the message box. The user asked for more life in the background.
- 2026-12-23: Agent messages and tool calls stop at 84% of the conversation's width, so the agent's side and the user's side are easy to tell apart.
- 2026-12-23: When a step opens, closes or arrives, text above it never moves down, and the clicked row stays put. Layout changes once and layers glide with transforms, so text never shivers. The working code is in `.scratch/core-app/prototype/steps.js`.
- 2026-12-23: What's inside a step animates on its own. It slides up and fades out before the gap closes, and slides down into place one piece after another as the gap opens, so it's never seen cut in half. The user's request.

- 2026-12-24: The Thread screen is approved, and components are now built in `packages/ui` with a Storybook story for each one. This ends the earlier rule of no app code until all designs are approved.
- 2026-12-24: What's inside a step slides out from under its row, and never over it. The user's rule.
- 2026-12-24: The bright button color is the normal state and the darker one is hover, and solid red is stronger with white text. The user's request.
- 2026-12-24: Waiting is shown with a spinner, never with skeletons. The user's rule.
- 2026-12-24: Anything whose value changes size, such as a picker, grows and shrinks smoothly, so nothing beside it jumps. Every picker value has an icon. The user's request.
- 2026-12-24: Diffs use `@pierre/diffs` (diffs.com). Its highlighter also colors code being written, code in messages and code in the message box, so all code shares one theme. The user chose Diffs.
- 2026-12-24: The message box is rich text, saved as Markdown, built on Tiptap like T3 Code. Attached images show above the text and are mentioned inside it by name. The user's request.
- 2026-12-24: Step rows can't be selected as text, but the code inside them can. Everything clickable shows the hand cursor. The user's rule.
- 2026-12-24: Headings in formatted text have three clearly different sizes. In the model picker, Effort opens a menu of its own. The user's requests.
- 2026-12-24: The remaining Thread states are built as "Pages/Thread" stories. The user asked for them after approving the look.
- 2026-12-24: Anything that holds a Thread up sits directly above the message box: approvals, Studio closed and usage limits. It's where the user already looks, and it slides out from behind the box like a Queued Message.
- 2026-12-24: An approval names the action as a question, lists exactly what it affects, and never moves the conversation when answered. Writing a message instead of answering counts as "Don't allow".
- 2026-12-24: A finished Thread ends with its results, which open in the side panel, and how long it took.
- 2026-12-24: A new Thread starts with the message box in the middle. It glides down once the first message is sent.
- 2026-12-24: The sidebar can be hidden and the side panel closed. The layout changes once and everything glides, so text never shivers.
- 2026-12-24: At a usage limit, a Thread continues by itself when the limit resets. The user confirmed it. Bringing in a game that's only on Roblox isn't part of v1 for now.
- 2026-12-24: The message box is more see-through and less blurry, so what's under it can be made out. The user's request.
- 2026-12-24: The sidebar splits Threads like T3 Code: Working on top, Done at the bottom, and Settled in a drawer that opens upward. The user's request.
- 2026-12-24: Between Working and Done, each working agent circles as a pixel comet on dotted rings. The user loves it. Light at the top and bottom of the sidebar was too much, so the sidebar is one solid tone, darker than the Thread, with no other light.
- 2026-12-24: The command menu is a solid floating panel, not glass. The highlight slides between rows, and the panel resizes with its results.
- 2026-12-24: Done Threads settle by themselves after 2 days. The user can change the number or turn it off in Settings.
- 2026-12-24: In the real app, an approval for a file shows the exact change. Toasts appear at the top right, so they never cover the message box. Things that don't exist yet, such as Designs, Assets and Studio's status, aren't shown.
- 2026-12-24: While an agent works, something always shows it. When no step runs and no words arrive, a "Thinking" row with the comet and a live time takes the next step's place. The user missed this in the first version.
- 2026-12-24: Agent text is a soft grey (`#CBC9D1`), and headings, bold, links and inline code are near-white (`#FAF9FE`), so the important parts stand out. The user found all-white text too much.
- 2026-12-24: Scrollbars are a thin, rounded thumb without arrows, brighter under the pointer. Commands wrap instead of scrolling. The user's request.
- 2026-12-24: Pointing at a link shows where it goes at the bottom left, with the site in white. The user's request. It uses a plain icon instead of the site's own, because loading that would contact the site before the user clicks.
- 2026-12-24: Normal text is 15 px instead of 14, and everything grows with one number (`--text-scale`). The fonts and the size can be changed in Settings. Sizes in code are `text-2xs` (11), `text-xs` (12), `text-2sm` (13), `text-sm` (14), `text-md` (15) and up, before scaling. Never write a text size in pixels. The user found the text too small.
- 2026-12-24: Text is drawn soft, without Windows' extra contrast or colored edges. The user asked for smoother text.
- 2026-12-24: `/` at the start of a line opens commands and skills, and `$` anywhere tags a skill. The menu sits above the message box, is solid like the command menu, and the cursor stays in the text. Tab only writes what's chosen into the message, and Enter runs or sends it. The Provider's own commands are there too, except those that only work in a terminal. The user's requests, after T3 Code.
- 2026-12-24: Pasted pictures get names of their own ("Image 1"), shown on the picture and in the text, so both sides mean the same one. Deleting one from the text removes it, and undo brings it back.
- 2026-12-24: The side panel has the Design panel's layout for everything: a title with its kind, a dark switch with icons, a canvas with pixel light, and a footer. The user's request. A single key opens a view from its menu.
- 2026-12-24: The side panel is only one step lighter than the Thread, instead of clearly lighter. The user found the first version too bright. Things on its canvas are lighter than it, never darker.
- 2026-12-24: A step that started a sub-agent shows that agent's live status and leads to it. When one needs an answer, its Thread says so above the message box, in the sidebar, and on the panel's button.
- 2026-12-24: Every working agent has a comet in the sidebar's orbit, sub-agents too.
- 2026-12-24: Each sub-agent is one row, like any tool call: "Delegating" while it works, then "Finished", and it opens to show the answer. When answers come after the agent said something else, one quiet "Heard back from" line marks the moment, for all of them together. The user found cards too much, and separate "Delegated" and "Reported" rows weird. A message from one agent to another is outlined, with its sender on top, so it never looks like the user's own. The user's request.
- 2026-12-24: "Heard back from 2 sub-agents" opens in place and lists exactly those two, and each leads to its conversation. Anything that says "Sub-agents" opens the panel's list, never the conversation that was open before. The user found reopening the last one weird.
- 2026-12-24: "Finished in" comes once, after the agent's last message. When a sub-agent answers while the agent still writes, the turn goes on until the agent has read it.
- 2026-12-24: Sub-agents in the side panel are grouped into Working and Done. Each card shows what the agent does right now, or what it found, with its model, steps and time below. The user found the first version too plain.
- 2026-12-24: The side panel's back arrow goes one step up: from a conversation to the list, and from any view to the menu. In the side panel, conversations use the whole width. The user's requests.
- 2026-12-24: Sub-agent cards are solid, never see-through. Anything to read in the side panel, such as a conversation or changes, sits on one plain dark color without pixels or light. The panel's edge is much quieter than the message box's. The user found the dots hard to read over and the edge too strong.
- 2026-12-24: The effort is a pixel picture from the comet's sky instead of a word: spark, moon, planet, galaxy, supernova, black hole, from Low to Ultra. The user picked it over a signal meter and chess pieces, and replaced the sun. Menus keep the name beside it, and the message box and sub-agents show only the picture, with its name on hover. In the message box and on sub-agents it always moves. In menus it moves only while its row is pointed at, and stops at once. A setting turns all of it off. The user's rules.
- 2026-12-24: A conversation's height is always a whole number of pixels, so opening or closing a step never moves the text above it, not even by half a pixel.
- 2026-12-24: Lists inside menus have a slim bar that floats over them, away from the edge and the round corners, so rows stay centered. The list fades out where there's more. The user asked for a better one than the normal scrollbar.
- 2026-12-24: Whenever an agent only waits for its sub-agents, a "Waiting" notice sits on the message box, also while its turn is still open. The user's request.
- 2026-12-24: Settings has tabs: Look, Models and Threads. Models that are turned off can't be picked by the user or by agents. New models start turned on.
- 2026-12-24: Places and Studios are pages beside the Thread, in the same calm column. Their rows sit together on one solid dark surface with thin lines between them, and there are no cards inside cards. Each row has one button and a menu. The user asked for both pages.
- 2026-12-24: A Studio's state always has a word beside its sign: the comet while it opens or plays, the hourglass while it waits, a green dot when it's ready, a moon when it sleeps, and a red triangle when it stopped. A Thread shows the state of its Studio in the title bar.
- 2026-12-24: While a Thread waits for Studio, the notice above the message box says why: who uses it, or that it's opening.
- 2026-12-24: Steps in Studio look like every other step. The last picture shows as a thumbnail in the row, and opens in full size inside.
- 2026-12-24: A click on a place opens its own page, with its facts, versions and copies. "Publish" is the only bright button there and always asks first, because players get it at once. The question says whether the game is public or in private playtest. For a public game, or when Roblox didn't say, the user has to type "confirm". The user asked for all of this.
- 2026-12-24: "Show" brings Studio in front of everything, with any question it asks, and the button turns into "Hide". The user's request.
- 2026-12-24: Publish is also in the menu of each place, with the same question first. Progress shows in a toast, because the menu is gone by then. The user's request.
- 2026-12-24: The Studios page ends with "Versions": Studio, the Rojo plugin, and each Project's Rojo. Studio has an Update button. For Rojo there's a command to copy, because updating it changes the user's own files.
- 2026-12-24: "Save" is on the place's page and in both menus. Closing a Studio that may have changes offers "Save and close" as the main button.
- 2026-12-24: Closing the app also closes the Studios it opened. If one may have changes or an agent uses it, the app asks first: "Save all and close", "Close without saving" or "Cancel". The user's request.
- 2026-12-24: The Studios page also lists each Rojo, with its port, who is connected, and Start or Stop. It sits between the Studios and the versions, because it's about the same places. The user's request.
- 2026-12-24: Memory is a page of its own: rules first, then what is good to know, then plans. Suggestions from Claude notes are reviewed on one page with checkboxes, and what was left out is listed too. The user asked for it.
- 2026-12-24: In the memory editor, the first field takes a request, and an agent changes the text below it. Undo brings the old text back, and only Save keeps it. The user asked for it.
- 2026-12-24: An opened step that read files or notes shows their names side by side, without a background. The whole path, or a line about the note, is in a tooltip. The user asked for it.
- 2026-12-24: In the sidebar, finished Threads stand at the top, and working ones at the bottom, right above Settled. The working ones never scroll away. A finished Thread is one line: its name and the time. The branch is in its tooltip. The user's request.
- 2026-12-24: The message box has one plain color. Its gradients are gone, and only its thin lit edge stays. The color has 30% opacity with a light blur, so what is behind it shows through. The user's request.
- 2026-12-24: A small model names each Thread after its first message. In the empty message box, a suggestion for the next message stands where the placeholder is, and Tab writes it. The user's request, after T3 Code.
- 2026-12-24: A conversation is up to 840 px wide ("Comfortable", before that 720), 1080 px ("Wide") or as wide as the window ("Full"). It's in Settings, under Look. Agent messages still stop at 84% of it. The user's request.
- 2026-12-24: Nothing in the sidebar jumps. Threads glide between the lists, headings fold in and out, and the pixel circle keeps its place until a list needs the room, then it glides. The user asked for it.
- 2026-12-24: A right click on a Thread opens the same menu as its title. The web view has no menu of its own, so a right click anywhere else does nothing. The user asked for it.
- 2026-12-24: The sidebar only has New Thread, Places and Studios above the Threads. Search, Memory and Settings are in the command menu (Ctrl+K). The user's request.
- 2026-12-24: Designs have a page of their own. A Design gets the whole window: the device in the middle, a floating bar for how it's shown, and what can be set on the right. Beside a Thread, the settings are below it. The user asked for clear state control, parts and comments.
- 2026-12-24: While an agent saves a Design, the last version stays on screen until the new one is there, so it never flickers.
- 2026-12-25: The pages in the rail have the app's own two-tone icons that move, instead of HugeIcons. The user chose them from two sets.
- 2026-12-25: The code editor opens as a large window over the app, not as a page, so the Thread stays where it is. Language servers only run while a file of theirs is in front.
- 2026-12-25: Selected code shows a small Mention button. In the message box it is a tag with the file and its lines.
- 2026-12-25: Comments on code sit between the lines, and go to an agent all at once through the message box, so the user can still add to them.
- 2026-12-25: Following an agent ends as soon as the user goes somewhere else, and never interrupts someone who types.
- 2026-12-25: In a Markdown preview the words are quiet, and what stands out in them is white. The user chose it.
- 2026-12-25: A place shows the way from its files to Studio to its players, as stops with a line of pixels between them. The line only moves while something is on its way.
- 2026-12-25: The Studios page has one desk for each Studio that may be awake, so free ones are visible too. Versions take one quiet line.
- 2026-12-25: Memories are a map. Lines come from rare words two memories share, so nothing has to be written down for them. The list stays one click away.
- 2026-12-25: Settings have icons at the edge, with names in tooltips. A setting that changes a look is chosen from pictures of it.
- 2026-12-25: 3D groups look like folders with sheets, never with a picture of a model. The user asked for it.
- 2026-12-25: Selected text of a Thread shows a small Quote button. Several quotes fit into one message, each with its own answer.
- 2026-12-25: The focus ring only shows while someone goes through the app with Tab. After a shortcut there's none.
- 2026-12-25: What's chosen from pictures gets a lighter surface and a small check, never a white border. The user found that too loud.
- 2026-12-25: A yellow pencil marks a Thread with a message that wasn't sent.
- 2026-12-25: The Project opens a window with all Projects and what goes on in them, instead of a menu.
- 2026-12-25: A sub-agent has one small square for each of its steps, so a long job looks like one.
- 2026-12-25: What floats over a 3D model stands on a solid bar, because its sky can have any color.
- 2026-12-25: A choice that shapes the whole Project, such as Blender or native code, is asked once in a window with a picture, what speaks for each and what against it. It can always wait: “Decide later”.
- 2026-12-25: What an agent does right now is a trail: small blocks in the background, scattered and a little tilted on both sides of the conversation, with a dotted path behind the text. Each step has another shape. Its color says how it stands: green is done, blue is worked on, yellow waits, and an outline without color is still to do. The colors are very calm, and only the current step says its state in words. A click goes to where a step began, and a soft light goes on and off twice under what belongs to it. Only medium and large work has one. The user found the first version too large and too visible.
- 2026-12-25: Nothing fades by itself being transparent when it has text: the text would move by a pixel at the end. Pages appear from under a cover, and windows stand on whole pixels.
- 2026-12-25: The page of a Design is chosen above its preview, whatever the panel shows. Situations only say what happens on that page. The user's rule.
- 2026-12-25: A Design moves between the side panel, its page and the full screen without opening again. The full screen looks like the code editor's window.
- 2026-12-25: A comment on a Design has a status that agents keep: to do, working, waiting for you, done. Sending comments asks which Thread gets them, with the one that worked on the Design last on top. They go into its message box, attached like a playtest, and what's already written there is never lost without a question. The user's request.
- 2026-12-25: To do and done are pixel icons too: a broken ring, and a green disc with the check cut out. Both stand still. The user's request.
- 2026-12-25: The preview of a Design touches both sides, without a gap. The user's request.
- 2026-12-25: A Design on a line of its own at the end of an agent's message is a card with its picture. A click opens it beside the Thread.
- 2026-12-25: Pointing at a step of the trail, at its block or its words, lights up its paths. The steps on the left keep more distance to the text. An icon in the header shows the whole plan as a list. The user's request.
- 2026-12-25: What moves all the time never keeps the page busy. Backgrounds are painted in a worker, pixels and the light over a running step share one clock, and glides run without the page (`transform` only, replacing instead of adding up).
- 2026-12-25: Agents can show pages of HTML in the conversation. The app gives them only its font and colors, and never a layout, because each page should look like its subject. A page stands directly on the background, with a small title above it. The user's request, after T3 Code.
- 2026-12-25: The address bar of the browser shows the working pixels while an agent uses the page.

- 2026-12-25: The welcome is the one loud place in the app. A world of small cubes (`packages/viewer/src/world`) opens with the app's sign, bursts, and becomes a greeting that's a landscape of its own, with pieces of games flying around it. The first version, a plain word above the text, was too simple for the user. Between steps the cubes form something else first (galaxy, tornado, sea, globe, warp, helix), a different one for each step. Words come out from behind blocks of pixels. Without motion, everything is simply there.
- 2026-12-25: Each page explains itself the first time it's opened: a few pictures of cubes with one or two sentences, then a light on the real button to begin with. Settings › Info brings the welcome and the tours back.

- 2026-12-25: Pressing Next while the cubes are still on their way takes them straight to the next shape. The cubes have their own clock, so a busy PC slows them down instead of skipping what they do.
- 2026-12-25: Adding a game is a page of its own (`/new`), in the direction of the welcome: one question for each step, and the cubes show what someone points at. Both share `welcome/stage.tsx`. It remembers every answer, so whoever closes the app halfway goes on there. How 3D models are made is asked until there's an answer or a “Decide later”. Changing it later is a small window with the same choices.
- 2026-12-25: “Decide later” leaves the question in sight. Until it’s answered, the start page and the 3D page have a card with the cubes, and every other page has a small row at the bottom of the sidebar, never both. It leads to the same step on `/new`, and back to where the user was. The user’s request.
- 2026-12-25: A Project can be removed from the app, in the Projects window: a button below, or a right click on its row. No file is deleted, and its Threads, issues, places and playtests are kept, so adding the folder again (or “Bring it back” right after) restores all of it. The question names the folder, and its button isn’t red, because nothing is lost. The user’s request.
- 2026-12-25: Closing the window leaves the app running beside the clock, and a setting turns that off. The icon is the bare cube, drawn for each size, with a lavender dot while agents work and an amber one when someone needs the user. A left click opens the app.
- 2026-12-25: A right click on the icon opens a menu of our own: the cube and what’s going on, up to five Threads with those that need the user first, each plan’s limits in one line, and New Thread, Settings and Quit. It opens where the pointer is, not where Windows says the icon is, because the user’s taskbar is another program’s, at the top.
- 2026-12-25: The plans in the sidebar are a Peek: pointing shows every limit, a click keeps it open. A line in each meter shows where even use would be, and “Used up around …” only shows when that’s before the reset. Banked resets are plain lines, never boxes.
- 2026-12-25: Windows’ notifications only come while the user isn’t in the app: when an agent asks, when a Thread is over with all its sub-agents, at a usage limit, and when an agent calls `notify_user`. They say which question or what came out, and a click opens the Thread.
- 2026-12-25: A Project can have a picture of its own, by a click on the one in the Projects window. Otherwise it has its game’s.
- 2026-12-26: The app updates itself, and always asks first. A new version is told once in a toast, and after that only by a dot at Settings. One window says what’s new and has one button at a time: load, then restart. While agents work it can only be loaded.

## Open questions

- The look of each kind of tool call will be settled in the real app, where all of them can be seen.
- 2026-12-26: The goal a user gives with /goal stays in view: a strip above the message box says it, how often it was checked, and opens to all of it and what's still missing. The conversation says when it's set and reached.
- 2026-12-26: Comments on a 3D model ask who gets them, like those on a Design. The agent that leads the work comes first, because sub-agents often have to read everything again. They're sent right away, with their pictures.
- 2026-12-26: Every strip above the message box is 52 px high, of which the lowest 14 lie behind what comes next. Its words are centered in the rest, never pushed down to the edge.
- 2026-12-26: A message the agent hasn't read has "Send now" as a word, not an icon, because it's looked for when something seems stuck.
- 2026-12-26: Pictures have one menu everywhere, on a right click: copy, copy the path, save, show the folder. In full size, Copy and Save are buttons. Cards that have a menu of their own keep it. The user's request.
- 2026-12-26: Two sounds, one family: finished ends on rest, and needs-you lifts like a question. They play also while the app is in front, and Windows' own notification is silent then. The user's request.
- 2026-12-27: What makes the pictures of a Thread is chosen in a strip above the message box, like a question, with the price on the right of each model. The recommended one stands first and is chosen already. Without a key, it leads to the settings. The user's request.
- 2026-12-27: A step that made a picture is closed like any other. The picture shows small in its row, and opens with the model, its settings, the cost, the prompt and what it was made from. The user found it open from the start too much.
- 2026-12-27: Details stand beside a Thread, as wide as the sidebar and as high as the side panel, on the same simple glass, and take their room from the conversation. The side panel takes their place while it's open. Everything in them is one line: an icon, a name, and what's new about it. Lists stop at three, and “See all” opens the rest in the side panel. A part without anything to say isn't there, and the user chooses which ones may show. The user's requests, after T3 Code.
- 2026-12-27: While the details show something, such as background jobs, the goal, the workflow, the steps or the sub-agents, the message box doesn't say it again. It keeps what holds the Thread up and what somebody has to answer. A question folds away to one line, so the conversation can be read before it's answered. The user's requests.
- 2026-12-27: In the message box, a number is always a number. Answers of a question are chosen with Alt and a number, or by a click. The user's rule.
- 2026-12-27: What's announced about Codex resets stands with the Codex limits, with a link to codex-resets.com, which asks for one wherever its data is shown.
- 2026-12-27: A 3D model that waits for a review never shows a progress bar over itself. How far one is only shows once its agent said it. Until then there's the step its Thread is at.
- 2026-12-27: Questions of a Delegate never reach the user. They go to the agent that started it, and only show as a step in its Thread. An OK for an action still comes from the user, because no agent may give another one more rights. The user's rule.
- 2026-12-27: Small pictures of 3D models are never drawn in the app's own window. The hidden browser does it, for what's in view first.
- 2026-12-27: A right click on 3D in the rail marks all models that wait for the user as done. Nothing is approved, comments stay, and no agent is told. The user's request.
- 2026-12-27: Gemini looks and works like Claude and Codex everywhere: its own sign, its models in the picker, its limits in the sidebar, the tray and the details. The interface says Gemini, and Antigravity only where the user has to sign in or install it. The user's request.
- 2026-12-27: The details show only sub-agents that work or need the user. Finished ones are one line that leads to all of them. A background job shows its command below its name, and all of it with a click. They're 304 px wide instead of 264. The user's request.
- 2026-12-27: Scheduled tasks are a page of the settings, by Project, and in the details of the Thread they belong to. One opens in place of the list, with Save always in view. A run begins with an outlined message that has the task's name, like one from another agent, because the user didn't write it just then.
