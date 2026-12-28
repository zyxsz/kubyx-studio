import { expect, test } from "bun:test";
import { momentsIn } from "./moments";
import type { Point } from "./shot";

const path = (name: string, height: (time: number) => number) => ({
	name,
	points: Array.from(
		{ length: 121 },
		(_, index): Point => [0, height(index / 60), 0],
	),
});

test("a hammer that falls and stops is heard where it lands", () => {
	const hammer = path("Hammer", (time) =>
		time < 0.5 ? 4 : time < 0.8 ? 4 - 4 * ((time - 0.5) / 0.3) ** 2 : 0,
	);
	const still = path("Base", () => 1);
	const moments = momentsIn([hammer, still], 1 / 60, 4);
	const lands = moments.filter(({ what }) => what === "lands");
	expect(lands).toHaveLength(1);
	expect(lands[0]).toMatchObject({ part: "Hammer", strength: 1 });
	expect(Math.abs((lands[0]?.time ?? 0) - 0.8)).toBeLessThan(0.025);
});

test("two steps are two sounds, and parts that land together are one", () => {
	const step = (from: number) => (time: number) =>
		time < from || time > from + 0.3
			? 0
			: 1 - Math.abs((time - from) / 0.3 - 0.5) * 2;
	const foot = path("Foot", (time) => step(0.2)(time) + step(1.2)(time));
	const toe = { ...foot, name: "Toe" };
	const lands = momentsIn([foot, toe], 1 / 60, 3).filter(
		({ what }) => what === "lands",
	);
	expect(lands.map(({ time }) => Math.round(time * 10) / 10)).toEqual([
		0.5, 1.5,
	]);
});

test("something that breathes or stands still has no moment", () => {
	const breath = path("Chest", (time) => 0.05 * Math.sin(time * 3));
	expect(momentsIn([breath, path("Base", () => 0)], 1 / 60, 4)).toEqual([]);
});
