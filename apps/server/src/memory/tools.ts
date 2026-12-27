import {
	type MemoryDraft,
	type MemoryKind,
	type MemoryPage,
	memoryKinds,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import type { Note } from "./notes";

/** This many of the best results come with their whole text, so the agent rarely has to ask again. */
const WHOLE = 3;
const LONGEST = 3000;
/** Claude puts longer answers into a file, and then has to read that. */
const NOTES_AT_ONCE = 36_000;

export const KINDS =
	"`rule`: how the user always wants something done, in most kinds of work. Every agent reads its title before every task. `fact`: everything else worth knowing: how something works here, a limit, a way that worked, one that failed, and what the user said about one model, menu or place. `plan`: something decided for later.";

const cut = (text: string) =>
	text.length > LONGEST
		? `${text.slice(0, LONGEST)}\n[There's more. Read it with memory_read.]`
		: text;

type Host = {
	search(
		query: string,
		limit: number,
	): Promise<{ path: string; title: string; snippet: string }[]>;
	read(path: string): Promise<{ title: string; text: string }>;
	write(memory: {
		path?: string;
		title: string;
		kind: MemoryKind;
		text: string;
	}): Promise<{ path: string; similar: { path: string; title: string }[] }>;
	forget(path: string): Promise<void>;
};

/** What every agent can do with the shared memory. */
export const memoryTools = (host: Host): AgentTool[] => [
	defineTool({
		name: "memory_search",
		description:
			"Searches what agents and the user learned about this Project before: decisions, limits, what was tried and failed. Use a few words about the topic.",
		input: {
			query: z.string().min(1).max(500),
			limit: z.number().int().min(1).max(20).optional(),
		},
		run: async ({ query, limit = 6 }) => {
			const hits = await host.search(query, limit);
			if (hits.length === 0) return "No memory about this yet.";
			const parts = await Promise.all(
				hits.map(async ({ path, title, snippet }, index) => {
					if (index >= WHOLE) return `## ${title}\n(${path})\n${snippet}`;
					const { text } = await host.read(path);
					return `## ${title}\n(${path})\n${cut(text)}`;
				}),
			);
			return `${parts.join("\n\n")}\n\nThese are notes from before. If the Project's files say something else, the files are right: then correct the note.`;
		},
	}),
	defineTool({
		name: "memory_read",
		description: "Reads one memory completely.",
		input: { path: z.string().describe("Such as facts/studio-limits.md.") },
		run: async ({ path }) => {
			const { title, text } = await host.read(path);
			return `# ${title}\n\n${text}`;
		},
	}),
	defineTool({
		name: "memory_save",
		description: `Saves something for every later agent in this Project, or corrects or removes a memory. One thing for each memory. When one is there already, correct that one with \`path\`. ${KINDS}

Worth saving:
- What the user corrected, rejected or praised, with their reason in their own words, and where else it counts.
- A way of working that got a good result, as steps the next agent can repeat: the script, the settings, the order, how long it took.
- What went wrong and the real cause, so nobody tries it again. Say what to do instead.
- Limits and odd behavior of a tool, of Roblox or of this game that took you a while to find.
- What an agent had to do twice, and what its brief should have said.
Not worth it: progress, what you just did, what the files already say, and guesses. Mark what you only concluded as that.`,
		input: {
			title: z
				.string()
				.min(3)
				.max(140)
				.describe(
					"A whole sentence that already says it, such as “Never publish the place; only the user does”. For a rule, agents see only this.",
				),
			kind: z.enum(memoryKinds),
			text: z
				.string()
				.max(20_000)
				.describe(
					"The details and why. Say when it was decided. Leave it empty to remove the memory at `path`.",
				),
			path: z
				.string()
				.optional()
				.describe("The memory this replaces, if there is one already."),
		},
		run: async ({ title, kind, text, path }) => {
			if (!text.trim()) {
				if (!path) throw new Error("Give the text, or the path to remove.");
				await host.forget(path);
				return `Removed ${path}.`;
			}
			const saved = await host.write({ path, title, kind, text });
			const similar = saved.similar.filter((page) => page.path !== path);
			return `Saved as ${saved.path}.${
				similar.length > 0
					? ` These may say the same: ${similar.map((page) => `${page.path} (${page.title})`).join(", ")}. If so, put them together in one and remove the other.`
					: ""
			}`;
		},
	}),
];

const GUIDE = `You turn the notes that Claude Code wrote for itself about this Project into memories that every agent shares, whichever company made it. The user looks at your suggestions before anything is saved.

How to do it well:
- Look at the list first and find notes that belong together. Read them together, then suggest one memory for them. Go on until every note is either in a memory or dropped.
- Keep what a new agent would get wrong without it: what the user always wants, what they rejected and why, limits of the tools, how things are made here, decisions that still count.
- Drop what no longer helps: finished tasks, old plans and numbers that were replaced, status reports, things that were removed, what the files show anyway. When two notes disagree, the newer one counts.
- When a note names a file, a tool or a number you can check quickly in the Project, check it. Don't change any files.
- Lose no detail that matters. Exact ids, paths, numbers, names and the user's own words stay as they are. Keep dates of decisions.
- Write for any agent: say “the agent”, not “Claude” or “me”. Leave out what only works in Claude Code, unless the text says so.
- ${KINDS}
- Agents see the titles of rules before every task. So a rule's title is a whole sentence that already says it, and only what matters in most tasks is a rule: about 30 at most. Everything else is a fact, and gets found by searching.
- A memory is about one topic. Better one good page than five small ones, but don't mix topics that nobody would search for together. In the end there are clearly fewer memories than notes.
- Suggest in batches of 10 to 20 memories, so the user can follow. At the end, say in two or three sentences what you kept, what you dropped, and what you weren't sure about.`;

/**
 * What fits this work from Anthropic's advice for Opus 5.6. The user can turn it off.
 * https://claude.dev/blog/getting-the-most-out-of-opus-5-6/
 */
const BEST_PRACTICES = `Write the memories for the newest models, which do best with a clear goal and little ceremony:
- Say what counts as good and how to tell, and leave the way open. Keep exact steps only where the order, a tool or something the user insisted on needs them.
- Say how much checking is enough, and when it has to be more, such as for something risky. A bare “test everything” makes them check far too much.
- Leave out rules that only fix habits of older models, and old rules about how to write, such as “sacrifice grammar”. If the user asked for one themself, keep it.
- Which model or effort suited a task doesn't carry over to newer models. Keep it only with the model's name and the date.
- Make clear what the user said and what an agent only concluded.

Work this way:
- Note where the notes contradict each other or the Project's files, and tell the user at the end which ones and what you chose.
- Your first complete version is a draft. When no notes are left, go through all your suggestions once, like a picky agent that's new here: could it act on this without asking? Is something in there twice, too vague, or in the wrong kind? Fix what's weakest with memory_propose. One round is enough. If nothing is wrong, change nothing.`;

/** Only for the agent that goes through Claude's own notes. */
export const syncTools = (host: {
	notes(): Promise<(Note & { isCovered: boolean })[]>;
	pages(): MemoryPage[];
	/** Gives back the notes that are left. */
	propose(draft: {
		memories: Omit<MemoryDraft["memories"][number], "id">[];
		dropped: MemoryDraft["dropped"];
		remove?: string[];
	}): Promise<string[]>;
	bestPractices: boolean;
}): AgentTool[] => [
	defineTool({
		name: "memory_notes",
		description:
			"Without `names`, explains what to do and lists the notes that are left. With `names`, gives you those notes completely.",
		input: { names: z.array(z.string()).max(60).optional() },
		run: async ({ names }) => {
			const notes = await host.notes();
			if (!names?.length) {
				const left = notes.filter(({ isCovered }) => !isCovered);
				const pages = host.pages();
				return [
					GUIDE,
					host.bestPractices && BEST_PRACTICES,
					pages.length > 0 &&
						`# Memories that exist already\nTo change one, pass its path as \`page\`.\n${pages.map(({ path, title }) => `- ${path}: ${title}`).join("\n")}`,
					`# ${left.length} notes\n${left.map(({ name, about, text }) => `- ${name} (${text.length} characters): ${about.slice(0, 120)}`).join("\n")}`,
				]
					.filter(Boolean)
					.join("\n\n");
			}
			const wanted = new Set(names);
			const found = notes.filter(({ name }) => wanted.has(name));
			const parts: string[] = [];
			let size = 0;
			for (const { name, about, text } of found) {
				const length = name.length + about.length + text.length;
				if (size > 0 && size + length > NOTES_AT_ONCE) break;
				parts.push(`# ${name}\n${about}\n\n${text}`);
				size += length;
				wanted.delete(name);
			}
			if (wanted.size > 0) {
				parts.push(
					`[Not here: ${[...wanted].join(", ")}. Ask for them separately, and check the names.]`,
				);
			}
			return parts.join("\n\n---\n\n");
		},
	}),
	defineTool({
		name: "memory_propose",
		description:
			"Suggests memories to the user, and says which notes they come from. Call it again to add more. The same title again replaces what you suggested before.",
		input: {
			memories: z
				.array(
					z.object({
						title: z.string().min(3).max(140),
						kind: z.enum(memoryKinds),
						text: z.string().min(1).max(20_000).describe("Markdown."),
						from: z.array(z.string()).min(1).describe("Names of the notes."),
						page: z
							.string()
							.optional()
							.describe("The path of a memory this replaces."),
					}),
				)
				.max(40),
			dropped: z
				.array(
					z.object({
						from: z.string().describe("The note's name."),
						reason: z
							.string()
							.max(200)
							.describe("Why it isn't needed, in one short sentence."),
					}),
				)
				.max(100)
				.optional(),
			remove: z
				.array(z.string())
				.max(100)
				.optional()
				.describe(
					"Exact titles of your earlier suggestions to take back, such as when you put two together.",
				),
		},
		run: async ({ memories, dropped = [], remove }) => {
			const left = await host.propose({
				memories: memories.map(({ page, ...memory }) => ({
					...memory,
					page: page ?? null,
				})),
				dropped,
				remove,
			});
			return left.length === 0
				? host.bestPractices
					? "No notes are left. Go through your suggestions once more now, if you haven't yet. The user looks at them when your turn ends."
					: "That was the last one. The user can look at everything on the Memory page now."
				: `${left.length} notes are left: ${left.slice(0, 60).join(", ")}${left.length > 60 ? " and more" : ""}.`;
		},
	}),
];
