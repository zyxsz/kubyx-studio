/** Opens one address at a time. Whoever asks for the same one meanwhile waits for it, and another one comes after it. */
export class OneOpening {
	#now: { url: string; done: Promise<void> } | undefined;

	async open(url: string, make: () => Promise<void>): Promise<void> {
		while (this.#now) {
			const { url: other, done } = this.#now;
			if (other === url) return done;
			await done.catch(() => {});
		}
		const now = {
			url,
			done: make().finally(() => {
				if (this.#now === now) this.#now = undefined;
			}),
		};
		this.#now = now;
		return now.done;
	}
}

/** Gives up after a while, for something that may never answer. */
export async function within<Result>(
	ms: number,
	work: Promise<Result>,
	late: () => Error,
): Promise<Result> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			work,
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(late()), ms);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}
