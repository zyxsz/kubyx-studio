import { soundBegins } from "@kubyx-studio/api/contract";

export type HeardCue = {
	id: string;
	/** When its hit lands, in seconds of the animation. */
	at: number;
	/** How long the recording plays until its hit. */
	lead: number;
};

/** A sound is started this much ahead, because the browser needs a moment and a picture only comes every 16 ms. */
export const AHEAD = 0.06;
/** So close to its beginning, an animation has just begun, and what came before it counts too. */
const FRESH = 0.3;

export type Starting = {
	id: string;
	/** In seconds from now. */
	delay: number;
	/** What's left out of the recording's beginning, in seconds. */
	skip: number;
};

/** Which sounds have to start now, between the last picture of an animation and this one. */
export function startsBetween(
	cues: HeardCue[],
	/** Where the last picture was, or null when the animation just began, began again, or was moved by hand. */
	before: number | null,
	now: number,
	speed: number,
): Starting[] {
	const ahead = AHEAD * speed;
	const from =
		before !== null
			? before + ahead
			: now <= FRESH * speed
				? Number.NEGATIVE_INFINITY
				: now;
	return cues.flatMap(({ id, at, lead }) => {
		const begins = soundBegins(at, lead, speed);
		if (begins < from || begins >= now + ahead) return [];
		const late = (now - begins) / speed;
		return [{ id, delay: Math.max(0, -late), skip: Math.max(0, late) }];
	});
}
