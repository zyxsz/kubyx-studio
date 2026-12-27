import { expect, test } from "bun:test";
import { ThumbQueue } from "./thumbs";

const project = { id: "p" };
const wait = () => new Promise((resolve) => setTimeout(resolve, 5));

test("small pictures are drawn one after another, the last one asked for first, and each only once", async () => {
	const drawn: string[] = [];
	let told = 0;
	const queue = new ThumbQueue<{ id: string }>(
		async (_, next) => {
			for (let id = next(); id; id = next()) {
				await wait();
				drawn.push(id);
			}
		},
		() => told++,
	);
	for (const id of ["a", "b", "c", "b"]) queue.want(project, id);
	await Bun.sleep(60);
	expect(drawn).toEqual(["a", "b", "c"]);
	expect(told).toBeGreaterThan(0);

	queue.want(project, "a");
	await wait();
	expect(drawn.length).toBe(3);
	// It was exported again.
	queue.forget(project, "a");
	queue.want(project, "a");
	await Bun.sleep(30);
	expect(drawn).toEqual(["a", "b", "c", "a"]);
});

test("without the hidden browser, it gives up quietly", async () => {
	let tries = 0;
	const queue = new ThumbQueue<{ id: string }>(
		async () => {
			tries++;
			throw new Error("No Edge");
		},
		() => {},
	);
	const { error } = console;
	console.error = () => {};
	queue.want(project, "a");
	queue.want(project, "b");
	await wait();
	console.error = error;
	expect(tries).toBe(1);
});
