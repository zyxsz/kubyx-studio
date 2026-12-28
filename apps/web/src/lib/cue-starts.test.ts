import { expect, test } from "bun:test";
import { startsBetween } from "./cue-starts";

/** Plays an animation picture by picture, and says when each hit is heard. */
function hits(
	cues: { id: string; at: number; lead: number }[],
	{
		seconds,
		rounds = 1,
		speed = 1,
	}: { seconds: number; rounds?: number; speed?: number },
) {
	const heard: string[] = [];
	const step = speed / 60;
	let passed = 0;
	for (let round = 0; round < rounds; round++) {
		let before: number | null = null;
		for (let now = 0; now < seconds; now += step) {
			for (const { id, delay, skip } of startsBetween(
				cues,
				before,
				now,
				speed,
			)) {
				const lead = cues.find((cue) => cue.id === id)?.lead ?? 0;
				heard.push(`${id} ${(passed + delay + lead - skip).toFixed(2)}`);
			}
			before = now;
			passed += 1 / 60;
		}
	}
	return heard;
}

test("every hit is heard once, on its moment, at any speed", () => {
	const cues = [
		{ id: "swing", at: 0.4, lead: 0.1 },
		{ id: "hit", at: 0.8, lead: 0.3 },
		{ id: "end", at: 1.4, lead: 0.05 },
	];
	expect(hits(cues, { seconds: 1.5 })).toEqual([
		"swing 0.40",
		"hit 0.80",
		"end 1.40",
	]);
	// At half the speed, everything comes after twice the time, and no recording is slower for it.
	expect(hits(cues, { seconds: 1.5, speed: 0.5 })).toEqual([
		"swing 0.80",
		"hit 1.60",
		"end 2.80",
	]);
});

test("a hit at the very beginning leaves out what comes before it", () => {
	const cues = [{ id: "step", at: 0.05, lead: 0.2 }];
	expect(hits(cues, { seconds: 1, rounds: 3 })).toEqual([
		"step 0.05",
		"step 1.05",
		"step 2.05",
	]);
});

test("moving to the middle doesn't play everything before it", () => {
	const cues = [
		{ id: "early", at: 0.2, lead: 0 },
		{ id: "late", at: 2, lead: 0 },
	];
	expect(startsBetween(cues, null, 1.5, 1)).toEqual([]);
	expect(startsBetween(cues, null, 1.97, 1).map(({ id }) => id)).toEqual([
		"late",
	]);
});
