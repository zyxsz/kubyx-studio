import { expect, test } from "bun:test";
import { newOutput, tidyOutput } from "./output";
import { checkWaits, saysFailed } from "./playtest";
import { partsOf, pathsIn, toAim } from "./probe";
import { Tries } from "./tries";

test("a condition says which part isn't true", () => {
	expect(partsOf("a.b == 1 and f(x and y) and z")).toEqual([
		"a.b == 1",
		"f(x and y)",
		"z",
	]);
	expect(partsOf("n == 'this and that'")).toEqual([]);
	expect(partsOf("a or b and c")).toEqual([]);
});

test("a click is meant for words, a path or a place", () => {
	expect(toAim("1339, 634")).toEqual({ x: 1339, y: 634 });
	expect(toAim("Play")).toEqual({ words: "Play" });
	expect(toAim("LocalPlayer.PlayerGui.Shop.Buy")).toHaveProperty("path");
});

test("waits that only guess are refused", () => {
	expect(() => checkWaits([{ do: "wait", seconds: 45 }])).toThrow("until");
	expect(() => checkWaits([{ do: "wait", seconds: 5 }])).not.toThrow();
	expect(() =>
		checkWaits([{ do: "wait", seconds: 50, until: "x" }]),
	).not.toThrow();
});

test("a script's own verdict counts", () => {
	expect(saysFailed("FAILED: no module DogData")).toBe(true);
	expect(saysFailed("pig: 4 BAD, 0 FAILED")).toBe(false);
});

test("measurements become one line, and known warnings are told once", () => {
	const rows = [1, 2, 3, 4, 5].map((at) => `[LoadReport] ${at} 62.5`);
	const known = new Set<string>();
	const text = ["Asset 5 failed", ...rows].join("\n");
	const first = tidyOutput(text, known);
	expect(first).toContain("[LoadReport] 5 62.5 (the last of 5 like it)");
	expect(first).toContain("Asset 5 failed");
	expect(tidyOutput(text, known)).toContain("2 lines that came");
	expect(newOutput("a\nb\nc", "a\nb")).toBe("\nc");
});

test("paths in scripts are found", () => {
	expect(
		pathsIn(
			'local a = game:GetService("ReplicatedStorage").Shared.Pets -- game.X',
		),
	).toEqual(["ReplicatedStorage.Shared.Pets"]);
});

test("after two failures an agent has to think, and after four it stops", () => {
	const tries = new Tries();
	expect(tries.fail("t")).toBe("");
	expect(() => tries.check("t", undefined)).not.toThrow();
	expect(tries.fail("t")).toContain("second");
	expect(() => tries.check("t", undefined)).toThrow("changed");
	expect(() => tries.check("t", "The path was wrong")).not.toThrow();
	tries.fail("t");
	expect(tries.fail("t")).toContain("fourth");
	expect(() => tries.check("t", "Again")).toThrow("until the user writes");
	tries.forget("t");
	expect(() => tries.check("t", undefined)).not.toThrow();
});
