import {
	type CompletionContext,
	completeFromList,
	ifNotIn,
} from "@codemirror/autocomplete";
import {
	foldService,
	indentService,
	type LanguageDescription,
	LanguageSupport,
	StreamLanguage,
	type StreamParser,
} from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import type { Text } from "@codemirror/state";
import type { EditorTool } from "@kubyx-studio/api/editor";

// Every language loads when its first file opens. Luau is the app's own: the others only know plain Lua, without types,
// and without text that has values in it.

type LuauState = {
	/** Inside a long text or comment that ends with as many "=" as it began. */
	long: { kind: "string" | "comment"; level: number } | null;
	/** Values inside of `text {like} this`, and how deep each one is in curly brackets. */
	inner: number[];
	isType: boolean;
	/** What came right before, to tell a name after a dot or "function". */
	before: "dot" | "function" | "";
	depth: number;
};

const words = new Set(
	"and break continue do else elseif end for function if in local not or repeat return then until while export type typeof const".split(
		" ",
	),
);
const atoms = new Set(["true", "false", "nil"]);
const builtIn = new Set(
	"game workspace script shared plugin require print warn error assert pcall xpcall ipairs pairs next select unpack tostring tonumber setmetatable getmetatable rawget rawset rawequal rawlen task math string table coroutine os utf8 bit32 buffer debug vector Instance Vector3 Vector2 CFrame Color3 UDim2 UDim Enum BrickColor TweenInfo Ray Region3 NumberRange NumberSequence ColorSequence Random DateTime RaycastParams OverlapParams".split(
		" ",
	),
);
const types = new Set(
	"number string boolean any unknown never thread buffer nil".split(" "),
);

function readInterpolated(
	stream: Parameters<StreamParser<LuauState>["token"]>[0],
	state: LuauState,
) {
	while (!stream.eol()) {
		const letter = stream.next();
		if (letter === "\\") stream.next();
		else if (letter === "`") return "string.special";
		else if (letter === "{") {
			state.inner.push(0);
			return "string.special";
		}
	}
	return "string.special";
}

const ownWords = completeFromList(
	[...words, ...atoms].map((label) => ({ label, type: "keyword", boost: -10 })),
);

