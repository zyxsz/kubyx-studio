// How fast an animation really walks, read from its feet: while a foot is on the ground, it moves back exactly as fast as the
// body would move forward.

/** Where one bone is at each moment. `y` is up, and `z` is forward. */
export type Track = { y: number[]; z: number[] };

const middleOf = (values: number[]) => {
	const sorted = values.toSorted((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

/** In studs a second, or null when nothing walks. `step` is the time between two moments, `height` the size of the model. */
export function paceOf(
	tracks: Track[],
	step: number,
	height: number,
): number | null {
	const walking = tracks
		.map(({ y, z }) => ({
			y,
			z,
			low: Math.min(...y),
			high: Math.max(...y),
			reach: Math.max(...z) - Math.min(...z),
		}))
		// A bone that hardly swings carries no step.
		.filter(({ reach }) => reach > height * 0.04);
	const ground = Math.min(...walking.map(({ low }) => low));
	const speeds: number[] = [];
	for (const { y, z, low, high } of walking) {
		if (low > ground + height * 0.08) continue;
		const down = low + Math.max(height * 0.004, (high - low) * 0.12);
		for (let at = 1; at < z.length; at++) {
			const [before, now] = [y[at - 1] ?? 0, y[at] ?? 0];
			if (before > down || now > down) continue;
			speeds.push(((z[at - 1] ?? 0) - (z[at] ?? 0)) / step);
		}
	}
	if (speeds.length < 3) return null;
	const pace = middleOf(speeds);
	return pace > height * 0.05 ? pace : null;
}

/** An animation that takes the character somewhere, by its name. */
export const travels = (name: string) =>
	/walk|run|jog|sprint|trot|gallop|canter|crawl|sneak|march|stroll|swim|charge/i.test(
		name,
	);
