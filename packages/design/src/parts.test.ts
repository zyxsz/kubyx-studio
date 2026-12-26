import { expect, test } from "bun:test";
import { folderOf, idsOfPart, ownComponents, spotOf } from "./parts";
import type { Component, Element } from "./types";

let ids = 0;
const component = (
	name: string,
	file: string,
	...kids: Component[]
): Component => {
	ids++;
	return { name, file, ids: [ids], kids };
};
const design = ".kubyx-studio/designs/hud/design.luau";

test("a part is found by its component, its file or its folder", () => {
	const card = component("Card", "ui/shop/Left.luau");
	const other = component("Card", "ui/shop/Right.luau");
	const event = component("Bar", "ui/hud/Event/Bar.luau");
	const tree = [component("Shop", "ui/shop/init.luau", card, other, event)];
	expect(idsOfPart(tree, ["Card"])).toEqual([...card.ids, ...other.ids]);
	expect(idsOfPart(tree, ["Left:Card"])).toEqual(card.ids);
	expect(idsOfPart(tree, ["Event:*"])).toEqual(event.ids);
	expect(idsOfPart(tree, ["Nothing"])).toEqual([]);
});

test("a screen's folder is what its outermost components share", () => {
	const tree = [
		component(
			"Screen",
			design,
			component("Hud", "ui/screens/hud/Hud/init.luau"),
			component("Fps", "ui/screens/hud/Fps.luau"),
		),
	];
	expect(folderOf(tree)).toBe("ui/screens/hud/");
	expect(folderOf([component("Shop", "ui/shop/init.luau")])).toBe("ui/shop/");
	expect(folderOf([])).toBeUndefined();
});

test("shared pieces are left out, and what they hold moves up", () => {
	const price = component("Price", "ui/shop/Price.luau");
	const box = component("Box", "ui/kit/Box.luau", price);
	const [shop] = ownComponents([component("Shop", "ui/shop/init.luau", box)]);
	expect(shop?.kids).toEqual([price]);
});

test("a comment leads to the line of the screen, not into the kit", () => {
	const element: Element = {
		id: 1,
		name: "Text",
		class: "TextLabel",
		path: "",
		x: 0,
		y: 0,
		w: 1,
		h: 1,
		props: {},
		parts: {},
		file: "ui/kit/Text.luau",
		line: 3,
		chain: [
			{ name: "Text", usedIn: "ui/kit/Button.luau", usedAt: 9 },
			{ name: "Button", usedIn: "ui/shop/Offer.luau", usedAt: 40 },
		],
	};
	expect(spotOf(element, "ui/shop/")).toEqual({
		name: "Button",
		file: "ui/shop/Offer.luau",
		line: 40,
	});
	expect(spotOf(element, undefined)).toMatchObject({
		name: "Text",
		file: "ui/kit/Text.luau",
	});
});
