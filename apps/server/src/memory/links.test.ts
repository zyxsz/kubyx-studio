import { expect, test } from "bun:test";
import { linksOf } from "./links";

const filler = Array.from({ length: 12 }, (_, index) => ({
	path: `facts/other-${index}.md`,
	title: `Subject${index} alone`,
	text: `Nothing but subject${index} stands in here.`,
}));

test("memories about the same things are linked, and say why", () => {
	const links = linksOf([
		{
			path: "facts/panda.md",
			title: "The panda smith",
			text: "The panda forges weapons from blueprints.",
		},
		{
			path: "facts/npc.md",
			title: "Rigging an NPC",
			text: "The panda was rigged first. Its blueprint is a picture.",
		},
		...filler,
	]);
	expect(links).toHaveLength(1);
	expect(links[0]).toMatchObject({
		a: "facts/panda.md",
		b: "facts/npc.md",
		isNamed: false,
	});
	expect(links[0]?.words.toSorted()).toEqual(["blueprint", "panda"]);
});

test("a memory that names another is always linked to it", () => {
	const links = linksOf([
		{ path: "rules/a-b.md", title: "One", text: "See rules/c-d.md for more." },
		{ path: "rules/c-d.md", title: "Two", text: "Something else entirely." },
	]);
	expect(links).toMatchObject([{ isNamed: true, strength: 0.5 }]);
});
