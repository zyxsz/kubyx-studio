/**
 * Loads something again and again, one at a time, and always ends with the newest. What changed while it loaded is loaded
 * right after, whoever asked for it.
 */
export class Latest<Value> {
	#wanted: string | undefined;
	#isOld = false;
	#loading: Promise<boolean> | undefined;

	constructor(
		private readonly load: (key: string) => Promise<Value>,
		private readonly take: (key: string, value: Value) => void,
	) {}

	/** Done once what's there is at least as new as this call. False when it couldn't be loaded. */
	ask(key: string): Promise<boolean> {
		this.#wanted = key;
		this.#isOld = true;
		this.#loading ??= this.#run().finally(() => {
			this.#loading = undefined;
		});
		return this.#loading;
	}

	async #run() {
		let isLoaded = false;
		while (this.#isOld && this.#wanted !== undefined) {
			this.#isOld = false;
			const key = this.#wanted;
			const value = await this.load(key).catch(() => null);
			// Otherwise, another Project was opened meanwhile.
			isLoaded = value !== null && key === this.#wanted;
			if (value !== null && isLoaded) this.take(key, value);
		}
		return isLoaded;
	}
}
