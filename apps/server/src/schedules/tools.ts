import {
	efforts,
	type Model,
	type RequestRules,
	requestTests,
	type SaveSchedule,
	type Schedule,
	type ScheduleTime,
	type Thread,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import { clock, findModel } from "../delegates";
import { mayLead } from "../threads/tools";
import { describeTime } from "./times";

export type ScheduleHost = {
	/** The agent's own Thread. */
	own(): Pick<
		Thread,
		| "id"
		| "projectId"
		| "model"
		| "effort"
		| "fast"
		| "accessMode"
		| "agent"
		| "provider"
	>;
	/** Those of its Project. */
	list(): Schedule[];
	/** The Access Mode its runs have. */
	accessOf(schedule: Schedule): Thread["accessMode"];
	models(): Model[];
	save(input: SaveSchedule): Schedule;
	run(id: string): Promise<void>;
	remove(id: string): void;
};

const at = (time: number) =>
	`${new Date(time).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} ${clock(new Date(time))}`;

const NO_RULES: RequestRules = {
	filters: [],
	onceKey: "",
	mergeKey: "",
	mergeSeconds: 120,
	signature: null,
};

export function scheduleTools(host: ScheduleHost): AgentTool[] {
	const tell = (one: Schedule) =>
		[
			`“${one.title}” (${one.id})${one.isOn ? "" : ", turned off"}: ${describeTime(one.when)}`,
			one.nextAt && `next ${at(one.nextAt)}`,
			one.target === "new"
				? "a new Thread each time"
				: one.threadId === host.own().id
					? "in this Thread"
					: `in one Thread of its own${one.threadId ? ` (${one.threadId})` : ""}${one.target === "fresh" ? ", each time without knowing what was before" : ""}`,
			one.check && `only if this ends with 0: ${one.check}`,
			one.lastAt
				? `last ${at(one.lastAt)}: ${one.last}${one.lastError ? ` (${one.lastError})` : ""}, ${one.runs} runs`
				: "never ran",
			one.last === "waiting" && "waiting until its Thread is free",
			one.skipped &&
				`left out ${at(one.skipped.at)}: ${{ late: "the app was closed", check: `the check didn't pass${one.skipped.detail ? ` (${one.skipped.detail})` : ""}`, busy: "the run before still went on" }[one.skipped.why]}`,
			`by ${one.madeBy ? "an agent" : "the user"}`,
		]
			.filter(Boolean)
			.join(" · ");
	/** One it may change: it never gets more done through it than it may do itself. */
	const reach = (id: string) => {
		const found = host.list().find((one) => one.id === id);
		if (!found) {
			throw new Error(
				"This Project has no such scheduled task. schedule_list has them all.",
			);
		}
		const { accessMode } = host.own();
		const theirs = host.accessOf(found);
		if (!mayLead(accessMode, theirs)) {
			throw new Error(
				`Its runs may do more without asking (${theirs}) than you (${accessMode}), so you can't change or start it. Ask the user to do that in the settings, under Scheduled tasks.`,
			);
		}
		return found;
	};
	const id = z.string().min(1).max(100).describe("From schedule_list.");
	return [
		defineTool({
			name: "schedule_list",
			rare: "what runs by itself in this Project, when it's next, and how it went",
			description:
				"Lists the scheduled tasks of this Project, with their prompts. When you were started by one, don't look for it here: just do what it says.",
			input: {},
			run: async () => {
				const all = host.list();
				if (all.length === 0) return "This Project has no scheduled tasks.";
				return all
					.map((one) => `- ${tell(one)}\n  Prompt: ${one.prompt.slice(0, 600)}`)
					.join("\n");
			},
		}),
		defineTool({
			name: "schedule_set",
			rare: "has you or a new agent do something later, again and again, at a time of day, or when a request comes in",
			description: `Makes a scheduled task, or changes one: a prompt that runs by itself at its time. Say exactly one of \`in_minutes\`, \`at\`, \`every_minutes\`, \`time\` and \`request\`. Without \`where\`, it comes back to you in this Thread, and you know everything from before.

- Use it to go on once something is ready that you can't be told about, such as when the limit for pictures resets, or to look at something again later. Then end your turn instead of waiting.
- Don't use it for your own usage limit, where you go on by yourself, or for background jobs and sub-agents, which send you a message.
- Something that comes again and again costs the user's limits each time, so only when they asked for it, and no more often than it's useful.
- It only runs while the app is open and the PC is awake. A time of day that was missed is left out. Something that happens once runs as soon as the app is open again.
- Tell the user in one line what you set up, and when it runs. They see it in the settings, under Scheduled tasks.`,
			input: {
				id: id
					.optional()
					.describe("Only to change one. What you leave out stays."),
				title: z.string().trim().min(1).max(80).optional(),
				prompt: z
					.string()
					.trim()
					.min(1)
					.max(50_000)
					.optional()
					.describe(
						"What to do. In a new Thread nobody knows this conversation, so it needs everything.",
					),
				in_minutes: z.number().int().min(1).max(527_040).optional(),
				at: z
					.string()
					.max(40)
					.optional()
					.describe(
						"Once, such as 2026-01-31T09:30. In the time of this PC, unless it names another one.",
					),
				every_minutes: z.number().int().min(1).max(527_040).optional(),
				time: z
					.string()
					.regex(/^([01]\d|2[0-3]):[0-5]\d$/)
					.optional()
					.describe("Each day at this time, such as 09:30."),
				days: z
					.array(z.number().int().min(0).max(6))
					.max(7)
					.optional()
					.describe("With `time`, only on these. 0 is Sunday."),
				request: z
					.object({
						filters: z
							.array(
								z.object({
									path: z
										.string()
										.regex(/^(body|headers|query)(\.[^.\s][^.]*)*$/)
										.describe("Such as headers.x-github-event or body.action."),
									test: z.enum(requestTests),
									value: z
										.string()
										.max(1000)
										.optional()
										.describe("With one-of, several with commas."),
								}),
							)
							.max(16)
							.optional()
							.describe("All of them have to fit."),
						once_key: z
							.string()
							.max(500)
							.optional()
							.describe(
								"The same text here only runs once, such as {{headers.x-github-delivery}}.",
							),
						merge_key: z
							.string()
							.max(500)
							.optional()
							.describe(
								"Requests with the same text here become one run with the newest.",
							),
						merge_seconds: z.number().int().min(10).max(3600).optional(),
					})
					.optional()
					.describe(
						"Another program's request starts it. The prompt can use {{body.path}}, {{headers.name}}, {{query.name}}, {{body}} and {{request}}. The user finds the address in the settings, and sets a secret there.",
					),
				where: z
					.enum(["here", "new", "own", "fresh"])
					.optional()
					.describe(
						"here: in this Thread. new: a new Thread each time. own: one other Thread for all runs. fresh: the same, but each run knows nothing of the ones before.",
					),
				steer: z
					.boolean()
					.optional()
					.describe(
						"While its Thread works, tell the agent right away, instead of waiting until it's done.",
					),
				model: z
					.string()
					.optional()
					.describe("For new Threads. Left out: yours."),
				effort: z.enum(efforts).optional(),
				check: z
					.string()
					.trim()
					.max(4000)
					.optional()
					.describe(
						"A command for cmd.exe that decides each time, in the Project's folder, within a minute. It only runs when this ends with 0. Costs nothing when there's nothing to do. Needs Full Access. Empty takes it away.",
					),
				on: z.boolean().optional().describe("False pauses it."),
			},
			run: async ({
				id: wanted,
				title,
				prompt,
				in_minutes,
				at: once,
				every_minutes,
				time,
				days,
				request,
				where,
				steer,
				model: name,
				effort,
				check,
				on,
			}) => {
				const own = host.own();
				const before = wanted ? reach(wanted) : undefined;
				if (check && own.accessMode !== "full") {
					throw new Error(
						"`check` runs a command that nobody is asked about, so it needs Full Access. Leave it out, and look yourself at the beginning of the run.",
					);
				}
				const times: ScheduleTime[] = [];
				if (in_minutes) {
					times.push({ type: "once", at: Date.now() + in_minutes * 60_000 });
				}
				if (once) {
					const parsed = new Date(once).getTime();
					if (Number.isNaN(parsed)) {
						throw new Error("`at` has to be like 2026-01-31T09:30.");
					}
					times.push({ type: "once", at: parsed });
				}
				if (every_minutes)
					times.push({ type: "every", minutes: every_minutes });
				if (time) times.push({ type: "daily", time, days: days ?? [] });
				if (request) {
					const known =
						before?.when.type === "request" ? before.when : NO_RULES;
					times.push({
						type: "request",
						filters:
							request.filters?.map(({ value = "", ...filter }) => ({
								...filter,
								value,
							})) ?? known.filters,
						onceKey: request.once_key ?? known.onceKey,
						mergeKey: request.merge_key ?? known.mergeKey,
						mergeSeconds: request.merge_seconds ?? known.mergeSeconds,
						// Only the user knows the secret for it.
						signature: known.signature,
					});
				}
				const [first, second] = times;
				const when = first ?? before?.when;
				if (second || !when) {
					throw new Error(
						"Say exactly one of `in_minutes`, `at`, `every_minutes`, `time` and `request`.",
					);
				}
				const text = prompt ?? before?.prompt;
				if (!text) throw new Error("Say in `prompt` what to do.");
				const model = name ? findModel(host.models(), name) : undefined;
				if (name && !model) throw new Error(`There's no model “${name}”.`);
				const saved = host.save({
					...(before && { id: before.id }),
					projectId: own.projectId,
					title:
						title ??
						before?.title ??
						(text.split("\n")[0] ?? text).slice(0, 60),
					prompt: text,
					isOn: on ?? before?.isOn ?? true,
					when,
					...(where || !before
						? !where || where === "here"
							? { target: "own" as const, threadId: own.id }
							: {
									target: where,
									// The one it has already, as long as that isn't this one.
									threadId:
										before && before.threadId !== own.id
											? before.threadId
											: null,
								}
						: { target: before.target, threadId: before.threadId }),
					whenBusy:
						steer === undefined
							? (before?.whenBusy ?? "wait")
							: steer
								? "steer"
								: "wait",
					agent: before?.agent ?? own.agent,
					model: model?.id ?? before?.model ?? own.model,
					effort: effort ?? before?.effort ?? own.effort,
					fast: before?.fast ?? own.fast,
					accessMode: before?.accessMode ?? own.accessMode,
					check: check ?? before?.check ?? "",
				});
				return `${before ? "Changed" : "Set up"}: ${tell(saved)}.${saved.when.type === "request" ? " The user finds its address in the settings, under Scheduled tasks. It works from this PC, and from the internet only through a tunnel they set up." : ""}`;
			},
		}),
		defineTool({
			name: "schedule_run",
			rare: "runs a scheduled task right now",
			description:
				"Runs a scheduled task right now, beside its own times and without its check. For trying it out, when the user wants that.",
			input: { id },
			run: async ({ id }) => {
				const one = reach(id);
				await host.run(one.id);
				const now = host.list().find((other) => other.id === id);
				return now ? tell(now) : `“${one.title}” ran.`;
			},
		}),
		defineTool({
			name: "schedule_remove",
			rare: "deletes a scheduled task",
			description:
				"Deletes a scheduled task. Its Threads stay. One that only happens once goes by itself when it's done. One the user made only when they want it gone.",
			input: { id },
			run: async ({ id }) => {
				const one = reach(id);
				host.remove(id);
				return `“${one.title}” is deleted.`;
			},
		}),
	];
}
