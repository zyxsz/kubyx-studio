// All clips of a model lie on one timeline, one after another. A lock keeps the playhead inside some of them.

export type Clip = {
	name: string;
	seconds: number;
	/** It goes on without an end, such as a walk. */
	loops: boolean;
};

export type Segment = Clip & { index: number; from: number; to: number };

/** A part of one clip that repeats, in its own seconds. */
export type Range = { clip: string; from: number; to: number };

/** Something shorter is over before anyone saw it. */
const LEAST_SHOWN = 2;

export const segmentsOf = (clips: Clip[]): Segment[] => {
	let at = 0;
	return clips.map((clip, index) => {
		const from = at;
		at += clip.seconds;
		return { ...clip, index, from, to: at };
	});
};

export const lengthOf = (clips: Clip[]) =>
	clips.reduce((sum, { seconds }) => sum + seconds, 0);

/** The clip at a place on the whole timeline, and where in it that is. */
export function placeAt(segments: Segment[], at: number) {
	const segment =
		segments.find(({ to }) => at < to) ?? segments[segments.length - 1];
	if (!segment) return null;
	return {
		clip: segment.name,
		time: Math.min(segment.seconds, Math.max(0, at - segment.from)),
	};
}

export type Position = {
	clip: string;
	time: number;
	/** How long this clip was shown without a break. */
	shown: number;
};

/** Where the playhead is a moment later. */
export function advance(
	clips: Clip[],
	{ clip: name, time, shown }: Position,
	seconds: number,
	{
		lock = [],
		range,
	}: {
		/** Only these play. Empty plays all of them. */
		lock?: string[];
		range?: Range | null;
	} = {},
): Position {
	if (range) {
		const length = Math.max(0.001, range.to - range.from);
		const inside = name === range.clip ? Math.max(0, time - range.from) : 0;
		return {
			clip: range.clip,
			time: range.from + ((inside + seconds) % length),
			shown: shown + seconds,
		};
	}
	const playing = lock.length
		? clips.filter((clip) => lock.includes(clip.name))
		: clips;
	const index = playing.findIndex((clip) => clip.name === name);
	const clip = playing[index];
	if (!clip) {
		const first = playing[0];
		return { clip: first?.name ?? name, time: 0, shown: 0 };
	}
	const next = time + seconds;
	if (next < clip.seconds) {
		return { clip: name, time: next, shown: shown + seconds };
	}
	const isAlone = playing.length === 1;
	const length = Math.max(0.001, clip.seconds);
	if (isAlone || (clip.loops && shown + seconds < LEAST_SHOWN)) {
		return { clip: name, time: next % length, shown: shown + seconds };
	}
	const following = playing[(index + 1) % playing.length] as Clip;
	return {
		clip: following.name,
		time: Math.min(next - clip.seconds, following.seconds),
		shown: 0,
	};
}

/** Frames are counted the way Blender does, so everyone means the same one. */
export const frameAt = (
	time: number,
	{ fps, start }: { fps: number; start: number },
) => start + Math.round(time * fps);

export const timeAt = (
	frame: number,
	{ fps, start }: { fps: number; start: number },
) => (frame - start) / fps;
