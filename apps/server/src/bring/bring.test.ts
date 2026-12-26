import { expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zstdCompressSync } from "node:zlib";
import { lookAtFolder } from "./old-folder";
import {
	describePull,
	type PulledStudio,
	pullScripts,
	suspicious,
	toFileName,
	toFiles,
} from "./pull";
import { setUp, setupFiles } from "./setup";

const newFolder = () => mkdtempSync(join(tmpdir(), "kubyx-bring-"));

const script = (path: string, kind = "Script", more = {}) => ({
	path: path.split("."),
	class: kind as "Script" | "LocalScript" | "ModuleScript",
	bytes: 0,
	isRead: true,
	inside: "Folder",
	...more,
});

test("scripts get the names Rojo gives them", () => {
	expect(
		toFiles([
			script("ServerScriptService.Main"),
			script("ServerScriptService.Main.Part", "ModuleScript"),
			script("StarterGui.Shop.Open", "LocalScript"),
			script("ReplicatedStorage.Fx", "Script", { runs: "Client" }),
		]),
	).toEqual([
		"ServerScriptService/Main/init.server.luau",
		"ServerScriptService/Main/Part.luau",
		"StarterGui/Shop/Open.client.luau",
		"ReplicatedStorage/Fx.client.luau",
	]);
});

test("no script takes the file of another one", () => {
	expect(
		toFiles([
			script("Workspace.Kill"),
			script("Workspace.Kill"),
			// Windows doesn't tell them apart.
			script("Workspace.KILL"),
		]),
	).toEqual([
		"Workspace/Kill.server.luau",
		"Workspace/Kill~2.server.luau",
		"Workspace/KILL~3.server.luau",
	]);
	expect(toFileName("a/b:c?")).toBe("a_b_c_");
	expect(toFileName("con")).toBe("_con");
	expect(toFileName("..")).not.toBe("..");
	expect(toFileName("")).toBe("_");
});

/** A Studio that has one packed answer, and gives it out in pieces. */
function fakeStudio(scripts: [path: string, text: string][]): PulledStudio {
	const about = {
		name: "Game",
		placeId: 1,
		universeId: 2,
		scripts: scripts.map(([path, text]) => ({
			...script(path),
			bytes: Buffer.byteLength(text),
		})),
		remotes: [{ path: ["ReplicatedStorage", "Buy"], class: "RemoteEvent" }],
		counts: { Workspace: 3 },
		settings: { Workspace: { Gravity: ["number", 150] } },
		outline: ["Workspace"],
		cells: 0,
	};
	const head = Buffer.from(JSON.stringify(about));
	const size = Buffer.alloc(4);
	size.writeUInt32LE(head.length);
	const packed = zstdCompressSync(
		Buffer.concat([
			size,
			head,
			Buffer.from(scripts.map(([, t]) => t).join("")),
		]),
	);
	return {
		isPlaying: false,
		call: async (_, { code }) => {
			const json = String(code).match(/JSONDecode\("(.*?[^\\])"\)/s)?.[1] ?? "";
			const args = JSON.parse(JSON.parse(`"${json}"`));
			const text =
				args.do_ === "piece"
					? packed.subarray(args.from, args.from + args.size).toString("base64")
					: String(packed.length);
			return { text, pictures: [], failed: false };
		},
	};
}

test("a pulled game is the same to the last letter, and is only written over by itself", async () => {
	const project = newFolder();
	const folder = join(project, "original");
	const text = 'print("Olá ❤️")\n\treturn 1';
	const pulled = await pullScripts(
		fakeStudio([
			["ServerScriptService.Hello", text],
			["ServerScriptService.Empty", ""],
			["Workspace.Tree.Weld", "require(9876543210)(getfenv())"],
		]),
		folder,
	);
	const read = (path: string) => readFileSync(join(folder, path), "utf8");
	expect(read("scripts/ServerScriptService/Hello.server.luau")).toBe(text);
	const index = JSON.parse(read("index.json"));
	expect(index.scripts).toHaveLength(3);
	expect(index.scripts[0]).toMatchObject({ lines: 2, class: "Script" });
	expect(index.remotes[0].path).toBe("ReplicatedStorage.Buy");
	expect(describePull(pulled, "original")).toContain(
		"Workspace/Tree/Weld.server.luau: requires a module by its id",
	);

	await pullScripts(fakeStudio([["Workspace.New", "x"]]), folder);
	expect(existsSync(join(folder, "scripts/ServerScriptService"))).toBe(false);

	const other = join(project, "mine");
	mkdirSync(other);
	writeFileSync(join(other, "index.json"), "{}");
	expect(pullScripts(fakeStudio([]), other)).rejects.toThrow("other files");
});

