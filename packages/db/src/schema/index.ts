import type {
	AccessMode,
	Activity,
	AgentKind,
	Effort,
	Goal,
	Issue,
	Item,
	Message,
	Plan,
	Playtest,
	Provider,
	Thread,
	ThreadOrigin,
	ThreadStatus,
	Trail,
} from "@kubyx-studio/api/contract";
import {
	type AnySQLiteColumn,
	index,
	integer,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

// Times are in milliseconds.

export const projects = sqliteTable("projects", {
	id: text().primaryKey(),
	name: text().notNull(),
	path: text().notNull().unique(),
	openedAt: integer().notNull(),
});

export const threads = sqliteTable(
	"threads",
	{
		id: text().primaryKey(),
		projectId: text()
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		parentId: text().references((): AnySQLiteColumn => threads.id, {
			onDelete: "cascade",
		}),
		origin: text().$type<ThreadOrigin>().notNull().default("user"),
		forkedFrom: text(),
		agent: text().$type<AgentKind>().notNull().default("plain"),
		leads: integer({ mode: "boolean" }).notNull().default(false),
		alone: integer({ mode: "boolean" }).notNull().default(false),
		alert: text({ mode: "json" }).$type<Thread["alert"]>(),
		/** A Delegate that still has to tell its parent how it went. */
		owesReport: integer({ mode: "boolean" }).notNull().default(false),
		title: text().notNull(),
		provider: text().$type<Provider>().notNull(),
		model: text().notNull(),
		effort: text().$type<Effort>().notNull(),
		fast: integer({ mode: "boolean" }).notNull().default(false),
		accessMode: text().$type<AccessMode>().notNull(),
		/** The Provider's own id for the conversation, to continue it later. */
		sessionId: text(),
		branch: text(),
		status: text().$type<ThreadStatus>().notNull(),
		statusSince: integer().notNull(),
		reason: text().$type<NonNullable<Thread["reason"]>>(),
		resumeAt: integer(),
		settledAt: integer(),
		queued: text({ mode: "json" }).$type<Message>(),
		activity: text({ mode: "json" }).$type<Activity>(),
		trail: text({ mode: "json" }).$type<Trail>(),
		goal: text({ mode: "json" }).$type<Goal>(),
		tokens: integer().notNull().default(0),
		tokenLimit: integer().notNull().default(200_000),
		cacheUntil: integer(),
		createdAt: integer().notNull(),
	},
	(table) => [index("threads_project").on(table.projectId)],
);

/** What a Thread shows, in order. */
export const items = sqliteTable(
	"items",
	{
		id: text().primaryKey(),
		threadId: text()
			.notNull()
			.references(() => threads.id, { onDelete: "cascade" }),
		position: integer().notNull(),
		data: text({ mode: "json" }).$type<Item>().notNull(),
	},
	(table) => [index("items_thread").on(table.threadId, table.position)],
);

export const playtests = sqliteTable(
	"playtests",
	{
		id: text().primaryKey(),
		projectId: text()
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		startedAt: integer().notNull(),
		data: text({ mode: "json" }).$type<Playtest>().notNull(),
	},
	(table) => [index("playtests_project").on(table.projectId)],
);

export const plans = sqliteTable(
	"plans",
	{
		id: text().primaryKey(),
		projectId: text()
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		data: text({ mode: "json" }).$type<Plan>().notNull(),
	},
	(table) => [index("plans_project").on(table.projectId)],
);

export const issues = sqliteTable(
	"issues",
	{
		id: text().primaryKey(),
		projectId: text()
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		data: text({ mode: "json" }).$type<Issue>().notNull(),
	},
	(table) => [index("issues_project").on(table.projectId)],
);

/** Settings, and small things worth remembering between runs. */
export const values = sqliteTable("values", {
	key: text().primaryKey(),
	value: text({ mode: "json" }).$type<unknown>().notNull(),
});
