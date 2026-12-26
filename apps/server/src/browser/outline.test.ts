import { expect, test } from "bun:test";
import { type AxNode, outline } from "./outline";

const node = (
	nodeId: string,
	role: string,
	name: string,
	childIds: string[] = [],
	more: Partial<AxNode> = {},
): AxNode => ({
	nodeId,
	role: { value: role },
	name: { value: name },
	childIds,
	backendDOMNodeId: Number(nodeId) + 100,
	...more,
});
const child = (one: AxNode, parentId: string): AxNode => ({ ...one, parentId });

const nodes = [
	node("1", "RootWebArea", "Shop", ["2", "4", "6"]),
	child(node("2", "button", "Buy a  pet", ["3"]), "1"),
	child(node("3", "StaticText", "Buy a pet"), "2"),
	child(node("4", "generic", "", ["5"], { ignored: true }), "1"),
	child(node("5", "StaticText", "12 left"), "4"),
	child(
		node("6", "textbox", "Name", [], {
			value: { value: "Rex" },
			properties: [{ name: "disabled", value: { value: true } }],
		}),
		"1",
	),
];

test("what can be used has a number, and nothing is said twice", () => {
	expect(outline(nodes)).toBe(
		"[102] button “Buy a pet”\n12 left\n[106] textbox “Name” = “Rex” disabled",
	);
});

test("finds one thing, and says when there's none", () => {
	expect(outline(nodes, { find: "NAME" })).toBe(
		"[106] textbox “Name” = “Rex” disabled",
	);
	expect(outline(nodes, { find: "cat" })).toContain("Nothing on the page");
});

test("says how much was left out", () => {
	expect(outline(nodes, { most: 30 })).toContain("(2 more lines.");
});
