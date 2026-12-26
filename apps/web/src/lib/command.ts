// What a command does, in words. Agents only sometimes say it themselves, so it's read from the command.

export type CommandLabel = {
	kind: "read" | "search" | "save" | "run";
	/** While it runs, once it's done, and what it tried when it didn't work. */
	verb: [running: string, done: string, tried: string];
	target: string;
	/** The one file it's about, and which lines, as "12–40". */
	path?: string;
	lines?: string;
};

type Look =
	| { kind: "read"; files: string[]; lines?: string; isCompared?: boolean }
	/** `where` is the name of the one file it looks in, and `path` all of it. */
	| { kind: "search"; what: string; where?: string; path?: string }
	| { kind: "save"; what: string }
	| { kind: "write"; what: string; path?: string }
	| { kind: "run"; what: string };

const READERS = new Set([
	"cat",
	"head",
	"tail",
	"less",
	"bat",
	"type",
	"get-content",
	"gc",
	"slice",
	"outline",
	"cut",
	"wc",
	"jq",
	"stat",
	"diff",
]);
const FINDERS = new Set(["rg", "grep", "egrep", "select-string", "sls", "ag"]);
const LISTERS = new Set(["ls", "dir", "tree", "fd", "find", "get-childitem"]);
/** They only prepare something, or print a line in between. */
const QUIET = new Set([
	"cd",
	"echo",
	"true",
	"set",
	"export",
	"pwd",
	"sleep",
	"mkdir",
	"set-location",
	"start-sleep",
]);
const RUNNERS = new Set([
	"node",
	"bun",
	"bunx",
	"npx",
	"npm",
	"pnpm",
	"python",
	"python3",
	"py",
	"tsx",
	"deno",
	"cargo",
	"go",
	"rojo",
	"make",
]);

/** Splits at the given separators, but not inside quotes. */
export function split(text: string, separators: string[]) {
	const parts: string[] = [];
	let part = "";
	let quote = "";
	for (let at = 0; at < text.length; at++) {
		const letter = text[at] as string;
		if (letter === "\\" && quote !== "'") {
			part += letter + (text[++at] ?? "");
			continue;
		}
		if (quote) {
			if (letter === quote) quote = "";
		} else if (letter === '"' || letter === "'") quote = letter;
		else {
			const found = separators.find((one) => text.startsWith(one, at));
			if (found) {
				parts.push(part);
				part = "";
				at += found.length - 1;
				continue;
			}
		}
		part += letter;
	}
	return [...parts, part].map((one) => one.trim()).filter(Boolean);
}

