import { rename } from "node:fs/promises";

/** What Windows says while a virus scanner, a sync program or a reader still holds one of the files. */
const HELD = new Set(["EPERM", "EACCES", "EBUSY"]);
const WAITS = [20, 60, 150, 300, 600, 1000];

/** Puts a finished file in the place of another one. On Windows that can fail for a moment, so it's tried again. */
export async function replaceFile(
	from: string,
	to: string,
	move: (from: string, to: string) => Promise<void> = rename,
) {
	for (const wait of WAITS) {
		try {
			return await move(from, to);
		} catch (error) {
			if (!HELD.has((error as NodeJS.ErrnoException).code ?? "")) throw error;
			await Bun.sleep(wait);
		}
	}
	return move(from, to);
}
