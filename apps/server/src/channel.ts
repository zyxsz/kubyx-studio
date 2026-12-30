/** Hands values from one side of the app to any number of listeners. */
export class Channel<Value> {
	readonly #listeners = new Set<(value: Value) => void>();

	/**
	 * A window that's hidden can stop reading for hours. `join` puts a new value among the ones that still wait, so they
	 * don't pile up.
	 */
	constructor(
		private readonly join: (waiting: Value[], value: Value) => void = (
			waiting,
			value,
		) => void waiting.push(value),
	) {}

	/** Somebody reads what's sent. */
	get isHeard() {
		return this.#listeners.size > 0;
	}

	send(value: Value) {
		for (const listener of this.#listeners) listener(value);
	}

	/** Values that arrive while the reader is busy are kept, in order. */
	async *listen(signal: AbortSignal): AsyncGenerator<Value> {
		const waiting: Value[] = [];
		let wake = () => {};
		const listener = (value: Value) => {
			this.join(waiting, value);
			wake();
		};
		const stop = () => wake();
		this.#listeners.add(listener);
		signal.addEventListener("abort", stop);
		try {
			while (!signal.aborted) {
				const value = waiting.shift();
				if (value !== undefined) yield value;
				else {
					await new Promise<void>((resolve) => {
						wake = resolve;
					});
				}
			}
		} finally {
			this.#listeners.delete(listener);
			signal.removeEventListener("abort", stop);
		}
	}
}

/** For whole states: one that comes later makes the ones before it worthless. */
export const onlyLatest = <Value>(waiting: Value[], value: Value) => {
	waiting.length = 0;
	waiting.push(value);
};

/** Runs something at most once per interval, always ending with the latest state. */
export function throttle(run: () => void, everyMs: number) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let last = 0;
	const fire = () => {
		timer = undefined;
		last = Date.now();
		run();
	};
	return {
		request() {
			timer ??= setTimeout(fire, Math.max(0, last + everyMs - Date.now()));
		},
		cancel() {
			clearTimeout(timer);
			timer = undefined;
		},
	};
}
