import { existsSync, type FSWatcher, watch } from "node:fs";
import {
	mkdir,
	readdir,
	rename,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import type {
	FileChanges,
	FileList,
	FoundIn,
	GitMark,
	OpenedFile,
	SavedFile,
	SearchInput,
} from "@kubyx-studio/api/editor";
import { MAX_TEXT } from "@kubyx-studio/api/editor";
import { prepareFileTreeInput } from "@pierre/trees/input";
import { isInside, shortPath } from "../files";
import { findFile, images } from "../project-file";

// The Project's files, as the editor sees them. Git knows which ones matter, and lists tens of thousands in a second.

const MAX_IMAGE = 40_000_000;
/** Without Git, folders that are never worth looking into. */
const SKIPPED = new Set(["node_modules", ".git", ".hg", ".svn"]);
const MOST_FILES = 200_000;

async function git(folder: string, ...args: string[]) {
	const run = Bun.spawn(["git", "-c", "core.quotepath=off", ...args], {
		cwd: folder,
		stdout: "pipe",
		stderr: "ignore",
		windowsHide: true,
	});
	const text = await new Response(run.stdout).text();
	return { text, code: await run.exited };
}

const parts = (text: string) => text.split("\0").filter(Boolean);

async function walk(folder: string) {
	const found: string[] = [];
	const visit = async (path: string) => {
		const entries = await readdir(join(folder, path), {
			withFileTypes: true,
		}).catch(() => []);
		for (const entry of entries) {
			if (found.length >= MOST_FILES) return;
			const own = path ? `${path}/${entry.name}` : entry.name;
			if (entry.isDirectory()) {
				if (!SKIPPED.has(entry.name)) await visit(own);
			} else found.push(own);
		}
	};
	await visit("");
	return found;
}

const marks: Record<string, GitMark> = {
	"?": "untracked",
	A: "added",
	D: "deleted",
	R: "renamed",
	C: "added",
};

function toChanges(status: string): FileList["changes"] {
	const entries = parts(status);
	const changes: FileList["changes"] = [];
	for (let at = 0; at < entries.length; at++) {
		const entry = entries[at] as string;
		const code = entry.slice(0, 2).trim();
		// A renamed one is followed by its old name.
		if (/[RC]/.test(code)) at += 1;
		changes.push({
			path: entry.slice(3),
			status: marks[code[0] ?? ""] ?? "modified",
		});
	}
	return changes;
}

export async function listFiles(folder: string): Promise<FileList> {
	const root = resolve(folder).replaceAll("\\", "/");
	const [known, ignored, status] = await Promise.all([
		git(folder, "ls-files", "-co", "--exclude-standard", "-z"),
		git(
			folder,
			"ls-files",
			"-oi",
			"--exclude-standard",
			"--directory",
			"--no-empty-directory",
			"-z",
		),
		git(folder, "status", "--porcelain=v1", "-uall", "-z", "--no-renames"),
	]);
	if (known.code !== 0) {
		const paths = await walk(folder);
		return {
			root,
			paths: [...prepareFileTreeInput(paths).paths],
			ignored: [],
			changes: [],
		};
	}
	const changes = toChanges(status.text);
	const gone = new Set(
		changes.flatMap(({ path, status }) => (status === "deleted" ? path : [])),
	);
	// A file with a merge conflict is listed once for each side.
	const paths = [...new Set(parts(known.text))].filter(
		(path) => !gone.has(path),
	);
	return {
		root,
		paths: [...prepareFileTreeInput(paths).paths],
		ignored: parts(ignored.text),
		changes: changes.filter(({ status }) => status !== "deleted"),
	};
}

export async function listFolder(folder: string, path: string) {
	const full = inside(folder, path);
	const entries = await readdir(full, { withFileTypes: true }).catch(() => []);
	const start = path.replace(/\/?$/, "/");
	return entries.map(
		(entry) => `${start}${entry.name}${entry.isDirectory() ? "/" : ""}`,
	);
}

/** A path in the Project. Anything else is refused: the tree only ever changes what it shows. */
function inside(folder: string, path: string) {
	const full = resolve(folder, path);
	if (!isInside(folder, full) || full === resolve(folder)) {
		throw new Error("That’s outside the Project.");
	}
	return full;
}

const versionOf = ({ mtimeMs, size }: { mtimeMs: number; size: number }) =>
	`${Math.round(mtimeMs)}-${size}`;

export async function readFileFor(
	folder: string,
	wanted: string,
): Promise<OpenedFile> {
	const full = await findFile(folder, wanted);
	if (!full) {
		return { kind: "missing", path: wanted, full: resolve(folder, wanted) };
	}
	const about = {
		path: shortPath(folder, full),
		full: full.replaceAll("\\", "/"),
	};
	const info = await stat(full);
	const file = Bun.file(full);
	const { size } = info;
	if (images.test(full) && size <= MAX_IMAGE) {
		const data = Buffer.from(await file.arrayBuffer()).toString("base64");
		const type = file.type.split(";")[0];
		return {
			...about,
			kind: "image",
			size,
			url: `data:${type};base64,${data}`,
		};
	}
	const isCut = size > MAX_TEXT;
	const data = Buffer.from(
		await (isCut ? file.slice(0, MAX_TEXT) : file).arrayBuffer(),
	);
	// Text has no zero in it.
	if (data.subarray(0, 8000).includes(0)) {
		return { ...about, kind: "other", size };
	}
	return {
		...about,
		kind: "text",
		text: data
			.toString("utf8")
			.replace(/^\uFEFF/, "")
			.replaceAll("\r\n", "\n"),
		version: versionOf(info),
		size,
		isCut,
	};
}

/** Keeps the line breaks and the mark at the beginning that the file already has. */
export async function writeFileFor(
	folder: string,
	path: string,
	text: string,
	version?: string,
): Promise<SavedFile> {
	const full = resolve(folder, path);
	const before = await stat(full).catch(() => null);
	if (version !== undefined && (!before || versionOf(before) !== version)) {
		return { kind: "conflict" };
	}
	let next = text;
	if (before) {
		const start = Buffer.from(
			await Bun.file(full).slice(0, 64_000).arrayBuffer(),
		).toString("utf8");
		if (/\r\n/.test(start)) next = next.replaceAll("\n", "\r\n");
		if (start.startsWith("\uFEFF")) next = `\uFEFF${next}`;
	} else await mkdir(dirname(full), { recursive: true });
	await writeFile(full, next);
	return { kind: "saved", version: versionOf(await stat(full)) };
}

export async function originalOf(folder: string, path: string) {
	if (!isInside(folder, path)) return null;
	const own = relative(folder, resolve(folder, path)).replaceAll("\\", "/");
	const { text, code } = await git(folder, "show", `HEAD:./${own}`);
	return code === 0 ? text.replaceAll("\r\n", "\n") : null;
}

export async function createFor(folder: string, path: string) {
	const full = inside(folder, path);
	if (existsSync(full)) throw new Error("There’s already something there.");
	if (/[/\\]$/.test(path)) {
		await mkdir(full, { recursive: true });
		return;
	}
	await mkdir(dirname(full), { recursive: true });
	await writeFile(full, "", { flag: "wx" });
}

export async function moveFor(folder: string, from: string, to: string) {
	const source = inside(folder, from);
	const target = inside(folder, to);
	// On Windows, a name that only changes its capital letters is already there.
	const isSame = source.toLowerCase() === target.toLowerCase();
	if (!isSame && existsSync(target)) {
		throw new Error(`There’s already a ${basename(target)} there.`);
	}
	await mkdir(dirname(target), { recursive: true });
	await rename(source, target);
}

/** Windows' own recycle bin, so nothing is ever lost by one click. */
export async function removeFor(folder: string, path: string) {
	const full = inside(folder, path);
	const info = await stat(full).catch(() => null);
	if (!info) return;
	if (process.platform !== "win32") {
		if (info.isDirectory()) throw new Error("Folders can’t be deleted here.");
		await unlink(full);
		return;
	}
	const kind = info.isDirectory() ? "DeleteDirectory" : "DeleteFile";
	const run = Bun.spawn(
		[
			"powershell",
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::${kind}($env:KUBYX_PATH, 'OnlyErrorDialogs', 'SendToRecycleBin')`,
		],
		{
			env: { ...process.env, KUBYX_PATH: full },
			stdout: "ignore",
			stderr: "pipe",
			windowsHide: true,
		},
	);
	const problem = await new Response(run.stderr).text();
	if ((await run.exited) !== 0 || existsSync(full)) {
		throw new Error(problem.split("\n")[0] || "Windows didn’t delete it.");
	}
}

const MOST_LINES = 2000;
const LONG = 300;

/** Looks through every file Git knows, and the new ones. */
export async function searchFiles(
	folder: string,
	{ text, matchCase, wholeWord, regex, files }: Omit<SearchInput, "id">,
	hidden: string[] = [],
): Promise<{ files: FoundIn[]; isCut: boolean }> {
	const only = files
		.split(",")
		.map((one) => one.trim())
		.filter(Boolean)
		.map((one) => (/[*?/]/.test(one) ? one : `*${one}*`));
	const { text: output, code } = await git(
		folder,
		"grep",
		"-nI",
		"--untracked",
		"--column",
		"--no-color",
		"-z",
		"--max-count=200",
		...(matchCase ? [] : ["-i"]),
		...(wholeWord ? ["-w"] : []),
		regex ? "-P" : "-F",
		"-e",
		text,
		"--",
		...(only.length > 0 ? only : ["."]),
		...hidden.flatMap((one) => {
			const path = one.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
			const start = `:(exclude,glob,icase)${path.includes("/") ? "" : "**/"}${path}`;
			return [start, `${start}/**`];
		}),
	);
	if (code > 1) {
		throw new Error(
			regex ? "This isn’t a valid pattern." : "The Project has no Git folder.",
		);
	}
	const pattern = regex
		? text
		: text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
	let find: RegExp | null = null;
	try {
		find = new RegExp(pattern, matchCase ? "" : "i");
	} catch {
		// Git's patterns can do a little more than these. Then only the line is marked.
	}
	const found = new Map<string, FoundIn>();
	let count = 0;
	for (const row of output.split("\n")) {
		if (count >= MOST_LINES) break;
		const [path, line, column, ...rest] = row.split("\0");
		if (!path || !line || !column) continue;
		const whole = rest.join("\0").replace(/\r$/, "");
		// Git counts bytes.
		const at = Buffer.from(whole)
			.subarray(0, Number(column) - 1)
			.toString("utf8").length;
		const length = whole.slice(at).match(find ?? /$^/)?.[0].length ?? 0;
		// The match stays in view in a very long line.
		const cut = at > 80 ? at - 40 : 0;
		const own = found.get(path) ?? { path, lines: [] };
		own.lines.push({
			line: Number(line),
			text: whole.slice(cut, cut + LONG),
			from: at - cut,
			to: Math.min(LONG, at - cut + length),
		});
		found.set(path, own);
		count += 1;
	}
	return { files: [...found.values()], isCut: count >= MOST_LINES };
}

const QUIET = 180;
/** What Windows writes all the time, and nobody edits. */
const NOISE = /(^|\/)(node_modules|\.git)(\/|$)/;

/** Tells what changes in the folder, for as long as somebody listens. */
export async function* watchFiles(
	folder: string,
	signal: AbortSignal,
): AsyncGenerator<FileChanges> {
	const changed = new Set<string>();
	let isTree = false;
	let wake = () => {};
	let timer: ReturnType<typeof setTimeout> | undefined;
	let watcher: FSWatcher | undefined;
	const stop = () => {
		clearTimeout(timer);
		watcher?.close();
		wake();
	};
	signal.addEventListener("abort", stop);
	try {
		watcher = watch(folder, { recursive: true }, (event, name) => {
			const path = String(name ?? "").replaceAll("\\", "/");
			// A commit or a checkout moves the marks in the tree.
			const isGit = /^\.git\/(index|HEAD)$/.test(path);
			if (!path || (NOISE.test(path) && !isGit)) return;
			if (isGit || event === "rename") isTree = true;
			if (!isGit) changed.add(path);
			clearTimeout(timer);
			timer = setTimeout(() => wake(), QUIET);
		});
		watcher.on("error", () => {});
		while (!signal.aborted) {
			await new Promise<void>((done) => {
				wake = done;
			});
			if (signal.aborted) return;
			const paths = [...changed];
			const next = { paths, isTree };
			changed.clear();
			isTree = false;
			if (paths.length > 0 || next.isTree) yield next;
		}
	} finally {
		signal.removeEventListener("abort", stop);
		stop();
	}
}
