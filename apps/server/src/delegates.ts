import {
	efforts,
	type Model,
	type Preferences,
	type Provider,
	type Question,
	type Thread,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "./agents/agent";

/** What an agent can ask for, and which Threads it started. */
export type DelegateHost = {
	/** It's its job to lead others, so it chooses models and effort itself. */
	isOrchestrator: boolean;
	/** Its Delegates may have some of their own. */
	canHaveLeads: boolean;
	/** How much of the limits is used, in words. */
	usage(): string;
	/** Every model that can be used right now. */
	models(): Model[];
	start(input: {
		title: string;
		task: string;
		model: Model;
		effort?: Thread["effort"];
		fast?: boolean;
		leads?: boolean;
	}): Promise<string>;
	message(id: string, text: string, title?: string): Promise<void>;
	/** Gives back what it runs on afterwards. */
	change(id: string, change: Partial<Preferences>): Promise<Thread>;
	stop(id: string): Promise<void>;
	/** Its Delegates, with the last thing each one said. */
	list(): Promise<(Thread & { lastMessage: string; asks: Question[] })[]>;
};

const providerNames: Record<Provider, string> = {
	claude: "Claude",
	codex: "Codex",
	gemini: "Gemini",
};

const describe = (models: Model[]) =>
	models
		.map(
			({ id, name, provider, efforts, hasFast }) =>
				`- ${id}: ${name}, from ${providerNames[provider]}. Efforts: ${efforts.join(", ") || "none"}.${hasFast ? " Can be fast." : ""}`,
		)
		.join("\n");

/** People say "GPT 6.3 Astra", "gpt-6.3-astra" or "astra". */
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

export function findModel(models: Model[], wanted: string): Model | undefined {
	const name = plain(wanted);
	return (
		models.find((model) => plain(model.id) === name) ??
		models.find((model) => plain(model.name) === name) ??
		// The newest ones come first.
		(name.length > 2
			? models.find((model) => plain(model.name).includes(name))
			: undefined)
	);
}

/** Lets an agent hand work to other agents, from any Provider. */
export function delegateTools(host: DelegateHost): AgentTool[] {
	const delegateId = z.string().describe("The `delegate_id` you got back.");
	return [
		defineTool({
			name: "delegate",
			rare: "hands a task to another agent, from any company, in a Thread the user can follow",
			description: `Hands a task to another agent, called a Delegate, from any Provider. It works in a Thread of its own, which the user can watch, write to and stop.

${
	host.isOrchestrator
		? "Your orchestration skill says when to start one, which model fits, and how to write the task."
		: "Start one when the user asks for a delegate, for another model or Provider, or for work by several agents. Otherwise, do the work yourself."
}

- It knows nothing about this conversation. Put everything it needs in \`task\`.
- It works in this same folder. Never let two agents change the same files.
- It returns right away with a \`delegate_id\`. You get its report as a message once it's done. When you have nothing else to do, end your turn: you continue by yourself when the report comes. Don't check on it in a loop.

Models:
${describe(host.models())}`,
			input: {
				title: z.string().max(80).describe("What it does, in a few words."),
				task: z.string().describe("The whole task, with everything it needs."),
				model: z.string().describe("One of the models above."),
				effort: z
					.enum(efforts)
					.optional()
					.describe(
						host.isOrchestrator
							? "How hard it thinks. It thinks as hard as you if you leave it out."
							: "How hard it thinks. Leave it out unless the user said.",
					),
				fast: z
					.boolean()
					.optional()
					.describe("Answers faster, for more usage. Only if the user said."),
				...(host.canHaveLeads && {
					leads: z
						.boolean()
						.optional()
						.describe(
							"It leads one part of a big plan, and can start Delegates of its own.",
						),
				}),
			},
			run: async ({ title, task, model: wanted, effort, fast, leads }) => {
				const models = host.models();
				const model = findModel(models, wanted);
				if (!model) {
					throw new Error(
						`There's no model called "${wanted}". These can be used:\n${describe(models)}`,
					);
				}
				const id = await host.start({
					title,
					task,
					model,
					effort,
					fast,
					leads: host.canHaveLeads && leads === true,
				});
				return JSON.stringify({
					delegate_id: id,
					model: model.name,
					...(host.isOrchestrator && { usage: host.usage() }),
				});
			},
		}),
		defineTool({
			name: "message_delegate",
			rare: "writes to one you started",
			description:
				"Sends a message to a Delegate you started. While it works, this redirects it. When it's done, it starts working again and reports back once more.",
			input: {
				delegate_id: delegateId,
				message: z.string(),
				title: z
					.string()
					.trim()
					.max(80)
					.optional()
					.describe(
						"When this is a new task: what it does now, in a few words. The user finds it by that.",
					),
				effort: z
					.enum(efforts)
					.optional()
					.describe("How hard it thinks from this message on."),
			},
			run: async ({ delegate_id, message, title, effort }) => {
				if (effort) await host.change(delegate_id, { effort });
				await host.message(delegate_id, message, title);
				return JSON.stringify({ delegate_id, status: "working" });
			},
		}),
		defineTool({
			name: "change_delegate",
			rare: "changes how hard one thinks, its model, or whether it's fast",
			description:
				"Changes a Delegate you started, also while it works: how hard it thinks, its model, or whether it answers faster. It keeps everything it knows. A higher effort is for work that came back wrong although the brief was clear, a lower one for simple work that takes too long. It stays with its company: for another one, start a new Delegate.",
			input: {
				delegate_id: delegateId,
				effort: z.enum(efforts).optional(),
				model: z.string().optional().describe("Another one of its company."),
				fast: z.boolean().optional().describe("For more usage."),
			},
			run: async ({ delegate_id, effort, model: wanted, fast }) => {
				const model = wanted ? findModel(host.models(), wanted) : undefined;
				if (wanted && !model) {
					throw new Error(
						`There's no model called "${wanted}". These can be used:\n${describe(host.models())}`,
					);
				}
				if (!effort && !model && fast === undefined) {
					throw new Error("Say what should change: effort, model or fast.");
				}
				const now = await host.change(delegate_id, {
					...(effort && { effort }),
					...(model && { model: model.id }),
					...(fast !== undefined && { fast }),
				});
				return JSON.stringify({
					delegate_id,
					model: now.model,
					effort: now.effort,
					fast: now.fast,
					...(effort &&
						now.effort !== effort && {
							note: `${now.model} has no ${effort}, so this is the nearest.`,
						}),
				});
			},
		}),
		defineTool({
			name: "check_delegates",
			rare: "what each one is doing",
			description:
				"Lists the Delegates you started, what each one is doing, and the last thing it said. You don't need it to wait for them.",
			input: {},
			run: async () =>
				JSON.stringify(
					(await host.list()).map(
						({
							id,
							title,
							model,
							effort,
							status,
							reason,
							lastMessage,
							asks,
						}) => ({
							delegate_id: id,
							title,
							model,
							effort,
							status:
								reason === "limit"
									? "waiting for its usage limit"
									: asks.length > 0 && status !== "working"
										? "waiting for your answer"
										: status,
							...(asks.length > 0 && {
								asks_you: asks.map(({ question, options }) => ({
									question,
									options: options.map(({ label }) => label),
								})),
							}),
							last_message: lastMessage,
						}),
					),
				),
		}),
		defineTool({
			name: "stop_delegate",
			rare: "stops one",
			description: "Stops a Delegate you started. It won't report back.",
			input: { delegate_id: delegateId },
			run: async ({ delegate_id }) => {
				await host.stop(delegate_id);
				return "Stopped.";
			},
		}),
	];
}

/** Agents don't know what time it is, and guess it when they write a log. */
export const clock = (at = new Date()) =>
	`${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

/** What the agent that started a Delegate reads when that one asks something. */
export const toDelegateQuestion = (
	{ id, title }: Thread,
	questions: Question[],
) =>
	`[From Kubyx Studio, not the user, at ${clock()}] Your Delegate "${title}" (${id}) asks you:

${questions
	.map(({ question, options }) =>
		[
			question,
			...options.map(
				({ label, detail }) => `- ${label}${detail ? `: ${detail}` : ""}`,
			),
		].join("\n"),
	)
	.join("\n\n")}

Answer now with message_delegate. It's yours to decide, from what you know about the task and the user. An option may ask for more than its task allows, such as changing something outside of its folder or that others use: say no to that, unless the user already allowed it. Only when nobody but the user can decide, ask them yourself, and pass the answer on.`;

/** What the agent that started a Delegate reads once it's over. */
export const toReport = (
	{ id, title }: Thread,
	result: "done" | "failed" | "stopped",
	lastMessage: string,
	/** What the user wrote to it directly. The agent that started it hasn't seen that. */
	fromUser: string[] = [],
	/** What it asked, and nobody answered yet. */
	open: Question[] = [],
) =>
	`[From Kubyx Studio, not the user, at ${clock()}] Your Delegate "${title}" (${id}) ${
		{
			done:
				open.length > 0
					? `ended its turn and waits for your answer to: ${open.map(({ question }) => `“${question}”`).join(" ")} Answer with message_delegate`
					: "is done",
			failed: "ran into a problem and stopped",
			stopped: "was stopped by the user",
		}[result]
	}.${fromUser.map((text) => ` The user told it directly: "${text}".`).join("")}${lastMessage ? ` The last thing it said:\n\n${lastMessage}` : ""}`;
