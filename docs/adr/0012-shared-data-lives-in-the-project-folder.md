# What a Project shares is kept in its .kubyx-studio folder

Memories, plans, issues, places and the ids of uploaded pictures belong to the game and not to one person. So they’re files in the Project, and whoever gets the Project gets them. This changes where the data of 0009 and 0010 is shared, and not how agents use it: they still go through the app’s tools.

The app’s database and the memory engine stay as the working copy, because agents ask for them many times in a turn and need a search. `apps/server/src/shared` keeps both the same. It writes a quarter of a second after a change, and looks for changes from outside every 2.5 seconds.

## Rules

- A file that was changed from outside counts more than the app’s copy.
- Each issue, plan and memory is a file of its own, so two people rarely change the same one.
- Threads, who’s on an issue, the canvas, playtests, settings and keys stay on the PC. In an issue’s history, a file only says whether it was the user or an agent.
- When the folder, or all files of one kind, are gone at once, they’re written again. A single missing file means it was deleted.
- A file with the marks of an unsolved merge isn’t read or written until someone solved it.
- When two issues got the same number, the older one keeps it. Every PC decides that the same way.
- The app never commits anything.
