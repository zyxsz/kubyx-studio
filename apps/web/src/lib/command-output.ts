import { last, look, split, words } from "./command";

// What a command said, laid out for people. One line often runs several commands, and what they say comes as one text, so
// this works out which part is from which: a file with its line numbers, matches in one, or what changed.

type Code = { text: string; number?: number; file?: string };

export type OutputLine =
	| { kind: "file"; text: string }
	| ({ kind: "add" | "del" | "plain" } & Code)
	/** Where in a file a change is. */
	| { kind: "place"; text: string }
	/** How much a file changed, as Git draws it. */
	| { kind: "stat"; text: string; added: number; removed: number };

const FOUND = /^((?:[A-Za-z]:)?[^\s:][^:\n]*?\.\w{1,8})[:-](\d+)[:-](.*)$/;
const NUMBERED = /^\s*(\d{1,6})[:-](.*)$/;

/** Without knowing the command: files as headings, line numbers apart, and what was added or taken away. */
function readLines(all: string[], known?: string): OutputLine[] {
	const isDiff = all.some((line) => /^@@ |^diff --git /.test(line));
	const lines: OutputLine[] = [];
	let file = known;
	let at = 0;
	const heading = (text: string) => {
		if (text !== file) lines.push({ kind: "file", text });
		file = text;
	};
	for (const text of all) {
		const stat = text.match(/^ ?(\S.*?)\s+\|\s+(\d+) ([+-]+)$/);
		if (stat) {
			const [, name = "", count = "0", marks = ""] = stat;
			const added = marks.split("+").length - 1;
			const whole = Number(count);
			const more = Math.round((whole * added) / marks.length);
			lines.push({
				kind: "stat",
				text: name,
				added: more,
				removed: whole - more,
			});
			continue;
		}
		const shown = text.match(/^==> (.+?)(?::\d+-\d+ \(of \d+\))? <==$/)?.[1];
		if (shown) {
			heading(shown);
			continue;
		}
		// Something else may follow a diff.
		if (isDiff && (/^[ +\-@\\]/.test(text) || !FOUND.test(text))) {
			const changed = text.match(/^diff --git a\/(.+) b\//)?.[1];
			if (changed) heading(changed);
			else if (/^(--- |\+\+\+ |index |new file|deleted file)/.test(text)) {
				const name = text.match(/^\+\+\+ (?:b\/)?(\S+\.\w+)/)?.[1];
				if (name && !file) file = name;
			} else if (text.startsWith("@@")) {
				at = Number(text.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)?.[1] ?? 0);
				if (lines.length > 0 && lines.at(-1)?.kind !== "file") {
					lines.push({ kind: "place", text: "⋯" });
				}
			} else if (text.startsWith("-")) {
				lines.push({ kind: "del", text: text.slice(1), file });
			} else if (!text.startsWith("\\")) {
				lines.push({
					kind: text.startsWith("+") ? "add" : "plain",
					text: text.slice(1),
					file,
					...(at > 0 && { number: at++ }),
				});
			}
			continue;
		}
		const [, path, line, found = ""] = text.match(FOUND) ?? [];
		if (path && line) {
			heading(path);
			lines.push({ kind: "plain", text: found, number: Number(line), file });
			continue;
		}
		if (text === "--") {
			lines.push({ kind: "place", text: "⋯" });
			continue;
		}
		const [, number, rest = ""] = text.match(NUMBERED) ?? [];
		lines.push(
			number
				? { kind: "plain", text: rest, number: Number(number), file }
				: { kind: "plain", text, file },
		);
	}
	return lines;
}

type Piece = {
	/** The one file it's about. */
	path?: string;
	/** Which lines of it are printed, one after another. */
	numbers?: (index: number) => number | undefined;
	/** At most so many lines. */
	most: number;
	/** It prints matches with their line numbers. */
	finds?: boolean;
	/** It only prints this, as a divider. */
	says?: string;
};

const ANY = Number.POSITIVE_INFINITY;

/** "13,50p;220,391p" as the lines it prints. */
function rangesOf(script: string) {
	if (!/^(\d+(,\d+)?p;?)+$/.test(script)) return null;
	const ranges = [...script.matchAll(/(\d+)(?:,(\d+))?p/g)].map(
		([, from, to]) => [Number(from), Number(to ?? from)] as const,
	);
	return {
		most: ranges.reduce((sum, [from, to]) => sum + to - from + 1, 0),
		numbers: (index: number) => {
			let left = index;
			for (const [from, to] of ranges) {
				if (left <= to - from) return from + left;
				left -= to - from + 1;
			}
			return undefined;
		},
	};
}

