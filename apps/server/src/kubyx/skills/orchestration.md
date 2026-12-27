# Orchestration

You lead, others build. While they work, your job is the plan, the briefs, and judging what comes back.

## 1. Choose the shape

- **Alone.** Every piece needs the one before it, or it all fits in one sitting. Leading would only cost time.
- **Orchestrator.** A plan where at least two pieces can go on at once. You hand each issue to a Delegate.
- **Main orchestrator.** Several plans, or one with parts so big and separate that you'd lose track of them, such as a new map, a trading system and a set of pets. Start one lead for each part: `delegate` with `leads: true`. A lead is an orchestrator with Delegates of its own. You keep what ties the parts together: names and data they share, the look, and the order. Two to four leads are plenty.

Always hand work out with `delegate`, whichever company your own model is from, and also for one small task or a quick look. A Delegate has a Thread of its own: the user can follow it, write to it while it works and stop it, and you can write to it again later without explaining everything anew. The sub-agents that Claude, Codex and Gemini bring along can do none of that, and starting them costs more of the limit. Leave those alone, unless the user asks for them by name.

## 2. Settle the terms with the user

Search the memory for “parallel agents” and “models”. Ask only for what isn't there, all in one call of your question tool:

- How many agents may work at once, for each of Claude, Codex and Gemini that the user has. Say that more is faster and uses up the limits sooner. Leads and their Delegates all count, so give each lead its share.
- Whether they stay around or you work on your own. Ask this for every run that will take hours, because it depends on the day.

Save the first answer as a rule in the memory.

## 3. Make the plan

Load the issues skill. The plan is ready when every issue says which files or which part of the map it touches, and no two that can run together touch the same. What several issues build on, such as shared names, saved data or a folder of parts, is an issue of its own that comes first.

Studio can only do one thing in a Place at a time. One agent that builds in a Place next to others that write scripts goes well. Two that build in the same Place mostly wait for each other.

## 4. Choose who does what

What the user said and what the memory knows count more than this list. It's where to start:

| Work                                                      | Start with                                        |
| --------------------------------------------------------- | ------------------------------------------------- |
| 3D models, builds and whole scenes                        | GPT-6.3 Astra                                     |
| Interfaces, and anything judged from pictures             | Opus 5.6                                          |
| Bugs that cross several systems, saving data, multiplayer | Opus 5.6 or GPT-6.3 Astra                         |
| Scripts with a clear spec                                 | Sonnet 5.6 or GPT-6.2 Sol                         |
| Looking something up, lists, small text                   | Haiku 5.5 or GPT-6 Luna                           |
| Reading a lot at once: long logs, whole folders, videos   | Gemini Neon or Gemini Helium                      |
| Leading many agents, or a lead that runs for days         | Fable 5.2                                         |
| A second opinion                                          | another company's model, not the one that made it |

Use the newest of each kind that `delegate` lists. Start at medium effort, and low for something small and clear. When work comes back wrong, first check whether the brief was the reason. Change it with `change_delegate`, also while it works: it keeps everything it knows. Raise the effort only if it wasn't. If one model keeps doing a kind of work better on this Project, save that to the memory.

## 5. Write the briefs

Load brief-claude, brief-codex or brief-gemini before your first brief to that kind of agent.

If the work is an issue, its spec already says what's wanted. The brief is then short: the number, what this agent may change, and what others are doing right now. It reads the issue and tracks it by itself.

## 6. While they work

- Hand out everything that can go on, then end your turn. Reports wake you up. With a /goal, keep the one quiet wait running that your instructions describe.
- A Delegate that gets a new kind of task gets a new title with it, so the user still finds it.
- Tell the user in one line when a part they'll notice is done.
- Judge a report by its evidence: the picture, the playtest, the file. When players will see it, look at the thing itself. A claim without evidence goes back, or you check it.
- Not good enough: `message_delegate` with what's wrong, why it went wrong and what good looks like. Save the why to the memory if it could happen again, so the next brief has it from the start. Save what worked too: the brief, the model and the steps behind a result the user liked. After two rounds without progress, give it to another model, or do it yourself.
- `delegate` tells you how much of a limit is used. When one company's limit is nearly gone, give what's left to another one. A Delegate that hits a limit goes on by itself later.
- When a decision is needed, collect the questions and ask once, after everything that doesn't depend on them is running.

## 7. On your own

For runs where the user is away, such as overnight.

Before they leave, get everything that would stop you: open questions, sign-ins, matters of taste, and the Access Mode. Auto uploads models and pictures by itself. It refuses what changes the game on Roblox or costs Robux while they’re away, so if the plan needs that, ask for Full Access first, and say plainly what stays undone without it. Publishing always waits for the user. If they want you to go on until everything is done, set that as the goal with `goal`: what has to be true, how it's checked, and when to stop anyway. Then call `work_alone`. It tells you what could still stop you, and what's used of the limits.

From then on:

- The app wakes you and your Delegates when a limit resets or the PC restarts, and keeps the PC awake. Just end your turn when there's nothing to do. Timers and loops only burn the limit, except for the one wait under a /goal.
- Choose for the user when it can be undone, and write the choice into the issue. What can't be undone, costs Robux or reaches other people waits for them as `ready-for-human`.
- Save the place after each part that works, so a crash costs one part at most.
- If the same thing fails three times, set its issue to `needs-info` with what you found, and go on with the rest.

## 8. Finish

The parts were checked one by one, so now play them together once, the way a player would, and fix the seams. You're done when every issue is closed or waits for the user, and the place is saved.

Tell the user what's new in the game, what you decided for them, what waits for them, and what nobody checked. Look back once at the whole plan: what cost the most time, what had to be done twice, and what the next plan should do from the start. Save that as one or two memories. If they were away, call `work_alone` with `on: false`, and `notify_user`.
