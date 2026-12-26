import type { ModelGroup, ModelSummary } from "@kubyx-studio/api/contract";

type Group = Pick<ModelGroup, "id" | "title" | "parent">;

/** From the outermost group to this one. */
export function pathOf<One extends Group>(
	groups: One[],
	id: string | null,
): One[] {
	const found: One[] = [];
	for (let next = id; next; ) {
		const group = groups.find((one) => one.id === next);
		if (!group || found.includes(group)) break;
		found.unshift(group);
		next = group.parent;
	}
	return found;
}

/** This group with everything in it, however deep. */
export function withInner(groups: Group[], id: string): Set<string> {
	const found = new Set([id]);
	// A set goes on with what's added while it's gone through.
	for (const one of found) {
		for (const group of groups) if (group.parent === one) found.add(group.id);
	}
	return found;
}

/** All models of a group, also the ones in its inner groups. */
export function modelsIn<Model extends Pick<ModelSummary, "group">>(
	models: Model[],
	groups: Group[],
	id: string,
): Model[] {
	const inside = withInner(groups, id);
	return models.filter(({ group }) => group !== null && inside.has(group));
}

export type Dragged = { type: "model" | "group"; id: string };

/** Whether something can be put there: not where it is already, and no group into itself. */
export function canMove(
	{ type, id }: Dragged,
	to: string | null,
	models: Pick<ModelSummary, "id" | "group">[],
	groups: Group[],
) {
	if (type === "model") {
		return models.find((model) => model.id === id)?.group !== to;
	}
	const group = groups.find((one) => one.id === id);
	if (!group || group.parent === to) return false;
	return to === null || !withInner(groups, id).has(to);
}

/** Every group below the one it lies in, with how deep that is. */
export function asTree<One extends Group>(
	groups: One[],
	parent: string | null = null,
	depth = 0,
): { group: One; depth: number }[] {
	return groups
		.filter((group) => group.parent === parent)
		.flatMap((group) => [
			{ group, depth },
			...asTree(groups, group.id, depth + 1),
		]);
}

export const keyOf = ({ type, id }: Dragged) => `${type}:${id}`;

/** The user's order. What was never sorted, such as a new one, comes first. */
export function sorted<One extends { id: string }>(
	all: One[],
	type: Dragged["type"],
	order: string[] = [],
): One[] {
	const at = new Map(order.map((key, index) => [key, index]));
	const placeOf = ({ id }: One) => at.get(keyOf({ type, id })) ?? -1;
	return all.toSorted((a, b) => placeOf(a) - placeOf(b));
}

/** Puts one before or after another. */
export function movedTo(
	keys: string[],
	key: string,
	target: string,
	side: "before" | "after",
) {
	const rest = keys.filter((one) => one !== key);
	const at = rest.indexOf(target);
	return at < 0
		? keys
		: rest.toSpliced(side === "before" ? at : at + 1, 0, key);
}
