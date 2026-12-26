import { expect, test } from "bun:test";
import { withAppResult, withPictures } from "./app-tools";
import {
	readPartial,
	toAction,
	toLiveEdit,
	toProposal,
	withResult,
} from "./claude-steps";
import { studioServersIn } from "./studio-servers";

const folder = "C:\\games\\sky";

test("paths are relative inside the Project, and whole outside it", () => {
	const read = (file_path: string) => toAction("Read", { file_path }, folder);
	expect(read("C:\\games\\sky\\src\\a.luau")).toMatchObject({
		files: ["src/a.luau"],
	});
	expect(read("C:\\games\\other\\a.luau")).toMatchObject({
		files: ["C:/games/other/a.luau"],
	});
});

test("MCP tools show their server", () => {
	expect(toAction("mcp__roblox__run_code", {}, folder)).toEqual({
		type: "tool",
		name: "run_code",
		server: "roblox",
	});
});

test("a playtest shows its pictures, and its output without the marker", () => {
	const action = toAction(
		"mcp__kubyx__studio_playtest",
		{ about: "Buying", steps: [{ do: "picture" }] },
		folder,
	);
	expect(action).toMatchObject({ type: "studio", tool: "playtest" });
	if (!action) throw new Error("no action");
	const output = withPictures("Every step worked.", ["a-1", "b-2"]);
	expect(
		withAppResult(action, `${output}\n\n[Image: source: C:\\x.jpg]`),
	).toMatchObject({
		output: "Every step worked.",
		images: [
			{ id: "a-1", name: "Picture 1" },
			{ id: "b-2", name: "Picture 2" },
		],
	});
});

test("a step with the memory shows which notes it read, and what it found", () => {
	const step = (tool: string, input: object, output: string) => {
		const action = toAction(
			`mcp__kubyx__memory_${tool}`,
			input as Record<string, unknown>,
			folder,
		);
		if (!action) throw new Error("no action");
		return withAppResult(action, output);
	};
	expect(
		step(
			"notes",
			{ names: ["shop", "too-long"] },
			"# shop\nShops are red\n\n# Why\nThe user said so.\n\n---\n\n[Not here: too-long.]",
		),
	).toMatchObject({
		about: "2 notes",
		items: [{ title: "shop", detail: "Shops are red" }, { title: "too-long" }],
	});
	expect(
		step("notes", {}, "Do it well:\n- Look first\n- shop (12 characters): Red"),
	).toMatchObject({ about: "", items: [{ title: "shop", detail: "Red" }] });
	expect(
		step(
			"propose",
			{
				memories: [{ title: "Shops are red", from: ["shop", "colors"] }],
				dropped: [{ from: "old", reason: "Finished." }],
			},
			"3 notes are left: a, b, c.",
		),
	).toMatchObject({
		about: "1 memory",
		items: [
			{ title: "Shops are red", detail: "From shop, colors" },
			{ title: "old", detail: "Left out: Finished." },
		],
	});
	expect(
		step(
			"search",
			{ query: "shops" },
			"## Shops are red\n(rules/shops.md)\nSince May.\n\nThese are notes from before. If they differ, the files are right.",
		),
	).toMatchObject({ text: "**Shops are red**\n\nSince May." });
	expect(
		step("save", { title: "Shops are red", text: "Since May." }, "Saved as x."),
	).toMatchObject({ about: "Shops are red", text: "Since May." });
});

test("Studio's own server is recognized by what it runs, not by its name", () => {
	const server = (...args: string[]) => ({ command: "cmd.exe", args });
	expect(
		studioServersIn({
			studio: server("/c", "%LOCALAPPDATA%\\Roblox\\mcp.bat"),
			mac: {
				command: "/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP",
			},
			docs: server("roblox-docs"),
		}),
	).toEqual(["studio", "mac"]);
	expect(studioServersIn(undefined)).toEqual([]);
});

test("Claude's own to-do list isn't a step", () => {
	expect(toAction("TodoWrite", {}, folder)).toBeNull();
});

test("text is readable while its JSON is still arriving", () => {
	expect(readPartial('{"content": "local a = \\"b', "content")).toBe(
		'local a = "b',
	);
	expect(readPartial('{"content": "one\\ntwo\\', "content")).toBe("one\ntwo");
	expect(readPartial('{"content": "\\u00e', "content")).toBe("");
	expect(readPartial('{"file_path": "a"', "content")).toBeUndefined();
});

test("a file being written shows its newest lines", () => {
	const code = Array.from({ length: 80 }, (_, i) => `line ${i + 1}`).join(
		"\\n",
	);
	const live = toLiveEdit(
		`{"file_path": "C:\\\\games\\\\sky\\\\a.luau", "content": "${code}`,
		folder,
	);
	expect(live).toMatchObject({
		path: "a.luau",
		added: 80,
		live: { firstLine: 21 },
	});
	expect(live?.live?.code.endsWith("line 80")).toBe(true);
});

test("an edit can be shown before it's allowed", () => {
	expect(
		toProposal("a.luau", { old_string: "a\nb", new_string: "a\nc\n" }),
	).toBe("--- a/a.luau\n+++ b/a.luau\n@@ -1,2 +1,2 @@\n-a\n-b\n+a\n+c\n");
	expect(toProposal("a.luau", { content: "a" })).toContain(
		"@@ -0,0 +1,1 @@\n+a",
	);
});

test("a new file becomes a patch that only adds", () => {
	const action = toAction("Write", { file_path: "a.luau" }, folder);
	if (!action) throw new Error("missing");
	expect(
		withResult(
			action,
			{ type: "create", content: "a\nb\n", structuredPatch: [] },
			"",
		),
	).toMatchObject({
		isNew: true,
		added: 2,
		removed: 0,
		patch: "--- a/a.luau\n+++ b/a.luau\n@@ -0,0 +1,2 @@\n+a\n+b\n",
	});
});
