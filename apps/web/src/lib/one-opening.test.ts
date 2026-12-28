import { expect, test } from "bun:test";
import { OneOpening, within } from "./one-opening";

test("the panel and an agent open one page together, and another address waits", async () => {
	const opening = new OneOpening();
	const made: string[] = [];
	const finish: (() => void)[] = [];
	const open = (url: string) =>
		opening.open(url, () => {
			made.push(url);
			return new Promise((done) => finish.push(done));
		});
	const first = [open("a"), open("a")];
	const second = open("b");
	expect(made).toEqual(["a"]);
	finish.shift()?.();
	await Promise.all(first);
	await Bun.sleep(1);
	expect(made).toEqual(["a", "b"]);
	finish.shift()?.();
	await second;
	const again = open("b");
	expect(made).toEqual(["a", "b", "b"]);
	finish.shift()?.();
	await again;
});

test("one that never answers doesn't hold up the next", async () => {
	const opening = new OneOpening();
	const stuck = () =>
		within(5, new Promise<void>(() => {}), () => new Error("late"));
	await expect(opening.open("a", stuck)).rejects.toThrow("late");
	await opening.open("a", async () => {});
});
