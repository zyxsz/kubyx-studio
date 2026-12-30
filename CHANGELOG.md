# What's new

The app shows the part of its new version before it updates, so this is written for the people who use it.

## 0.2.11

- **The app no longer fills up the memory.** With many 3D models in a Project, each changed issue or memory made it read all of them, sometimes many gigabytes at once. Now it only reads the few small files it needs.
- **Long conversations need far less memory** when you open their details, or when an agent with a goal ends a turn.
- **Codex keeps no memories of its own** in Projects where the app keeps them, so nothing is remembered twice. Outside of the app nothing changes.

## 0.2.10

- **Closing the app no longer locks you in while it saves.** It says that Roblox is saving and when that takes unusually long, and “Close without saving” works the whole time.
- **Designs move smoothly.** Menus, windows and tooltips open with many more pictures per second, and look the same as before once they stand still.
- **Designs open much faster**, most of all from the second time on. A large game took ten seconds or more before.
- **The app needs far less memory after hours of work.** Conversations that nobody reads and no agent works in are put away, and come back when you open them. When this PC is nearly out of memory, no further Studio is opened.
- **Agents don't get stuck waiting for Studio.** A place that's closed goes to the next agent right away. A copy of a place is made in the background, also while another agent works in it.
- **Comments on maps show the same view again**, also after the map changed. Agents can look at a map from a player's eyes, wherever they want.
- **Large maps aren't white anymore** in the light of the game, and fog looks like in Roblox. The floor's grid no longer shines through wide models, and flat effects don't turn the picture black.
- **Approved animations stay approved** when only something else in the file changed.
- **Pictures from Studio wait** until new models and textures have loaded.
- **Playtests always use your test save**, also when an agent skips the title screen.
- **Uploads take whole folders**, and Designs show mirrored pictures.

## 0.2.9

- **New sounds show up right away.** Cards in a conversation said “These sounds were deleted” although the sounds were there, and the 3D page didn't show them on the animation. Nothing was lost: they're all there again.
- **3D models keep their colors** when parts of them are linked from another Blender file. Those were white before.
- **Stopping a background job is checked**: the app only says it stopped once it did, and a stopped Blender script takes along what it started.

## 0.2.8

- **Sounds and music for your game.** Agents make effects, ambience and music, in several variants. You hear them right in the conversation and choose the best one, or say what should be different. All of them are on the new Sounds page.
- **Hear them on your animations.** On the 3D page, each sound lies at its frame below the animation. Try the variants while it plays, drag a sound to another frame, or make it louder.
- **GPT-6.3 Astra does the listening.** An agent can hand it a whole job: it looks at the animation, makes the sounds, listens to them, repairs what isn't right, and puts every hit on its frame.
- **Codex or ElevenLabs makes them.** Codex is part of your ChatGPT plan. With a key from ElevenLabs, you get SFX v3 and music with singing, and the settings show the account, the credits that are left and when they renew.
- **Into the game**: the sounds you chose are uploaded, and your models play them on their frames.
- **No more “3D model” windows in Alt+Tab.** Taking pictures of 3D models, Designs and pages left empty entries there. Those from before go away when Windows restarts.
- **Scripts in Studio stay up to date**: when Rojo stops while an agent works, the app connects it again before the agent goes on. If that isn't possible, the agent hears why, and a playtest says which scripts are old.
- **Studio asks less.** Old recovery copies are put away instead of blocking a hidden Studio, and nothing of them is deleted. A place that was only looked at no longer counts as changed, and a save counts once Roblox has it.
- **A Studio you closed is gone from the list**, and one that crashed can be closed there.
- **Your playtests are noticed again** when Roblox was still waiting beside the clock.
- **Scrolling inside a box in a conversation** no longer moves the conversation.
- **Designs run more of your game's own interface**: modules kept with the client scripts, and those that load others with `require("./Name")`.
- **Agents change one passage** of a plan and its issues without writing everything again. When you or an agent edit the files of issues by hand, that counts right away.
- The browser beside a Thread no longer opens a page twice at the same moment, and gets a fresh start when it doesn't open.

## 0.2.7

