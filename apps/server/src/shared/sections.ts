import { basename } from "node:path";
import {
	type Issue,
	issuePriorities,
	issueStatuses,
	type Plan,
	type Project,
	SOMEONE,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import type { Attachments } from "../attachments";
import type { Issues } from "../issues/issues";
import { type Memory, toSlug } from "../memory/memory";
import type { Roblox } from "../roblox/roblox";
import type { Section } from "./folders";

/** Facts at the top, and what someone wrote below. */
export const toFile = (facts: Record<string, unknown>, text: string) =>
	`---\n${Bun.YAML.stringify(facts, null, 2).trimEnd()}\n---\n\n${text}\n`;

export function fromFile(content: string): { facts: unknown; text: string } {
	if (/^(<{7}|={7}|>{7})( |$)/m.test(content)) {
		throw new Error("Two versions of it still have to be merged.");
	}
	const [, facts, text] =
		content.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/) ?? [];
	if (facts === undefined) throw new Error("It has no facts at the top.");
	return {
		facts: Bun.YAML.parse(facts),
		text: (text ?? "").replace(/\n$/, ""),
	};
}

const time = z
	.string()
	.transform((value) => Date.parse(value))
	.refine((value) => !Number.isNaN(value));
const at = (value: number) => new Date(value).toISOString();
const id = z.string().regex(/^[\w-]{8,64}$/);

// Plans and issues

const planFacts = z.object({
	id,
	title: z.string().min(1),
	kind: z.enum(["feature", "work"]),
	created: time,
	updated: time,
});

const issueFacts = z.object({
	id,
	number: z.number().int().positive(),
	title: z.string().min(1),
	status: z.enum(issueStatuses),
	priority: z.enum(issuePriorities),
	plan: id.nullable(),
	order: z.number(),
	blocked_by: z.array(id),
	created: time,
	updated: time,
	closed: time.nullable(),
	comments: z.array(
		z.object({
			playtest: z.string(),
			comment: z.string(),
			second: z.number(),
			text: z.string(),
			picture: z.object({ id, name: z.string() }).nullable(),
		}),
	),
	history: z.array(
		z.object({
			id: z.string(),
			at: time,
			by: z.enum(["user", "agent"]),
			what: z.enum([
				"created",
				"status",
				"priority",
				"plan",
				"title",
				"spec",
				"blocked",
				"thread",
				"note",
			]),
			from: z.string().optional(),
			to: z.string().optional(),
			text: z.string().optional(),
		}),
	),
});

/** The same Project can be in two folders on one PC, and ids are only used once in the app. */
const shared = (local: string) => local.replace(/~.*$/, "");
const nameOf = (path: string) => path.match(/([\w-]{8})\.md$/)?.[1] ?? "";
const short = (local: string) => shared(local).slice(0, 8);

const planPath = ({ id, title }: Plan) =>
	`plans/${toSlug(title).slice(0, 40).replace(/-$/, "")}-${short(id)}.md`;
const issuePath = ({ id, number }: Issue) =>
	`issues/${String(number).padStart(4, "0")}-${short(id)}.md`;

