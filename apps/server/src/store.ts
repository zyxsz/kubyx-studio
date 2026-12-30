import { randomUUID } from "node:crypto";
import {
	defaultSettings,
	type Issue,
	type Item,
	type Plan,
	type Playtest,
	type Project,
	type Settings,
	type Thread,
} from "@kubyx-studio/api/contract";
import type { Database } from "@kubyx-studio/db";
import {
	issues,
	items,
	plans,
	playtests,
	projects,
	threads,
	values,
} from "@kubyx-studio/db/schema/index";
import { and, asc, eq, inArray, like, or } from "drizzle-orm";

/** A Thread, with what only the server needs. */
export type SavedThread = Thread & {
	/** The Provider's own id for the conversation. */
	sessionId: string | null;
	/** A Delegate that still has to tell its parent how it went. */
	owesReport: boolean;
};

/** Reads and writes everything the app remembers. Writes happen one after another, in the order they were asked for. */
export class Store {
	#last: Promise<unknown> = Promise.resolve();

	constructor(private readonly db: Database) {}

	#write<Result>(run: () => Promise<Result>): Promise<Result> {
		const next = this.#last.then(run);
		this.#last = next.catch(() => {});
		return next;
	}

	/** The ones the user removed are apart. Nothing of them is lost, so they can come back. */
	async projects(): Promise<{ shown: Project[]; removed: Project[] }> {
		const all = await this.db.select().from(projects);
		const gone = new Set(await this.value<string[]>("removedProjects"));
		return {
			shown: all.filter(({ id }) => !gone.has(id)),
			removed: all.filter(({ id }) => gone.has(id)),
		};
	}

	saveRemoved(all: Project[]) {
		return this.saveValue(
			"removedProjects",
			all.map(({ id }) => id),
		);
	}

	saveProject(project: Project) {
		return this.#write(() =>
			this.db
				.insert(projects)
				.values(project)
				.onConflictDoUpdate({ target: projects.id, set: project }),
		);
	}

	threads(): Promise<SavedThread[]> {
		return this.db.select().from(threads);
	}

	saveThread(thread: SavedThread) {
		return this.#write(() =>
			this.db
				.insert(threads)
				.values(thread)
				.onConflictDoUpdate({ target: threads.id, set: thread }),
		);
	}

	/** Its messages and the Threads its agent started go with it. */
	deleteThread(id: string) {
		return this.#write(() => this.db.delete(threads).where(eq(threads.id, id)));
	}

	/** In order. Positions can have gaps where something was removed. */
	async items(threadId: string): Promise<{ data: Item; position: number }[]> {
		// What was said a moment ago may still be on its way there.
		await this.#last;
		return this.db
			.select({ data: items.data, position: items.position })
			.from(items)
			.where(eq(items.threadId, threadId))
			.orderBy(asc(items.position));
	}

	/** Every edit of a file with this name in a Project, the newest first. */
	async edits(projectId: string, name: string) {
		const rows = await this.db
			.select({ threadId: items.threadId, data: items.data })
			.from(items)
			.innerJoin(threads, eq(items.threadId, threads.id))
			.where(
				and(
					eq(threads.projectId, projectId),
					like(items.data, '%"type":"edit"%'),
					like(items.data, `%${JSON.stringify(name).slice(1, -1)}%`),
				),
			);
		return rows.toSorted((a, b) => b.data.at - a.data.at);
	}

	/** Everything in a Project's conversations that may be about a Design. */
	async aboutDesigns(projectId: string) {
		return this.db
			.select({ threadId: items.threadId, data: items.data })
			.from(items)
			.innerJoin(threads, eq(items.threadId, threads.id))
			.where(
				and(
					eq(threads.projectId, projectId),
					or(
						like(items.data, '%"type":"design"%'),
						like(items.data, "%](design:%"),
						like(items.data, '%"designs":[%'),
						and(
							like(items.data, '%"type":"edit"%'),
							like(items.data, "%.kubyx-studio%designs%"),
						),
					),
				),
			);
	}

	saveItem(threadId: string, position: number, data: Item) {
		return this.#write(() =>
			this.db
				.insert(items)
				.values({ id: data.id, threadId, position, data })
				.onConflictDoUpdate({ target: items.id, set: { data, position } }),
		);
	}

	/** All items of a new Thread at once. */
	saveItems(threadId: string, all: Item[]) {
		return this.#write(async () => {
			for (let from = 0; from < all.length; from += CHUNK) {
				const some = all.slice(from, from + CHUNK);
				await this.db.insert(items).values(
					some.map((data, index) => ({
						id: data.id,
						threadId,
						position: from + index,
						data,
					})),
				);
			}
		});
	}

	deleteItems(ids: string[]) {
		return this.#write(async () => {
			for (let from = 0; from < ids.length; from += CHUNK) {
				await this.db
					.delete(items)
					.where(inArray(items.id, ids.slice(from, from + CHUNK)));
			}
		});
	}

	/** The pictures that no Thread, playtest or issue shows anymore. */
	async unused(pictures: string[]) {
		await this.#last;
		const found = await Promise.all(
			pictures.map(async (id) => {
				for (const table of [issues, playtests, items]) {
					const [row] = await this.db
						.select({ id: table.id })
						.from(table)
						.where(like(table.data, `%${id}%`))
						.limit(1);
					if (row) return [];
				}
				return [id];
			}),
		);
		return found.flat();
	}

	async plans(): Promise<Plan[]> {
		const rows = await this.db.select({ data: plans.data }).from(plans);
		return rows.map(({ data }) => data);
	}

	savePlan(data: Plan) {
		const { id, projectId } = data;
		return this.#write(() =>
			this.db
				.insert(plans)
				.values({ id, projectId, data })
				.onConflictDoUpdate({ target: plans.id, set: { data } }),
		);
	}

	deletePlan(id: string) {
		return this.#write(() => this.db.delete(plans).where(eq(plans.id, id)));
	}

	async issues(): Promise<Issue[]> {
		const rows = await this.db.select({ data: issues.data }).from(issues);
		return rows.map(({ data }) => data);
	}

	saveIssue(data: Issue) {
		const { id, projectId } = data;
		return this.#write(() =>
			this.db
				.insert(issues)
				.values({ id, projectId, data })
				.onConflictDoUpdate({ target: issues.id, set: { data } }),
		);
	}

	deleteIssue(id: string) {
		return this.#write(() => this.db.delete(issues).where(eq(issues.id, id)));
	}

	async playtests(): Promise<Playtest[]> {
		const rows = await this.db.select({ data: playtests.data }).from(playtests);
		return rows.map(({ data }) => data);
	}

	savePlaytest(data: Playtest) {
		const { id, projectId, startedAt } = data;
		return this.#write(() =>
			this.db
				.insert(playtests)
				.values({ id, projectId, startedAt, data })
				.onConflictDoUpdate({ target: playtests.id, set: { data } }),
		);
	}

	deletePlaytest(id: string) {
		return this.#write(() =>
			this.db.delete(playtests).where(eq(playtests.id, id)),
		);
	}

	async settings(): Promise<Settings> {
		const saved = await this.value<Settings>("settings");
		return {
			...defaultSettings,
			...saved,
			// Saved before there was a Provider, it says nothing about it.
			disabledServers: {
				...defaultSettings.disabledServers,
				...saved?.disabledServers,
			},
		};
	}

	async value<Value>(key: string): Promise<Value | undefined> {
		const [row] = await this.db
			.select()
			.from(values)
			.where(eq(values.key, key));
		return row?.value as Value | undefined;
	}

	deleteValue(key: string) {
		return this.#write(() => this.db.delete(values).where(eq(values.key, key)));
	}

	saveValue(key: string, value: unknown) {
		return this.#write(() =>
			this.db
				.insert(values)
				.values({ key, value })
				.onConflictDoUpdate({ target: values.key, set: { value } }),
		);
	}
}

/** SQLite only takes so many values at once. */
const CHUNK = 200;

export const newId = () => randomUUID();
