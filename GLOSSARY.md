# Kubyx Studio

A Windows desktop app where people create Roblox games by directing AI agents. It works alongside Roblox Studio rather than replacing it.

## Language

### Work

**Project**:
One Roblox experience and everything made for it, kept in one folder on disk. A Project can contain several Places.
_Avoid_: Game, workspace, repo

**Place**:
One Roblox place belonging to a Project's experience.
_Avoid_: Map, level, scene

**Thread**:
One ongoing conversation with an agent. It belongs to exactly one Project and uses exactly one Provider.
_Avoid_: Chat, session, conversation

**Settled**:
A Thread that's put away because its work is over. It stays readable, and a new message brings it back.
_Avoid_: Archived, closed, deleted

### Agents

**Provider**:
A service whose agent does the work in a Thread: Claude, Codex or Gemini. Gemini's agent is Google's Antigravity, but the interface says Gemini.
_Avoid_: Model, vendor, engine

**Steer**:
To send a message that redirects an agent while it is still working.
_Avoid_: Interrupt (which stops the agent)

**Details**:
The slim column beside a Thread with what belongs to it but isn't said in it: its changes, helpers, creations and limits. It makes room for the side panel.
_Avoid_: Info panel, inspector

**Trail**:
The steps an agent laid out for what it does right now, each with a state. The user sees them beside the Thread.
_Avoid_: Plan (which has issues), to-do list, tasks

**Scheduled Task**:
A prompt that agents work on by themselves: again and again, at a time of day, once, or when a request comes in. Each time is a run.
_Avoid_: Automation, routine, cron job, loop

**Queued Message**:
A message held back until the agent finishes its current work, instead of steering it.
_Avoid_: Follow-up, draft

**Access Mode**:
How much the agent in a Thread may do without asking: Ask, Auto or Full Access.
_Avoid_: Permissions, sandbox

**Delegate**:
A Thread that an agent started to hand over a task. It can use another Provider, reports back when it's done, and the user can take part in it.
_Avoid_: Worker, child, task

**Subagent**:
A Provider's own helper inside a Thread. The user can follow it, but only its agent talks to it. The interface calls Delegates and Subagents together "sub-agents".
_Avoid_: Delegate (which any Provider can be)

**Kubyx**:
The app’s own game maker: the agent of a Provider with a character and App Skills. The user chooses between it and the plain agent when a Thread starts.
_Avoid_: Bot, persona, assistant

**Lead**:
A Delegate that runs one part of a big plan and has Delegates of its own. Only Kubyx starts one.
_Avoid_: Manager, sub-orchestrator

**Works alone**:
A Thread whose user is away. Nothing in it waits for them until they’re back.
_Avoid_: Autonomous mode, overnight mode

**App Skill**:
Built-in instructions that teach agents to use Kubyx Studio's own tools. Kubyx loads them by itself. Some are for every agent, and the user can tag those with $, such as $bring-designs.
_Avoid_: Plugin, tool

**Game Dev Skill**:
Built-in instructions that teach agents a Roblox development practice, such as saving player data.
_Avoid_: Plugin, template

### Memory

**Project folder data**:
What belongs to a Project and not to one person, kept as files in its `.kubyx-studio` folder: memories, plans, issues, places and the ids of uploaded pictures.
_Avoid_: Export, backup

**Memory**:
One thing every agent of a Project should know, whichever Provider it is from: a rule, a fact or a plan.
_Avoid_: Note, knowledge, context

**Note**:
What Claude Code wrote down for itself outside the app. The app reads notes and never changes them.
_Avoid_: Memory (that is the shared one)

### Work

**Issue**:
One piece of work on the game that one agent can finish in one go, with a spec, a status, a priority and a number.
_Avoid_: Ticket, task, todo

**Plan**:
Issues that belong together, in the order they should be done, with a brief that every agent reads first. It's either a feature of the game, or a piece of work such as "Overnight fixes".
_Avoid_: Epic, project, milestone

### Roblox

**Place**:
One Roblox place of a Project's game, on Roblox or as a file. Agents open it in Studio.
_Avoid_: Map, level, world

**Managed Studio**:
A Roblox Studio that the app opened itself, hidden. Only these are ever put to sleep, restarted or closed by the app.
_Avoid_: Instance, worker

**Playtest**:
One run of the game, by an agent in Studio, or by the user on Roblox. The user's own ones are kept, with the comments they wrote while playing.
_Avoid_: Test (which can also be code)

### Creations

**Design**:
A game interface that runs in the app from its real Luau, for the user to judge before it's built into the game. The user changes it by asking an agent.
_Avoid_: UI, mockup, screen

**Page**:
One of several screens a Design shows, one at a time, such as the buttons of a kit. The user changes it above the preview.
_Avoid_: Situation (which is something that happens on a page), tab

**Variant**:
One way a Design or a 3D Model could look, or a Sound could be. All variants of a Design show the same state, and the user chooses one.
_Avoid_: Version, option

**Situation**:
Settings of a Design that belong together, such as a new player, or many toasts at once. It belongs to a Page and never leads to another one.
_Avoid_: Preset, scenario

**Part**:
A piece of a Design that can be looked at alone, such as the mission card of the HUD.
_Avoid_: Section, component

**Sound**:
One thing one hears in the game: an effect, an ambience or music. It has Variants, and the user chooses one.
_Avoid_: Audio, SFX, clip

**Cue**:
Where a Sound plays in an animation of a 3D model: the moment its hit lands, how loud and how fast.
_Avoid_: Marker, event, trigger

**Design Kit**:
What every interface of a Project has in common: its rules, colors, fonts and pieces, and pictures of the Designs the user decided on.
_Avoid_: Design system, style guide, theme

**Port**:
To build an approved Design into the game: its components move to the game's own files and get the real data. From then on, the Design runs from there.
_Avoid_: Export, convert

**3D Model**:
A piece of 3D work, from a small prop to a huge map, whose original is a Blender file or a script. It’s a map, an object, or an entity, which is something alive.
_Avoid_: Model alone (ambiguous with AI models), asset (what Roblox calls an upload), mesh

**Native code**:
How a Project makes its 3D Models without Blender: an agent writes a script with three.js and the app’s own library. The other way is Blender.
_Avoid_: Procedural, generator, three.js (which is only what it uses)

**Review**:
When an agent asks the user to look at a 3D Model or its animations. The user marks each as good or not, comments on parts and frames, and sends all of it at once.
_Avoid_: Approval (which is a yes to an action), feedback round

**Feedback**:
What could be better about the app itself: noticed by agents while they work, written by the user, or counted from its tools. It stays on the PC until the user exports it as one file.
_Avoid_: Report (which a Delegate gives), bug, memory (which is about the game)

**Editor**:
The window where the user reads and writes the Project’s files. It belongs to a Project, and remembers its tabs.
_Avoid_: IDE, code page, file viewer (which only shows one file from outside the Project)

**Mention**:
To put a file, or some lines of it, into a message, so the agent knows exactly what is meant.
_Avoid_: Attach (which is for images), quote