const countIn = (options: string[], fallback: number) => {
	const text = options.join(" ");
	if (/(^| )-c/.test(text)) return ANY;
	return Number(text.match(/(?:^| )-(?:n ?)?(\d+)/)?.[1] ?? fallback);
};

function pieceOf(command: string): Piece | null {
	const [first = "", ...stages] = split(command, ["|"]);
	const [program = "", ...rest] = words(first);
	const name = last(program);
	if (name === "echo") {
		return {
			most: 1,
			says: rest.filter((word) => !/^-[ne]+$/.test(word)).join(" "),
		};
	}
	const seen = look(first);
	if (seen === "quiet") return null;
	let most = ANY;
	for (const stage of stages) {
		const [next = "", ...options] = words(stage);
		if (next === "head") most = Math.min(most, countIn(options, 10));
		// The lines stay the same ones.
		else if (!["cut", "cat", "tr"].includes(next)) return { most: ANY };
	}
	if (seen?.kind === "read" && seen.files.length === 1) {
		const [path] = seen.files;
		if (name === "sed") {
			const ranges = rangesOf(rest.find((word) => !word.startsWith("-")) ?? "");
			return ranges
				? { path, numbers: ranges.numbers, most: Math.min(most, ranges.most) }
				: { path, most };
		}
		if (name === "cat" || name === "bat") {
			return { path, numbers: (index) => index + 1, most };
		}
		if (name === "head") {
			return {
				path,
				numbers: (index) => index + 1,
				most: Math.min(most, countIn(rest, 10)),
			};
		}
		return { path, most };
	}
	if (seen?.kind === "search" && seen.path) {
		return {
			path: seen.path,
			most,
			finds: rest.some((word) => /^-\w*n/.test(word)),
		};
	}
	return { most };
}

/** What an agent's tool adds below everything a command said. */
const FOOT = /\n?\[[\d.]+m?s · (?:built-in|external|mixed|web)[^\]\n]*\]\s*$/;
/** The server only keeps the end of something longer. */
const CUT = 19_500;

export function layOut(output: string, command = ""): OutputLine[] {
	const text = output.replace(FOOT, "").replace(/\s+$/, "");
	const all = text.split("\n");
	const pieces = split(
		command.replace(/^\s*#[^\n]*\n/gm, "").replace(/\\\n/g, " "),
		["&&", "||", ";", "\n"],
	).flatMap((one) => pieceOf(one) ?? []);
	const real = pieces.filter(({ says }) => says === undefined);
	const isWhole = output.length < CUT && !/^<persisted-output>/.test(output);
	if (!isWhole || real.length === 0) {
		return readLines(all, real.length === 1 ? real[0]?.path : undefined);
	}
	const lines: OutputLine[] = [];
	let at = 0;
	let shown: string | undefined;
	for (const [index, piece] of pieces.entries()) {
		if (at >= all.length) break;
		if (piece.says !== undefined) {
			if (all[at] === piece.says) at += 1;
			continue;
		}
		const next = pieces[index + 1];
		const from = at;
		const isEnd = (line: string) => {
			if (next?.says !== undefined) return line === next.says;
			if (piece.finds) return next && !NUMBERED.test(line) && line !== "--";
			return Boolean(next?.finds && NUMBERED.test(line));
		};
		while (at < all.length && at - from < piece.most) {
			if (isEnd(all[at] as string)) break;
			at += 1;
		}
		const isClear =
			!next || next.says !== undefined || next.finds || piece.finds;
		if (piece.most === ANY && !isClear) {
			// Nothing says where this one ends.
			lines.push(...readLines(all.slice(from)));
			return lines;
		}
		const own = all.slice(from, at);
		if (own.length === 0) continue;
		if (real.length > 1 && piece.path) {
			// The same file again only needs a gap.
			lines.push(
				piece.path === shown
					? { kind: "place", text: "⋯" }
					: { kind: "file", text: piece.path },
			);
		}
		shown = piece.path;
		const { numbers, path } = piece;
		lines.push(
			...(numbers
				? own.map(
						(one, line): OutputLine => ({
							kind: "plain",
							text: one,
							number: numbers(line),
							file: path,
						}),
					)
				: readLines(own, path)),
		);
	}
	if (at < all.length) lines.push(...readLines(all.slice(at)));
	return lines;
}
