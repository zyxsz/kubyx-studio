import type { IssueSummary, Plan } from "@kubyx-studio/api/contract";

// Where everything sits on the canvas, as long as the user didn't move it. Blocked issues stand to the right of what
// blocks them, so a plan reads from left to right.

export type Point = { x: number; y: number };
export type Area = Point & { width: number; height: number };

export const CARD = { width: 252, height: 120 };
/** The orchestrator of a plan stands between its title and its issues. */
export const AGENT = { width: 280, height: 56 };
/** A plan's title takes this much. */
const TITLE = 52;
/** Between the orchestrator and the issues, where its lines go. */
const LINES = 32;
/** Issues stand a step to the right of their orchestrator, like files in a folder. */
export const INDENT = 28;
/** The line from a plan to its orchestrator and on to its issues, below the plan's icon. */
export const TRUNK = 9;
const GAP = { x: 60, y: 18 };
/** More than this many below each other are hard to follow. */
const COLUMN = 4;
const BETWEEN = { x: 110, y: 90 };
/** Wider than high, like the window. */
const SHAPE = 1.7;

/** How many steps come before each issue, inside its own plan. */
export function depthsOf(issues: IssueSummary[]): Map<string, number> {
	const byId = new Map(issues.map((issue) => [issue.id, issue]));
	const depths = new Map<string, number>();
	const visit = (id: string, path: string[]): number => {
		const known = depths.get(id);
		if (known !== undefined) return known;
		const before = (byId.get(id)?.blockedBy ?? []).filter(
			// Issues that wait for each other would never end.
			(other) => byId.has(other) && !path.includes(other),
		);
		const depth = Math.max(
			0,
			...before.map((other) => visit(other, [...path, id]) + 1),
		);
		depths.set(id, depth);
		return depth;
	};
	for (const { id } of issues) visit(id, [id]);
	return depths;
}

/** Whether `to` already comes before `from`, so an arrow between them would close a circle. */
export function comesBefore(
	issues: IssueSummary[],
	from: string,
	to: string,
	seen = new Set<string>(),
): boolean {
	if (from === to) return true;
	if (seen.has(from)) return false;
	seen.add(from);
	const issue = issues.find(({ id }) => id === from);
	return (issue?.blockedBy ?? []).some((id) =>
		comesBefore(issues, id, to, seen),
	);
}

/** Issues of one plan, from the top left corner of the first one. */
export function placeIssues(issues: IssueSummary[]) {
	const depths = depthsOf(issues);
	const columns: IssueSummary[][] = [];
	const deepest = Math.max(0, ...depths.values());
	for (let depth = 0; depth <= deepest; depth += 1) {
		const same = issues.filter(({ id }) => depths.get(id) === depth);
		for (let from = 0; from < same.length; from += COLUMN) {
			columns.push(same.slice(from, from + COLUMN));
		}
	}
	const places = new Map<string, Point>();
	columns.forEach((column, x) => {
		column.forEach(({ id, canvas }, y) => {
			places.set(
				id,
				canvas ?? {
					x: x * (CARD.width + GAP.x),
					y: y * (CARD.height + GAP.y),
				},
			);
		});
	});
	const points = [...places.values()];
	return {
		places,
		width: Math.max(CARD.width, ...points.map(({ x }) => x + CARD.width)),
		height: Math.max(0, ...points.map(({ y }) => y + CARD.height)),
	};
}

export type PlacedPlan = Area & {
	id: string | null;
	plan: Plan | null;
	issues: IssueSummary[];
	/** From the first issue's corner, which is `top` below the plan's own. */
	places: Map<string, Point>;
	top: number;
	/** Where the orchestrator stands, if there's one or could be. */
	agentY: number | null;
};

/** Plans side by side, in rows. Issues without a plan come last. */
export function placePlans(
	plans: Plan[],
	issues: IssueSummary[],
	/** Plans with an orchestrator, or a place for one. */
	runnable = new Set<string>(),
): PlacedPlan[] {
	const groups: (Plan | null)[] = [...plans];
	if (issues.some(({ planId }) => planId === null)) groups.push(null);
	const sizes = groups.map((plan) => {
		const own = issues.filter(({ planId }) => planId === (plan?.id ?? null));
		const { places, width, height } = placeIssues(own);
		const agentY = plan && runnable.has(plan.id) ? TITLE : null;
		const top = agentY === null ? TITLE : TITLE + AGENT.height + LINES;
		return {
			plan,
			issues: own,
			places,
			width: INDENT + width,
			height: top + height,
			top,
			agentY,
		};
	});
	const room = sizes.reduce(
		(sum, { width, height }) =>
			sum + (width + BETWEEN.x) * (height + BETWEEN.y),
		0,
	);
	const row = Math.max(
		Math.sqrt(room * SHAPE),
		...sizes.map(({ width }) => width),
	);
	let x = 0;
	let y = 0;
	let tallest = 0;
	return sizes.map(({ plan, ...area }) => {
		const id = plan?.id ?? null;
		if (plan?.canvas) return { id, plan, ...area, ...plan.canvas };
		if (x > 0 && x + area.width > row) {
			x = 0;
			y += tallest + BETWEEN.y;
			tallest = 0;
		}
		const at = { x, y };
		x += area.width + BETWEEN.x;
		tallest = Math.max(tallest, area.height);
		return { id, plan, ...area, ...at };
	});
}

