import { expect, test } from "bun:test";
import { paceOf, type Track, travels } from "./pace";

const STEP = 1 / 60;
/** A foot that's on the ground for 60 % of a second, and swings forward for the rest. */
const foot = (speed: number, shift = 0): Track => {
	const track: Track = { y: [], z: [] };
	for (let at = 0; at <= 60; at++) {
		const phase = (at / 60 + shift) % 1;
		const isDown = phase < 0.6;
		const swing = (phase - 0.6) / 0.4;
		const half = speed * 0.3;
		track.y.push(isDown ? 0 : Math.sin(swing * Math.PI) * 0.5);
		track.z.push(isDown ? half - speed * phase : -half + 2 * half * swing);
	}
	return track;
};
const still = (y: number): Track => ({
	y: Array(61).fill(y),
	z: Array(61).fill(0),
});

test("two feet say how fast it walks, and a head that nods doesn't", () => {
	const head: Track = {
		y: Array(61).fill(3),
		z: Array.from({ length: 61 }, (_, at) => Math.sin(at / 9.5) * 0.6),
	};
	const pace = paceOf([foot(2), foot(2, 0.5), head, still(1)], STEP, 4);
	expect(pace).toBeCloseTo(2, 1);
});

test("nothing walks when it stands, or goes backward", () => {
	expect(paceOf([still(0), still(3)], STEP, 4)).toBeNull();
	const back = foot(2);
	expect(paceOf([{ y: back.y, z: back.z.map((z) => -z) }], STEP, 4)).toBeNull();
	expect(paceOf([], STEP, 4)).toBeNull();
});

test("names", () => {
	expect(["Pet_Walk", "RunFast", "Idle", "Attack1"].map(travels)).toEqual([
		true,
		true,
		false,
		false,
	]);
});
