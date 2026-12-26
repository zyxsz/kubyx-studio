import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { Item, StepAction } from "@kubyx-studio/api/contract";

type Edit = Extract<StepAction, { type: "edit" }>;
type Hunk = { start: number; before: string[]; after: string[] };

/** The parts of a unified diff: which lines were there before, and which came instead. */
function toHunks(patch: string): Hunk[] {
	const hunks: Hunk[] = [];
	for (const line of patch.split("\n").slice(2)) {
		const start = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)?.[1];
		if (start) {
			hunks.push({ start: Number(start), before: [], after: [] });
			continue;
		}
		const hunk = hunks.at(-1);
		if (!hunk || line.startsWith("\\")) continue;
		const text = line.slice(1).replace(/\r$/, "");
		if (line.startsWith("-") || line.startsWith(" ")) hunk.before.push(text);
		if (line.startsWith("+") || line.startsWith(" ")) hunk.after.push(text);
	}
	return hunks;
}

/** The line where the first change of a unified diff is now. */
export function firstChange(patch: string) {
	let line = 0;
	for (const text of patch.split("\n")) {
		const start = text.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)?.[1];
		if (start) line = Number(start);
		else if (line === 0) continue;
		else if (/^[+-]/.test(text)) return line;
		else line += 1;
	}
	return undefined;
}

/** Where these lines are, as close as possible to where they were. */
function findLines(lines: string[], wanted: string[], near: number) {
	const isAt = (index: number) =>
		index >= 0 &&
		index + wanted.length <= lines.length &&
		wanted.every((line, offset) => lines[index + offset] === line);
	for (let distance = 0; distance <= lines.length; distance += 1) {
		if (isAt(near - distance)) return near - distance;
		if (isAt(near + distance)) return near + distance;
	}
	return -1;
}

/** The file as it was before an edit, or undefined when it no longer looks the way the edit left it. */
export function undoEdit(
	text: string | null,
	{ patch, isNew, isDeleted }: Edit,
): string | null | undefined {
	if (!patch) return undefined;
	const hunks = toHunks(patch);
	if (isDeleted) {
		return text === null
			? `${hunks.flatMap(({ before }) => before).join("\n")}\n`
			: undefined;
	}
	if (text === null) return undefined;
	const end = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.replaceAll("\r\n", "\n").split("\n");
	if (isNew) {
		const written = hunks.flatMap(({ after }) => after).join("\n");
		return lines.join("\n").replace(/\n$/, "") === written.replace(/\n$/, "")
			? null
			: undefined;
	}
	// From the end, so the line numbers of the others stay right.
	for (const { start, before, after } of hunks.toReversed()) {
		const at = findLines(lines, after, Math.max(0, start - 1));
		if (at < 0) return undefined;
		lines.splice(at, after.length, ...before);
	}
	return lines.join(end);
}

/** The files as they were before these items, and the ones that changed in another way since then. */
export async function planUndo(folder: string, items: Item[]) {
	const edits = items
		.flatMap((item) =>
			item.kind === "step" &&
			item.status === "done" &&
			item.action.type === "edit"
				? { at: item.endedAt ?? item.at, edit: item.action }
				: [],
		)
		.sort((a, b) => b.at - a.at);
	const files = new Map<string, { text: string | null; canUndo: boolean }>();
	for (const { edit } of edits) {
		const file = files.get(edit.path) ?? {
			text: await readFile(resolve(folder, edit.path), "utf8").catch(
				() => null,
			),
			canUndo: true,
		};
		files.set(edit.path, file);
		if (!file.canUndo) continue;
		const before = undoEdit(file.text, edit);
		if (before === undefined) file.canUndo = false;
		else file.text = before;
	}
	return [...files].map(([path, file]) => ({ path, ...file }));
}

export async function undo(
	folder: string,
	files: Awaited<ReturnType<typeof planUndo>>,
) {
	for (const { path, text, canUndo } of files) {
		if (!canUndo) continue;
		const full = resolve(folder, path);
		if (text === null) await rm(full, { force: true });
		else {
			await mkdir(dirname(full), { recursive: true });
			await writeFile(full, text);
		}
	}
}