const RADIUS = 8;

/**
 * The way from an orchestrator to one of its issues: down beside the cards, and into this one. All of them begin the
 * same way, so many look like one line with branches.
 */
export function runPath(from: Point, to: Point): string {
	const trunk = to.x - INDENT + TRUNK;
	const points =
		Math.abs(trunk - from.x) < 1
			? [from, { x: from.x, y: to.y }, to]
			: [
					from,
					{ x: from.x, y: from.y + LINES / 2 },
					{ x: trunk, y: from.y + LINES / 2 },
					{ x: trunk, y: to.y },
					to,
				];
	return roundPath(points);
}

/** Straight lines with round corners. */
function roundPath(points: Point[]): string {
	const toward = (a: Point, b: Point, by: number) => {
		const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
		return `${a.x + ((b.x - a.x) * by) / length} ${a.y + ((b.y - a.y) * by) / length}`;
	};
	return points
		.map((point, index) => {
			const before = points[index - 1];
			const after = points[index + 1];
			if (!before) return `M${point.x} ${point.y}`;
			if (!after) return `L${point.x} ${point.y}`;
			const round = Math.min(
				RADIUS,
				Math.hypot(point.x - before.x, point.y - before.y) / 2,
				// The last bit into a card is short, and doesn't turn again.
				Math.hypot(after.x - point.x, after.y - point.y) /
					(points[index + 2] ? 2 : 1),
			);
			return `L${toward(point, before, round)}Q${point.x} ${point.y} ${toward(point, after, round)}`;
		})
		.join("");
}

const between = (value: number, least: number, most: number) =>
	Math.min(Math.max(value, least), Math.max(least, most));

/**
 * The way from a card to its open conversation, wherever the user puts that. It stays between the cards as long as it
 * can. `lane` keeps the lines of several conversations apart. `exit` is how far down the card it begins. With
 * nothing below the card, it leaves at the bottom, and otherwise on the side where the conversation is.
 */
export function threadPath(
	from: Area,
	to: Area,
	exit: number,
	lane: number,
	leaves: "side" | "left" | "bottom" = "side",
) {
	const start = { x: from.x + from.width, y: from.y + exit };
	const isBelow = to.y >= from.y + from.height;
	const isAbove = to.y + to.height <= from.y;
	const isBeside = to.x + to.width <= from.x - 20;
	const isLeft =
		leaves === "left" || to.x + to.width / 2 < from.x + from.width / 2;
	if (isLeft) start.x = from.x;
	let points: Point[];
	if (leaves === "bottom" && to.y >= from.y + from.height + 16) {
		start.x = from.x + from.width / 2;
		start.y = from.y + from.height;
		const x = between(start.x, to.x + 24, to.x + to.width - 24);
		const aside = (start.y + to.y) / 2;
		const end = { x, y: to.y };
		points =
			x === start.x
				? [start, end]
				: [start, { x: start.x, y: aside }, { x, y: aside }, end];
	} else if ((isBelow || isAbove) && !isBeside) {
		// On the left, the lines from the orchestrator are closest to the cards.
		const x = start.x + (isLeft ? -28 - lane * 7 : 14 + lane * 7);
		const end = {
			x: between(x, to.x + 24, to.x + to.width - 24),
			y: isBelow ? to.y : to.y + to.height,
		};
		const aside = end.y + (isBelow ? -1 : 1) * (14 + lane * 6);
		points =
			x === end.x
				? [start, { x, y: start.y }, end]
				: [
						start,
						{ x, y: start.y },
						{ x, y: aside },
						{ x: end.x, y: aside },
						end,
					];
	} else {
		const isRight = to.x + to.width / 2 >= from.x + from.width / 2;
		start.x = isRight ? from.x + from.width : from.x;
		const end = {
			x: isRight ? to.x : to.x + to.width,
			y: between(start.y, to.y + 26, to.y + to.height - 26),
		};
		const x = (start.x + end.x) / 2;
		points =
			start.y === end.y
				? [start, end]
				: [start, { x, y: start.y }, { x, y: end.y }, end];
	}
	return {
		path: roundPath(points),
		start,
		end: points[points.length - 1] as Point,
	};
}

/** Where something can stand without covering the others: there, or else to the right of them. */
export function freeSpot(wanted: Area, others: Area[]): Area {
	const inTheWay = others.find(
		(other) =>
			wanted.x < other.x + other.width &&
			other.x < wanted.x + wanted.width &&
			wanted.y < other.y + other.height &&
			other.y < wanted.y + wanted.height,
	);
	return inTheWay
		? freeSpot({ ...wanted, x: inTheWay.x + inTheWay.width + 24 }, others)
		: wanted;
}
