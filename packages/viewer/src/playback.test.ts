import { expect, test } from "bun:test";
import { advance, type Clip, placeAt, segmentsOf } from "./playback";

const clips: Clip[] = [
	{ name: "Idle", seconds: 4, loops: true },
	{ name: "Walk", seconds: 0.8, loops: true },
	{ name: "Attack", seconds: 1, loops: false },
];
const at = (clip: string, time: number, shown = time) => ({
	clip,
	time,
	shown,
});

test("without a lock, one clip follows the other, and the first follows the last", () => {
	expect(advance(clips, at("Idle", 3.9), 0.2)).toMatchObject({ clip: "Walk" });
	expect(advance(clips, at("Attack", 0.9), 0.2)).toMatchObject({
		clip: "Idle",
	});
	// A short one that repeats is shown for two seconds first.
	expect(advance(clips, at("Walk", 0.7), 0.2)).toMatchObject({ clip: "Walk" });
	expect(advance(clips, at("Walk", 0.7, 2.3), 0.2)).toMatchObject({
		clip: "Attack",
	});
});

test("a lock keeps it inside, also when it was somewhere else", () => {
	const next = advance(clips, at("Attack", 0.9), 0.2, { lock: ["Attack"] });
	expect(next.clip).toBe("Attack");
	expect(next.time).toBeCloseTo(0.1);
	expect(advance(clips, at("Idle", 1), 0.1, { lock: ["Attack"] }).clip).toBe(
		"Attack",
	);
	const two = { lock: ["Idle", "Attack"] };
	expect(advance(clips, at("Idle", 3.95), 0.1, two).clip).toBe("Attack");
});

test("a range repeats only its frames", () => {
	const range = { clip: "Attack", from: 0.4, to: 0.6 };
	const next = advance(clips, at("Attack", 0.55), 0.1, { range });
	expect(next.time).toBeCloseTo(0.45);
	expect(advance(clips, at("Idle", 3), 0.05, { range }).clip).toBe("Attack");
});

test("a place on the whole timeline is a place in one clip", () => {
	const segments = segmentsOf(clips);
	expect(placeAt(segments, 4.5)).toMatchObject({ clip: "Walk" });
	expect(placeAt(segments, 99)).toEqual({ clip: "Attack", time: 1 });
	expect(placeAt([], 1)).toBeNull();
});
