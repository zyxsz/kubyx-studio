import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Item } from "@kubyx-studio/api/contract";
import { firstChange } from "../undo";
import { readOutput, readPaths } from "./game-paths";
import { commitsOf, threadsOf } from "./line-history";

const folder = await mkdtemp(join(tmpdir(), "kubyx-lines-"));
afterAll(() => rm(folder, { recursive: true, force: true }));
const git = (...args: string[]) =>
	Bun.spawnSync(
		["git", "-c", "user.name=Ana", "-c", "user.email=a@a", ...args],
		{
			cwd: folder,
		},
	);

test("the commits of a line are found, also when lines above it aren't saved yet", async () => {
	git("init", "-q");
	const save = async (text: string, title: string) => {
		await Bun.write(join(folder, "a.luau"), text);
		git("add", "-A");
		git("commit", "-qm", title);
	};
	await save("local a = 1\nlocal b = 1\n", "First");
	await save("local a = 1\nlocal b = 2\n", "Change b");
	const titles = async (text: string, line: number) =>
		(await commitsOf(folder, "a.luau", text, line, line)).map(
			(change) => change.kind === "commit" && change.title,
		);
	expect(await titles("local a = 1\nlocal b = 2\n", 2)).toEqual([
		"Change b",
		"First",
	]);
	expect(await titles("-- new\nlocal a = 1\nlocal b = 2\n", 2)).toEqual([
		"First",
	]);
	expect(await titles("-- new\nlocal a = 1\nlocal b = 2\n", 1)).toEqual([]);
});

test("a Thread wrote a line when one of its edits added it", () => {
	const step = (threadId: string, at: number, path: string, patch: string) => ({
		threadId,
		data: {
			id: `${threadId}${at}`,
			kind: "step",
			at,
			status: "done",
			action: { type: "edit", path, isNew: false, added: 1, removed: 1, patch },
		} as Item,
	});
	const steps = [
		step("later", 3, "src/Shop.luau", "@@ -1 +1 @@\n-x\n+\tlocal price = 10"),
		step("later", 2, "src/Shop.luau", "@@ -1 +1 @@\n-x\n+local price = 10"),
		step("other", 1, "lib/Shop.luau", "@@ -1 +1 @@\n-x\n+local price = 10"),
		step("removed", 1, "src/Shop.luau", "@@ -1 +1 @@\n-local price = 10\n+x"),
	];
	expect(threadsOf(steps, "src/Shop.luau", ["local price = 10"])).toEqual([
		{ threadId: "later", at: 3 },
	]);
	expect(threadsOf(steps, "src/Shop.luau", ["end"])).toEqual([]);
});

test("the first change of a patch is found behind the lines around it", () => {
	expect(firstChange("--- a\n+++ b\n@@ -4,3 +4,4 @@\n a\n b\n+c\n d")).toBe(6);
	expect(firstChange("nothing")).toBeUndefined();
});

test("Studio's output leads to the files of the scripts it names", () => {
	const paths = readPaths(
		{
			name: "game",
			children: [
				{
					name: "ServerScriptService",
					children: [{ name: "Shop", filePaths: ["src/server/Shop.luau"] }],
				},
				{
					name: "StarterPlayer",
					children: [
						{
							name: "StarterPlayerScripts",
							children: [{ name: "Hud", filePaths: ["src/client/Hud.luau"] }],
						},
					],
				},
			],
		},
		folder,
	);
	expect(paths.places.get("src/server/shop.luau")).toBe(
		"ServerScriptService.Shop",
	);
	const said = [
		"Hello",
		"ServerScriptService.Shop:12: attempt to index nil with 'price'",
		"Stack Begin",
		"Script 'ServerScriptService.Shop', Line 12 - function buy",
		"Players.Ana.PlayerScripts.Hud:3: oops",
		"Workspace.Unknown:9: oops",
	].join("\n");
	expect(
		readOutput(said, paths).map(({ level, source }) => [
			level,
			source && `${source.path}:${source.line}`,
		]),
	).toEqual([
		["info", undefined],
		["error", "src/server/Shop.luau:12"],
		["trace", "src/server/Shop.luau:12"],
		["error", "src/client/Hud.luau:3"],
		["error", undefined],
	]);
});
