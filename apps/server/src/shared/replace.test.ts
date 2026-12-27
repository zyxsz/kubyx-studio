import { expect, test } from "bun:test";
import { replaceFile } from "./replace";

const failing = (code: string, times: number) => {
	const tries = { count: 0 };
	return {
		tries,
		move: async () => {
			tries.count++;
			if (tries.count <= times) throw Object.assign(new Error(code), { code });
		},
	};
};

test("a file that Windows still holds is replaced a moment later", async () => {
	const held = failing("EPERM", 2);
	await replaceFile("a", "b", held.move);
	expect(held.tries.count).toBe(3);
});

test("other problems are told at once", async () => {
	const gone = failing("ENOENT", 9);
	await expect(replaceFile("a", "b", gone.move)).rejects.toThrow("ENOENT");
	expect(gone.tries.count).toBe(1);
});
