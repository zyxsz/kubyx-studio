import type {
	Issue,
	IssueEvent,
	IssuePriority,
	IssueSource,
	IssueStatus,
	IssueSummary,
	Plan,
	PlanKind,
	Work,
} from "@kubyx-studio/api/contract";
import { newId, type Store } from "../store";

const closed = new Set<IssueStatus>(["done", "wontfix"]);
export const isClosed = ({ status }: Pick<Issue, "status">) =>
	closed.has(status);

export type NewIssue = {
	title: string;
	spec: string;
	planId?: string | null;
	status?: IssueStatus;
	priority?: IssuePriority;
	/** Ids of issues that already exist. */
	blockedBy?: string[];
	/** Positions, from 0, of others that are made at the same time. */
	blockedByNew?: number[];
	sources?: IssueSource[];
};

export type IssueChange = Partial<
	Pick<
		Issue,
		| "title"
		| "spec"
		| "planId"
		| "status"
		| "priority"
		| "blockedBy"
		| "threadId"
		| "canvas"
	>
> & {
	/** What happened, for whoever reads the issue later. */
	note?: string;
	/** Moves it before this one, or to the end of its plan with null. */
	before?: string | null;
};

const plain = (name: string) =>
	name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** What has to be done in each Project, in which order, and who's on it. */
export class Issues {
	readonly #issues = new Map<string, Issue>();
	readonly #plans = new Map<string, Plan>();
	/** The last number of each Project. A number is never used twice. */
	#numbers: Record<string, number> = {};
	/** Goes up with every change, so the app knows when to look again. */
	revision = 1;

	private constructor(
		private readonly store: Store,
		private readonly changed: (projectId: string) => void,
	) {}

	static async open(store: Store, changed: (projectId: string) => void) {
		const issues = new Issues(store, changed);
		for (const plan of await store.plans()) issues.#plans.set(plan.id, plan);
		for (const issue of await store.issues()) {
			issues.#issues.set(issue.id, issue);
		}
		issues.#numbers =
			(await store.value<Record<string, number>>("issueNumbers")) ?? {};
		return issues;
	}

