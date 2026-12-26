import type { MemoryLink, MemoryPage } from "@kubyx-studio/api/contract";

// Where each memory stands on the map. Linked ones pull each other close, and all of them keep some distance, so what
// belongs together ends up together. The same memories always give the same map.

export type Spot = {
	page: MemoryPage;
	x: number;
	y: number;
	/** How many it's linked to. */
	links: number;
};

const ROUNDS = 320;
/** Names are wider than high, so neighbors keep more distance sideways. */
const WIDE = 1.45;
const NEAR = 118;

export function placeAll(pages: MemoryPage[], links: MemoryLink[]): Spot[] {
	const at = new Map(pages.map(({ path }, index) => [path, index]));
	const pairs = links.flatMap(({ a, b, strength }) => {
		const [from, to] = [at.get(a), at.get(b)];
		return from === undefined || to === undefined
			? []
			: [{ from, to, strength }];
	});
	const count = pages.map(() => 0);
	for (const { from, to } of pairs) {
		count[from] = (count[from] ?? 0) + 1;
		count[to] = (count[to] ?? 0) + 1;
	}
	// A sunflower to begin with: evenly spread, and never by chance.
	const spots = pages.map((_, index) => {
		const angle = index * 2.399963;
		const away = NEAR * 0.75 * Math.sqrt(index + 0.5);
		return { x: Math.cos(angle) * away, y: Math.sin(angle) * away };
	});
	for (let round = 0; round < ROUNDS; round++) {
		// It moves less and less, until it stands still.
		const heat = 26 * (1 - round / ROUNDS) ** 1.4 + 0.4;
		const push = spots.map(() => ({ x: 0, y: 0 }));
		for (let a = 0; a < spots.length; a++) {
			for (let b = a + 1; b < spots.length; b++) {
				const [one, other] = [spots[a], spots[b]];
				const [first, second] = [push[a], push[b]];
				if (!one || !other || !first || !second) continue;
				const x = (one.x - other.x) / WIDE;
				const y = one.y - other.y;
				const distance = Math.max(6, Math.hypot(x, y));
				const force = (NEAR * NEAR) / distance ** 2;
				first.x += (x / distance) * force * 9;
				first.y += (y / distance) * force * 9;
				second.x -= (x / distance) * force * 9;
				second.y -= (y / distance) * force * 9;
			}
		}
		for (const { from, to, strength } of pairs) {
			const [one, other] = [spots[from], spots[to]];
			const [first, second] = [push[from], push[to]];
			if (!one || !other || !first || !second) continue;
			const x = other.x - one.x;
			const y = other.y - one.y;
			const distance = Math.max(1, Math.hypot(x / WIDE, y));
			// One with many links would otherwise pull everything onto itself.
			const share = 1 / Math.sqrt(Math.min(count[from] ?? 1, count[to] ?? 1));
			const force = (distance - NEAR) * (0.045 + strength * 0.16) * share;
			first.x += (x / distance) * force;
			first.y += (y / distance) * force;
			second.x -= (x / distance) * force;
			second.y -= (y / distance) * force;
		}
		for (const [index, spot] of spots.entries()) {
			const own = push[index];
			if (!own) continue;
			own.x -= spot.x * 0.012;
			own.y -= spot.y * 0.02;
			const much = Math.hypot(own.x, own.y);
			const limit = much > heat ? heat / much : 1;
			spot.x += own.x * limit;
			spot.y += own.y * limit;
		}
	}
	return pages.map((page, index) => ({
		page,
		x: Math.round(spots[index]?.x ?? 0),
		y: Math.round(spots[index]?.y ?? 0),
		links: count[index] ?? 0,
	}));
}

export type View = { x: number; y: number; zoom: number };

/** Everything in view, with some room around it. */
export function fitAll(
	spots: Spot[],
	width: number,
	height: number,
	room = 90,
): View {
	if (spots.length === 0) return { x: width / 2, y: height / 2, zoom: 1 };
	const xs = spots.map(({ x }) => x);
	const ys = spots.map(({ y }) => y);
	const [left, right] = [Math.min(...xs), Math.max(...xs)];
	const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
	const zoom = Math.min(
		1.25,
		Math.max(
			0.3,
			Math.min(
				(width - room * 2) / Math.max(1, right - left),
				(height - room * 2) / Math.max(1, bottom - top),
			),
		),
	);
	return {
		x: width / 2 - ((left + right) / 2) * zoom,
		y: height / 2 - ((top + bottom) / 2) * zoom,
		zoom,
	};
}

export const LABEL = { width: 148, height: 32, below: 9 };

/** Which names fit without lying on each other or on a dot. The ones with the most links come first. */
export function namesThatFit(
	spots: Spot[],
	zoom: number,
	/** Always has its name. */
	first?: string | null,
): Set<string> {
	const weight = ({ page, links }: Spot) =>
		page.path === first ? Number.POSITIVE_INFINITY : links;
	const taken: { left: number; right: number; top: number; bottom: number }[] =
		spots.map(({ x, y }) => ({
			left: x * zoom - 7,
			right: x * zoom + 7,
			top: y * zoom - 7,
			bottom: y * zoom + 7,
		}));
	const shown = new Set<string>();
	for (const { page, x, y } of spots.toSorted((a, b) =>
		weight(a) === weight(b) ? 0 : weight(b) - weight(a),
	)) {
		const isLong = page.title.length > 24;
		const width = isLong ? LABEL.width : page.title.length * 6.4;
		const box = {
			left: x * zoom - width / 2 - 4,
			right: x * zoom + width / 2 + 4,
			top: y * zoom + LABEL.below,
			bottom:
				y * zoom + LABEL.below + (isLong ? LABEL.height : LABEL.height / 2) + 3,
		};
		const isFree = taken.every(
			(other) =>
				other.left > box.right ||
				other.right < box.left ||
				other.top > box.bottom ||
				other.bottom < box.top,
		);
		if (!isFree && page.path !== first) continue;
		taken.push(box);
		shown.add(page.path);
	}
	return shown;
}
