import { type MemoryKind, memoryKinds } from "@kubyx-studio/api/contract";
import { z } from "zod";
import {
	type AgentOptions,
	type AgentProvider,
	defineTool,
} from "../agents/agent";
import { once } from "../agents/once";
import { KINDS } from "./tools";

export type Text = { title: string; kind: MemoryKind; text: string };

const PATIENCE = 120_000;

const task = ({ title, kind, text }: Text, wish: string) =>
	`The user is ${text || title ? "changing" : "writing"} one memory in the app, and asked you to do it. Do what they ask, and nothing else.
- Keep every fact, id, path, date and quote as it is, unless the change is about it.
- The title is a whole sentence of at most 140 characters that already says it. If the title no longer fits, change it too.
- ${KINDS} Only change the kind if the user asks for it, or if there's no text yet.
- Search the memory or look into the Project's files only if the request needs it. Don't change any files.
- Give the complete memory with memory_rewrite, once. Then end your turn without a message. If you can't do it, say why in one sentence instead.

# Kind
${kind}

# Title
${title || "(none yet)"}

# Text
${text || "(none yet)"}

# What the user asks
${wish}`;

/** An agent changes one memory the way the user asked. It has no Thread, and nothing is saved. */
export async function rewrite(
	provider: Pick<AgentProvider, "open">,
	{
		memory,
		wish,
		tools,
		...options
	}: Pick<AgentOptions, "folder" | "model" | "effort" | "fast" | "tools"> & {
		memory: Text;
		wish: string;
		signal?: AbortSignal;
	},
): Promise<Text> {
	const { result, said } = await once<Text>(provider, task(memory, wish), {
		...options,
		timeoutMs: PATIENCE,
		memory: { rules: [], moreRules: 0, others: 0 },
		hasMemory: true,
		tools: (finish) => [
			...tools,
			defineTool({
				name: "memory_rewrite",
				description: "Gives the user the complete changed memory.",
				input: {
					title: z.string().min(1).max(140),
					kind: z.enum(memoryKinds),
					text: z.string().min(1).max(20_000).describe("Markdown."),
				},
				run: async (changed) => {
					finish(changed);
					return "The user has it now.";
				},
			}),
		],
	});
	if (result) return result;
	throw new Error(said.slice(0, 300) || "The agent didn’t change anything.");
}
