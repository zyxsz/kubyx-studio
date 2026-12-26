import { afterAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Fastsh } from "./fastsh";
import { sumIn } from "./shared/github";

const home = mkdtempSync(join(tmpdir(), "kubyx-fastsh-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));

const REPO = "https://github.com/QwinkleTee/fastsh/releases/download/v9.9.9/";
const names = ["fastsh-windows-x86_64.exe", "fastsh-windows-arm64.exe"];

function github(data: Uint8Array, sum: string, from = REPO) {
	return (async (url: string) => {
		if (url.startsWith("https://api.github.com/")) {
			return Response.json({
				tag_name: "v9.9.9",
				assets: [...names, "SHA256SUMS.txt"].map((name) => ({
					name,
					browser_download_url: from + name,
				})),
			});
		}
		return url.endsWith(".txt")
			? new Response(names.map((name) => `${sum}  ${name}`).join("\n"))
			: new Response(data, {
					headers: { "content-length": String(data.length) },
				});
	}) as unknown as typeof fetch;
}

async function install(
	request: typeof fetch,
	old: string | Uint8Array = "the old one",
) {
	const folder = mkdtempSync(join(home, "at-"));
	const target = join(folder, "fastsh.exe");
	writeFileSync(target, old);
	const running =
		typeof old === "string"
			? undefined
			: Bun.spawn([target, "-e", "setTimeout(() => {}, 60_000)"]);
	// The path has to be found without looking at what's on this PC.
	const nobody = mkdtempSync(join(home, "nobody-"));
	const fastsh = new Fastsh(nobody, folder, request);
	const said: string[] = [];
	let isDone = false;
	for await (const event of fastsh.install(new AbortController().signal)) {
		if (event.type === "text") said.push(event.text);
		else isDone = event.isDone;
	}
	const files = readdirSync(folder);
	running?.kill();
	await running?.exited;
	return { folder, target, isDone, said: said.join(""), files };
}

test("a download that doesn't fit its checksum changes nothing", async () => {
	const data = new TextEncoder().encode("something else");
	const { target, folder, isDone, said } = await install(
		github(data, "0".repeat(64)),
	);
	expect(isDone).toBe(false);
	expect(said).toContain("checksum doesn’t fit");
	expect(readFileSync(target, "utf8")).toBe("the old one");
	expect(readdirSync(folder)).toEqual(["fastsh.exe"]);
});

test("nothing is taken from another address", async () => {
	const data = new TextEncoder().encode("x");
	const { isDone, said } = await install(
		github(data, "0".repeat(64), "https://example.com/"),
	);
	expect(isDone).toBe(false);
	expect(said).toContain("has no fastsh-windows");
});

test("a program that fits takes the old one's place, also while that one runs", async () => {
	const data = new Uint8Array(readFileSync(process.execPath));
	const sum = createHash("sha256").update(data).digest("hex");
	// Bun stands in for fastsh here. It also says its version.
	const { target, files, isDone, said } = await install(
		github(data, sum),
		data,
	);
	expect(said).toContain("100 %");
	expect(isDone).toBe(true);
	expect(existsSync(target)).toBe(true);
	expect(readFileSync(target).length).toBe(data.length);
	// The one that still runs only got another name.
	expect(files.filter((name) => name.endsWith(".old.exe"))).toHaveLength(1);
	expect(files.some((name) => name.endsWith(".new.exe"))).toBe(false);
}, 30_000);

test("finds the sum of one file", () => {
	const text = "AB12  one.exe\ncd34 *two.exe\n";
	expect(sumIn(text, "one.exe")).toBe("ab12");
	expect(sumIn(text, "two.exe")).toBe("cd34");
	expect(sumIn(text, "three.exe")).toBeUndefined();
});
