import * as React from "react";
import type { OpenFile } from "./open-file";

// Opens the code editor from anywhere. The editor itself only loads the first time, so this knows nothing about it.

type Editing = {
	isOpen: boolean;
	/** The file to go to, and a number, so the same one can be asked for twice. */
	target: (OpenFile & { at: number }) | null;
};

let editing: Editing = { isOpen: false, target: null };
let count = 0;
const listeners = new Set<() => void>();

function set(next: Editing) {
	editing = next;
	for (const listener of listeners) listener();
}

export function openEditor(file?: OpenFile) {
	count += 1;
	set({ isOpen: true, target: file ? { ...file, at: count } : null });
}
export const closeEditor = () => set({ isOpen: false, target: null });
export const toggleEditor = () =>
	editing.isOpen ? closeEditor() : openEditor();

export const useEditing = () =>
	React.useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		() => editing,
	);
