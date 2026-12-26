import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HiddenBrowser } from "./browser";

// With the real Edge of this PC, because what went wrong was how it starts and closes.

let server: Bun.Server<undefined>;
let folder: string;
let browser: HiddenBrowser;

beforeAll(() => {
	folder = mkdtempSync(join(tmpdir(), "kubyx-browser-"));
	server = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		fetch: () =>
			new Response(
				"<!doctype html><body style='background:#246'><script>window.kubyx = { after: (ms, value) => new Promise((done) => setTimeout(() => done(value), ms)) }</script>",
				{ headers: { "Content-Type": "text/html" } },
			),
	});
	browser = new HiddenBrowser(folder);
});
afterAll(async () => {
	await browser.close();
	server.stop(true);
	await Bun.sleep(300);
	try {
		rmSync(folder, { recursive: true, force: true });
	} catch {
		// Edge may hold on to a file a little longer. It's in the temporary folder.
	}
});

const visit = (ms: number, value: string, longest?: number) =>
	browser.open(
		`http://127.0.0.1:${server.port}/`,
		async (tab) => {
			const said = await tab.run<string>(
				`window.kubyx.after(${ms}, ${JSON.stringify(value)})`,
			);
			const picture = await tab.picture({ x: 0, y: 0, width: 80, height: 60 });
			return { said, size: picture.length };
		},
		longest,
	);

test("one look never ends another that still runs, and the browser stays for the next", async () => {
	const long = visit(2500, "long");
	await Bun.sleep(1500);
	const [first, second, third] = await Promise.all([
		long,
		visit(10, "short"),
		visit(200, "third"),
	]);
	expect([first.said, second.said, third.said]).toEqual([
		"long",
		"short",
		"third",
	]);
	expect(first.size).toBeGreaterThan(100);
	const from = Date.now();
	expect((await visit(0, "again")).said).toBe("again");
	// A new browser alone would take longer.
	expect(Date.now() - from).toBeLessThan(1500);
}, 40_000);

test("a page that hangs is given up, and the next one still works", async () => {
	expect(visit(60_000, "never", 1500)).rejects.toThrow("took longer than");
	await Bun.sleep(1600);
	expect((await visit(0, "fine")).said).toBe("fine");
}, 40_000);

test("when the browser goes away in the middle, the look is done again in a new one", async () => {
	const look = visit(2500, "twice");
	await Bun.sleep(1200);
	await browser.close();
	expect((await look).said).toBe("twice");
}, 40_000);
