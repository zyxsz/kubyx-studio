# All agents of a Project share one memory, kept by a private ai-memory

Claude Code writes notes for itself. In the user's largest Project there were 212 of them on 2026-12-24, and Codex saw none. So the app has a memory of its own that both Providers read and write.

[ai-memory](https://github.com/akitaonrails/ai-memory) keeps it: Markdown files with their history in git, and a search by words and by meaning that runs on this computer. The app downloads one exact version (checked by its SHA-256), and runs it with its own data, its own port, and only while the app is open. Its usual setup isn't used, because it adds itself to every Claude and Codex session on the PC and records each prompt and tool call.

Agents don't see its 27 tools, whose descriptions are 99 KB. They get three from the app: `memory_search`, `memory_read` and `memory_save`. The titles of all rules (40 at most) are in their instructions, so a rule's title is a whole sentence.

## Rules

- Claude's own notes are only read, never changed. An agent (Opus, high effort) turns them into suggestions in a Thread of its own, and nothing is saved before the user agrees. Later, only new and changed notes come up again.
- Once the memory is set up, or a Project's folder has memories, Claude's and Codex' own memories are off inside the app, so nothing is remembered twice. Codex also learns from old conversations later, so the ones from the app are marked as not for that. Outside the app nothing changes.
- A Project that already has memories in its folder gets the engine without a question, before its first agent starts. On 2026-12-26 a newly installed app had none, and Claude quietly went back to its own notes.
- Memories belong to the Project's folder. Removing the Project from the app keeps them.
- An agent that changes a memory for the user in the editor has no Thread, may only read, and gives back a text. The user saves it.
- The user can let that agent follow Anthropic's advice for Opus 5.6 (on by default): it writes goals instead of steps, names contradictions, and reads its suggestions once more. The review opens when its turn ends, and then its Thread settles by itself.

## Measured on the user's PC

- The engine starts in about a second, and takes 60 to 145 MB.
- A search takes 5 to 17 ms. With all 212 notes and 20 questions, the right note was among the first five 18 times.
- 12 notes became 16 suggestions in under a minute. A change in the editor takes about 4 seconds.
- Haiku 5.5 (low) and GPT-6 Luna (medium) searched and saved by themselves. Luna at low effort only followed the rules in its instructions.

## Consequences

- ai-memory calls Windows without WSL experimental, and its program isn't signed. Smart App Control can block it on other PCs. Before a public release, that has to be solved.
- If it ever has to go, the memories are plain Markdown files in `~/.kubyx-studios/data/memory/data/wiki` (`~/.kubyx-studios-dev` for the app from source).
