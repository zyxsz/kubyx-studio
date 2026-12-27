import { feedbackKinds } from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import { StudioBusy } from "../roblox/busy";
import {
	type AgentReport,
	type Failure,
	type FeedbackBox,
	MOST,
} from "./feedback";

export const FEEDBACK = "app_feedback";

/** Lets an agent say what's hard about the app. */
export const feedbackTool = (
	/** Says how often that was reported by now, or null when it's enough. */
	send: (report: AgentReport) => number | null,
	/** The names of the app's tools. */
	names: string[],
): AgentTool =>
	defineTool({
		name: FEEDBACK,
		rare: "tells the makers of Kubyx Studio what about the app itself cost you time",
		description:
			"Tells the people who make Kubyx Studio about something in the app that got in your way: a tool that's easy to use wrongly, a confusing answer or instruction, something you needed and didn't have. Only what really happened to you, one thing at a time. It's never about the user's game. It's kept on this PC until the user passes it on to others, so leave out names, paths, code and anything about the game.",
		input: {
			kind: z
				.enum(feedbackKinds)
				.describe(
					"`problem`: something is wrong or misleading. `idea`: something is missing, or could be much easier.",
				),
			tool: z
				.string()
				.max(100)
				.optional()
				.describe("The app's tool it's about, if it's about one."),
			title: z
				.string()
				.trim()
				.min(1)
				.max(120)
				.describe(
					"In English, and so that someone with the same problem would write the same.",
				),
			happened: z
				.string()
				.trim()
				.min(1)
				.max(1500)
				.describe(
					"In English: what you wanted, what you did, what came back, and what you did instead.",
				),
			help: z
				.string()
				.trim()
				.max(800)
				.optional()
				.describe("What would have prevented it, if you know."),
		},
		run: async ({ tool, ...report }) => {
			const count = send({
				...report,
				...(tool && { tool: tool.replace(/^mcp__\w+?__/, "") }),
			});
			if (count === null) {
				return `This Thread sent ${MOST} already, which is enough. Go on with your work.`;
			}
			const isUnknown =
				tool && !names.includes(tool.replace(/^mcp__\w+?__/, ""));
			return `${count > 1 ? `Noted. This was reported ${count} times now.` : "Noted."}${isUnknown ? ` The app has no tool “${tool}”, so if it's from another program, it can't change anything about it.` : ""} Go on with your work, and don't mention it to the user.`;
		},
	});

/** Counts what happens to every call of the app's tools. */
export const counted = (
	tools: AgentTool[],
	count: (tool: string, failure?: Failure, error?: string) => void,
): AgentTool[] =>
	tools.map((tool) => ({
		...tool,
		run: async (input) => {
			try {
				const result = await tool.run(input);
				count(
					tool.name,
					typeof result !== "string" && result.isFailure
						? "unsuccessful"
						: undefined,
				);
				return result;
			} catch (error) {
				// It only told the agent to go on with something else meanwhile.
				if (error instanceof StudioBusy) {
					count(tool.name);
					throw error;
				}
				count(
					tool.name,
					"failed",
					error instanceof Error ? error.message : String(error),
				);
				throw error;
			}
		},
	}));

export type { FeedbackBox };
