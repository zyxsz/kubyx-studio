# Kubyx is a kind of Thread, and its skills are texts of the app

Kubyx, the app's own game maker, is the agent of a Provider with a character in front of what every agent is told. It isn't a third Provider, so it runs on any model, and models can still be chosen for each Thread. The Delegates of a Kubyx are Kubyx too, with a shorter character for one task. One of its Delegates may lead a part of a big plan and have Delegates of its own, but theirs may not.

Its skills are Markdown files in `apps/server/src/kubyx`, loaded with one tool of the app. Claude's own skills would need a folder on disk and only work for Claude, and Codex shares its skill folders between all Threads. This way both read the same text, and only a line for each skill is always in the context.

Tools that most Threads never use are marked `rare`. Claude and Codex see their names and load the rest when they need it.

Working without the user is a state of the first Thread that counts for all below it. While it's on, questions are answered with "decide yourself", because one open question would otherwise stop a whole night. Usage limits and restarts were already handled by the app, so no agent has to build a loop.
