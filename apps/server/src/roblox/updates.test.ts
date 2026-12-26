import { expect, test } from "bun:test";
import { plainOutput, runCommand } from "./updates";

test("what a command says arrives as it comes, and how it ended", async () => {
	const all = [];
	const script = "console.log('one'); console.error('two'); process.exit(3)";
	for await (const event of runCommand(
		[process.execPath, "-e", script],
		".",
		new AbortController().signal,
	)) {
		all.push(event);
	}
	const text = all.map((one) => (one.type === "text" ? one.text : "")).join("");
	expect(text).toContain("one\n");
	expect(text).toContain("two\n");
	expect(all.at(-1)).toMatchObject({ type: "end", isDone: false });
});

test("a program that isn't there says so", async () => {
	const all = [];
	for await (const event of runCommand(
		["no-such-program-here"],
		".",
		new AbortController().signal,
	)) {
		all.push(event);
	}
	expect(JSON.stringify(all)).toContain("isn’t on this PC");
	expect(all.at(-1)).toMatchObject({ isDone: false });
});

test("colors and lines that are drawn again are left out", () => {
	expect(plainOutput("\u001b[32mok\u001b[0m\r\n10%\r50%\rdone\n")).toBe(
		"ok\ndone\n",
	);
});
