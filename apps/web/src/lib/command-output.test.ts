import { expect, test } from "bun:test";
import { layOut, type OutputLine } from "./command-output";

const short = (lines: OutputLine[]) =>
	lines.map((line) =>
		line.kind === "file"
			? `# ${line.text}`
			: "number" in line && line.number
				? `${line.number} ${line.text}`
				: line.text,
	);

test("a part of a file has its line numbers, also before matches in it", () => {
	const output = "local a\n\nend\n259:function new()\n327:function add()";
	expect(
		short(
			layOut(
				output,
				"sed -n '10,12p' art/Rig.luau; rg -n 'function' art/Rig.luau",
			),
		),
	).toEqual([
		"# art/Rig.luau",
		"10 local a",
		"11 ",
		"12 end",
		"⋯",
		"259 function new()",
		"327 function add()",
	]);
	expect(
		short(layOut("a\nb\nc\n[1ms · built-in]", "sed -n '3p;7,8p' x.luau")),
	).toEqual(["3 a", "7 b", "8 c"]);
});

test("a shorter file than asked for doesn't take the next one's lines", () => {
	expect(
		short(layOut("a\n---\nb", "sed -n '1,50p' a.md; echo ---; cat b.md")),
	).toEqual(["# a.md", "1 a", "# b.md", "1 b"]);
});

test("matches are below their file, and know its language", () => {
	expect(layOut("a/x.luau:12:local a\na/x.luau-13-end", "rg -n a .")).toEqual([
		{ kind: "file", text: "a/x.luau" },
		{ kind: "plain", text: "local a", number: 12, file: "a/x.luau" },
		{ kind: "plain", text: "end", number: 13, file: "a/x.luau" },
	]);
});

test("changes are numbered as in the new file", () => {
	expect(layOut("--- a\n+++ b.md\n@@ -1,2 +4,2 @@\n same\n-old\n+new")).toEqual(
		[
			{ kind: "plain", text: "same", number: 4, file: "b.md" },
			{ kind: "del", text: "old", file: "b.md" },
			{ kind: "add", text: "new", number: 5, file: "b.md" },
		],
	);
	expect(layOut(" tools/pet.luau | 23 ++++++++++++++++-------")).toEqual([
		{ kind: "stat", text: "tools/pet.luau", added: 16, removed: 7 },
	]);
});

test("without a clear end, nothing is numbered wrongly", () => {
	expect(short(layOut("a\nb\nc", "cat a.md; cat b.md"))).toEqual([
		"a",
		"b",
		"c",
	]);
});