export const words = (text: string) =>
	split(text, [" ", "\t"]).map((word) => word.replace(/^(["'])(.*)\1$/s, "$2"));

export const last = (path: string) =>
	path
		.replace(/[\\/]+$/, "")
		.split(/[\\/]/)
		.at(-1) || path;

const short = (text: string, max = 60) =>
	text.length > max ? `${text.slice(0, max)}…` : text;

/** `& 'C:\\…\\blender.exe'` and `$env:X=1` are PowerShell's way to say the same as everywhere else. */
const withoutPrefix = (text: string) => text.trim().replace(/^&\s+/, "");

/** One command, without what its output is piped through. Null when it isn't clear. */
export function look(text: string): Look | "quiet" | null {
	const [first = ""] = split(withoutPrefix(text), ["|"]);
	if (/^\$env:\w+\s*=/i.test(first)) return "quiet";
	const isFile = /^(?:cat|printf|echo|set-content|out-file)\b/i.test(first);
	const target = isFile && first.match(/>{1,2}\s*"?([^\s"<>|&]+\.\w+)"?/)?.[1];
	if (target) return { kind: "write", what: last(target), path: target };
	// It writes a file.
	if (/(^|[^0-9&>])>{1,2}\s*(?!&|\/dev\/null|\$null)\S/.test(bare(first))) {
		return null;
	}
	const all = words(first).filter((word) => !/^\d?>/.test(word));
	while (/^\w+=/.test(all[0] ?? "")) all.shift();
	const [program = "", ...rest] = all;
	const name = last(program)
		.toLowerCase()
		.replace(/\.exe$/, "");
	const plain = rest.filter((word) => !word.startsWith("-"));
	if (QUIET.has(name)) return "quiet";
	if (name === "sed") {
		if (rest.some((word) => /^-\w*i/.test(word))) {
			const file = plain.at(-1);
			return file && plain.length > 1
				? { kind: "write", what: last(file), path: file }
				: null;
		}
		const [script = "", ...files] = plain;
		const lines = script.match(/^(\d+),(\d+)p$/);
		return files.length > 0
			? {
					kind: "read",
					files,
					...(lines && { lines: `${lines[1]}–${lines[2]}` }),
				}
			: null;
	}
	if (READERS.has(name)) {
		const files = plain.filter((word) => /[./\\]/.test(word));
		const [, file, lines] = files[0]?.match(/^(.+):(\d+-\d+)$/) ?? [];
		if (file && lines) {
			return { kind: "read", files: [file], lines: lines.replace("-", "–") };
		}
		if (files.length === 0) return null;
		return name === "diff" && files.length === 2
			? { kind: "read", files, isCompared: true }
			: { kind: "read", files };
	}
	if (FINDERS.has(name) || (name === "git" && plain[0] === "grep")) {
		const at = rest.findIndex((word) => word === "-e" || word === "--regexp");
		// A flag that takes a value isn't what's looked for.
		const flag = /^(-g|-t|-A|-B|-C|-m|--glob|--type|-Path)$/;
		const pattern =
			at >= 0
				? rest[at + 1]
				: rest.find(
						(word, index) =>
							!word.startsWith("-") &&
							word !== "grep" &&
							!flag.test(rest[index - 1] ?? ""),
					);
		if (!pattern) return null;
		const places = rest
			.slice(rest.indexOf(pattern) + 1)
			.filter(
				(word, index, all) =>
					!word.startsWith("-") &&
					/[./\\]/.test(word) &&
					!flag.test(all[index - 1] ?? ""),
			);
		const [where] = places;
		return {
			kind: "search",
			what: short(pattern, 40),
			...(places.length === 1 &&
				where &&
				!/^\.*[\\/]?$/.test(where) && {
					where: last(where),
					...(/\.\w{1,8}$/.test(where) && { path: where }),
				}),
		};
	}
	if (LISTERS.has(name)) {
		if (/-(exec|delete)\b/.test(first)) return null;
		return { kind: "search", what: "files" };
	}
	if (name === "git") {
		const message = rest[rest.indexOf("-m") + 1];
		if (plain[0] === "commit" && rest.includes("-m") && message) {
			return {
				kind: "save",
				what: `“${short(message.split("\n")[0] ?? "")}”`,
			};
		}
		if (plain[0] === "add") return "quiet";
		return /^(status|diff|log|show|check-ignore|ls-files|blame|branch)$/.test(
			plain[0] ?? "",
		)
			? {
					kind: "search",
					what: "git",
					...(rest.includes("--") &&
						rest.length - rest.indexOf("--") === 2 && {
							where: last(rest.at(-1) ?? ""),
							path: rest.at(-1),
						}),
				}
			: null;
	}
	if (name === "blender") {
		const script =
			rest[Math.max(rest.indexOf("-P"), rest.indexOf("--python")) + 1];
		return {
			kind: "run",
			what:
				script && /\.py$/.test(script)
					? `${last(script)} in Blender`
					: "a script in Blender",
		};
	}
	if (RUNNERS.has(name)) {
		const script = plain.find((word) => /\.(py|[cm]?[jt]sx?)$/.test(word));
		if (script) return { kind: "run", what: last(script) };
		return plain[0] && !/[{}();=]/.test(plain[0])
			? { kind: "run", what: short([name, ...plain.slice(0, 3)].join(" "), 40) }
			: null;
	}
	return null;
}

/** Without what's in quotes. */
const bare = (text: string) => text.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, "''");

const plural = (count: number, one: string, many: string) =>
	`${count} ${count === 1 ? one : many}`;

/** What an agent wrote above a command, as "# Rebuild the dog's page". */
export function commentOf(command: string) {
	const comment = command.match(/^\s*# ?([^!\s][^\n]*)\n/)?.[1];
	// A script that's piped into a program often says it in its first line.
	const note = command.match(/^\s*@['"]\n(?:"""([^\n"]+)|#(?!!) ?([^\n]+))/);
	return (comment ?? note?.[1] ?? note?.[2])?.trim();
}

/** A program that's written right into the command, and what runs it. */
function inlineOf(command: string) {
	const end = command.match(/\n['"]@\s*\|\s*([\s\S]+)$/)?.[1];
	const begin = command.match(
		/^\s*(?:\w+=\S+\s+)*([^\n<]+?)\s*(?:-\s*)?<<-?\s*['"]?\w+/,
	)?.[1];
	const runner = withoutPrefix(end ?? begin ?? "");
	if (!runner || />/.test(runner)) return undefined;
	const [program = ""] = words(runner);
	const name = last(program)
		.toLowerCase()
		.replace(/\.exe$/, "");
	if (name === "blender") return "a script in Blender";
	if (/^(python3?|py|node|bun|deno)$/.test(name)) return "a small script";
	return undefined;
}

/** "Rebuild the dog's page" with its first word as what's done. */
export function labelFrom(about: string): CommandLabel {
	const [first = "", ...rest] = about.trim().replace(/\.$/, "").split(/\s+/);
	return {
		kind: "run",
		verb: [first, first, `${first[0]?.toLowerCase() ?? ""}${first.slice(1)}`],
		target: rest.join(" "),
	};
}

/** Null when the command itself says it best. */
export function labelOf(...commands: string[]): CommandLabel | null {
	const [only] = commands;
	const comment = commands.length === 1 && only ? commentOf(only) : undefined;
	if (comment) return labelFrom(comment);
	const put =
		commands.length === 1 &&
		only?.match(
			/\n['"]@\s*\|\s*(?:Set-Content|Out-File)\s+(?:-(?:LiteralPath|FilePath|Path)\s+)?['"]?([^\s'"]+)/i,
		)?.[1];
	if (put) {
		return {
			kind: "save",
			verb: ["Writing", "Wrote", "write"],
			target: last(put),
			path: put,
		};
	}
	const inline = commands.length === 1 && only ? inlineOf(only) : undefined;
	if (inline) {
		return { kind: "run", verb: ["Running", "Ran", "run"], target: inline };
	}
	// What's in between belongs to a file that's written, or to a small program.
	const isWritten =
		commands.length === 1 &&
		/^\s*cat\s*>{1,2}\s*\S+\s*<<-?\s*['"]?(\w+)['"]?\n[\s\S]*\n\1\s*$/.test(
			only ?? "",
		);
	if (isWritten) {
		const path = only?.match(/>{1,2}\s*"?([^\s"<]+)/)?.[1] ?? "";
		return {
			kind: "save",
			verb: ["Writing", "Wrote", "write"],
			target: last(path),
			path,
		};
	}
	if (commands.some((one) => /<<|\bfor\b.*\bdo\b|\$\(/.test(bare(one)))) {
		return null;
	}
	const looks = commands
		.flatMap((one) =>
			split(one.replace(/^\s*#[^\n]*\n/gm, "").replace(/\\\n/g, " "), [
				"&&",
				"||",
				";",
				"\n",
			]),
		)
		.map(look)
		.filter((one) => one !== "quiet");
	if (looks.length === 0 || looks.includes(null)) return null;
	const known = looks as Look[];
	const saves = known.filter(({ kind }) => kind === "save");
	const runs = known.filter(({ kind }) => kind === "run");
	const writes = known.filter((one) => one.kind === "write");
	if (writes.length > 0) {
		const names = [...new Set(writes.map(({ what }) => what))];
		if (saves.length + runs.length > 0) return null;
		return {
			kind: "save",
			verb: ["Changing", "Changed", "change"],
			target:
				names.length > 1
					? plural(names.length, "file", "files")
					: (names[0] ?? ""),
			...(names.length === 1 && { path: writes[0]?.path }),
		};
	}
	const [act] = saves.length > 0 ? saves : runs;
	if (act && (act.kind === "save" || act.kind === "run")) {
		// Of several commands, one doesn't speak for the others.
		if (saves.length + runs.length > 1 || commands.length > 1) return null;
		return act.kind === "save"
			? {
					kind: "save",
					verb: ["Committing", "Committed", "commit"],
					target: act.what,
				}
			: { kind: "run", verb: ["Running", "Ran", "run"], target: act.what };
	}
	const reads = known.filter((one) => one.kind === "read");
	const searches = known.filter((one) => one.kind === "search");
	const files = [...new Set(reads.flatMap((one) => one.files))];
	const [file] = files;
	if (searches.length === 0 && reads.length === 1 && reads[0]?.isCompared) {
		return {
			kind: "read",
			verb: ["Comparing", "Compared", "compare"],
			target: files.map(last).join(" with "),
		};
	}
	if (searches.length === 0 && file) {
		const lines = reads.length === 1 ? reads[0]?.lines : undefined;
		return {
			kind: "read",
			verb: ["Reading", "Read", "read"],
			target:
				files.length > 1
					? plural(files.length, "file", "files")
					: `${last(file)}${lines ? `, lines ${lines}` : ""}`,
			...(files.length === 1 && { path: file, lines }),
		};
	}
	const [search] = searches;
	if (files.length === 0 && searches.length === 1 && search) {
		const { what, where, path } = search;
		return {
			kind: "search",
			path,
			verb: ["Looking", "Looked", "look"],
			target:
				what === "git"
					? `at what changed${where ? ` in ${where}` : ""}`
					: what === "files"
						? "through the files"
						: `for “${what}”${where ? ` in ${where}` : ""}`,
		};
	}
	return {
		kind: "search",
		verb: ["Exploring", "Explored", "explore"],
		target: [
			files.length > 0 && plural(files.length, "file", "files"),
			searches.length > 0 && plural(searches.length, "search", "searches"),
		]
			.filter(Boolean)
			.join(", "),
	};
}

/** Each command of one line by itself, in words. Null when not all of them are clear. */
export function partsOf(command: string) {
	const parts = split(
		command.replace(/^\s*#[^\n]*\n/gm, "").replace(/\\\n/g, " "),
		["&&", "||", ";", "\n"],
	).filter((one) => look(one) !== "quiet");
	const labels = parts.map((code) => ({ code, label: labelOf(code) }));
	return labels.length > 1 && labels.every(({ label }) => label)
		? labels
		: null;
}

export type BatchPart = {
	command: string;
	output: string;
	/** As it was measured, such as "84ms". */
	took?: string;
	isFailed: boolean;
};

/** Several commands that ran in one call, each with what it said. Null for a single one. */
export function batchOf(
	command: string,
	commands: string[] | undefined,
	output = "",
): BatchPart[] | null {
	const heads = [...output.matchAll(/^=== \[(\d+)(?: · [^\]]*)?\] .*===$/gm)];
	const all = commands ?? (heads.length > 0 ? command.split("\n") : []);
	if (all.length < 2) return null;
	// Without what each one was called, a command of several lines can't be told apart.
	const highest = Math.max(0, ...heads.map(([, number]) => Number(number)));
	if (!commands && highest !== all.length) return null;
	return all.map((one, index) => {
		const at = heads.findIndex(([, number]) => Number(number) === index + 1);
		const head = heads[at];
		if (!head) return { command: one, output: "", isFailed: false };
		// The first line may begin with spaces, or be empty.
		const body = output
			.slice(head.index + head[0].length, heads[at + 1]?.index)
			.replace(/^\n/, "")
			.trimEnd();
		const [foot, took] =
			body.match(/\n?^\[([\d.]+m?s)[^\]\n]*\](?=\s*$|\n\n\[)/m) ?? [];
		const code = Number(foot?.match(/exit (-?\d+)/)?.[1] ?? 0);
		const said = foot ? body.slice(0, body.indexOf(foot)).trimEnd() : body;
		return {
			command: one,
			output: said,
			took,
			// A search that finds nothing ends with 1.
			isFailed: code !== 0 && !(code === 1 && !said),
		};
	});
}
