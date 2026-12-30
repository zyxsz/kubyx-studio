import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeGoal, claudeHistory, readLines } from "./claude-history";

const before = process.env.CLAUDE_CONFIG_DIR;
let root: string;
const save = (id: string, text: string) =>
	writeFileSync(join(root, "projects", "game", `${id}.jsonl`), text);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "kubyx-lines-"));
	mkdirSync(join(root, "projects", "another"), { recursive: true });
	mkdirSync(join(root, "projects", "game"));
	process.env.CLAUDE_CONFIG_DIR = root;
});
afterEach(() => {
	if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR;
	else process.env.CLAUDE_CONFIG_DIR = before;
	rmSync(root, { recursive: true, force: true });
});

const user = (uuid: string, content: unknown) => ({
	type: "user",
	uuid,
	timestamp: "2026-12-30T12:00:00.000Z",
	message: { content },
});

test("lines longer than what's read at once stay whole, also with accents on the border", async () => {
	// Each one is longer than a megabyte, and every letter takes two bytes.
	const texts = ["ã", "é", "ü"].map((letter) => letter.repeat(700_001));
	save(
		"long",
		`${texts.map((text, at) => JSON.stringify(user(`${at}`, text))).join("\n")}\n\n{"type":"us`,
	);
	const lines = await readLines("long");
	expect(lines?.map(({ message }) => message?.content === undefined)).toEqual([
		false,
		false,
		false,
	]);
	expect(lines?.every((line, at) => line.message?.content === texts[at])).toBe(
		true,
	);
});

test("a last line without an end counts, and a conversation that isn't there is null", async () => {
	save("open", JSON.stringify(user("1", "Hi")));
	expect(await readLines("open")).toHaveLength(1);
	expect(await readLines("nowhere")).toBeNull();
});

test("pictures and what only Claude Code needs don't stay in the memory", async () => {
	const picture = {
		type: "image",
		source: { type: "base64", media_type: "image/png", data: "A".repeat(999) },
	};
	save(
		"pictures",
		[
			user("1", [{ type: "text", text: "Look" }, picture]),
			{
				type: "assistant",
				uuid: "2",
				timestamp: "2026-12-30T12:00:01.000Z",
				message: {
					id: "m",
					content: [{ type: "tool_use", id: "t", name: "Read", input: {} }],
				},
			},
			{
				...user("3", [
					{ type: "tool_result", tool_use_id: "t", content: [picture] },
				]),
				toolUseResult: { file: { base64: "A".repeat(999) } },
			},
		]
			.map((line) => JSON.stringify(line))
			.join("\n"),
	);
	expect(JSON.stringify(await readLines("pictures"))).not.toContain("AAAA");
	const history = await claudeHistory("pictures");
	expect(history?.turns[0]?.entries).toMatchObject([
		{ type: "user", text: "Look\n[Picture]" },
		{ type: "call", name: "Read", output: "[Picture]" },
	]);
});

test("a goal is found between other lines", async () => {
	save(
		"goal",
		[
			user("1", "Hi"),
			{
				type: "attachment",
				timestamp: "2026-12-30T12:00:00.000Z",
				attachment: { type: "goal_status", condition: "Done", sentinel: true },
			},
		]
			.map((line) => JSON.stringify(line))
			.join("\n"),
	);
	expect((await claudeGoal("goal"))?.goal?.text).toBe("Done");
});
