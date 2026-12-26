import {
	type EditorState,
	type Extension,
	type Range,
	StateEffect,
	StateField,
} from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	EditorView,
	GutterMarker,
	gutter,
	WidgetType,
} from "@codemirror/view";

// Comments for an agent, right between the lines they're about. They move along while the text around them changes.

/** Where it is, counted in characters while the file is open. */
export type PlacedNote = {
	id: string;
	from: number;
	to: number;
	text: string;
	/** It's being written. */
	isOpen: boolean;
};

export type NoteActions = {
	/** The user wants to say something about these lines. */
	begin: (view: EditorView, line: number) => void;
	/** Without any words, it's gone. */
	write: (view: EditorView, id: string, text: string) => void;
	edit: (view: EditorView, id: string) => void;
	remove: (view: EditorView, id: string) => void;
};

export const placeNotes = StateEffect.define<PlacedNote[]>();

function button(label: string, className: string, run: () => void) {
	const element = document.createElement("button");
	element.type = "button";
	element.className = className;
	element.textContent = label;
	element.addEventListener("click", run);
	return element;
}

class NoteWidget extends WidgetType {
	constructor(
		private readonly note: PlacedNote,
		private readonly actions: NoteActions,
	) {
		super();
	}
	override eq({ note }: NoteWidget) {
		const { id, text, isOpen } = this.note;
		return note.id === id && note.text === text && note.isOpen === isOpen;
	}
	override get estimatedHeight() {
		return this.note.isOpen ? 92 : 40;
	}
	override toDOM(view: EditorView) {
		const { note, actions } = this;
		const outer = document.createElement("div");
		outer.className = "cm-note";
		const card = document.createElement("div");
		card.className = "cm-noteCard";
		outer.append(card);
		if (!note.isOpen) {
			const words = document.createElement("p");
			words.textContent = note.text;
			words.title = "Click to change it";
			words.addEventListener("click", () => actions.edit(view, note.id));
			card.append(
				words,
				button("Remove", "cm-noteQuiet", () => actions.remove(view, note.id)),
			);
			return outer;
		}
		const box = document.createElement("textarea");
		box.value = note.text;
		box.rows = 2;
		box.placeholder = "What should an agent do here?";
		box.setAttribute("aria-label", "Comment on these lines");
		const save = () => actions.write(view, note.id, box.value.trim());
		const leave = () => actions.write(view, note.id, note.text);
		box.addEventListener("input", () => {
			box.style.height = "auto";
			box.style.height = `${box.scrollHeight}px`;
			view.requestMeasure();
		});
		box.addEventListener("keydown", (event) => {
			if (event.key === "Enter" && !event.shiftKey) save();
			else if (event.key === "Escape") leave();
			else return;
			event.preventDefault();
			event.stopPropagation();
		});
		const row = document.createElement("div");
		row.className = "cm-noteRow";
		row.append(
			button("Cancel", "cm-noteQuiet", leave),
			button("Comment", "cm-noteStrong", save),
		);
		card.append(box, row);
		// Once it's on the page.
		requestAnimationFrame(() => box.focus());
		return outer;
	}
	/** The text around it has nothing to do with what happens in here. */
	override ignoreEvent() {
		return true;
	}
}

class AddMarker extends GutterMarker {
	override toDOM() {
		const element = document.createElement("span");
		element.textContent = "+";
		element.title = "Comment on this line (Ctrl Shift M)";
		return element;
	}
}
const add = new AddMarker();

export const notesField = StateField.define<PlacedNote[]>({
	create: () => [],
	update(notes, { changes, docChanged, effects, newDoc }) {
		let next = notes;
		if (docChanged && notes.length > 0) {
			next = notes.map((note) => {
				const from = changes.mapPos(note.from, 1);
				return {
					...note,
					from,
					to: Math.max(from, changes.mapPos(note.to, -1)),
				};
			});
		}
		for (const effect of effects) {
			if (!effect.is(placeNotes)) continue;
			const { length } = newDoc;
			next = effect.value.map((note) => ({
				...note,
				from: Math.min(note.from, length),
				to: Math.min(note.to, length),
			}));
		}
		return next;
	},
});

const noted = Decoration.line({ class: "cm-noted" });
const LONGEST = 300;

function draw(state: EditorState, actions: NoteActions): DecorationSet {
	const all: Range<Decoration>[] = [];
	const marked = new Set<number>();
	for (const note of state.field(notesField)) {
		const first = state.doc.lineAt(note.from).number;
		const last = state.doc.lineAt(note.to);
		for (
			let number = first;
			number <= Math.min(last.number, first + LONGEST);
			number++
		) {
			const { from } = state.doc.line(number);
			if (marked.has(from)) continue;
			marked.add(from);
			all.push(noted.range(from));
		}
		all.push(
			Decoration.widget({
				widget: new NoteWidget(note, actions),
				block: true,
				side: 1,
			}).range(last.to),
		);
	}
	return Decoration.set(all, true);
}

export function noteTools(actions: NoteActions): Extension {
	const drawn = StateField.define<DecorationSet>({
		create: (state) => draw(state, actions),
		update: (before, { state, startState, docChanged }) =>
			docChanged || state.field(notesField) !== startState.field(notesField)
				? draw(state, actions)
				: before,
		provide: (field) => EditorView.decorations.from(field),
	});
	return [
		notesField,
		drawn,
		gutter({
			class: "cm-noteGutter",
			lineMarker: () => add,
			lineMarkerChange: () => false,
			domEventHandlers: {
				mousedown: (view, block, event) => {
					event.preventDefault();
					actions.begin(view, view.state.doc.lineAt(block.from).number);
					return true;
				},
			},
		}),
	];
}
