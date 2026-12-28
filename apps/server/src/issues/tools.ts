import {
	type Issue,
	type IssueSource,
	issuePriorities,
	issueStatuses,
	type Plan,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool, type ToolResult } from "../agents/agent";
import { formatClock } from "../playtests/playtests";
import { type Issues, isClosed } from "./issues";

export type IssueHost = {
	issues: Issues;
	projectId: string;
	/** The Thread of the agent that uses the tools. */
	threadId: string;
	/** What a Thread is called, or undefined when it's gone. */
	nameOf(threadId: string): string | undefined;
	/** Comments of a playtest by their numbers. */
	sources(playtestId: string, comments: number[]): IssueSource[];
	pictures(sources: IssueSource[]): Promise<ToolResult["pictures"]>;
	/** Takes in files of issues that were just edited, and says which ones can't be read. */
	catchUp?(): Promise<{ path: string; problem: string }[]>;
};

const kinds = { feature: "feature", work: "work plan" };

const line = (issues: Issues, issue: Issue) => {
	const blockers = issues.blockersOf(issue).map(({ number }) => `#${number}`);
	return `#${issue.number} [${issue.status}${issue.priority === "none" ? "" : `, ${issue.priority}`}] ${issue.title}${
		blockers.length > 0 ? ` (blocked by ${blockers.join(", ")})` : ""
	}`;
};

/** A plan the way an agent reads it: what it's for, and its issues in order. */
export function describePlan(
	issues: Issues,
	projectId: string,
	plan: Plan | null,
	withClosed = false,
) {
	const all = issues.inPlan(projectId, plan?.id ?? null);
	const open = all.filter((issue) => !isClosed(issue));
	const next = issues.next(projectId, plan?.id ?? null);
	return [
		plan
			? `# “${plan.title}” (${kinds[plan.kind]}, ${all.length - open.length} of ${all.length} closed)`
			: "# Issues without a plan",
		plan?.brief,
		(withClosed ? all : open).map((issue) => line(issues, issue)).join("\n") ||
			(all.length > 0 ? "Every issue is closed." : "No issues yet."),
		next && `Next: #${next.number}`,
	]
		.filter(Boolean)
		.join("\n\n");
}

export function describeIssue(
	{ issues, projectId, nameOf }: Omit<IssueHost, "sources" | "pictures">,
	issue: Issue,
) {
	const plan = issue.planId ? issues.plan(issue.planId) : null;
	const blockers = issue.blockedBy.map((id) => issues.get(id));
	const blocks = [...issues.work(projectId).issues].filter(({ blockedBy }) =>
		blockedBy.includes(issue.id),
	);
	const notes = issue.history.filter(({ text }) => text).slice(-15);
	return [
		`# #${issue.number} ${issue.title}`,
		[
			`Status: ${issue.status}`,
			`Priority: ${issue.priority}`,
			plan && `Plan: “${plan.title}”`,
			issue.threadId &&
				`Agent: ${nameOf(issue.threadId) ?? "its Thread was deleted"}`,
			blockers.length > 0 &&
				`Blocked by: ${blockers.map((other) => `#${other.number} (${other.status})`).join(", ")}`,
			blocks.length > 0 &&
				`Blocks: ${blocks.map(({ number }) => `#${number}`).join(", ")}`,
		]
			.filter(Boolean)
			.join("\n"),
		issue.spec || "It has no spec yet.",
		issue.sources.length > 0 &&
			`What the user wrote while playing:\n${issue.sources
				.map(
					({ second, text, image }, index) =>
						`${index + 1}. At ${formatClock(second)}: ${text || "(only a picture)"}${image ? " (with a picture)" : ""}`,
				)
				.join("\n")}`,
		notes.length > 0 &&
			`Notes:\n${notes
				.map(
					({ at, to, text }) =>
						`- ${new Date(at).toISOString().slice(0, 16).replace("T", " ")}${to ? ` (${to})` : ""}: ${text}`,
				)
				.join("\n")}`,
	]
		.filter(Boolean)
		.join("\n\n");
}

const status = z.enum(issueStatuses);
const priority = z.enum(issuePriorities);
const number = z.number().int().positive();

const MOST_SPEC = 30_000;
const MOST_BRIEF = 20_000;

const passage = {
	old: z
		.string()
		.min(1)
		.describe("Exactly as it's there now, and long enough to be there once."),
	new: z.string(),
};

/** Changes one passage. Whatever isn't clear is a mistake, because nobody would notice a wrong one. */
function replaceIn(
	where: string,
	text: string,
	{ old, new: next }: { old: string; new: string },
	most: number,
) {
	const count = text.split(old).length - 1;
	const about = `“${old.length > 80 ? `${old.slice(0, 80)}…` : old}”`;
	if (count !== 1) {
		throw new Error(
			`Nothing was changed. ${where} ${count === 0 ? `doesn't have this passage: ${about}. Read it again for its exact words.` : `has ${about} ${count} times. Give more of the text around it.`}`,
		);
	}
	const changed = text.replace(old, () => next);
	if (changed.length > most) {
		throw new Error(
			`Nothing was changed. ${where} would get longer than ${most} characters.`,
		);
	}
	return changed;
}

