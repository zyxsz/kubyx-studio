import {
	autocompletion,
	closeBrackets,
	closeBracketsKeymap,
	completionKeymap,
} from "@codemirror/autocomplete";
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
} from "@codemirror/commands";
import {
	bracketMatching,
	codeFolding,
	foldGutter,
	foldKeymap,
	indentOnInput,
	indentUnit,
} from "@codemirror/language";
import { lintKeymap } from "@codemirror/lint";
import {
	highlightSelectionMatches,
	search,
	searchKeymap,
} from "@codemirror/search";
import {
	Compartment,
	EditorState,
	type Extension,
	StateEffect,
	StateField,
	type Text,
} from "@codemirror/state";
import {
	crosshairCursor,
	Decoration,
	type DecorationSet,
	drawSelection,
	dropCursor,
	EditorView,
	highlightActiveLine,
	highlightActiveLineGutter,
	highlightSpecialChars,
	highlightWhitespace,
	keymap,
	lineNumbers,
	rectangularSelection,
} from "@codemirror/view";
import type { EditorSettings } from "@kubyx-studio/api/editor";
import { indentationMarkers } from "@replit/codemirror-indentation-markers";
import { theme } from "./theme";
import { typeHints } from "./type-hints";

/** Above this, only what's needed to read and write it. */
export const BIG = 1_000_000;

/** What can change while a file is open. */
export const parts = {
	settings: new Compartment(),
	language: new Compartment(),
	server: new Compartment(),
	changes: new Compartment(),
	access: new Compartment(),
};

/** Lines that somebody else just wrote. They light up for a moment. */
export const lightUp = StateEffect.define<{ from: number; to: number }[]>();
const lights = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(shown, transaction) {
		let next = shown.map(transaction.changes);
		for (const effect of transaction.effects) {
			if (!effect.is(lightUp)) continue;
			const { doc } = transaction.state;
			const starts = new Set<number>();
			for (const { from, to } of effect.value) {
				// A whole new file doesn't need every line of it.
				let line = doc.lineAt(from);
				for (let count = 0; count < 400; count++) {
					starts.add(line.from);
					if (line.to >= to || line.number === doc.lines) break;
					line = doc.line(line.number + 1);
				}
			}
			next = Decoration.set(
				[...starts]
					.sort((a, b) => a - b)
					.map((at) => Decoration.line({ class: "cm-justChanged" }).range(at)),
			);
		}
		return next;
	},
	provide: (field) => EditorView.decorations.from(field),
});

/** A Tab, or as many spaces as most lines begin with. */
export function indentOf(doc: Text, fallback: number) {
	let tabs = 0;
	const spaces = new Map<number, number>();
	let before = 0;
	for (let number = 1; number <= Math.min(doc.lines, 400); number++) {
		const { text } = doc.line(number);
		if (!text.trim()) continue;
		if (text.startsWith("\t")) {
			tabs += 1;
			continue;
		}
		const depth = text.search(/\S/);
		const step = Math.abs(depth - before);
		before = depth;
		if (step > 1 && step <= 8) spaces.set(step, (spaces.get(step) ?? 0) + 1);
	}
	const [most] = [...spaces].sort(([, a], [, b]) => b - a);
	if (!most || tabs >= most[1])
		return tabs || !most ? "\t" : " ".repeat(fallback);
	return " ".repeat(most[0]);
}

export function settingsFor(
	{
		tabSize,
		wrap,
		lineNumbers: hasNumbers,
		guides,
		whitespace,
		closeBrackets: closes,
		typeHints: hasTypes,
	}: EditorSettings,
	doc: Text,
): Extension {
	const isBig = doc.length > BIG;
	return [
		EditorState.tabSize.of(tabSize),
		indentUnit.of(indentOf(doc, tabSize)),
		hasNumbers ? [lineNumbers(), highlightActiveLineGutter()] : [],
		wrap ? EditorView.lineWrapping : [],
		whitespace ? highlightWhitespace() : [],
		closes ? closeBrackets() : [],
		hasTypes && !isBig ? typeHints : [],
		guides && !isBig
			? indentationMarkers({
					hideFirstIndent: false,
					thickness: 1,
					colors: {
						dark: "rgb(220 216 232 / 7%)",
						activeDark: "rgb(220 216 232 / 20%)",
						light: "",
						activeLight: "",
					},
				})
			: [],
		isBig
			? []
			: [
					bracketMatching(),
					highlightSelectionMatches({ minSelectionLength: 2 }),
				],
	];
}

const foldMark = (isOpen: boolean) => {
	const mark = document.createElement("span");
	mark.textContent = isOpen ? "⌄" : "›";
	mark.title = isOpen ? "Fold it" : "Unfold it";
	return mark;
};

export const always: Extension = [
	theme,
	history(),
	foldGutter({ markerDOM: foldMark }),
	codeFolding({ placeholderText: "⋯" }),
	highlightSpecialChars(),
	drawSelection({ cursorBlinkRate: 1100 }),
	dropCursor(),
	EditorState.allowMultipleSelections.of(true),
	indentOnInput(),
	autocompletion({
		icons: true,
		maxRenderedOptions: 60,
		activateOnTypingDelay: 60,
	}),
	rectangularSelection(),
	crosshairCursor(),
	highlightActiveLine(),
	EditorView.editorAttributes.of(({ state }) =>
		state.selection.main.empty ? null : { "data-selection": "" },
	),
	search({ top: true }),
	lights,
	keymap.of([
		...closeBracketsKeymap,
		...defaultKeymap,
		...searchKeymap,
		...historyKeymap,
		...foldKeymap,
		...completionKeymap,
		...lintKeymap,
		indentWithTab,
	]),
];
