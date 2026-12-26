import { afterAll, expect, test } from "bun:test";
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb, prepareDb } from "@kubyx-studio/db";

const folder = mkdtempSync(join(tmpdir(), "kubyx-update-"));
const file = join(folder, "it's studio.db");
const copy = `${file}.before-update`;
const all = join(import.meta.dir, "../../../packages/db/src/migrations");
const older = join(folder, "older");
const open = () =>
	createDb({
		DATABASE_URL: `file:${encodeURI(file.replaceAll("\\", "/"))}`,
	});

afterAll(() => {
	try {
		rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
	} catch {
		// Windows can hold on to a database file a little longer.
	}
});

test("the database is copied before a newer version changes it, and only then", async () => {
	cpSync(all, older, { recursive: true });
	const last = readdirSync(older).sort().at(-1) as string;
	rmSync(join(older, last), { recursive: true });

	const before = open();
	await prepareDb(before, older);
	expect(existsSync(copy)).toBe(false);
	const [{ count }] = (await before.all(
		"SELECT count(*) AS count FROM __drizzle_migrations",
	)) as [{ count: number }];
	before.$client.close();

	const after = open();
	await prepareDb(after, all);
	const kept = createDb({
		DATABASE_URL: `file:${encodeURI(copy.replaceAll("\\", "/"))}`,
	});
	expect(
		await kept.all("SELECT count(*) AS count FROM __drizzle_migrations"),
	).toEqual([{ count }]);
	kept.$client.close();

	const { mtimeMs } = statSync(copy);
	await prepareDb(after, all);
	expect(statSync(copy).mtimeMs).toBe(mtimeMs);
	after.$client.close();
});
