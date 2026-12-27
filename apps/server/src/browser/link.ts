import { randomUUID } from "node:crypto";
import type { BrowserCall, Shown } from "@kubyx-studio/api/contract";
import { Channel } from "../channel";

type Wish =
	| { do: "open"; url: string }
	| { do: "show"; kind: "design" | "model"; shown: Shown }
	| { do: "send"; method: string; params: Record<string, unknown> };

/** The browser is part of the app's window, so what an agent wants from it goes there, and the answer comes back. */
export class BrowserLink {
	readonly #calls = new Channel<BrowserCall>();
	readonly #waiting = new Map<
		string,
		{ done: (value: unknown) => void; failed: (error: Error) => void }
	>();
	#windows = 0;

	async *watch(signal: AbortSignal) {
		this.#windows++;
		try {
			yield* this.#calls.listen(signal);
		} finally {
			this.#windows--;
		}
	}

	answer({
		id,
		result,
		error,
	}: {
		id: string;
		result?: string;
		error?: string;
	}) {
		const call = this.#waiting.get(id);
		if (!call) return;
		this.#waiting.delete(id);
		if (error !== undefined) call.failed(new Error(error));
		else call.done(result ? JSON.parse(result) : undefined);
	}

	async call<Result = unknown>(
		threadId: string,
		wish: Wish,
		patience = 20_000,
	) {
		if (this.#windows === 0) {
			throw new Error(
				"That's part of Kubyx Studio's window, which isn't open right now.",
			);
		}
		const id = randomUUID();
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			return await new Promise<Result>((done, failed) => {
				this.#waiting.set(id, {
					done: done as (value: unknown) => void,
					failed,
				});
				timer = setTimeout(
					() =>
						failed(new Error("Kubyx Studio's window didn't answer in time.")),
					patience,
				);
				this.#calls.send({ id, threadId, ...wish });
			});
		} finally {
			clearTimeout(timer);
			this.#waiting.delete(id);
		}
	}
}
