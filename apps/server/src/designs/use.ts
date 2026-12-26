import type { Item } from "@kubyx-studio/api/contract";

const FILE = /\.kubyx-studio[\\/]designs[\\/]([a-z0-9][a-z0-9-]*)[\\/]/;
const TAG = /!\[[^\]]*\]\(design:([a-z0-9][a-z0-9-]*)\)/g;

/** The Designs that something in a conversation is about: a tool was used on them, a file of theirs changed, or someone tagged them. */
export function designsIn(item: Item): string[] {
	if (item.kind === "user" || item.kind === "agent") {
		return [
			...[...item.text.matchAll(TAG)].flatMap(([, id]) => id ?? []),
			...(item.kind === "user" ? (item.designs ?? []) : []).map(({ id }) => id),
		];
	}
	if (item.kind !== "step") return [];
	const { action } = item;
	if (action.type === "design") return action.designId ? [action.designId] : [];
	if (action.type !== "edit") return [];
	const id = action.path.match(FILE)?.[1];
	return id ? [id] : [];
}

/** Which Threads each Design of a Project was in, and when the last time was. */
export class DesignUse {
	readonly #threads = new Map<string, Map<string, number>>();

	/** Says whether this Thread is new to one of them. */
	add(threadId: string, item: Item) {
		let isNew = false;
		for (const design of designsIn(item)) {
			const known = this.#threads.get(design) ?? new Map<string, number>();
			this.#threads.set(design, known);
			isNew ||= !known.has(threadId);
			known.set(threadId, Math.max(item.at, known.get(threadId) ?? 0));
		}
		return isNew;
	}

	/** The last one first. `rootOf` says which Thread the user knows it by, or nothing when it's gone. */
	threadsOf(design: string, rootOf: (id: string) => string | undefined) {
		const all = [...(this.#threads.get(design) ?? [])]
			.toSorted(([, a], [, b]) => b - a)
			.flatMap(([id]) => rootOf(id) ?? []);
		return [...new Set(all)];
	}
}
