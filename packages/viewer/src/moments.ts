import type { Point } from "./shot";

// Where an animation asks for a sound. A picture of a frame shows a pose, but not that something came to a sudden stop there.

export type Moment = {
	/** In seconds of the clip. */
	time: number;
	/** `lands`: it comes down and stops. `stops`: it stops anywhere else. `swings`: it's fastest here. */
	what: "lands" | "stops" | "swings";
	/** What moves, as it's called in the model. */
	part: string;
	/** How strong it is beside the others, from 0 to 1. */
	strength: number;
};

/** Closer together, one hears them as one. */
const APART = 0.09;
const MOST = 14;

export function momentsIn(
	paths: { name: string; points: Point[] }[],
	/** Between two points. */
	seconds: number,
	/** How large the model is, so a mouse and a giant are measured alike. */
	size: number,
): Moment[] {
	const found: Moment[] = [];
	const slow = Math.max(0.01, size) * 0.12;
	for (const { name, points } of paths) {
		const speeds: number[] = [];
		const falls: number[] = [];
		for (let index = 1; index < points.length; index++) {
			const [x, y, z] = points[index] as Point;
			const [a, b, c] = points[index - 1] as Point;
			speeds.push(Math.hypot(x - a, y - b, z - c) / seconds);
			falls.push((b - y) / seconds);
		}
		// A stop takes up to a twentieth of a second, whatever the clip was sampled with.
		const near = Math.max(1, Math.round(0.05 / seconds));
		for (let index = 1; index < speeds.length; index++) {
			const now = speeds[index] ?? 0;
			const earlier = speeds.slice(Math.max(0, index - near), index);
			const fastest = Math.max(...earlier);
			// It was fast a moment ago and is slow from here on.
			if (
				fastest > slow * 4 &&
				now < fastest * 0.3 &&
				(speeds[index - 1] ?? 0) >= fastest * 0.3
			) {
				const isFall =
					Math.max(...falls.slice(Math.max(0, index - near), index)) >
					fastest * 0.5;
				found.push({
					time: index * seconds,
					what: isFall ? "lands" : "stops",
					part: name,
					strength: fastest,
				});
			}
			const next = speeds[index + 1] ?? 0;
			const isTop =
				now > slow * 6 &&
				now >= next &&
				now > (speeds[index - 1] ?? 0) &&
				now >=
					Math.max(...speeds.slice(Math.max(0, index - near * 4), index)) &&
				now >= Math.max(...speeds.slice(index + 1, index + near * 4), 0);
			if (isTop) {
				found.push({
					time: (index + 0.5) * seconds,
					what: "swings",
					part: name,
					// One hears a hit more than the way to it.
					strength: now * 0.5,
				});
			}
		}
	}
	const strongest = Math.max(0, ...found.map(({ strength }) => strength));
	const kept: Moment[] = [];
	for (const moment of found.sort((a, b) => b.strength - a.strength)) {
		if (kept.length === MOST || moment.strength < strongest * 0.12) break;
		if (
			kept.some(
				({ time, what }) =>
					Math.abs(time - moment.time) < APART &&
					(what === "swings") === (moment.what === "swings"),
			)
		) {
			continue;
		}
		kept.push(moment);
	}
	return kept
		.map((moment) => ({
			...moment,
			time: Math.round(moment.time * 1000) / 1000,
			strength: Math.round((moment.strength / strongest) * 100) / 100,
		}))
		.sort((a, b) => a.time - b.time);
}
