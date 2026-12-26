import { expect, test } from "bun:test";
import { asTree, canMove, modelsIn, pathOf, withInner } from "./model-groups";

const groups = [
	{ id: "pets", title: "Pets", parent: null },
	{ id: "rare", title: "Rare", parent: "pets" },
	{ id: "dragons", title: "Dragons", parent: "rare" },
	{ id: "maps", title: "Maps", parent: null },
];
const models = [
	{ id: "corgi", group: "pets" },
	{ id: "drake", group: "dragons" },
	{ id: "coin", group: null },
];

test("groups in groups", () => {
	expect(pathOf(groups, "dragons").map(({ id }) => id)).toEqual([
		"pets",
		"rare",
		"dragons",
	]);
	expect([...withInner(groups, "pets")]).toEqual(["pets", "rare", "dragons"]);
	expect(modelsIn(models, groups, "pets").map(({ id }) => id)).toEqual([
		"corgi",
		"drake",
	]);
	expect(
		asTree(groups).map(({ group, depth }) => `${depth} ${group.id}`),
	).toEqual(["0 pets", "1 rare", "2 dragons", "0 maps"]);
});

test("what can be put where", () => {
	const move = (type: "model" | "group", id: string, to: string | null) =>
		canMove({ type, id }, to, models, groups);
	expect(move("group", "pets", "dragons")).toBe(false);
	expect(move("group", "pets", "pets")).toBe(false);
	expect(move("group", "pets", null)).toBe(false);
	expect(move("group", "dragons", "maps")).toBe(true);
	expect(move("group", "dragons", null)).toBe(true);
	expect(move("model", "corgi", "pets")).toBe(false);
	expect(move("model", "corgi", null)).toBe(true);
});
