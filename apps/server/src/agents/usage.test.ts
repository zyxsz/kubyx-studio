import { expect, test } from "bun:test";
import {
	claudeResets,
	claudeWindow,
	claudeWindows,
	codexUsage,
	freeAt,
	mergeUsage,
} from "./usage";

const at = (text: string) => Date.parse(text);
const soon = "2026-12-26T03:10:00+00:00";
const later = "2026-12-31T22:00:00+00:00";

test("Claude's limits are read, and one that's mentioned later only changes itself", () => {
	const first = mergeUsage(undefined, {
		isAll: true,
		plan: "Pro",
		windows: claudeWindows({
			five_hour: { utilization: 39, resets_at: soon },
			seven_day: { utilization: 21, resets_at: later },
			model_scoped: [
				{ display_name: "Fable", utilization: 0, resets_at: later },
			],
		}),
	});
	expect(first).toMatchObject({ used: 0.39, resetsAt: at(soon), plan: "Pro" });
	const next = mergeUsage(first ?? undefined, {
		windows: claudeWindow("five_hour", 0.5, at(soon)),
	});
	expect(next).toMatchObject({ used: 0.5, plan: "Pro" });
	expect(next?.windows.map(({ id, used }) => [id, used])).toEqual([
		["session", 0.5],
		["weekly", 0.21],
		["weekly-Fable", 0],
	]);
	expect(claudeWindow("seven_day_opus", 0.5, null)).toEqual([]);
});

test("a weekly limit that's nearly used up counts more than the short one", () => {
	const used = (session: number, weekly: number) =>
		mergeUsage(undefined, {
			windows: [
				...claudeWindow("five_hour", session, 1),
				...claudeWindow("seven_day", weekly, 2),
			],
		})?.resetsAt;
	expect(used(0.1, 0.8)).toBe(1);
	expect(used(0.1, 0.95)).toBe(2);
	expect(used(0.97, 0.95)).toBe(1);
});

test("Codex says how long a limit is, and which resets are banked", () => {
	const { windows, plan, resets } = codexUsage(
		{
			limitId: "codex",
			planType: "prolite",
			primary: { usedPercent: 100, resetsAt: 50, windowDurationMins: 10_080 },
			secondary: null,
		},
		{
			availableCount: 2,
			credits: [
				{ status: "available", expiresAt: 90 },
				{ status: "available", expiresAt: 70 },
				{ status: "used", expiresAt: 10 },
			],
		},
	);
	expect(windows).toEqual([
		{
			id: "primary",
			kind: "weekly",
			used: 1,
			resetsAt: 50_000,
			minutes: 10_080,
		},
	]);
	expect(plan).toBe("Pro 100");
	expect(resets).toEqual({
		count: 2,
		kinds: [{ clears: "all", count: 2, expiresAt: 70_000 }],
	});
	expect(freeAt(windows)).toBe(50_000);
	expect(codexUsage({ limitId: "other", primary: null }).windows).toEqual([]);
});

test("Claude's banked resets are sorted by what they refill, without those that are over", () => {
	const grant = (more: object) => ({
		id: "one",
		resets_left: 1,
		usable_now: true,
		...more,
	});
	const now = at("2026-12-25T00:00:00Z");
	expect(
		claudeResets(
			{
				eligible: true,
				grants: [
					grant({ type: "session", ends_at: later }),
					grant({ clears: ["five_hour"], ends_at: soon }),
					grant({ clears: ["five_hour", "seven_day"], resets_left: 2 }),
					grant({ gives_back_weekly: true }),
					grant({ type: "weekly", ends_at: "2026-12-01T00:00:00Z" }),
					grant({ type: "weekly", paused: true }),
					grant({ type: "weekly", resets_left: 0 }),
					"nonsense",
				],
			},
			now,
		),
	).toEqual({
		count: 5,
		kinds: [
			{ clears: "session", count: 2, expiresAt: at(soon) },
			{ clears: "all", count: 2, expiresAt: null },
			{ clears: "model", count: 1, expiresAt: null },
		],
	});
	expect(claudeResets(null, now)).toEqual({ count: 0, kinds: [] });
});
