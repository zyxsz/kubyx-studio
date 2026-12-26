import { LSPPlugin } from "@codemirror/lsp-client";
import { type Range, StateEffect } from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	type EditorView,
	ViewPlugin,
	type ViewUpdate,
	WidgetType,
} from "@codemirror/view";

// Shows the type of everything that doesn't say its own, right in the code. The language server knows them, and it's only
// asked about the lines in view, once the user pauses.

type Hint = {
	position: { line: number; character: number };
	label: string | { value: string }[];
	/** 1 is a type, 2 the name of a parameter. */
	kind?: 1 | 2;
	paddingLeft?: boolean;
	paddingRight?: boolean;
};

const PAUSE = 350;
/** Until the language server is there. */
const AGAIN = 1200;

class HintWidget extends WidgetType {
	constructor(private readonly text: string) {
		super();
	}
	override eq(other: HintWidget) {
		return other.text === this.text;
	}
	override toDOM() {
		const element = document.createElement("span");
		element.className = "cm-typeHint";
		element.textContent = this.text;
		element.setAttribute("aria-hidden", "true");
		return element;
	}
	override ignoreEvent() {
		return false;
	}
}

const show = StateEffect.define<DecorationSet>();

export const typeHints = ViewPlugin.fromClass(
	class {
		hints: DecorationSet = Decoration.none;
		#timer: ReturnType<typeof setTimeout> | undefined;
		#isGone = false;

		constructor(private readonly view: EditorView) {
			this.#soon(PAUSE);
		}

		update(update: ViewUpdate) {
			if (update.docChanged) this.hints = this.hints.map(update.changes);
			for (const { effects } of update.transactions) {
				for (const effect of effects) {
					if (effect.is(show)) this.hints = effect.value;
				}
			}
			const isNew =
				LSPPlugin.get(update.view) !== null &&
				update.transactions.some(({ reconfigured }) => reconfigured);
			if (update.docChanged || update.viewportChanged || isNew) {
				this.#soon(PAUSE);
			}
		}

		#soon(after: number) {
			clearTimeout(this.#timer);
			this.#timer = setTimeout(() => void this.#ask(), after);
		}

		async #ask() {
			const { view } = this;
			const plugin = LSPPlugin.get(view);
			// Asleep. It isn't woken up for this.
			if (this.#isGone || !plugin?.client.connected) return;
			if (!plugin.client.serverCapabilities) {
				this.#soon(AGAIN);
				return;
			}
			if (!plugin.client.serverCapabilities.inlayHintProvider) return;
			plugin.client.sync();
			const { doc } = view.state;
			const { from, to } = view.viewport;
			const found = await plugin.client
				.request<object, Hint[] | null>("textDocument/inlayHint", {
					textDocument: { uri: plugin.uri },
					range: { start: plugin.toPosition(from), end: plugin.toPosition(to) },
				})
				.catch(() => null);
			// Written on meanwhile: the next question is on its way.
			if (this.#isGone || !found || view.state.doc !== doc) return;
			const widgets: Range<Decoration>[] = [];
			for (const { label, position, paddingLeft, paddingRight } of found) {
				const text =
					typeof label === "string"
						? label
						: label.map(({ value }) => value).join("");
				// "any" says nothing, and the type of a whole module says too much.
				if (/^\s*:?\s*any\s*$|TRUNCATED/.test(text)) continue;
				if (position.line >= doc.lines) continue;
				const line = doc.line(position.line + 1);
				widgets.push(
					Decoration.widget({
						widget: new HintWidget(
							`${paddingLeft ? " " : ""}${text}${paddingRight ? " " : ""}`,
						),
						side: 1,
					}).range(Math.min(line.to, line.from + position.character)),
				);
			}
			view.dispatch({ effects: show.of(Decoration.set(widgets, true)) });
		}

		destroy() {
			this.#isGone = true;
			clearTimeout(this.#timer);
		}
	},
	{ decorations: ({ hints }) => hints },
);
