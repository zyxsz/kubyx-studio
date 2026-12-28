import { expect, test } from "bun:test";
import { Latest } from "./latest";

/** Answers only when the test says so. */
function slow() {
	const answers: ((value: string) => void)[] = [];
	const taken: string[] = [];
	const latest = new Latest<string>(
		() => new Promise((resolve) => answers.push(resolve)),
		(key, value) => void taken.push(`${key}: ${value}`),
	);
	const answer = async (value: string) => {
		answers.shift()?.(value);
		await Bun.sleep(1);
	};
	return { latest, taken, answer, answers };
}

test("what changed while it loaded isn't lost", async () => {
	const { latest, taken, answer, answers } = slow();
	void latest.ask("game");
	void latest.ask("game");
	const done = latest.ask("game");
	await answer("no sounds");
	await answer("three sounds");
	await done;
	expect(taken).toEqual(["game: no sounds", "game: three sounds"]);
	// Three changes at once are only loaded once more.
	expect(answers).toHaveLength(0);
});

test("another Project doesn't get the answer of the one before", async () => {
	const { latest, taken, answer } = slow();
	void latest.ask("old");
	const done = latest.ask("new");
	await answer("from old");
	await answer("from new");
	await done;
	expect(taken).toEqual(["new: from new"]);
});

test("goes on after one that failed", async () => {
	let count = 0;
	const taken: number[] = [];
	const latest = new Latest<number>(
		async () => {
			count++;
			if (count === 1) throw new Error("no answer");
			return count;
		},
		(_, value) => void taken.push(value),
	);
	expect(await latest.ask("game")).toBe(false);
	expect(await latest.ask("game")).toBe(true);
	expect(taken).toEqual([2]);
});