	#touch(projectId: string) {
		this.revision += 1;
		this.changed(projectId);
	}

	#save(issue: Issue) {
		this.#issues.set(issue.id, issue);
		void this.store.saveIssue(issue);
		this.#touch(issue.projectId);
	}

	// Looking

	/** The issues of a plan in the order they should be done, or those without a plan. */
	inPlan(projectId: string, planId: string | null) {
		return [...this.#issues.values()]
			.filter(
				(issue) => issue.projectId === projectId && issue.planId === planId,
			)
			.sort((a, b) => a.order - b.order || a.number - b.number);
	}

	plansOf(projectId: string) {
		return [...this.#plans.values()]
			.filter((plan) => plan.projectId === projectId)
			.sort((a, b) => a.createdAt - b.createdAt);
	}

	work(projectId: string): Work {
		const plans = this.plansOf(projectId);
		return {
			plans,
			issues: [...plans.map(({ id }) => id), null].flatMap((planId) =>
				this.inPlan(projectId, planId).map(
					({ spec: _, history: __, sources, ...issue }): IssueSummary => ({
						...issue,
						commentIds: sources.map(({ commentId }) => commentId),
					}),
				),
			),
		};
	}

	get(id: string) {
		const issue = this.#issues.get(id);
		if (!issue) throw new Error("This issue no longer exists.");
		return issue;
	}

	plan(id: string) {
		const plan = this.#plans.get(id);
		if (!plan) throw new Error("This plan no longer exists.");
		return plan;
	}

	find(projectId: string, number: number) {
		const found = [...this.#issues.values()].find(
			(issue) => issue.projectId === projectId && issue.number === number,
		);
		if (!found) throw new Error(`There's no issue #${number} in this Project.`);
		return found;
	}

	/** People say "overnight" for "Overnight fixes". */
	findPlan(projectId: string, name: string) {
		const plans = this.plansOf(projectId);
		const wanted = plain(name);
		const found =
			plans.find(({ id }) => id === name) ??
			plans.find(({ title }) => plain(title) === wanted) ??
			(wanted.length > 2
				? plans.find(({ title }) => plain(title).includes(wanted))
				: undefined);
		if (found) return found;
		const names = plans.map(({ title }) => `“${title}”`).join(", ");
		throw new Error(
			`There's no plan “${name}”. ${names ? `These exist: ${names}.` : "There are none yet."}`,
		);
	}

	/** What still has to be done before this one can start. */
	blockersOf({ blockedBy }: Pick<Issue, "blockedBy">) {
		return blockedBy.flatMap((id) => {
			const blocker = this.#issues.get(id);
			return blocker && !isClosed(blocker) ? blocker : [];
		});
	}

	/** The first one an agent can start right now. */
	next(projectId: string, planId: string | null) {
		return this.inPlan(projectId, planId).find(
			(issue) =>
				issue.status === "ready-for-agent" &&
				this.blockersOf(issue).length === 0,
		);
	}

	// Plans

	savePlan({
		id,
		projectId,
		...about
	}: {
		id?: string;
		projectId: string;
		title?: string;
		kind?: PlanKind;
		brief?: string;
		threadId?: string | null;
		canvas?: Plan["canvas"];
	}): Plan {
		const now = Date.now();
		const before = id ? this.plan(id) : undefined;
		const plan: Plan = {
			id: before?.id ?? newId(),
			projectId,
			title: about.title ?? before?.title ?? "New plan",
			kind: about.kind ?? before?.kind ?? "work",
			brief: about.brief ?? before?.brief ?? "",
			threadId:
				about.threadId === undefined ? before?.threadId : about.threadId,
			canvas: about.canvas === undefined ? before?.canvas : about.canvas,
			createdAt: before?.createdAt ?? now,
			updatedAt: now,
		};
		this.#plans.set(plan.id, plan);
		void this.store.savePlan(plan);
		this.#touch(projectId);
		return plan;
	}

	/** Its issues stay, without a plan. */
	removePlan(id: string) {
		const { projectId } = this.plan(id);
		for (const issue of this.inPlan(projectId, id)) {
			this.update(issue.id, { planId: null }, null);
		}
		this.#plans.delete(id);
		void this.store.deletePlan(id);
		this.#touch(projectId);
	}

	// Issues

	/** Makes several at once, in the order they should be done. */
	create(projectId: string, all: NewIssue[], threadId: string | null) {
		const now = Date.now();
		const ids = all.map(() => newId());
		const made = all.map((input, index): Issue => {
			const planId = input.planId ?? null;
			const last = this.inPlan(projectId, planId).at(-1)?.order ?? 0;
			const number = (this.#numbers[projectId] ?? 0) + 1;
			this.#numbers[projectId] = number;
			const issue: Issue = {
				id: ids[index] ?? newId(),
				projectId,
				number,
				planId,
				title: input.title,
				spec: input.spec,
				status: input.status ?? "needs-triage",
				priority: input.priority ?? "none",
				order: last + 1,
				blockedBy: [
					...(input.blockedBy ?? []),
					...(input.blockedByNew ?? []).flatMap((at) =>
						at !== index ? (ids[at] ?? []) : [],
					),
				],
				threadId: null,
				sources: input.sources ?? [],
				history: [{ id: newId(), at: now, threadId, what: "created" }],
				createdAt: now,
				updatedAt: now,
				closedAt: null,
			};
			this.#save(issue);
			return issue;
		});
		void this.store.saveValue("issueNumbers", this.#numbers);
		return made;
	}

	update(
		id: string,
		{ note, before, ...change }: IssueChange,
		/** The Thread of the agent that did it, or null for the user. */
		threadId: string | null,
	): Issue {
		const issue = this.get(id);
		const now = Date.now();
		const history: IssueEvent[] = [];
		const add = (event: Omit<IssueEvent, "id" | "at" | "threadId">) =>
			history.push({ id: newId(), at: now, threadId, ...event });
		const next: Issue = { ...issue, ...change, updatedAt: now };
		// Whoever starts it is on it.
		if (threadId && change.status === "in-progress") next.threadId = threadId;
		if (next.title !== issue.title) {
			add({ what: "title", from: issue.title, to: next.title });
		}
		if (next.spec !== issue.spec) add({ what: "spec" });
		if (next.priority !== issue.priority) {
			add({ what: "priority", from: issue.priority, to: next.priority });
		}
		if (next.planId !== issue.planId) {
			const nameOf = (plan: string | null) =>
				plan ? this.#plans.get(plan)?.title : undefined;
			add({
				what: "plan",
				from: nameOf(issue.planId),
				to: nameOf(next.planId),
			});
			// Its place was in the other plan.
			next.canvas = null;
			next.order =
				(this.inPlan(issue.projectId, next.planId).at(-1)?.order ?? 0) + 1;
		}
		if (next.blockedBy.join() !== issue.blockedBy.join()) {
			next.blockedBy = [...new Set(next.blockedBy)].filter(
				(other) => other !== id && this.#issues.has(other),
			);
			add({ what: "blocked" });
		}
		if (next.status !== issue.status) {
			add({
				what: "status",
				from: issue.status,
				to: next.status,
				...(note && { text: note }),
			});
			next.closedAt = isClosed(next) ? now : null;
		} else if (note) add({ what: "note", text: note });
		if (!threadId && next.threadId !== issue.threadId) {
			add({ what: "thread", to: next.threadId ?? undefined });
		}
		next.history = [...issue.history, ...history];
		this.#save(next);
		if (before !== undefined) this.#place(next, before);
		return this.get(id);
	}

	/** Counts the plan's issues anew, with this one where it belongs. */
	#place({ id, projectId, planId }: Issue, before: string | null) {
		const others = this.inPlan(projectId, planId).filter(
			(issue) => issue.id !== id,
		);
		const at = others.findIndex((issue) => issue.id === before);
		others.splice(at < 0 ? others.length : at, 0, this.get(id));
		others.forEach((issue, index) => {
			if (issue.order !== index + 1) this.#save({ ...issue, order: index + 1 });
		});
	}

	async remove(id: string) {
		const { sources, projectId } = this.get(id);
		this.#issues.delete(id);
		for (const issue of [...this.#issues.values()]) {
			if (!issue.blockedBy.includes(id)) continue;
			this.#save({
				...issue,
				blockedBy: issue.blockedBy.filter((other) => other !== id),
			});
		}
		await this.store.deleteIssue(id);
		this.#touch(projectId);
		return sources.flatMap(({ image }) => image?.id ?? []);
	}

	// From the Project's folder

	known(id: string) {
		return this.#issues.get(id);
	}

	knownPlan(id: string) {
		return this.#plans.get(id);
	}

	allIn(projectId: string) {
		return [...this.#issues.values()].filter(
			(issue) => issue.projectId === projectId,
		);
	}

	/** Exactly as someone else left it. */
	take(issue: Issue) {
		this.#save(issue);
	}

	takePlan(plan: Plan) {
		this.#plans.set(plan.id, plan);
		void this.store.savePlan(plan);
		this.#touch(plan.projectId);
	}

	/** Makes what came from several people fit together again. */
	settle(projectId: string) {
		const all = this.allIn(projectId).sort(
			(a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
		);
		let last = Math.max(
			this.#numbers[projectId] ?? 0,
			...all.map(({ number }) => number),
		);
		const used = new Set<number>();
		for (const issue of all) {
			const next = { ...issue };
			// Two people made one at the same time. The older one keeps its number, so every PC decides the same.
			if (used.has(issue.number)) {
				last += 1;
				next.number = last;
			}
			used.add(next.number);
			if (issue.planId && !this.#plans.has(issue.planId)) next.planId = null;
			next.blockedBy = issue.blockedBy.filter((id) => this.#issues.has(id));
			if (
				next.number !== issue.number ||
				next.planId !== issue.planId ||
				next.blockedBy.length !== issue.blockedBy.length
			) {
				this.#save(next);
			}
		}
		this.#numbers[projectId] = last;
		void this.store.saveValue("issueNumbers", this.#numbers);
	}

	forgetProject(projectId: string) {
		for (const { id, projectId: from } of [...this.#issues.values()]) {
			if (from === projectId) this.#issues.delete(id);
		}
		for (const { id, projectId: from } of [...this.#plans.values()]) {
			if (from === projectId) this.#plans.delete(id);
		}
	}
}
