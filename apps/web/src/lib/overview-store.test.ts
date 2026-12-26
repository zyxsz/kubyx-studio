import { expect, test } from "bun:test";
import { keepParts } from "./overview-store";

const before = {
	threads: [
		{ id: "a", tokens: 1, queued: null },
		{ id: "b", tokens: 2, queued: { text: "x" } },
	],
	settings: { hidden: ["one"] },
};

test("nothing new is the same thing", () => {
	expect(keepParts(before, structuredClone(before))).toBe(before);
});

test("only what changed is new", () => {
	const next = structuredClone(before);
	next.threads[0].tokens = 5;
	const kept = keepParts(before, next);
	expect(kept).toEqual(next);
	expect(kept.settings).toBe(before.settings);
	expect(kept.threads[1]).toBe(before.threads[1]);
	expect(kept.threads[0]).not.toBe(before.threads[0]);
});

test("a Thread that moved is still the same", () => {
	const kept = keepParts(before, {
		...structuredClone(before),
		threads: structuredClone(before.threads).reverse(),
	});
	expect(kept.threads.map(({ id }) => id)).toEqual(["b", "a"]);
	expect(kept.threads[1]).toBe(before.threads[0]);
});

test("what's gone is gone", () => {
	const kept: object = keepParts({ a: 1, b: undefined }, { a: 1 });
	expect(Object.keys(kept)).toEqual(["a"]);
	expect(keepParts([1, 2], [1])).toEqual([1]);
	expect(keepParts({ a: 1 }, null as unknown)).toBe(null);
});
