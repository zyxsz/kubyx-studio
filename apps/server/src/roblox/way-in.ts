import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { FOLDER } from "../shared/folders";
import { replaceFile } from "../shared/replace";
import { stepInput } from "./playtest";

// How a playtest gets from Play to where a player can act: past the title screen, on a test save. It's found out once for
// each place and kept in the Project, so no agent has to work it out again.

export const WAY_IN = `${FOLDER}/playtest.json`;

const wayIn = z.object({
	/** Luau in the place before Play, such as choosing a test save. */
	before: z.string().default(""),
	/** Undoes that. Also runs before the place is saved. */
	after: z.string().default(""),
	steps: z.array(stepInput).max(12).default([]),
	/** True once the player is in the game. */
	inside: z.string(),
	about: z.string().default(""),
	/** How long it took the last time, in seconds. */
	usual: z.number().nullable().default(null),
});
export type WayIn = z.infer<typeof wayIn>;

const all = z.record(z.string(), wayIn);

async function read(folder: string): Promise<Record<string, WayIn>> {
	const text = await readFile(join(folder, WAY_IN), "utf8").catch(() => null);
	if (text === null) return {};
	const found = all.safeParse(
		(() => {
			try {
				return JSON.parse(text);
			} catch {
				return null;
			}
		})(),
	);
	if (!found.success) {
		throw new Error(`${WAY_IN} can’t be read. Repair it, or delete it.`);
	}
	return found.data;
}

/** Of a place, by its name. */
export async function readWayIn(
	folder: string,
	place: string,
): Promise<WayIn | null> {
	return (await read(folder))[place] ?? null;
}

let turn: Promise<unknown> = Promise.resolve();

/** One after the other, because all places share the file. */
export function saveWayIn(folder: string, place: string, next: WayIn | null) {
	const saving = turn.then(async () => {
		const before = await read(folder);
		const { [place]: _, ...others } = before;
		const path = join(folder, WAY_IN);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(
			`${path}.tmp`,
			`${JSON.stringify(next ? { ...others, [place]: next } : others, null, "\t")}\n`,
		);
		await replaceFile(`${path}.tmp`, path);
	});
	turn = saving.catch(() => {});
	return saving;
}
