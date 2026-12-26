import { expect, test } from "bun:test";
import { findCut, type Line, toTools, toTurns } from "./claude-history";
import { findTurn, toTurns as toCodexTurns } from "./codex-history";
import { estimateContext } from "./history";

const at = (second: number) =>
	new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
const usage = {
	input_tokens: 10,
	cache_read_input_tokens: 90,
	output_tokens: 5,
};

const lines: Line[] = [
	{
		type: "user",
		uuid: "u1",
		timestamp: at(1),
		origin: { kind: "human" },
		message: { content: [{ type: "text", text: "Look" }] },
	},
	{
		type: "attachment",
		uuid: "x1",
		timestamp: at(1),
		attachment: {
			type: "prompt_snapshot",
			systemPrompt: ["Be nice."],
			tools: [
				{ name: "Bash", description: "Runs" },
				{ name: "mcp__kubyx__studio_run", description: "Runs Luau" },
			],
		},
	},
	{
		type: "attachment",
		uuid: "x2",
		timestamp: at(1),
		attachment: {
			type: "deferred_tools_delta",
			addedNames: ["WebSearch", "Bash"],
			addedLines: ["WebSearch: Searches"],
		},
	},
	{
		type: "assistant",
		uuid: "a1",
		timestamp: at(2),
		message: {
			id: "m1",
			model: "claude-opus-5-6",
			usage,
			content: [
				{ type: "tool_use", id: "t1", name: "Bash", input: { command: "ls" } },
			],
		},
	},
	{
		type: "user",
		uuid: "r1",
		timestamp: at(6),
		message: {
			content: [{ type: "tool_result", tool_use_id: "t1", content: "a.luau" }],
		},
	},
	{
		type: "attachment",
		uuid: "q1",
		timestamp: at(4),
		attachment: {
			type: "queued_command",
			source_uuid: "u2",
			prompt: [{ type: "text", text: "And count" }],
			origin: { kind: "human" },
		},
	},
	{
		type: "assistant",
		uuid: "a2",
		timestamp: at(7),
		message: { id: "m2", usage, content: [{ type: "text", text: "One" }] },
	},
	{
		type: "user",
		uuid: "u3",
		timestamp: at(9),
		origin: { kind: "human" },
		message: { content: "Thanks" },
	},
];

test("Claude's file becomes turns, with what each tool gave back", () => {
	const [first, second] = toTurns(lines);
	expect(first?.entries.map(({ type }) => type)).toEqual([
		"user",
		"call",
		"user",
		"agent",
	]);
	expect(first?.entries[1]).toMatchObject({
		name: "Bash",
		output: "a.luau",
		endedAt: Date.parse(at(6)),
	});
	expect(first?.usage).toEqual({
		requests: 2,
		input: 20,
		read: 180,
		output: 10,
	});
	expect(second?.entries).toHaveLength(1);
	expect(toTools(lines)).toEqual([
		{
			name: "Claude Code",
			tools: [
				{ name: "Bash", about: "Runs", input: undefined },
				{ name: "WebSearch", about: "Searches", isOnDemand: true },
			],
		},
		{
			name: "Kubyx Studio",
			tools: [{ name: "studio_run", about: "Runs Luau", input: undefined }],
		},
	]);
});

test("a conversation is cut right before a message", () => {
	expect(findCut(lines, { id: "u3", at: 0 })).toEqual({
		upTo: "a2",
		tokens: 105,
	});
	// One that was sent while the agent was working.
	expect(findCut(lines, { id: "u2", at: 0 }).upTo).toBe("r1");
	// Copies have other ids, but the same times.
	const later = Date.parse(at(8));
	expect(findCut(lines, { id: "gone", at: later }).upTo).toBe("a2");
	expect(findCut(lines, { id: "u1", at: 0 }).upTo).toBeNull();
});

test("Codex's turns are found by when their first message came", () => {
	const turns = [
		{
			id: "one",
			startedAt: 100,
			completedAt: 104,
			items: [
				{
					type: "userMessage",
					id: "a",
					startedAtMs: 100_400,
					content: [{ type: "text", text: "Hi" }],
				},
				{
					type: "commandExecution",
					id: "b",
					startedAtMs: 101_000,
					completedAtMs: 102_000,
					command: "ls",
					cwd: "C:/game",
					aggregatedOutput: "x",
					exitCode: 1,
					status: "failed",
				},
			],
		},
		{ id: "two", startedAt: 105, completedAt: null, items: [] },
	];
	expect(findTurn(turns, { id: "", at: 100_300 })?.id).toBe("one");
	expect(findTurn(turns, { id: "", at: 105_200 })?.id).toBe("two");
	expect(toCodexTurns(turns)[0]?.entries[1]).toMatchObject({
		name: "shell",
		isFailed: true,
		output: "x\n(Exit code 1)",
	});
});

test("guesses about the context add up to what's really used", () => {
	const context = estimateContext(toTurns(lines), 1000, 200_000);
	expect(context.parts.reduce((sum, { tokens }) => sum + tokens, 0)).toBe(1000);
	expect(context.isEstimate).toBe(true);
});
