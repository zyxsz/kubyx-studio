/** The list is read again after each of these, so many small pictures in a row are told together. */
const TELL_EVERY = 1200;

/**
 * Which small pictures are drawn next. One after another, the one that was asked for last first: that's what somebody looks
 * at right now.
 */
export class ThumbQueue<Owner extends { id: string }> {
	readonly #waiting: { owner: Owner; id: string }[] = [];
	/** What didn't work isn't tried again until the model changes. */
	readonly #tried = new Set<string>();
	#isRunning = false;
	#isClosed = false;
	#told = 0;

	constructor(
		/** Draws what `next` gives, until there's nothing left. */
		private readonly draw: (
			owner: Owner,
			next: () => string | undefined,
		) => Promise<void>,
		private readonly tell: () => void,
	) {}

	#key = (owner: Owner, id: string) => `${owner.id}/${id}`;

	want(owner: Owner, id: string) {
		const key = this.#key(owner, id);
		if (this.#isClosed || this.#tried.has(key)) return;
		const at = this.#waiting.findIndex(
			(one) => this.#key(one.owner, one.id) === key,
		);
		if (at >= 0) this.#waiting.splice(at, 1);
		this.#waiting.push({ owner, id });
		void this.#run();
	}

	forget(owner: Owner, id: string) {
		this.#tried.delete(this.#key(owner, id));
	}

	close() {
		this.#isClosed = true;
		this.#waiting.length = 0;
	}

	async #run() {
		if (this.#isRunning) return;
		this.#isRunning = true;
		try {
			for (let first = this.#waiting.at(-1); first; ) {
				const { owner } = first;
				const next = () => {
					if (Date.now() - this.#told > TELL_EVERY) {
						this.#told = Date.now();
						this.tell();
					}
					const at = this.#waiting.findLastIndex(
						(one) => one.owner.id === owner.id,
					);
					const [found] = at < 0 ? [] : this.#waiting.splice(at, 1);
					if (found) this.#tried.add(this.#key(owner, found.id));
					return found?.id;
				};
				await this.draw(owner, next);
				first = this.#waiting.at(-1);
			}
		} catch (error) {
			// Without the hidden browser, models show an icon.
			console.error("Couldn't draw small pictures of 3D models", error);
			this.#waiting.length = 0;
		} finally {
			this.#isRunning = false;
			if (!this.#isClosed) this.tell();
		}
	}
}