- **Scheduled tasks**: agents work by themselves at a time of day, again and again, once, or when another program sends a request. Each run gets a new Thread, or they all go on in one. Set them up in the settings, or just ask an agent, such as “come back when the limit for pictures resets”. The app has to be open for it, and the PC awake.
- **A command can decide first** whether a scheduled task runs, so nothing of your limits is used when there's nothing to do.
- **Your PC stays awake** while an agent works, or waits for a limit that resets in the next 6 hours. You can turn that off in the settings, under Threads.
- **The details beside a Thread** are a little wider, show the command of each background job, and all of it with a click. Finished sub-agents no longer take the place of those that work: one line leads to them.
- Agents can stop a command they started in the background.
- Agents know that Studio goes to sleep when nobody uses it, so they don't leave work running in it that then stands still.

## 0.2.6

- **Nano Banana 3 with your own Google key**: put a key from Google AI Studio into the settings, under Images. It costs about 3 cents a picture, makes transparent backgrounds and up to 8K, and doesn't have Antigravity's limit. The key's project needs billing. A spending limit, $10 at first, stops it at 90 % until you reset it in the settings.
- **When Google's limit for pictures is used up**, the app says when it resets: in the agent's message, and as “Pictures” with your Gemini limits. A picture Google refuses is also tried again a few times first.
- **Your limits are shorter to read**: those of a single model, such as Fable, aren't listed anymore, and the list scrolls when it doesn't fit.
- The menu beside the clock no longer shows scrollbars around itself.

## 0.2.5

- **Gemini works in your Threads too**, beside Claude and Codex, with everything they can do: all tools of the app, questions, goals, sub-agents, going back and forking. It uses your Google plan through Antigravity's `agy`. Sign in there once, and its models are in the list.
- **Pictures on your Google plan**: Nano Banana, through Antigravity, beside Codex and OpenRouter.
- **Details beside each Thread**: branch and changes, steps, sub-agents, Designs, 3D models, limits, context and how busy your PC is. Ctrl D shows and hides them, and “…” chooses what's in them. They make room when the side panel opens.
- **Agents no longer wait for Studio.** When another Thread uses it, an agent hears that after 20 seconds, goes on with something else, and gets a message when it's its turn. Looking at the game works beside others.
- **Agents can work with your other Threads**: list, read, write to them, start new ones, rename them, put them away, and change their model or effort. They never get more rights that way.
- **Agents can change how hard their sub-agents think**, also while those work.
- **Codex resets that OpenAI announced** show with your limits, from codex-resets.com. Agents see them too, with your banked resets, so they stop telling you that Codex is over. Your Gemini limits are there as well.
- **Scrolling up in long Threads no longer jumps**, and a Thread no longer disappears when you send something.
- **You can type numbers in your answer to a question.** Alt and a number chooses one of the answers. A question also folds away, so you can read the conversation first.
- **Less above the message box**: what the details show already isn't repeated there.
- The 3D page only shows Blender when the app itself runs it for that model, says what the agent does when it works elsewhere, such as in Tripo, and shows no progress bar over a model that waits for you.
- Steps that said nothing no longer show an empty box, and pictures stay closed until you open them.
- A copy of a place connects to the Rojo project beside it right away. A place with nothing to save can be opened again. FBX and GLB files upload many at once.

## 0.2.4

- **Agents can make pictures**: icons, thumbnails, textures and concept art, also from pictures you give them. In each Thread you choose once what makes them: Codex on your plan, or one of about 65 models on OpenRouter, such as Nano Banana 3. Your key goes into the settings, under Images.
- **What pictures cost** is kept: in the settings, on each picture, and for agents that you ask.
- **Pictures from Codex can be opened** in the conversation, with what they were made from.
- **F3 takes a photo while you walk through a map**: of the whole view or a part of it, with a comment.
- **The 3D page no longer slows the app down.** Its small pictures are drawn in the background, and only the ones you look at.
- **Sub-agents don't ask you anymore.** Their questions go to the agent that started them. When something needs your OK, such as a command in the Access Mode Ask, you still see it.
- **Sign in to MCP servers** in the settings, or switch the account, such as for Tripo.
- **Emojis**, if you like: a setting under Threads lets Kubyx use them in its messages.
- **Right-click 3D** at the side to mark all models that wait for you as done. Agents aren't told.
- **Comments on 3D models keep the exact camera**, so agents can compare before and after from your view. Comments you write while walking now have the right direction.
- **Finished .glb files keep their own frame rate**, such as 60 frames a second.
- **Designs** can show pictures that aren't uploaded yet, and agents can look at them in any window size.
- Saving 3D models no longer fails when Windows holds a file for a moment.
- In a playtest, Escape no longer leaves Roblox's own menu open.

