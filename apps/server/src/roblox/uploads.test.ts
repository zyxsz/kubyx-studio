import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { filesOf, keepIds } from "./roblox";

test("pictures are named by folder, by pattern or one by one", async () => {
	const folder = mkdtempSync(join(tmpdir(), "kubyx-uploads-"));
	mkdirSync(join(folder, "icons/small"), { recursive: true });
	for (const file of ["b.png", "a.png", "notes.txt", "small/c.png"]) {
		writeFileSync(join(folder, "icons", file), "");
	}
	expect(await filesOf(folder, ["icons"])).toEqual([
		"icons/a.png",
		"icons/b.png",
	]);
	expect(await filesOf(folder, ["icons/**/*", "icons/a.png"])).toEqual([
		"icons/a.png",
		"icons/b.png",
		"icons/small/c.png",
	]);
	// What isn't there is said later, by its name.
	expect(await filesOf(folder, ["icons/gone.png"])).toEqual(["icons/gone.png"]);
	expect(filesOf(folder, ["icons/*.fbx"])).rejects.toThrow("no pictures");
	rmSync(folder, { recursive: true });
});

test("ids go into a file beside the ones it has, and the answer stays short", async () => {
	const folder = mkdtempSync(join(tmpdir(), "kubyx-ids-"));
	const path = join(folder, "out/ids.json");
	const said =
		"icons/a.png: rbxassetid://11\nicons/b.png: FAILED, too large\nicons/c.png: rbxassetid://13";
	const answer = await keepIds(path, "out/ids.json", said);
	expect(answer).toContain("2 of 3");
	expect(answer).toContain("icons/b.png: FAILED, too large");
	expect(answer).not.toContain("rbxassetid");
	await keepIds(path, "out/ids.json", "icons/b.png: rbxassetid://12");
	expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
		"icons/a.png": "rbxassetid://11",
		"icons/b.png": "rbxassetid://12",
		"icons/c.png": "rbxassetid://13",
	});
	// Somebody's own file is never written over, and the ids aren't lost.
	writeFileSync(path, "[1]");
	expect(await keepIds(path, "out/ids.json", said)).toContain(
		"rbxassetid://11",
	);
	expect(readFileSync(path, "utf8")).toBe("[1]");
	rmSync(folder, { recursive: true });
});
