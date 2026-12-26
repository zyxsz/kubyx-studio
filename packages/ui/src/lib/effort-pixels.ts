import {
	gaussian,
	isLit,
	PIXEL_ICON_SIZE,
	type PixelShape,
} from "@kubyx-studio/ui/lib/pixels";

// How hard an agent thinks, as things in the comet's sky. They get bigger with the effort: a spark, a moon, a planet,
// a galaxy, a supernova, and a black hole. Every loop ends where it began, so an icon can stop without a jump.

const MIDDLE = (PIXEL_ICON_SIZE - 1) / 2;
const TURN = Math.PI * 2;

export type EffortName = "low" | "medium" | "high" | "xhigh" | "max" | "ultra";

/** It twinkles. */
const spark: PixelShape["draw"] = (progress) => {
	const reach = 5.2 + 0.9 * Math.sin(progress * TURN);
	return (x, y) => {
		const dx = Math.abs(x - MIDDLE);
		const dy = Math.abs(y - MIDDLE);
		return (dx < 1 && dy < reach) || (dy < 1 && dx < reach) || dx + dy < 3.6;
	};
};

/** Its shadow moves a little. */
const moon: PixelShape["draw"] = (progress) => {
	const shadow = 10.6 + 0.8 * Math.sin(progress * TURN);
	return (x, y) =>
		Math.hypot(x - 7, y - MIDDLE) < 6.9 &&
		Math.hypot(x - shadow, y - 5.8) >= 5.7;
};

/** Light passes over it. The tilted ring is in front of it below, and behind it above. */
const planet: PixelShape["draw"] = (progress) => (x, y) => {
	const dx = x - MIDDLE;
	const dy = y - MIDDLE;
	const along = dx * 0.9 - dy * 0.44;
	const across = dx * 0.44 + dy * 0.9;
	const ring = Math.hypot(along / 8.6, across / 2.5);
	const isRing = ring > 0.78 && ring < 1.13;
	if (Math.hypot(dx, dy) >= 4.9) return isRing;
	if (across > 0) {
		if (isRing) return true;
		if (ring > 0.62 && ring < 0.8) return false;
	}
	const glint = 0.3 * gaussian(dx + 9 - progress * 18, 2.4);
	return isLit(1.15 - 0.16 * (dx + dy) - glint, x, y);
};

/** Its two arms spin. */
const galaxy: PixelShape["draw"] = (progress) => (x, y) => {
	const dx = x - MIDDLE;
	const dy = (y - MIDDLE) * 1.12;
	const distance = Math.hypot(dx, dy);
	if (distance < 1.9) return true;
	const angle =
		Math.atan2(dy, dx) - (progress * TURN) / 2 + Math.log(distance) * 2.5;
	const arm = Math.cos(angle * 2);
	return isLit((arm + 0.15) * 1.5 * (1.18 - distance / 9.6), x, y);
};

/** A star that explodes: long rays, short ones between them, and sparks. While it moves, a shockwave runs out of it. */
const supernova: PixelShape["draw"] = (progress) => {
	const radius = 1.5 + progress * 9;
	return (x, y) => {
		const dx = Math.abs(x - MIDDLE);
		const dy = Math.abs(y - MIDDLE);
		const across = Math.min(dx, dy);
		const along = Math.max(dx, dy);
		const isRay = across < 1 || (across < 2 && along < 4) || dx === dy;
		if (isRay) return dx === dy ? dx < 6 : true;
		// The sparks sit between the rays.
		if (along === 6.5 && across === 3.5) return true;
		const distance = Math.hypot(dx, dy);
		return isLit(0.62 * gaussian(distance - radius, 0.9), x, y);
	};
};

/** Light streams along the disc that crosses in front of it. */
const blackHole: PixelShape["draw"] = (progress) => (x, y) => {
	const dx = x - MIDDLE;
	const dy = y - MIDDLE;
	const distance = Math.hypot(dx, dy);
	const flow = 0.4 * gaussian(((x + progress * 16) % 16) - 8, 2.5);
	if (Math.abs(dy) < 1 && Math.abs(dx) < 8.2) return true;
	if (Math.abs(dy) < 2 && Math.abs(dx) > 5) return isLit(0.55 + flow, x, y);
	if (distance < 4.1) return false;
	if (distance < 6.1) return true;
	return isLit((8.4 - distance) * 0.24 + flow * 0.5, x, y);
};

export const EFFORT_PIXELS: Record<EffortName, PixelShape> = {
	low: { draw: spark, duration: 1800, rest: 0 },
	medium: { draw: moon, duration: 3000, rest: 0 },
	high: { draw: planet, duration: 2400, rest: 0 },
	xhigh: { draw: galaxy, duration: 2600, rest: 0 },
	max: { draw: supernova, duration: 1600, rest: 0 },
	ultra: { draw: blackHole, duration: 1400, rest: 0 },
};
