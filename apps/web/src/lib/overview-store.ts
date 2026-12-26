import type { Overview, Thread } from "@kubyx-studio/api/contract";

/** What changes all the time while an agent works. */
const lively = [
	"tokens",
	"tokenLimit",
	"cacheUntil",
	"activity",
	"trail",
] as const;

/** A Thread without what changes all the time. */
export type QuietThread = Omit<Thread, (typeof lively)[number]>;

export type Known = Overview & {
	/** The same Threads, which are only new ones when something about them is worth drawing again. */
	quietThreads: QuietThread[];
};

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const idOf = (value: unknown) =>
	isObject(value) && typeof value.id === "string" ? value.id : undefined;

/** The next value, with every part of the one before that didn't change. So whoever shows that part has nothing to do. */
export function keepParts<Value>(before: unknown, next: Value): Value;
export function keepParts(before: unknown, next: unknown): unknown {
	if (Object.is(before, next)) return before;
	if (Array.isArray(before) && Array.isArray(next)) {
		// They change places, such as when a Thread gets a message.
		const known = new Map(
			before.map((part, index) => [idOf(part) ?? index, part]),
		);
		const parts = next.map((part, index) =>
			keepParts(known.get(idOf(part) ?? index), part),
		);
		return parts.length === before.length &&
			parts.every((part, index) => part === before[index])
			? before
			: parts;
	}
	if (
		!isObject(before) ||
		!isObject(next) ||
		Array.isArray(before) ||
		Array.isArray(next)
	) {
		return next;
	}
	const keys = Object.keys(next);
	const parts = Object.fromEntries(
		keys.map((key) => [key, keepParts(before[key], next[key])]),
	);
	return keys.length === Object.keys(before).length &&
		keys.every((key) => key in before && parts[key] === before[key])
		? before
		: parts;
}

function toQuiet(thread: Thread): QuietThread {
	const quiet: Partial<Thread> & QuietThread = { ...thread };
	for (const key of lively) delete quiet[key];
	return quiet;
}

/** Everything outside a single conversation, live. */
export class OverviewStore {
	#state: Known | null = null;
	readonly #listeners = new Set<() => void>();

	readonly get = () => this.#state;

	readonly subscribe = (listener: () => void) => {
		this.#listeners.add(listener);
		return () => void this.#listeners.delete(listener);
	};

	readonly set = (overview: Overview) => {
		const next = keepParts(this.#state, {
			...overview,
			quietThreads: overview.threads.map(toQuiet),
		});
		if (next === this.#state) return;
		this.#state = next;
		for (const listener of this.#listeners) listener();
	};
}
