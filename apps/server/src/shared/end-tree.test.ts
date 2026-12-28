import { expect, test } from "bun:test";
import { endTree } from "./end-tree";

const isAlive = (pid: number) => {
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
};

test("what a program started ends with it", async () => {
	const child = "setInterval(() => {}, 1000)";
	const parent = Bun.spawn(
		[
			process.execPath,
			"-e",
			`const one = Bun.spawn([process.execPath, "-e", ${JSON.stringify(child)}]); console.log(one.pid); setInterval(() => {}, 1000);`,
		],
		{ stdout: "pipe", windowsHide: true },
	);
	const { value } = await parent.stdout.getReader().read();
	const pid = Number(new TextDecoder().decode(value));
	expect(isAlive(pid)).toBe(true);
	endTree(parent.pid);
	await parent.exited;
	for (let tries = 0; tries < 100 && isAlive(pid); tries++) await Bun.sleep(20);
	expect(isAlive(pid)).toBe(false);
}, 20_000);