const luau: StreamParser<LuauState> = {
	name: "luau",
	startState: () => ({
		long: null,
		inner: [],
		isType: false,
		before: "",
		depth: 0,
	}),
	copyState: (state) => ({ ...state, inner: [...state.inner] }),
	token(stream, state) {
		if (state.long) {
			const { kind, level } = state.long;
			const end = `]${"=".repeat(level)}]`;
			while (!stream.eol()) {
				if (stream.match(end)) {
					state.long = null;
					return kind;
				}
				stream.next();
			}
			return kind;
		}
		if (stream.sol()) state.isType = false;
		if (stream.eatSpace()) return null;
		const { before } = state;
		state.before = "";
		if (stream.match("--")) {
			const open = stream.match(/^\[(=*)\[/) as RegExpMatchArray | null;
			if (open) {
				state.long = { kind: "comment", level: open[1]?.length ?? 0 };
				return "comment";
			}
			const isMode = stream.match(/^!\w+/);
			stream.skipToEnd();
			return isMode ? "meta" : "comment";
		}
		const long = stream.match(/^\[(=*)\[/) as RegExpMatchArray | null;
		if (long) {
			state.long = { kind: "string", level: long[1]?.length ?? 0 };
			return "string";
		}
		if (stream.match("`")) return readInterpolated(stream, state);
		const quote = stream.match(/^["']/) as RegExpMatchArray | null;
		if (quote) {
			while (!stream.eol()) {
				const letter = stream.next();
				if (letter === "\\") stream.next();
				else if (letter === quote[0]) break;
			}
			return "string";
		}
		if (
			stream.match(
				/^(0[xX][\da-fA-F_]+|0[bB][01_]+|(\d[\d_]*)?\.?\d[\d_]*([eE][+-]?\d+)?)/,
			)
		) {
			return "number";
		}
		if (stream.match(/^@\w*/)) return "meta";
		const word = stream.match(/^[A-Za-z_]\w*/) as RegExpMatchArray | null;
		if (word) {
			const [name] = word;
			if (before === "dot") {
				return stream.match(/^\s*[({"'`]/, false)
					? "propertyName.function"
					: "propertyName";
			}
			if (words.has(name)) {
				// "type" is only a word of its own before a name.
				if (name === "type" && !stream.match(/^\s+[A-Za-z_]/, false)) {
					return "variableName.function.standard";
				}
				if (name === "function") state.before = "function";
				state.isType = name === "type" || name === "export";
				return "keyword";
			}
			if (atoms.has(name)) return "atom";
			if (name === "self") return "self";
			if (state.isType)
				return types.has(name) ? "typeName.standard" : "typeName";
			if (before === "function") {
				state.before = "function";
				return "variableName.function.definition";
			}
			if (builtIn.has(name)) return "variableName.standard";
			return stream.match(/^\s*[({"'`]/, false)
				? "variableName.function"
				: "variableName";
		}
		if (stream.match("->")) {
			state.isType = true;
			return "operator";
		}
		if (stream.match("::")) {
			state.isType = true;
			return "operator";
		}
		const letter = stream.next() ?? "";
		if (letter === "." || letter === ":") {
			// "a: Type" has a space behind it, and "a:call()" doesn't.
			if (letter === ":" && stream.match(/^\s/, false)) state.isType = true;
			else if (!stream.match(/^\./)) state.before = "dot";
			return "punctuation";
		}
		if (letter === "=") {
			if (
				!stream.match(/^=/) &&
				!/^\s*type\b|^\s*export\b/.test(stream.string)
			) {
				state.isType = false;
			}
			return "operator";
		}
		const { inner } = state;
		const at = inner.length - 1;
		if (letter === "{") {
			if (at >= 0) inner[at] = (inner[at] ?? 0) + 1;
			return "brace";
		}
		if (letter === "}") {
			if (at >= 0 && inner[at] === 0) {
				inner.pop();
				return readInterpolated(stream, state);
			}
			if (at >= 0) inner[at] = (inner[at] ?? 0) - 1;
			return "brace";
		}
		if (letter === ")") state.isType = false;
		if (letter === "," && !/^\s*(export\s+)?type\b/.test(stream.string)) {
			state.isType = false;
		}
		if (/[()[\]]/.test(letter)) return "bracket";
		if (/[-+*/%^#<>~?|&]/.test(letter)) return "operator";
		return "punctuation";
	},
	languageData: {
		commentTokens: { line: "--", block: { open: "--[[", close: "]]" } },
		closeBrackets: { brackets: ["(", "[", "{", '"', "'", "`"] },
		indentOnInput: /^\s*(end|else|elseif|until|[)}\]])$/,
		autocomplete: ifNotIn(
			["comment", "string"],
			(context: CompletionContext) => {
				const before = context.matchBefore(/[.:]?\s*\w*$/);
				return before && /^[.:]/.test(before.text) ? null : ownWords(context);
			},
		),
	},
};

const OPENS = /\b(function|then|do|repeat)\b|[{(]\s*$/;

/** A block can be folded when what follows is further in. That's always so in Luau, whatever opens the block. */
const byIndent = foldService.of((state, from, to) => {
	const line = state.doc.lineAt(from);
	if (!OPENS.test(line.text)) return null;
	const depth = line.text.search(/\S/);
	let last = line.number;
	for (let number = last + 1; number <= state.doc.lines; number++) {
		const next = state.doc.line(number);
		if (!next.text.trim()) continue;
		if (next.text.search(/\S/) <= depth) break;
		last = number;
	}
	return last === line.number
		? null
		: { from: to, to: state.doc.line(last).to };
});

/** Where the blocks of a text end, by the line they begin in. A large file is only walked through once for each. */
const ends = new WeakMap<Text, Map<number, number>>();

/**
 * An object or a list, up to the line that comes back out. CodeMirror's own way needs all of it to be read first, which
 * never happens for one that's thousands of lines long.
 */
const byBrackets = foldService.of(({ doc }, from) => {
	const line = doc.lineAt(from);
	if (!/[{[]\s*$/.test(line.text)) return null;
	const known = ends.get(doc) ?? new Map<number, number>();
	ends.set(doc, known);
	let end = known.get(line.number);
	if (end === undefined) {
		const depth = line.text.search(/\S/);
		end = 0;
		let number = line.number;
		for (const text of doc.iterLines(line.number + 1)) {
			number += 1;
			const at = text.search(/\S/);
			if (at < 0 || at > depth) continue;
			end = number;
			break;
		}
		known.set(line.number, end);
	}
	if (end <= line.number + 1) return null;
	const last = doc.line(end);
	const close = last.text.search(/\S/);
	return /[}\]]/.test(last.text[close] ?? "")
		? { from: line.to, to: last.from + close }
		: null;
});

/** After "then", "do" and the like, the next line is further in. "end" goes back out. */
const indent = indentService.of((context, pos) => {
	const { doc } = context.state;
	const line = doc.lineAt(pos);
	let number = line.number - (context.simulatedBreak === null ? 1 : 0);
	while (number > 0 && !doc.line(number).text.trim()) number -= 1;
	if (number === 0) return 0;
	const above = doc.line(number);
	const until = context.simulatedBreak ?? above.to;
	const text = above.text
		.slice(0, Math.max(0, until - above.from))
		.replace(/--.*$/, "")
		.trimEnd();
	const opens =
		/(\b(then|do|else|repeat)|[({[])$/.test(text) ||
		(/\bfunction\b[^)]*\)(\s*:.*)?$/.test(text) && !/\bend\b/.test(text));
	const closes = /^\s*(end|else|elseif|until|[)}\]])/.test(
		context.textAfterPos(pos),
	);
	return Math.max(
		0,
		context.lineIndent(above.from) +
			(opens ? context.unit : 0) -
			(closes ? context.unit : 0),
	);
});

const own: Record<string, () => LanguageSupport> = {
	Luau: () =>
		new LanguageSupport(StreamLanguage.define(luau), [byIndent, indent]),
};

export type FileLanguage = {
	name: string;
	/** How language servers call it. */
	id: string;
	tool?: EditorTool;
	load: () => Promise<LanguageSupport | null>;
};

const servers: [RegExp, string, EditorTool][] = [
	[/\.luau?$/i, "luau", "luau-lsp"],
	[/\.tsx$/i, "typescriptreact", "typescript"],
	[/\.[cm]?ts$/i, "typescript", "typescript"],
	[/\.jsx$/i, "javascriptreact", "typescript"],
	[/\.[cm]?js$/i, "javascript", "typescript"],
	[/\.jsonc$/i, "jsonc", "json"],
	[/\.json$/i, "json", "json"],
	[/\.pyw?$/i, "python", "python"],
];

/** Files whose names don't say it. */
const names: Record<string, string> = {
	".luaurc": "JSON",
	".prettierrc": "JSON",
	".gitattributes": "Properties files",
	".gitignore": "Properties files",
	".env": "Properties files",
	".env.local": "Properties files",
	"wally.lock": "TOML",
	"bun.lock": "JSON",
};

export function languageOf(path: string): FileLanguage {
	const [, id = "plaintext", tool] =
		servers.find(([files]) => files.test(path)) ?? [];
	if (/\.luau?$/i.test(path)) {
		return { name: "Luau", id, tool, load: async () => own.Luau?.() ?? null };
	}
	const file = path.split("/").at(-1) ?? path;
	const extension = file.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? "";
	const wanted = names[file.toLowerCase()];
	const found: LanguageDescription | undefined =
		(wanted && languages.find(({ name }) => name === wanted)) ||
		languages.find(({ filename }) => filename?.test(file)) ||
		languages.find(({ extensions }) => extensions.includes(extension));
	return {
		name: found?.name ?? "Plain text",
		id,
		tool,
		load: async () => {
			const support = (await found?.load()) ?? null;
			return support && found?.name === "JSON"
				? new LanguageSupport(support.language, [support.support, byBrackets])
				: support;
		},
	};
}

/** Code inside of Markdown. */
export const codeIn = (info: string) => {
	const name = info.trim().toLowerCase();
	return (
		languages.find(
			(one) =>
				one.name.toLowerCase() === name ||
				one.alias.includes(name) ||
				one.extensions.includes(name),
		) ?? null
	);
};
export const luauSupport = () => own.Luau?.();
