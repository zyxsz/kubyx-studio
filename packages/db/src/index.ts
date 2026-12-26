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

/** Brings the database up to date. Run it before anything else uses it. */
export async function prepareDb(
	db: Database,
	migrationsFolder = join(import.meta.dirname, "migrations"),
) {
	await db.run("PRAGMA journal_mode = WAL");
	// Another program may look at the file at the same moment. Then it waits instead of failing.
	await db.run("PRAGMA busy_timeout = 5000");
	await db.run("PRAGMA foreign_keys = ON");
	await migrate(db, { migrationsFolder });
}
