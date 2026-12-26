import {
	type DiffsHighlighter,
	type DiffsStreamTokenizer,
	getHighlighterIfLoaded,
	getSharedHighlighter,
	registerCustomTheme,
	type SupportedLanguages,
	type ThemedToken,
} from "@pierre/diffs";

/** One theme for diffs, code being written, messages and the message box. */
export const CODE_THEME = "kubyx";

registerCustomTheme(CODE_THEME, async () => ({
	name: CODE_THEME,
	type: "dark",
	colors: {
		"editor.background": "#232228",
		"editor.foreground": "#d5d3da",
		"editorLineNumber.foreground": "#6a6770",
		"gitDecoration.addedResourceForeground": "#7fcf9f",
		"gitDecoration.deletedResourceForeground": "#f4585e",
		"gitDecoration.modifiedResourceForeground": "#cfcbd8",
	},
	settings: [
		{ settings: { background: "#232228", foreground: "#d5d3da" } },
		{
			scope: ["comment", "punctuation.definition.comment"],
			settings: { foreground: "#8f8d92" },
		},
		{
			scope: ["string", "string.quoted", "constant.character.escape"],
			settings: { foreground: "#9fcfb0" },
		},
		{
			scope: ["constant.numeric", "constant.language", "constant.other"],
			settings: { foreground: "#e6b968" },
		},
		{
			scope: ["keyword", "storage", "storage.type", "storage.modifier"],
			settings: { foreground: "#b9a9e6" },
		},
		{
			scope: ["keyword.operator", "punctuation"],
			settings: { foreground: "#a3a2a7" },
		},
		{
			scope: [
				"entity.name.function",
				"support.function",
				"meta.function-call entity.name",
			],
			settings: { foreground: "#9cc3e6" },
		},
		{
			scope: [
				"entity.name.type",
				"support.type",
				"support.class",
				"entity.name.tag",
			],
			settings: { foreground: "#e8c7a0" },
		},
		{
			scope: [
				"variable.language",
				"support.constant",
				"entity.other.attribute-name",
			],
			settings: { foreground: "#e3a9b4" },
		},
	],
}));

const extensions: Record<string, SupportedLanguages> = {
	luau: "luau",
	lua: "luau",
	json: "json",
	html: "html",
	css: "css",
	ts: "typescript",
	tsx: "tsx",
	js: "javascript",
	toml: "toml",
	md: "markdown",
	py: "python",
};

/** The language of a file name or a Markdown code fence. */
export function languageOf(
	name: string | null | undefined,
): SupportedLanguages {
	const extension = name?.split(".").pop()?.trim().toLowerCase() ?? "";
	if (extension in extensions) return extensions[extension] ?? "text";
	return Object.values(extensions).includes(extension as SupportedLanguages)
		? (extension as SupportedLanguages)
		: "text";
}

export function loadHighlighter(language: SupportedLanguages) {
	return getSharedHighlighter({ themes: [CODE_THEME], langs: [language] });
}

export function readyHighlighter(
	language: SupportedLanguages,
): DiffsHighlighter | undefined {
	return getHighlighterIfLoaded({ theme: CODE_THEME, lang: language });
}

/**
 * Colors code that only grows. Lines that are finished keep their colors, and the next ones go on from there, so a long file
 * costs no more than a short one.
 */
export class GrowingCode {
	#code = "";
	#finished: ThemedToken[][] = [];
	#stream: DiffsStreamTokenizer | undefined;
	#highlighter: DiffsHighlighter | undefined;

	read(
		highlighter: DiffsHighlighter | undefined,
		code: string,
		language: SupportedLanguages,
	): ThemedToken[][] {
		if (!highlighter || language === "text") {
			return tokenize(undefined, code, language);
		}
		if (this.#highlighter !== highlighter || !code.startsWith(this.#code)) {
			this.close();
			this.#highlighter = highlighter;
			this.#stream = highlighter.createStreamTokenizer({
				lang: language,
				theme: CODE_THEME,
			});
		}
		const more = this.#stream?.enqueue(code.slice(this.#code.length));
		this.#code = code;
		if (!more || "then" in more) return tokenize(highlighter, code, language);
		const lines = this.#finished.slice();
		let line: ThemedToken[] = [];
		for (const token of more.stable) {
			if (token.content === "\r") continue;
			if (token.content !== "\n") line.push(token);
			else {
				lines.push(line);
				line = [];
			}
		}
		this.#finished = lines;
		return [...lines, more.unstable];
	}

	close() {
		this.#stream?.dispose();
		this.#stream = undefined;
		this.#highlighter = undefined;
		this.#code = "";
		this.#finished = [];
	}
}

/** Splits code into colored pieces, line by line. Plain text until the highlighter is ready. */
export function tokenize(
	highlighter: DiffsHighlighter | undefined,
	code: string,
	language: SupportedLanguages,
): ThemedToken[][] {
	if (!highlighter || language === "text") {
		return code.split("\n").map((content) => [{ content, offset: 0 }]);
	}
	return highlighter.codeToTokens(code, { lang: language, theme: CODE_THEME })
		.tokens;
}
