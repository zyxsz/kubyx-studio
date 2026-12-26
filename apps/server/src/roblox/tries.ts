// An agent that keeps trying the same thing in the game costs the user more time than anything else. After two playtests that
// didn't work, it has to say what's different before the next one, and after four it stops.

const THINK_AFTER = 2;
const STOP_AFTER = 4;
/** By then, it's about something else. */
const FORGET = 45 * 60_000;

export class Tries {
	readonly #failed = new Map<string, { count: number; at: number }>();

	count(threadId: string) {
		const known = this.#failed.get(threadId);
		return known && Date.now() - known.at < FORGET ? known.count : 0;
	}

	/** The user wrote, or something worked. */
	forget(threadId: string) {
		this.#failed.delete(threadId);
	}

	/** Answers with what the agent should do now. */
	fail(threadId: string): string {
		const count = this.count(threadId) + 1;
		this.#failed.set(threadId, { count, at: Date.now() });
		if (count < THINK_AFTER) return "";
		return count < STOP_AFTER
			? `This was the ${count === 2 ? "second" : "third"} playtest in a row that didn't work. Don't start the next one yet. Find the reason first, in the code or with studio_look, and see whether you need the game for this at all. The next call needs \`changed\`: what was wrong, and what's different now.`
			: "This was the fourth playtest in a row that didn't work, so there are no more for now. Tell the user in two sentences what you wanted to find out and what's in the way, and what you'd do instead. If they're away, go on with something else.";
	}

	/** Throws when another playtest would only cost time. */
	check(threadId: string, changed: string | undefined) {
		const count = this.count(threadId);
		if (count >= STOP_AFTER) {
			throw new Error(
				"Four playtests in a row didn't work, so there are no more until the user writes. Tell them what's in the way, or find it out without the game: from the code, with studio_look, or by calculating it.",
			);
		}
		if (count >= THINK_AFTER && !changed?.trim()) {
			throw new Error(
				`The last ${count} playtests didn't work. Say in \`changed\` what was wrong and what's different now. If you don't know, find out first, without the game.`,
			);
		}
	}
}
