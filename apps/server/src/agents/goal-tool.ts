import type { Goal } from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "./agent";

export type GoalHost = {
	current(): Goal | null;
	/** Null ends it. */
	set(text: string | null): Promise<void>;
};

/** Lets an agent keep the goal of its Thread, which the user sees above the message box. */
export const goalTool = (host: GoalHost): AgentTool =>
	defineTool({
		name: "goal",
		rare: "sets, changes or ends the goal of this Thread, which keeps you going until it's reached",
		description:
			"The goal of this Thread. While there's one, you're started again each time you end your turn, until it's true. The user sees it above the message box and can end it. Set one when they ask for a goal, or ask you to go on until something is done or while they're away. Change it when they change what they want. Never set one on your own idea, or for work that fits into one turn: it costs their limit.",
		input: {
			do: z
				.enum(["set", "read", "end"])
				.describe(
					"set: a new one, which takes the place of the one before. end: only when the user wants it, or when it can't be reached. A goal that's reached ends by itself.",
				),
			goal: z
				.string()
				.trim()
				.max(3500)
				.optional()
				.describe(
					"For set: what has to be true at the end, so that someone who only reads this conversation can tell whether it is. Name how it's checked, what doesn't count, and when to stop anyway, such as when a limit is used up or only things for the user are left. Not the steps. In their own words where you can.",
				),
		},
		run: async ({ do: what, goal }) => {
			const before = host.current();
			if (what === "read") {
				return before
					? `The goal: ${before.text}\n\nChecked ${before.checks} times.${before.reason ? ` Still missing: ${before.reason}` : ""}`
					: "This Thread has no goal.";
			}
			if (what === "end") {
				if (!before) return "This Thread has no goal.";
				await host.set(null);
				return "The goal ends with this turn.";
			}
			if (!goal) throw new Error("Say in `goal` what has to be true.");
			await host.set(goal);
			return `${before ? "The goal is changed" : "The goal is set"}, and counts from the end of this turn on. Go on with the work. Tell the user in one line what the goal is.`;
		},
	});
