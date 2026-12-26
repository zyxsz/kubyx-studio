import { expect, test } from "bun:test";
import { batchOf, labelOf, partsOf } from "./command";

const says = (...commands: string[]) => {
	const label = labelOf(...commands);
	return label && `${label.verb[1]} ${label.target}`;
};

test("commands say what they do", () => {
	expect(says("sed -n '412,426p' shared/client/Drawing.luau")).toBe(
		"Read Drawing.luau, lines 412–426",
	);
	expect(says("cat a/one.md | head -20; cat b/two.md")).toBe("Read 2 files");
	expect(says("rg -n -g '*.luau' 'polar|bear' src | head")).toBe(
		"Looked for “polar|bear”",
	);
	expect(says("sed -n 985,1060p art/Rig.luau; rg -n 'cull' art")).toBe(
		"Explored 1 file, 1 search",
	);
	expect(
		says('git add a.md && git commit -m "Dog: a calmer run" -m "Co" -- a.md'),
	).toBe("Committed “Dog: a calmer run”");
	expect(
		says(
			'"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b a.blend -P tools/page.py -- Dog 2>&1 | grep PAGE',
		),
	).toBe("Ran page.py in Blender");
	expect(says("# Rebuild the dog's page\nbun x.ts")).toBe(
		"Rebuild the dog's page",
	);
});

test("one line with several commands is told one by one", () => {
	const line =
		"diff /c/temp/before.md .kubyx-studio/workflows/pet-pace.md; grep -n -A3 'Run = {' shared/generated/DogData.luau; git diff --stat -- tools/studio/pet_pace_test.luau";
	expect(
		partsOf(line)?.map(({ label }) => `${label?.verb[1]} ${label?.target}`),
	).toEqual([
		"Compared before.md with pet-pace.md",
		"Looked for “Run = {” in DogData.luau",
		"Looked at what changed in pet_pace_test.luau",
	]);
	expect(labelOf("sed -n '3,9p' a/Drawing.luau")).toMatchObject({
		path: "a/Drawing.luau",
		lines: "3–9",
	});
	expect(says("rg -n 'RATE' -g '*.luau'")).toBe("Looked for “RATE”");
});

test("what isn't clear stays a command", () => {
	expect(says("rm -rf dist && cat a.md")).toBeNull();
	expect(says("a=$(cat b.md)")).toBeNull();
});

test("changed files and small scripts say what they are", () => {
	expect(says("cat a.md > b.md")).toBe("Changed b.md");
	expect(says("sed -i 's/a/b/' docs/a.md")).toBe("Changed a.md");
	expect(says("python - <<'E'\nprint(1)\nE")).toBe("Ran a small script");
	expect(says("cat > x/fix.py <<'EOF'\nprint(1)\nEOF")).toBe("Wrote fix.py");
	expect(says("@'\nimport bpy\n'@ | Set-Content -LiteralPath a/b.py")).toBe(
		"Wrote b.py",
	);
	expect(says('@\'\n"""Measure the run."""\n1\n\'@ | python -')).toBe(
		"Measure the run",
	);
	expect(says("& 'C:\\B 5\\blender.exe' --background -P a/dog.py")).toBe(
		"Ran dog.py in Blender",
	);
});

test("each command of a batch gets its own output", () => {
	const output = [
		"=== [1] cat a.md ===",
		"# Dog",
		"[0ms · built-in]",
		"",
		"=== [2 · find] rg x ===",
		"[4ms · built-in · exit 1]",
		"",
		"=== [3] nope ===",
		"[stderr]",
		"not found",
		"[1.5s · external · exit 127]",
		"",
		"[1.6s · 3 jobs · 2 built-in · 1 failed]",
	].join("\n");
	const parts = batchOf("cat a.md\nrg x\nnope", undefined, output);
	expect(parts).toEqual([
		{ command: "cat a.md", output: "# Dog", took: "0ms", isFailed: false },
		{ command: "rg x", output: "", took: "4ms", isFailed: false },
		{
			command: "nope",
			output: "[stderr]\nnot found",
			took: "1.5s",
			isFailed: true,
		},
	]);
	expect(batchOf("echo hi", undefined, "hi")).toBeNull();
});