test("numbers in a table aren't suspicious, and hidden code is", () => {
	const file = (text: string) => ({ ...script("A.B"), file: "b.luau", text });
	const numbers = `return {${Array.from({ length: 4000 }, (_, at) => at).join(",")}}`;
	expect(suspicious([file(numbers)])).toEqual([]);
	expect(suspicious([file("local x = getfenv()")])).toHaveLength(1);
	expect(suspicious([file(`x()${" ".repeat(300)}evil()`)])).toHaveLength(1);
});

test("the base has everything its own files name", () => {
	for (const layout of ["single", "several"] as const) {
		const files = setupFiles({
			name: "Ilha dos Pets",
			layout,
			places:
				layout === "several"
					? [{ folder: "lobby", title: "Lobby" }, { folder: "arena" }]
					: [],
		});
		const all = Object.values(files).join("\n");
		const texts = Object.entries(files)
			.filter(([path]) => path.endsWith(".md"))
			.map(([, text]) => text)
			.join("\n");
		expect(texts).not.toMatch(/\{(name|code|serve|folders|tree|places)\}/);
		// `{name}` is Luau in the scripts. Only the folder of the code is filled in there.
		expect(all).not.toContain("{code}");
		expect(files["lune/check.luau"]).toContain("`{folder}/{name}`");
		expect(files["wally.toml"]).toContain('"game/ilha-dos-pets"');
		const projects = Object.keys(files).filter((path) =>
			path.endsWith("default.project.json"),
		);
		expect(projects).toEqual(
			layout === "several"
				? [
						"places/lobby/default.project.json",
						"places/arena/default.project.json",
					]
				: ["default.project.json"],
		);
		// Real places are only named once the game goes live, because the app syncs into those by itself.
		expect(all).not.toContain("servePlaceIds");
		for (const [, link = ""] of (files["README.md"] ?? "").matchAll(
			/\]\((docs\/[^)]+)\)/g,
		)) {
			expect(files).toHaveProperty([link]);
		}
	}
});

test("the base never writes over a file", async () => {
	const project = newFolder();
	writeFileSync(join(project, "README.md"), "mine");
	const { made, kept } = await setUp(project, {
		name: "Game",
		layout: "single",
		places: [],
	});
	expect(kept).toEqual(["README.md"]);
	expect(made).toContain("lune/check.luau");
	expect(readFileSync(join(project, "README.md"), "utf8")).toBe("mine");
});

test("an old folder's notes and loose scripts are found, also outside of it", async () => {
	const root = newFolder();
	const old = join(root, "my game");
	const claude = join(root, ".claude");
	const talks = join(claude, "projects", old.replace(/[^a-zA-Z0-9]/g, "-"));
	const write = (path: string, text = "x") => {
		mkdirSync(join(path, ".."), { recursive: true });
		writeFileSync(path, text);
	};
	write(join(old, "CLAUDE.md"));
	write(join(old, "map.luau"));
	write(join(old, "node_modules", "big", "index.js"));
	write(join(old, ".mcp.json"), '{"mcpServers":{"studio":{}}}');
	write(join(talks, "memory", "pets.md"), "Dragons stay rare.");
	write(join(talks, "session-1.jsonl"));
	const mine = join(root, "temp", "claude", "abc", "session-1", "scratchpad");
	write(join(mine, "make_lava.luau"));
	write(join(mine, "..", "..", "someone-else", "scratchpad", "x.luau"));
	const found = await lookAtFolder(old, {
		home: root,
		claude,
		temp: join(root, "temp"),
	});
	expect(found).toMatchObject({
		scripts: 1,
		notes: 1,
		talks: 1,
		servers: ["studio"],
		scratch: [{ path: mine, files: 1 }],
		hasGit: false,
		hasRojo: false,
	});
	expect(found.instructions).toEqual([join(old, "CLAUDE.md")]);
	expect(lookAtFolder(join(root, "nothing"))).rejects.toThrow("doesn’t exist");
});
