import { expect, test } from "bun:test";
import { goalIn, type Line } from "./claude-history";

const line = (attachment: Partial<Line["attachment"]>, second = 0): Line => ({
	type: "attachment",
	timestamp: `2026-12-26T05:00:0${second}.000Z`,
	attachment: { type: "goal_status", condition: "All done", ...attachment },
});
const set = line({ met: false, sentinel: true });

test("a goal is counted from what Claude Code writes down", () => {
	expect(goalIn([])).toBeNull();
	expect(goalIn([set])?.goal).toEqual({
		text: "All done",
		setAt: Date.parse("2026-12-26T05:00:00.000Z"),
		checks: 0,
		reason: null,
	});
	const checked = goalIn([
		set,
		line({ met: false, reason: "Two are open" }, 1),
		line({ met: false, reason: "One is open" }, 2),
	]);
	expect(checked?.goal).toMatchObject({
		checks: 2,
		reason: "One is open",
		setAt: Date.parse("2026-12-26T05:00:00.000Z"),
	});
});

test("one that's reached or taken back is gone, and only the first says why", () => {
	expect(goalIn([set, line({ met: true, reason: "It is" }, 1)])).toEqual({
		goal: null,
		reached: { text: "All done", reason: "It is" },
	});
	expect(goalIn([set, line({ met: true, sentinel: true }, 1)])).toEqual({
		goal: null,
	});
	const again = goalIn([
		set,
		line({ met: true, reason: "It is" }, 1),
		line({ met: false, sentinel: true, condition: "More" }, 2),
	]);
	expect(again).toMatchObject({ goal: { text: "More", checks: 0 } });
	expect(again?.reached).toBeUndefined();
});
