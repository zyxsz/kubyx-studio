import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** One thing Claude Code wrote down for itself about a Project. The app only ever reads them. */
export type Note = {
	/** Its file name without ".md". */
	name: string;
	/** One line about it. */
	about: string;
	text: string;
	/** Changes whenever the note does. */
	sum: string;
};

/** Where Claude Code keeps its notes about a folder. */
export const notesFolder = (
	project: string,
	home = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"),
) => join(home, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"), "memory");

export function toNote(name: string, file: string): Note {
	const [, head = "", body = file] =
		file.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/) ?? [];
	const about = head.match(/^description:\s*(.+)$/m)?.[1] ?? "";
	return {
		name,
		about: about.replace(/^["']|["']$/g, "").trim(),
		text: body.trim(),
		sum: createHash("md5").update(file).digest("hex"),
	};
}

export async function claudeNotes(folder: string): Promise<Note[]> {
	const files = await readdir(folder).catch(() => []);
	const notes = await Promise.all(
		files
			// The index only repeats what the others say.
			.filter((file) => file.endsWith(".md") && file !== "MEMORY.md")
			.map(async (file) =>
				toNote(
					file.slice(0, -3),
					await readFile(join(folder, file), "utf8").catch(() => ""),
				),
			),
	);
	return notes
		.filter(({ text }) => text)
		.sort((a, b) => a.name.localeCompare(b.name));
}
