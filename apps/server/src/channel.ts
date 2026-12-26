/** Hands values from one side of the app to any number of listeners. */
export class Channel<Value> {
	readonly #listeners = new Set<(value: Value) => void>();

	send(value: Value) {
		for (const listener of this.#listeners) listener(value);
	}

	/** Values that arrive while the reader is busy are kept, in order. */
	async *listen(signal: AbortSignal): AsyncGenerator<Value> {
		const waiting: Value[] = [];
		let wake = () => {};
		const listener = (value: Value) => {
			waiting.push(value);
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
