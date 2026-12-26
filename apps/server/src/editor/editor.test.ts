import { afterAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hiddenIn } from "@kubyx-studio/api/editor";
import { fromSelene } from "./checks";
import {
	createFor,
	listFiles,
	listFolder,
	moveFor,
	originalOf,
	readFileFor,
	searchFiles,
	watchFiles,
	writeFileFor,
} from "./files";
import { reader } from "./language-server";

const folder = await mkdtemp(join(tmpdir(), "kubyx-editor-"));
const put = (path: string, text: string | Uint8Array) =>
	Bun.write(join(folder, path), text);
const git = (...args: string[]) =>
	Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], {
		cwd: folder,
	});
await put(".gitignore", "node_modules\n");
await put("src/shop/Pets.luau", "local a = 1\r\nreturn a\r\n");
await put("src/app10.ts", "10");
await put("src/app2.ts", "2");
await put("node_modules/x/index.js", "x");
await put("pig.png", new Uint8Array([137, 80, 78, 71, 0]));
await put("game.rbxl", new Uint8Array([1, 0, 2]));
git("init", "-q");
git("add", "-A");
git("commit", "-qm", "first");
afterAll(() => rm(folder, { recursive: true, force: true }));

test("files are listed as a tree shows them, with what Git thinks of each", async () => {
	await put("new.md", "# New");
	await put("src/app2.ts", "changed");
	const { paths, ignored, changes } = await listFiles(folder);
	expect(paths).toEqual([
		"src/shop/Pets.luau",
		"src/app2.ts",
		"src/app10.ts",
		".gitignore",
		"game.rbxl",
		"new.md",
		"pig.png",
	]);
	expect(ignored).toEqual(["node_modules/"]);
	expect(changes).toEqual([
		{ path: "src/app2.ts", status: "modified" },
		{ path: "new.md", status: "untracked" },
	]);
	expect(await listFolder(folder, "node_modules/")).toEqual([
		"node_modules/x/",
	]);
});

test("a file opens as text, a picture or something else, by any name for it", async () => {
	const file = await readFileFor(folder, "shop/Pets.luau");
	expect(file).toMatchObject({
		kind: "text",
		path: "src/shop/Pets.luau",
		text: "local a = 1\nreturn a\n",
		isCut: false,
	});
	const picture = await readFileFor(folder, "pig.png");
	expect(picture.kind === "image" && picture.url).toStartWith(
		"data:image/png;base64,",
	);
	expect(await readFileFor(folder, "game.rbxl")).toMatchObject({
		kind: "other",
	});
	expect(await readFileFor(folder, "ets.luau")).toMatchObject({
		kind: "missing",
	});
});

test("saving keeps the line breaks, and never writes over somebody else's work", async () => {
	const path = "src/shop/Pets.luau";
	const file = await readFileFor(folder, path);
	if (file.kind !== "text") throw new Error("no text");
	const saved = await writeFileFor(folder, path, "a\nb\n", file.version);
	expect(saved.kind).toBe("saved");
	expect(await readFile(join(folder, path), "utf8")).toBe("a\r\nb\r\n");
	expect(await originalOf(folder, path)).toBe("local a = 1\nreturn a\n");
	await put(path, "an agent was here");
	const version = saved.kind === "saved" ? saved.version : "";
	expect(await writeFileFor(folder, path, "mine", version)).toEqual({
		kind: "conflict",
	});
	expect(await readFile(join(folder, path), "utf8")).toBe("an agent was here");
});

test("files are made and moved, but only in the Project", async () => {
	await createFor(folder, "docs/a.md");
	await createFor(folder, "empty/");
	expect(existsSync(join(folder, "empty"))).toBe(true);
	await expect(createFor(folder, "docs/a.md")).rejects.toThrow("already");
	await moveFor(folder, "docs/a.md", "docs/deep/b.md");
	expect(existsSync(join(folder, "docs/deep/b.md"))).toBe(true);
	await expect(moveFor(folder, "docs/deep/b.md", "../b.md")).rejects.toThrow(
		"outside",
	);
	await expect(createFor(folder, "../b.md")).rejects.toThrow("outside");
});

test("hidden names count anywhere, and paths only where they are", () => {
	const isHidden = hiddenIn([".claude", "src/old", "*.rbxl"]);
	const paths = [
		".claude/a.md",
		"src/.claude/b/c.md",
		"src/old/x.luau",
		"game.rbxl",
	];
	expect(paths.every((path) => isHidden?.test(path))).toBe(true);
	const others = [
		".claude-notes.md",
		"lib/src/old/x.luau",
		"src/older.luau",
		"game.rbxlx",
	];
	expect(others.some((path) => isHidden?.test(path))).toBe(false);
	expect(hiddenIn([])).toBeNull();
});

test("searching finds words where they are, also after other letters", async () => {
	await put("src/words.luau", "-- é Pet\nlocal pet = Pet.new()\n");
	const search = (text: string, more = {}) =>
		searchFiles(folder, {
			text,
			matchCase: true,
			wholeWord: false,
			regex: false,
			files: "*.luau",
			...more,
		});
	expect((await search("Pet")).files).toEqual([
		{
			path: "src/words.luau",
			lines: [
				{ line: 1, text: "-- é Pet", from: 5, to: 8 },
				{ line: 2, text: "local pet = Pet.new()", from: 12, to: 15 },
			],
		},
	]);
	const loose = await search("p.t\\b", { matchCase: false, regex: true });
	expect(loose.files[0]?.lines).toHaveLength(2);
	expect((await search("nowhere")).files).toEqual([]);
	await put("src/.claude/deep/a.luau", "Pet");
	await put("src/old/b.luau", "Pet");
	const all = {
		text: "Pet",
		matchCase: true,
		wholeWord: true,
		regex: false,
		files: "",
	};
	const paths = async (hidden: string[]) =>
		(await searchFiles(folder, all, hidden)).files
			.map(({ path }) => path)
			.sort();
	expect(await paths([])).toEqual([
		"src/.claude/deep/a.luau",
		"src/old/b.luau",
		"src/words.luau",
	]);
	expect(await paths([".claude", "src/old/", "w*.luau"])).toEqual([]);
});

test("changes on disk are told once they settle", async () => {
	const stop = new AbortController();
	const changes = watchFiles(folder, stop.signal);
	const next = changes.next();
	await Bun.sleep(150);
	await put("src/app2.ts", "again");
	await put("node_modules/x/index.js", "nobody cares");
	const { value } = await next;
	expect(value?.paths).toContain("src/app2.ts");
	expect(value?.paths.join()).not.toContain("node_modules");
	stop.abort();
	await changes.return(undefined);
});

test("messages of a language server are put together again", () => {
	const got: string[] = [];
	const take = reader((body) => got.push(body));
	const data = Buffer.concat(
		['{"a":"é"}', '{"b":2}'].map((body) =>
			Buffer.from(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`),
		),
	);
	for (let at = 0; at < data.length; at += 7) take(data.subarray(at, at + 7));
	take(data);
	expect(got).toEqual(['{"a":"é"}', '{"b":2}', '{"a":"é"}', '{"b":2}']);
});

test("places in bytes become places in text", () => {
	const output = JSON.stringify({
		severity: "Warning",
		code: "unused_variable",
		message: "a is assigned a value, but never used",
		primary_label: { span: { start: 12, end: 13 }, message: "" },
	});
	expect(fromSelene(output, "-- é\nlocal a = 1")).toMatchObject([
		{ from: 11, to: 12, severity: "warning", code: "unused_variable" },
	]);
});
