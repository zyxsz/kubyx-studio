import { expect, test } from "bun:test";
import type { IssueSummary, Plan } from "@kubyx-studio/api/contract";
import {
	CARD,
	comesBefore,
	freeSpot,
	placeIssues,
	placePlans,
	runPath,
	threadPath,
} from "./canvas";

const issue = (id: string, blockedBy: string[] = [], planId = "p") =>
	({ id, blockedBy, planId, canvas: null }) as unknown as IssueSummary;

test("what's blocked stands to the right of what blocks it", () => {
	const { places } = placeIssues([
		issue("a"),
		issue("b", ["a"]),
		issue("c", ["b"]),
		issue("d"),
	]);
	const x = (id: string) => places.get(id)?.x ?? 0;
	expect(x("a")).toBe(x("d"));
	expect(x("a")).toBeLessThan(x("b"));
	expect(x("b")).toBeLessThan(x("c"));
});

test("a circle doesn't hang, and can't be drawn", () => {
	const circle = [issue("a", ["b"]), issue("b", ["a"])];
	expect(placeIssues(circle).places.size).toBe(2);
	const line = [issue("a"), issue("b", ["a"]), issue("c", ["b"])];
	expect(comesBefore(line, "c", "a")).toBe(true);
	expect(comesBefore(line, "a", "c")).toBe(false);
});

test("lines to agents share one trunk, and only turn at right angles", () => {
	const from = { x: 9, y: 100 };
	const first = runPath(from, { x: 28, y: 190 });
	const second = runPath(from, { x: 28, y: 330 });
	// Straight down, one round corner, and into the card.
	expect(first).toBe("M9 100L9 182Q9 190 17 190L28 190");
	expect(second).toBe("M9 100L9 322Q9 330 17 330L28 330");
	// Another column is reached between the orchestrator and the issues.
	expect(runPath(from, { x: 340, y: 190 })).toBe(
		"M9 100L9 108Q9 116 17 116L313 116Q321 116 321 124L321 182Q321 190 329 190L340 190",
	);
});

test("a conversation's line goes around the cards", () => {
	const card = { x: 0, y: 0, width: 252, height: 120 };
	const below = { x: 0, y: 400, width: 460, height: 600 };
	// Down beside the cards, and into the top.
	expect(threadPath(card, below, 96, 0).path).toBe(
		"M252 96L259 96Q266 96 266 103L266 400",
	);
	// The next one has its own lane, and passes above the first.
	const next = threadPath(card, { ...below, x: 484 }, 96, 1);
	expect(next.end).toEqual({ x: 508, y: 400 });
	expect(next.path).toContain("273 380");
	// Something on the left is reached from the left, also further down.
	const left = { x: -500, y: 300, width: 460, height: 600 };
	const toLeft = threadPath(card, left, 28, 0);
	expect(toLeft.start).toEqual({ x: 0, y: 28 });
	expect(toLeft.end).toEqual({ x: -40, y: 326 });
	// An orchestrator's issues are on its right, so its line never goes there.
	expect(threadPath(card, below, 28, 0, "left").start.x).toBe(0);
	// With nothing in between, it's straight down from the middle.
	expect(threadPath(card, below, 96, 0, "bottom").path).toBe(
		"M126 120L126 400",
	);
	// Beside each other, it's one straight line.
	expect(
		threadPath(card, { x: -500, y: -80, width: 460, height: 600 }, 28, 0).path,
	).toBe("M0 28L-40 28");
});

test("conversations open next to each other, not on top", () => {
	const size = { width: 460, height: 600 };
	const first = { x: 0, y: 0, ...size };
	const second = freeSpot(first, [first]);
	expect(second).toEqual({ x: 484, y: 0, ...size });
	expect(freeSpot({ x: 100, y: 0, ...size }, [first, second]).x).toBe(968);
	expect(freeSpot({ x: 0, y: 700, ...size }, [first])).toMatchObject({ x: 0 });
});

test("nothing overlaps, and what the user moved stays there", () => {
	const plans = Array.from({ length: 10 }, (_, index) => ({
		id: `p${index}`,
		canvas: index === 3 ? { x: 5000, y: 5000 } : null,
	})) as unknown as Plan[];
	const issues = plans.flatMap(({ id }) =>
		Array.from({ length: 6 }, (_, index) => issue(`${id}-${index}`, [], id)),
	);
	const placed = placePlans(plans, issues, new Set(["p1", "p2"]));
	expect(placed[3]).toMatchObject({ x: 5000, y: 5000 });
	for (const a of placed) {
		expect(a.places.size).toBe(6);
		expect(a.width).toBeGreaterThan(CARD.width * 2);
		for (const b of placed) {
			if (a === b) continue;
			const isApart =
				a.x + a.width <= b.x ||
				b.x + b.width <= a.x ||
				a.y + a.height <= b.y ||
				b.y + b.height <= a.y;
			expect(isApart).toBe(true);
		}
	}
});
