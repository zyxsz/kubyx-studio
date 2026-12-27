import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
	Project,
	SaveWorkflow,
	Workflow,
	WorkflowRun,
	WorkflowRunStep,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { FOLDER } from "../shared/folders";
import { replaceFile } from "../shared/replace";
import { fromFile, toFile } from "../shared/sections";

// A workflow is work that comes up again and again, written down as steps. Each is one Markdown file in the Project, so people
// can read and change it by hand. What runs right now is only about this PC, and stays in the app.

export const WORKFLOWS = `${FOLDER}/workflows`;
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;
const RUNS = "workflow-runs";
const KEPT_RUNS = 150;

type Where = Pick<Project, "id" | "path">;

const facts = z.object({
	title: z.string().min(1),
	about: z.string().nullish(),
	categories: z.array(z.string()).nullish(),
	created: z.string().nullish(),
	updated: z.string().nullish(),
});

const time = (value: string | null | undefined) =>
	(value && Date.parse(value)) || 0;

const toSlug = (title: string) => {
	const slug =
		title
			.normalize("NFKD")
			.replace(/[\u0300-\u036f]/g, "")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 50) || "workflow";
	// The address of the page that makes one.
	return slug === "new" ? "new-workflow" : slug;
};

/** "## Title" begins a step, and what's below says how it's done. */
export function readSteps(text: string): Workflow["steps"] {
	return text
		.replaceAll("\r\n", "\n")
		.split(/^## +/m)
		.slice(1)
		.map((part) => {
			const [title = "", ...rest] = part.split("\n");
			return {
				title: title.replace(/^\d+[.)] +/, "").trim(),
				text: rest.join("\n").trim(),
			};
		})
		.filter(({ title }) => title);
}

