import { expect, test } from "bun:test";
import type { ThreadStatus } from "@kubyx-studio/api/contract";
import { alertsBetween, toPlainLine, toRequestLine } from "./alerts";

const thread = (
	id: string,
	status: ThreadStatus,
	parentId: string | null = null,
	reason: "limit" | "delegates" | null = null,
) => ({ id, status, parentId, reason, title: id, alert: null });

const between = (
	before: ReturnType<typeof thread>[],
	after: ReturnType<typeof thread>[],
) =>
	alertsBetween(new Map(before.map((one) => [one.id, one])), after).map(
		({ id, kind }) => `${id} ${kind}`,
	);

test("a Thread is over once none of its sub-agents works anymore", () => {
	const working = [thread("a", "working"), thread("b", "working", "a")];
	expect(
		between(working, [thread("a", "done"), thread("b", "working", "a")]),
	).toEqual([]);
	const waiting = [
		thread("a", "waiting", null, "delegates"),
		thread("b", "working", "a"),
	];
	expect(between(working, waiting)).toEqual([]);
	// The sub-agent tells the agent it works for.
	expect(
		between(waiting, [thread("a", "working"), thread("b", "done", "a")]),
	).toEqual([]);
	expect(
		between(
			[thread("a", "working"), thread("b", "done", "a")],
			[thread("a", "done"), thread("b", "done", "a")],
		),
	).toEqual(["a finished"]);
});

test("questions always count, also those of sub-agents, but only once", () => {
	const before = [thread("a", "working"), thread("b", "working", "a")];
	const after = [thread("a", "needs-you"), thread("b", "needs-you", "a")];
	expect(between(before, after)).toEqual(["a asks", "b asks"]);
	expect(between(after, after)).toEqual([]);
});

test("a limit, a stop, and what was only marked as unread", () => {
	const limit = [thread("a", "waiting", null, "limit")];
	expect(between([thread("a", "working")], limit)).toEqual(["a limit"]);
	expect(between(limit, limit)).toEqual([]);
	expect(between([thread("a", "working")], [thread("a", "idle")])).toEqual([
		"a ended",
	]);
	expect(between([thread("a", "idle")], [thread("a", "done")])).toEqual([]);
	// The app only just heard of it.
	expect(between([], [thread("a", "done")])).toEqual([]);
});

test("what's drawn as Markdown reads as one line", () => {
	expect(
		toPlainLine("## Done\n\n- The **shop** is in `Shop.luau`\n- [See it](x)"),
	).toBe("Done The shop is in Shop.luau See it");
	expect(toPlainLine("one two three", 9)).toBe("one two…");
	expect(
		toRequestLine({
			id: "1",
			canAlwaysAllow: false,
			request: {
				type: "question",
				questions: [
					{ question: "Which color?", options: [] },
					{ question: "How large?", options: [] },
				],
			},
		}),
	).toBe("Which color? And 1 more question.");
});
