import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { OldFolder } from "@kubyx-studio/api/contract";
import { claudeNotes, notesFolder } from "../memory/notes";

// Someone who built their game in Studio may have a folder where agents worked for it: with notes, scripts that make the
// map, and things only written for a moment. This finds all of it, also what's outside of the folder.

const MOST = 20_000;
const SKIPPED = new Set([
	"node_modules",
	".git",
	"Packages",
	"ServerPackages",
	"DevPackages",
	"dist",
	"build",
	"target",
	"__pycache__",
	".venv",
]);
/** Files a person or an agent wrote to make or change something. */
const SCRIPTS = /\.(luau?|py|m?js|c?ts|tsx|sh|ps1|rb)$/i;
const INSTRUCTIONS = /^(claude|agents|gemini)(\.local)?\.md$|^\.cursorrules$/i;

const names = (folder: string) => readdir(folder).catch(() => [] as string[]);

/** Every file below a folder, without what tools put there. */
async function filesIn(folder: string, most = MOST): Promise<string[]> {
	const files: string[] = [];
	const open = [folder];
	while (open.length > 0 && files.length < most) {
		const at = open.pop() ?? folder;
		const entries = await readdir(at, { withFileTypes: true }).catch(() => []);
		for (const entry of entries) {
			const path = join(at, entry.name);
			if (entry.isDirectory()) {
				if (!SKIPPED.has(entry.name)) open.push(path);
			} else if (entry.isFile()) files.push(path);
		}
	}
	return files;
}

/** Where Claude Code let an agent write things only for a while: one folder for each conversation. */
async function scratchFolders(talks: string[], temp: string) {
	const root = join(temp, "claude");
	const found: OldFolder["scratch"] = [];
	const known = new Set(talks);
	for (const group of await names(root)) {
		for (const session of await names(join(root, group))) {
			if (!known.has(session)) continue;
			const path = join(root, group, session, "scratchpad");
			const files = existsSync(path) ? await filesIn(path, 2000) : [];
			if (files.length > 0) found.push({ path, files: files.length });
		}
	}
	return found.sort((a, b) => b.files - a.files);
}

export async function lookAtFolder(
	path: string,
	{
		home = homedir(),
		temp = tmpdir(),
		claude = process.env.CLAUDE_CONFIG_DIR ?? join(home, ".claude"),
	} = {},
): Promise<OldFolder> {
	const folder = resolve(path);
	const info = await stat(folder).catch(() => null);
	if (!info?.isDirectory()) throw new Error("This folder doesn’t exist.");
	const files = await filesIn(folder);
	const memory = notesFolder(folder, claude);
	const talkFolder = dirname(memory);
	const talks = (await names(talkFolder))
		.filter((name) => name.endsWith(".jsonl"))
		.map((name) => name.slice(0, -6));
	const notes = await claudeNotes(memory);
	const skills = files.filter((file) => basename(file) === "SKILL.md");
	const servers = await readFile(join(folder, ".mcp.json"), "utf8")
		.then((text) => Object.keys(JSON.parse(text).mcpServers ?? {}))
		.catch(() => [] as string[]);
	return {
		path: folder,
		files: files.length,
		scripts: files.filter((file) => SCRIPTS.test(file)).length,
		places: files.filter((file) => /\.rbxlx?$/i.test(file)).length,
		instructions: files
			.filter((file) => INSTRUCTIONS.test(basename(file)))
			.slice(0, 20),
		skills: new Set(skills.map((file) => basename(dirname(file)))).size,
		servers,
		notes: notes.length,
		notesFolder: notes.length > 0 ? memory : null,
		talks: talks.length,
		talkFolder: talks.length > 0 ? talkFolder : null,
		scratch: await scratchFolders(talks, temp),
		hasGit: existsSync(join(folder, ".git")),
		hasRojo: files.some((file) => /\.project\.json$/i.test(file)),
		isKubyx: existsSync(join(folder, ".kubyx-studio")),
	};
}