## 0.2.3

- **Send now.** A message that Claude hasn't read yet has this button. Claude reads it right away, and the command or tool it was busy with goes on in the background.
- **Your own Studio always comes to the front.** A hidden Studio that slept could keep the keyboard, so the one you opened looked frozen. A hidden one that asks something doesn't sleep anymore, and the agent tells you about the question.
- **Update while agents work.** They pause, and go on by themselves in the new version.
- **Agents can set and change the goal** of a Thread themselves when you ask them to, Claude and Codex.
- **Sounds** for when a Thread is finished and when an agent needs you. Both can be turned off in the settings.
- **Open with Windows**, in the settings. The app then waits beside the clock.
- **Agents can publish**, but only after you said yes, every single time.
- **Agents can start and end your own playtest**, and work on your comments while you still play. Ask them for it.
- **Uploads to Roblox never ask anymore**, in no Access Mode, as long as they cost nothing.
- **Saving a place no longer holds an agent up.** Roblox needs about 40 seconds for it, and the agent goes on meanwhile. The app also knows now when publishing is really over, and Studio leaves your screen as soon as it's on its way.
- **Right-click any picture** to copy it, copy its path, save it or show its folder. In full size, there are buttons for it.
- **Links open 3D models and Designs beside the Thread**, set to one variant, animation or frame, also from the pages agents show you. Agents can open one there when you ask.
- **3D models that sub-agents make are listed beside your Thread**, with the ones being made on top.
- **A plan only starts when you say so.** Talking about it or changing it no longer sets agents to work.
- **Memory:** agents read all of your rules again, not only the first 40 of the alphabet. They also look back after larger work and save what the next one should know.
- Agents keep to the language of the app, also in long conversations.
- Models that hover are shown above the ground, and pictures of an animation show all of it, with its effects.
- Pages in the conversation can play videos from your PC.
- Exporting feedback starts a new list, so nothing is passed on twice.

## 0.2.2

- **Your goal stays in view.** What you give Claude with /goal is above the message box, with how often it was checked and what's still missing. You can end it there.
- **A goal no longer burns your limit while sub-agents work.** Before, Claude woke up again and again just to say that it's waiting.
- **Comments on 3D models ask who gets them**: the agent that leads the work, the sub-agent that made the model, or another Thread.
- **Auto uploads to Roblox without asking**: models, pictures and new versions of them, as long as they cost nothing. Publishing, deleting, passes, products and settings still need your yes.
- **Agents can show you a Studio** when you ask for it, and a hidden Studio makes no sound.
- **Memory never holds a Studio back anymore.** Only the number you set in the settings counts.
- A Studio that slept draws itself again when you show it, so it shouldn't stay white.
- Pictures of 3D models no longer hang or fail when two agents take one at the same time.
- In a playtest, walking somewhere only counts once the character is really there.
- When something is refused because you're away, the app tells you right then.
- A search that found nothing no longer looks like a mistake.

## 0.2.1

- **Threads always open.** With several things live at once, a Thread could stay empty forever.
- **Long commands run in the background**, for up to 12 hours, also after the agent ended its turn: exports, bakes, builds. You see them above the message box and can stop each one, and the agent goes on by itself when they're over.
- **Nothing holds an agent up anymore.** A command moves to the background after two minutes, and a Blender or a tool that hangs is ended.
- What you answered to a question can be folded away.
- **Auto decides by itself.** It no longer stops to ask about every file outside the Project. While you're away, nothing waits for a yes.
- **"Show" works on a Studio that sleeps**, also on a slow PC. Before, it could fall asleep again right away.
- When a place is gone from its Studio, it's opened again by itself. Agents can also reopen one, such as for a new plugin.
- A Project that brings memories along gets them set up by itself, and Claude's own notes stay out of it.
- New games no longer start without their interface when a folder reaches the player late.

## 0.2.0

- **The app updates itself.** It tells you when there's a newer version, shows what's new, and installs it when you say so. Never while an agent works.
- **When Roblox Studio doesn't answer, the app says why.** It names the switch in Studio that has to be on, and no longer waits without a word.
- The first Roblox Studio always opens, however little memory is free. Only more of them at once wait for memory, and the app says so.
- Before a newer version changes your data, it keeps a copy of how it was.

## 0.1.0

The first version to try.
