import { existsSync } from "node:fs";
import { readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

import type { DatabaseConfig } from "./config";
import { relations } from "./relations";

export function createDb(env: DatabaseConfig) {
	const client = createClient({
		url: env.DATABASE_URL,
	});

	return drizzle({ client, relations });
}

export type Database = ReturnType<typeof createDb>;

/**
 * An older version of the app can't open a database that a newer one changed. So the file as it was is kept beside it, in
 * "studio.db.before-update". Only the last one, and only when something is about to change.
 */
async function keepCopy(db: Database, migrationsFolder: string) {
	const [main] = await db.all<{ file: string }>(
		"SELECT file FROM pragma_database_list WHERE name = 'main'",
	);
	const [table] = await db.all<{ name: string }>(
		"SELECT name FROM sqlite_master WHERE name = '__drizzle_migrations'",
	);
	if (!main?.file || !table) return;
	const [done] = await db.all<{ count: number }>(
		"SELECT count(*) AS count FROM __drizzle_migrations",
	);
	const folders = await readdir(migrationsFolder);
	const all = folders.filter((name) =>
		existsSync(join(migrationsFolder, name, "migration.sql")),
	);
	if (!done?.count || done.count >= all.length) return;
	const copy = `${main.file}.before-update`;
	// The old copy only goes once the new one is whole.
	await rm(`${copy}.new`, { force: true });
	await db.run(`VACUUM INTO '${`${copy}.new`.replaceAll("'", "''")}'`);
	await rm(copy, { force: true });
	await rename(`${copy}.new`, copy);
}

/** Brings the database up to date. Run it before anything else uses it. */
export async function prepareDb(
	db: Database,
	migrationsFolder = join(import.meta.dirname, "migrations"),
) {
	await db.run("PRAGMA journal_mode = WAL");
	// Another program may look at the file at the same moment. Then it waits instead of failing.
	await db.run("PRAGMA busy_timeout = 5000");
	await db.run("PRAGMA foreign_keys = ON");
	await keepCopy(db, migrationsFolder);
	await migrate(db, { migrationsFolder });
}
