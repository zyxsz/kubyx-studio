import { expect, test } from "bun:test";
import { describe, follow, isOver } from "./trail";

const say = (
	...steps: [string, "todo" | "planning" | "working" | "waiting" | "done"][]
) => ({
	title: "Make a shop",
	steps: steps.map(([title, state]) => ({ title, state })),
});

test("a step keeps when it began and ended", () => {
	const first = follow(
		null,
		say(["Look at the old one", "working"], ["Draw it", "todo"]),
		10,
	);
	expect(first.steps.map(({ startedAt }) => startedAt)).toEqual([10, null]);
	const next = follow(
		first,
		say(["Look at the old one", "done"], ["Draw it", "planning"]),
		25,
	);
	expect(next.steps[0]).toMatchObject({ startedAt: 10, endedAt: 25 });
	const last = follow(
		next,
		say(["Look at the old one", "done"], ["Draw it", "waiting"]),
		40,
	);
	expect(last.steps[0]?.endedAt).toBe(25);
	expect(last.steps[1]?.startedAt).toBe(25);
	expect(isOver(last)).toBe(false);
});

test("one that's new, moved or renamed doesn't mix up the others", () => {
	const first = follow(null, say(["A", "done"], ["B", "working"]), 10);
	const more = follow(
		first,
		say(["A", "done"], ["New", "todo"], ["B", "working"]),
		20,
	);
	expect(more.steps.map(({ startedAt }) => startedAt)).toEqual([
		null,
		null,
		10,
	]);
	const renamed = follow(
		first,
		say(["A", "done"], ["B, but better", "working"]),
		20,
	);
	expect(renamed.steps[1]?.startedAt).toBe(10);
});

test("the agent hears what the user sees", () => {
	expect(
		describe(follow(null, say(["A", "done"], ["B", "waiting"]), 1)),
	).toContain("step 2 of 2 as waiting: “B”");
	expect(describe(follow(null, say(["A", "todo"]), 1))).toContain(
		"No step has begun",
	);
	expect(describe(follow(null, say(["A", "done"]), 1))).toContain(
		"everything is done",
	);
});