const STATUSES =
	"`needs-triage`: nobody looked at it closely yet. `needs-info`: the user has to decide or explain something first. `ready-for-agent`: the spec has all an agent needs. `ready-for-human`: only the user can do or judge it. `in-progress`, `done`, and `wontfix`.";

/** How agents see and change what has to be done. */
export function issueTools(host: IssueHost): AgentTool[] {
	const { issues, projectId, threadId } = host;
	const idsOf = (numbers: number[] | undefined) =>
		numbers?.map((one) => issues.find(projectId, one).id);
	const tools = [
		defineTool({
			name: "issue_list",
			description:
				"Shows the plans of this Project and their open issues, in the order they should be done. Name a plan to see only that one, with its whole brief.",
			input: {
				plan: z.string().max(200).optional().describe("Its title."),
				closed: z
					.boolean()
					.optional()
					.describe("Also show issues that are done."),
			},
			run: async ({ plan, closed }) => {
				if (plan) {
					const found = issues.findPlan(projectId, plan);
					return describePlan(issues, projectId, found, closed);
				}
				const plans = issues.plansOf(projectId);
				const loose = issues.inPlan(projectId, null).length > 0;
				if (plans.length === 0 && !loose) return "There are no issues yet.";
				return [...plans, ...(loose ? [null] : [])]
					.map((one) => describePlan(issues, projectId, one, closed))
					.join("\n\n");
			},
		}),
		defineTool({
			name: "issue_read",
			description:
				"Reads one issue completely: its spec, notes, what blocks it, and the user's playtest comments with their pictures. Read it before you work on it.",
			input: { number },
			run: async (input) => {
				const issue = issues.find(projectId, input.number);
				return {
					text: describeIssue(host, issue),
					pictures: await host.pictures(issue.sources),
				};
			},
		}),
		defineTool({
			name: "issue_plan",
			rare: "makes or changes a plan",
			description:
				"Makes a plan that groups issues, or changes one. A `feature` is something the game gets: its brief says what it is, why, how it fits with the rest, and what has to exist first. A `work` plan is a piece of work, such as “Overnight fixes”: its brief says the goal, how to go about it, and when it's finished.",
			input: {
				title: z.string().trim().min(1).max(120),
				kind: z.enum(["feature", "work"]).optional(),
				brief: z
					.string()
					.max(MOST_BRIEF)
					.optional()
					.describe("As Markdown. Replaces the whole brief."),
				replace: z
					.array(
						z.object({
							...passage,
							issue: number
								.optional()
								.describe(
									"The number of an issue whose spec has the passage. Without it, it's in the brief.",
								),
						}),
					)
					.min(1)
					.max(100)
					.optional()
					.describe(
						"Changes only these passages of an existing plan's brief, and of the specs of its issues, all in one call. Best when one decision touches several of them. If one doesn't fit, nothing changes.",
					),
				change: z
					.string()
					.max(200)
					.optional()
					.describe("The title of an existing plan to change."),
			},
			run: async ({ title, kind, brief, change, replace }) => {
				const before = change
					? issues.findPlan(projectId, change)
					: issues
							.plansOf(projectId)
							.find((plan) => plan.title.toLowerCase() === title.toLowerCase());
				if (replace && !before) {
					throw new Error(
						`There's no plan “${title}” yet, so it has no passages to replace.`,
					);
				}
				let text = brief ?? before?.brief ?? "";
				const specs = new Map<Issue, string>();
				for (const { issue: which, ...one } of replace ?? []) {
					if (which === undefined) {
						text = replaceIn("The brief", text, one, MOST_BRIEF);
						continue;
					}
					const issue = issues.find(projectId, which);
					specs.set(
						issue,
						replaceIn(
							`#${which}`,
							specs.get(issue) ?? issue.spec,
							one,
							MOST_SPEC,
						),
					);
				}
				const plan = issues.savePlan({
					id: before?.id,
					projectId,
					title,
					kind,
					brief: text,
				});
				for (const [{ id }, spec] of specs) {
					issues.update(id, { spec }, threadId);
				}
				const all = [
					`the plan “${plan.title}”`,
					...[...specs.keys()].map((issue) => `#${issue.number}`),
				];
				const last = all.pop();
				return `${before ? "Changed" : "Made"} ${all.length > 0 ? `${all.join(", ")} and ` : ""}${last}.`;
			},
		}),
		defineTool({
			name: "issue_create",
			rare: "adds issues to a plan",
			description: `Creates issues in a plan, in the order they should be done. Put all of them into one call. Each is one piece of work that one agent can finish and check in one go. Its spec has to be enough for an agent that knows nothing about this conversation: what's wrong or wanted and why, how it should behave when it's done, what you already found out (files, causes, limits), and how to check it. ${STATUSES}`,
			input: {
				plan: z
					.string()
					.max(200)
					.optional()
					.describe("The title of an existing plan. Leave it out for none."),
				issues: z
					.array(
						z.object({
							title: z
								.string()
								.trim()
								.min(1)
								.max(140)
								.describe("What will be true or different, in a few words."),
							spec: z.string().max(MOST_SPEC).describe("As Markdown."),
							status: status.optional(),
							priority: priority.optional(),
							blocked_by: z
								.array(number)
								.optional()
								.describe("Numbers of existing issues that come first."),
							blocked_by_new: z
								.array(number)
								.optional()
								.describe(
									"Positions in this list, from 1, of new ones that come first.",
								),
							playtest: z
								.object({
									id: z.string(),
									comments: z.array(number).min(1),
								})
								.optional()
								.describe(
									"Always give this when the issue comes from the user's playtest comments: the playtest's id, and the comments' numbers. The issue then shows them with their pictures.",
								),
						}),
					)
					.min(1)
					.max(60),
			},
			run: async ({ plan, issues: all }) => {
				const planId = plan ? issues.findPlan(projectId, plan).id : null;
				const made = issues.create(
					projectId,
					all.map((one) => ({
						title: one.title,
						spec: one.spec,
						planId,
						status: one.status ?? "ready-for-agent",
						priority: one.priority,
						blockedBy: idsOf(one.blocked_by),
						blockedByNew: one.blocked_by_new?.map((at) => at - 1),
						sources: one.playtest
							? host.sources(one.playtest.id, one.playtest.comments)
							: [],
					})),
					threadId,
				);
				return `Created:\n${made.map((issue) => line(issues, issue)).join("\n")}`;
			},
		}),
		defineTool({
			name: "issue_update",
			description: `Changes an issue. Set \`in-progress\` right before you work on it: the user then sees that you're on it. Set \`done\` once it works and you checked it, with a note that says what changed and what you didn't check. When you can't go on, set \`needs-info\` with the question, or \`ready-for-human\` with what the user has to do. ${STATUSES}`,
			input: {
				number,
				status: status.optional(),
				note: z
					.string()
					.max(8000)
					.optional()
					.describe("What happened, or what you found out. As Markdown."),
				title: z.string().trim().min(1).max(140).optional(),
				spec: z
					.string()
					.max(MOST_SPEC)
					.optional()
					.describe("Replaces the whole spec."),
				replace: z
					.array(z.object(passage))
					.min(1)
					.max(50)
					.optional()
					.describe(
						"Changes only these passages of the spec. For passages in several issues or in the plan's brief, use `replace` of issue_plan.",
					),
				priority: priority.optional(),
				plan: z
					.string()
					.max(200)
					.optional()
					.describe("The title of the plan it moves to."),
				blocked_by: z
					.array(number)
					.optional()
					.describe("Replaces the numbers of the issues that come first."),
				before: number
					.optional()
					.describe("Moves it right before this issue of the same plan."),
			},
			run: async ({
				number: which,
				plan,
				blocked_by,
				before,
				replace,
				...change
			}) => {
				const { id, spec } = issues.find(projectId, which);
				if (replace) {
					change.spec = replace.reduce(
						(text, one) => replaceIn(`#${which}`, text, one, MOST_SPEC),
						change.spec ?? spec,
					);
				}
				const issue = issues.update(
					id,
					{
						...change,
						...(plan && { planId: issues.findPlan(projectId, plan).id }),
						...(blocked_by && { blockedBy: idsOf(blocked_by) }),
						...(before && { before: issues.find(projectId, before).id }),
					},
					threadId,
				);
				const blockers = issues.blockersOf(issue);
				const next =
					isClosed(issue) || change.status === "needs-info"
						? issues.next(projectId, issue.planId)
						: undefined;
				return [
					line(issues, issue),
					change.status === "in-progress" &&
						blockers.length > 0 &&
						"It's still blocked. Only go on if you're sure that doesn't matter.",
					next && `Next in this plan: #${next.number} ${next.title}`,
				]
					.filter(Boolean)
					.join("\n");
			},
		}),
	];
	// Whoever edited one of their files expects it to count, and a change on top of an older state would be lost.
	return tools.map((tool) => ({
		...tool,
		run: async (input: Parameters<AgentTool["run"]>[0]) => {
			const failed = (await host.catchUp?.()) ?? [];
			const result = await tool.run(input);
			if (failed.length === 0) return result;
			const note = `\n\nNote: these files were changed and can't be read, so the app goes on with what it had before. Repair them, or change issues with the issue_ tools:\n${failed
				.map(({ path, problem }) => `- ${path}: ${problem.slice(0, 300)}`)
				.join("\n")}`;
			return typeof result === "string"
				? result + note
				: { ...result, text: result.text + note };
		},
	}));
}
