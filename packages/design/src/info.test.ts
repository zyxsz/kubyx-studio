import { expect, test } from "bun:test";
import { isOnPage, pageOf, readInfo } from "./info";

test("Luau's empty tables are read as what they stand for", () => {
	const info = readInfo(
		JSON.stringify({ title: "HUD", presets: [{ name: "Usual", set: [] }] }),
	);
	expect(info).toMatchObject({
		pages: [],
		controls: [],
		actions: [],
		presets: [{ name: "Usual", set: {} }],
	});
	expect(pageOf(info)).toBeNull();
});

test("a situation belongs to a page and never leads there", () => {
	const info = readInfo(
		JSON.stringify({
			title: "Kit",
			pages: [
				{ id: "buttons", name: "Buttons" },
				{ id: "toasts", name: "Toasts" },
			],
			presets: [
				{ name: "Many at once", set: { page: "toasts", shown: 9 } },
				{ name: "Long words", set: { word: "…" } },
				{ name: "Off", set: {}, page: ["buttons"] },
			],
			state: { page: "toasts" },
		}),
	);
	expect(info.presets[0]).toEqual({
		name: "Many at once",
		page: "toasts",
		set: { shown: 9 },
	});
	const on = (page: string) =>
		info.presets.filter((one) => isOnPage(one, page)).map(({ name }) => name);
	expect(on("toasts")).toEqual(["Many at once", "Long words"]);
	expect(on("buttons")).toEqual(["Long words", "Off"]);
	expect(pageOf(info)).toBe("toasts");
	// A page that's gone leads to the first one.
	expect(pageOf({ ...info, state: { page: "old" } })).toBe("buttons");
});