const writeSteps = (steps: Workflow["steps"]) =>
	steps
		.map(({ title, text }, index) => {
			// A heading of the same size inside would begin another step.
			const inside = text.trim().replace(/^#{1,2} +/gm, "### ");
			return `## ${index + 1}. ${title}${inside ? `\n\n${inside}` : ""}`;
		})
		.join("\n\n");

export class Workflows {
	#revision = 0;
	#runs: WorkflowRun[] = [];

	constructor(
		private readonly host: {
			changed: () => void;
			saveRuns: (runs: WorkflowRun[]) => void;
		},
		runs: WorkflowRun[] = [],
	) {
		this.#runs = runs;
	}

	static async open(
		store: {
			value<Value>(key: string): Promise<Value | undefined>;
			saveValue(key: string, value: unknown): unknown;
		},
		changed: () => void,
	) {
		return new Workflows(
			{ changed, saveRuns: (runs) => void store.saveValue(RUNS, runs) },
			await store.value<WorkflowRun[]>(RUNS),
		);
	}

	/** Goes up whenever a workflow or a run changed. */
	get revision() {
		return this.#revision;
	}

	#tell() {
		this.#revision += 1;
		this.host.changed();
	}

	#file({ path }: Where, id: string) {
		if (!SLUG.test(id)) throw new Error("There’s no such workflow.");
		return join(path, WORKFLOWS, `${id}.md`);
	}

	async all(project: Where): Promise<Workflow[]> {
		const files = await readdir(join(project.path, WORKFLOWS)).catch(() => []);
		const found = await Promise.all(
			files
				.filter((file) => file.endsWith(".md"))
				.map((file) =>
					// One that can't be read doesn't hide the others.
					this.get(project, file.replace(/\.md$/, "")).catch(() => null),
				),
		);
		return found
			.filter((workflow) => workflow !== null)
			.sort((a, b) => a.title.localeCompare(b.title));
	}

	async get(project: Where, id: string): Promise<Workflow> {
		const content = await readFile(this.#file(project, id), "utf8").catch(
			() => null,
		);
		if (content === null) {
			throw new Error(`There’s no workflow “${id}”. workflow_list shows all.`);
		}
		const { facts: known, text } = fromFile(content.replaceAll("\r\n", "\n"));
		const { title, about, categories, created, updated } = facts.parse(known);
		return {
			id,
			title,
			about: about ?? "",
			categories: categories ?? [],
			steps: readSteps(text),
			createdAt: time(created),
			updatedAt: time(updated),
		};
	}

	/** A new one, or a change. What's left out stays as it is. Answers with its id. */
	async save(
		project: Where,
		{ workflow: known, ...change }: Omit<SaveWorkflow, "id">,
	): Promise<string> {
		const now = Date.now();
		const before = known ? await this.get(project, known) : null;
		const next = {
			title: change.title ?? before?.title ?? "",
			about: change.about ?? before?.about ?? "",
			categories: [
				...new Map(
					(change.categories ?? before?.categories ?? []).map((name) => [
						name.toLowerCase(),
						name,
					]),
				).values(),
			],
			steps: change.steps ?? before?.steps ?? [],
		};
		if (!next.title) throw new Error("A workflow needs a title.");
		if (next.steps.length === 0) {
			throw new Error("A workflow needs at least one step.");
		}
		let id = known;
		if (!id) {
			const base = toSlug(next.title);
			id = base;
			for (let count = 2; existsSync(this.#file(project, id)); count++) {
				id = `${base}-${count}`;
			}
		}
		const path = this.#file(project, id);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(
			`${path}.tmp`,
			toFile(
				{
					title: next.title,
					about: next.about,
					categories: next.categories,
					created: new Date(before?.createdAt || now).toISOString(),
					updated: new Date(now).toISOString(),
				},
				writeSteps(next.steps),
			),
		);
		await replaceFile(`${path}.tmp`, path);
		this.#tell();
		return id;
	}

	async delete(project: Where, id: string) {
		await rm(this.#file(project, id), { force: true });
		this.#tell();
	}

	// Runs

	runsIn(projectId: string) {
		return this.#runs.filter((run) => run.projectId === projectId);
	}

	/** What this Thread goes through right now. */
	current(threadId: string) {
		return this.#runs.find(
			(run) => run.threadId === threadId && run.state === "running",
		);
	}

	#change(run: WorkflowRun) {
		this.#runs = [run, ...this.#runs.filter(({ id }) => id !== run.id)]
			.sort((a, b) => b.startedAt - a.startedAt)
			.slice(0, KEPT_RUNS);
		this.host.saveRuns(this.#runs);
		this.#tell();
	}

	/** A Thread goes through one at a time, so the one before ends here. */
	start(projectId: string, threadId: string, workflow: Workflow): WorkflowRun {
		const before = this.current(threadId);
		if (before) this.stop(before.id);
		const now = Date.now();
		const run: WorkflowRun = {
			id: randomUUID(),
			workflowId: workflow.id,
			projectId,
			threadId,
			title: workflow.title,
			state: "running",
			startedAt: now,
			endedAt: null,
			steps: workflow.steps.map(({ title }, index) => ({
				title,
				state: index === 0 ? "running" : "waiting",
				note: "",
				startedAt: index === 0 ? now : null,
				endedAt: null,
			})),
		};
		this.#change(run);
		return run;
	}

	/** Ends the step that runs and begins the next one. The last one ends the run. */
	advance(
		run: WorkflowRun,
		result: Extract<WorkflowRunStep["state"], "done" | "skipped">,
		note: string,
	) {
		const at = run.steps.findIndex(({ state }) => state === "running");
		const now = Date.now();
		const steps = run.steps.map((step, index): WorkflowRunStep => {
			if (index === at) return { ...step, state: result, note, endedAt: now };
			return index === at + 1
				? { ...step, state: "running", startedAt: now }
				: step;
		});
		const isOver = at + 1 >= steps.length;
		const next: WorkflowRun = {
			...run,
			steps,
			...(isOver && { state: "done", endedAt: now }),
		};
		this.#change(next);
		return { run: next, at };
	}

	stop(id: string) {
		const run = this.#runs.find((one) => one.id === id);
		if (run?.state !== "running") return;
		this.#change({ ...run, state: "stopped", endedAt: Date.now() });
	}

	forgetThread(threadId: string) {
		if (!this.#runs.some((run) => run.threadId === threadId)) return;
		this.#runs = this.#runs.filter((run) => run.threadId !== threadId);
		this.host.saveRuns(this.#runs);
		this.#tell();
	}
}