export function issueSection(
	issues: Issues,
	attachments: Attachments,
): Section {
	const toLocal = (project: Project, one: string, isPlan = false) => {
		const own = `${one}~${project.id.slice(0, 8)}`;
		const known = (key: string) =>
			isPlan ? issues.knownPlan(key) : issues.known(key);
		if (known(own)) return own;
		const other = known(one);
		return other && other.projectId !== project.id ? own : one;
	};
	const allOf = (project: Project) => issues.allIn(project.id);

	const takePlan = (project: Project, content: string) => {
		const { facts, text } = fromFile(content);
		const { id, title, kind, created, updated } = planFacts.parse(facts);
		const local = toLocal(project, id, true);
		issues.takePlan({
			// Who runs it and where it stands on the canvas is only about this PC.
			...issues.knownPlan(local),
			id: local,
			projectId: project.id,
			title,
			kind,
			brief: text,
			createdAt: created,
			updatedAt: updated,
		});
	};

	const takeIssue = (project: Project, content: string) => {
		const { facts, text } = fromFile(content);
		const found = issueFacts.parse(facts);
		const local = toLocal(project, found.id);
		const before = issues.known(local);
		const threads = new Map(
			before?.history.map(({ id, threadId }) => [id, threadId]),
		);
		issues.take({
			threadId: null,
			...before,
			id: local,
			projectId: project.id,
			number: found.number,
			planId: found.plan && toLocal(project, found.plan, true),
			title: found.title,
			spec: text,
			status: found.status,
			priority: found.priority,
			order: found.order,
			blockedBy: found.blocked_by.map((one) => toLocal(project, one)),
			sources: found.comments.map(
				({ playtest, comment, picture, ...rest }) => ({
					playtestId: playtest,
					commentId: comment,
					image: picture,
					...rest,
				}),
			),
			history: found.history.map(({ by, ...event }) => ({
				...event,
				threadId: threads.has(event.id)
					? (threads.get(event.id) ?? null)
					: by === "agent"
						? "elsewhere"
						: SOMEONE,
			})),
			createdAt: found.created,
			updatedAt: found.updated,
			closedAt: found.closed,
		});
	};

	return {
		owns: (path) => /^(plans|issues)\/[^/]+\.md$|^pictures\/[^/]+$/.test(path),
		isReady: async () => true,
		files: async (project) => {
			const files = new Map<string, string | Buffer>();
			for (const plan of issues.plansOf(project.id)) {
				const { id, title, kind, brief, createdAt, updatedAt } = plan;
				files.set(
					planPath(plan),
					toFile(
						{
							id: shared(id),
							title,
							kind,
							created: at(createdAt),
							updated: at(updatedAt),
						},
						brief,
					),
				);
			}
			for (const issue of allOf(project)) {
				files.set(
					issuePath(issue),
					toFile(
						{
							id: shared(issue.id),
							number: issue.number,
							title: issue.title,
							status: issue.status,
							priority: issue.priority,
							plan: issue.planId && shared(issue.planId),
							order: issue.order,
							blocked_by: issue.blockedBy.map(shared),
							created: at(issue.createdAt),
							updated: at(issue.updatedAt),
							closed: issue.closedAt && at(issue.closedAt),
							comments: issue.sources.map((source) => ({
								playtest: source.playtestId,
								comment: source.commentId,
								second: source.second,
								text: source.text,
								picture: source.image && {
									id: source.image.id,
									name: source.image.name,
								},
							})),
							history: issue.history.map(
								({ id, at: when, threadId, what, from, to, text }) => ({
									id,
									at: at(when),
									by: threadId && threadId !== SOMEONE ? "agent" : "user",
									what,
									// Threads are only on this PC.
									...(from !== undefined && what !== "thread" && { from }),
									...(to !== undefined && what !== "thread" && { to }),
									...(text !== undefined && { text }),
								}),
							),
						},
						issue.spec,
					),
				);
				for (const { image } of issue.sources) {
					const file = image && (await attachments.file(image.id));
					if (file) files.set(`pictures/${file.name}`, file.data);
				}
			}
			return files;
		},
		take: async (project, path, content) => {
			if (path.startsWith("pictures/")) {
				await attachments.put(basename(path), content);
			} else if (path.startsWith("plans/")) {
				takePlan(project, content.toString("utf8"));
			} else takeIssue(project, content.toString("utf8"));
		},
		drop: async (project, path, onDisk) => {
			const name = nameOf(path);
			const folder = path.split("/")[0];
			if (folder === "pictures" || !name) return;
			// It only got another name.
			const isThere = [...onDisk].some(
				(other) => other.startsWith(`${folder}/`) && nameOf(other) === name,
			);
			if (isThere) return;
			if (folder === "plans") {
				const plan = issues
					.plansOf(project.id)
					.find(({ id }) => short(id) === name);
				if (plan) issues.removePlan(plan.id);
				return;
			}
			const issue = allOf(project).find(({ id }) => short(id) === name);
			// Its pictures stay in the app, in case it comes back.
			if (issue) await issues.remove(issue.id);
		},
		settle: async (project) => issues.settle(project.id),
	};
}

// Memories

export const memorySection = (memory: Memory): Section => ({
	owns: (path) => /^memories\/(rules|facts|plans)\/[^/]+\.md$/.test(path),
	isReady: (project) => memory.isReady(project),
	files: async (project) =>
		new Map(
			(await memory.all(project)).map(({ path, title, text }) => [
				`memories/${path}`,
				toFile({ title }, text),
			]),
		),
	take: async (project, path, content) => {
		const { facts, text } = fromFile(content.toString("utf8"));
		const { title } = z.object({ title: z.string().min(1) }).parse(facts);
		await memory.put(project, {
			path: path.replace(/^memories\//, ""),
			title,
			text,
		});
	},
	drop: (project, path) =>
		memory.take(project, path.replace(/^memories\//, "")),
	settle: (project) => memory.reload(project),
});

// Places and uploaded pictures

const places = z.array(
	z.object({
		name: z.string(),
		placeId: z.number().nullable(),
		universeId: z.number().nullable(),
		file: z.string().nullable(),
		rojo: z.string().nullable(),
		isStart: z.boolean(),
		isCopy: z.boolean().optional(),
		source: z.enum(["project", "user"]),
	}),
);
export type SharedPlace = z.infer<typeof places>[number];

const json = (value: unknown) => `${JSON.stringify(value, null, "\t")}\n`;

export const robloxSection = (roblox: Roblox): Section => ({
	owns: (path) => path === "places.json" || path === "uploads.json",
	isReady: async () => true,
	files: async (project) => {
		const files = new Map<string, string>();
		const found = roblox.sharedPlaces(project);
		if (found.length > 0) files.set("places.json", json(found));
		const uploads = Object.entries(roblox.uploadsOf(project.id)).sort(
			([a], [b]) => a.localeCompare(b),
		);
		if (uploads.length > 0) {
			files.set("uploads.json", json(Object.fromEntries(uploads)));
		}
		return files;
	},
	take: async (project, path, content) => {
		const value: unknown = JSON.parse(content.toString("utf8"));
		if (path === "places.json") {
			roblox.takePlaces(project, places.parse(value));
		} else {
			roblox.takeUploads(
				project.id,
				z.record(z.string(), z.string().regex(/^\d+$/)).parse(value),
			);
		}
	},
	// One file for all of them, so it was only lost.
	drop: async () => {},
});
