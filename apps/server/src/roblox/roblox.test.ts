import { expect, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toRobloxKey, uploadPictures } from "./cloud";
import { lastLogin } from "./login";
import { onlyReads, quote } from "./luau";
import { tidyOutput } from "./output";
import { findPlaces, placesInJson, toIsPublic } from "./places";
import { kickIn } from "./playtest";
import { servesProject } from "./rojo";
import { archiveRecovery } from "./system";
import { onlyLooks } from "./tools";
import { isNewer, versionInPlugin } from "./versions";
import { protect, unprotect } from "./windows";

test("a kick says why nothing happens", () => {
	const output =
		"Loading\nServer Kick Message: Still saved elsewhere.; Metadata: ";
	expect(kickIn(output)).toContain("“Still saved elsewhere.”");
	expect(kickIn("Loading")).toBeNull();
});

test("a place counts as unsaved after any tool that may change it", () => {
	for (const tool of [
		"insert_asset",
		"generate_mesh",
		"multi_edit",
		"script_edit",
		"start_stop_play",
	]) {
		expect(onlyLooks(tool)).toBe(false);
	}
	for (const tool of [
		"search_asset",
		"get_best_practices",
		"script_read",
		"http_get",
		"video_capture",
	]) {
		expect(onlyLooks(tool)).toBe(true);
	}
});

test("a script that only reads leaves nothing to save", () => {
	for (const code of [
		'local s=game.ReplicatedStorage.Shared local a=s.Policy.Source:find("function x.hub = 1",1,true) local e=0 for _,d in s:GetDescendants() do if d:IsA("MeshPart") and d.MeshId=="" then e+=1 end end return "is "..tostring(a~=nil)..e',
		"local n = {} for _, c in workspace:GetChildren() do n[c.Name] = (n[c.Name] or 0) + 1 end return n",
		"-- part.Name = 1\nlocal function size(p) return p.Size.Magnitude end return size(workspace.A), #workspace:GetTags()",
		"local ok, v = pcall(function() return workspace.A.Position end) print(ok, math.floor(v.X)) return {a = 1}",
	]) {
		expect([code, onlyReads(code)]).toEqual([code, true]);
	}
	for (const code of [
		"workspace.A.Name = 'B'",
		"workspace.A.Size *= 2",
		"local p = workspace.A p[prop] = 1",
		"workspace.A.Name, x = 1, 2",
		"workspace.A:Destroy()",
		"local d = workspace.A.Destroy d(workspace.A)",
		"pcall(workspace.A.Destroy, workspace.A)",
		"workspace.A['Destroy'](workspace.A)",
		'Instance.new("Part", workspace)',
		"require(game.ServerStorage.Build)",
		'require "x"',
		"workspace.A:SetAttribute('a', 1)",
		"workspace.Terrain:FillBall(Vector3.zero, 4, Enum.Material.Grass)",
		"print(`{workspace.A:Destroy()}`)",
		"game.Selection:Set{workspace.A}",
	]) {
		expect([code, onlyReads(code)]).toEqual([code, false]);
	}
});

test("recovery copies of one place are put away, not deleted", () => {
	const folder = mkdtempSync(join(tmpdir(), "kubyx-recovery-"));
	const write = (name: string, at: number) => {
		writeFileSync(join(folder, name), name);
		utimesSync(join(folder, name), at, at);
	};
	write("12_AutoRecovery_0.rbxl", 1000);
	write("12_AutoRecovery_1.rbxl", 3000);
	write("123_AutoRecovery_0.rbxl", 1000);
	const moved = archiveRecovery("12", 0, 2_000_000, folder);
	expect(moved).toHaveLength(1);
	expect(readdirSync(folder).sort()).toEqual([
		"123_AutoRecovery_0.rbxl",
		"12_AutoRecovery_1.rbxl",
		"Archived",
	]);
	expect(readdirSync(join(folder, "Archived"))[0]).toStartWith(
		"12_AutoRecovery_0_",
	);
});

test("a Rojo the user runs is only used for the project it serves", () => {
	const say = (name: string) =>
		Buffer.concat([
			Buffer.from("projectName"),
			Buffer.from([0xa0 | name.length]),
			Buffer.from(`${name}expectedPlaceIds`),
		]);
	expect(
		servesProject(say("Treasure Tide - game"), "Treasure Tide - game"),
	).toBe(true);
	expect(
		servesProject(say("Treasure Tide - game 2"), "Treasure Tide - game"),
	).toBe(false);
	expect(servesProject(Buffer.from("<html>"), "Treasure Tide - game")).toBe(
		false,
	);
});

test("only a version that came out later counts as an update", () => {
	expect(isNewer("7.8.1", "7.8.0")).toBe(true);
	expect(isNewer("7.10.0", "7.9.3")).toBe(true);
	expect(isNewer("0.752.0.7520410", "0.751.0.7511598")).toBe(true);
	expect(isNewer("7.8.0", "7.8.0")).toBe(false);
	// Roblox took a version back.
	expect(isNewer("0.750.0.7500001", "0.751.0.7511598")).toBe(false);
	expect(isNewer(null, "7.8.0")).toBe(false);
	expect(versionInPlugin("ev3.1.0b Value\0\x057.8.0PRNT")).toBe("7.8.0");
});

test("places are found in small id files, with names from their keys", () => {
	expect(
		placesInJson({
			universeId: 10787976491,
			gameId: 114065574134117,
			dungeonId: 134725047042391,
			port: 34873,
		}),
	).toMatchObject([
		{ name: "Game", placeId: 114065574134117, universeId: 10787976491 },
		{ name: "Dungeon", placeId: 134725047042391, universeId: 10787976491 },
	]);
	// Ids that don't say what they are stay out.
	expect(
		placesInJson({
			assetId: 114065574134117,
			roomPlacesColor: 111493965267492,
		}),
	).toEqual([]);
	expect(
		placesInJson({ live: { bossArenaPlaceId: "114065574134117" } }),
	).toMatchObject([{ name: "Boss arena", placeId: 114065574134117 }]);
});

test("a Project's Rojo projects, id files and place files become its places", async () => {
	const folder = mkdtempSync(join(tmpdir(), "kubyx-places-"));
	const write = (path: string, value: unknown) => {
		mkdirSync(join(folder, path, ".."), { recursive: true });
		writeFileSync(
			join(folder, path),
			typeof value === "string" ? value : JSON.stringify(value),
		);
	};
	write("default.project.json", { name: "pets", tree: {} });
	write("pets.rbxlx", "<roblox/>");
	write("node_modules/x/default.project.json", {
		name: "no",
		servePlaceIds: [999999],
		tree: {},
	});
	write("places/local.json", {
		universeId: 5000,
		gameId: 6001,
		dungeonId: 6002,
	});
	write("places/dungeon/default.project.json", {
		name: "Pets - dungeon",
		servePlaceIds: [6002],
		tree: {},
	});
	expect(await findPlaces(folder)).toEqual([
		{
			name: "Game",
			placeId: 6001,
			universeId: 5000,
			file: null,
			rojo: null,
			isStart: false,
		},
		{
			name: "Dungeon",
			placeId: 6002,
			universeId: 5000,
			file: null,
			rojo: "places/dungeon/default.project.json",
			isStart: false,
		},
		{
			name: "pets",
			placeId: null,
			universeId: null,
			file: "pets.rbxlx",
			rojo: "default.project.json",
			isStart: false,
		},
	]);
});

test("output shows errors first and folds repeats", () => {
	expect(
		tidyOutput(
			"ready\ntick\ntick\ntick\nServer.Shop:12: attempt to index nil with 'Buy'\nStack Begin\nStack End",
		),
	).toBe(
		"Errors:\nServer.Shop:12: attempt to index nil with 'Buy'\n\nOutput:\nready\ntick (3×)",
	);
});

test("Studio's log says whether it's signed in", () => {
	const line = (at: string, words: string) =>
		`2026-12-24T01:${at}:00.000Z,1,2,6,Info [FLog::StudioKeyEvents] ${words}`;
	expect(lastLogin("nothing")).toBeNull();
	expect(
		lastLogin(
			[
				line("40", "login [end][success]"),
				line("41", "login [end][failure]"),
			].join("\n"),
		),
	).toMatchObject({ isIn: false });
});

test("a game only counts as private when Roblox clearly says so", () => {
	expect(["PUBLIC", "Public", "PRIVATE", "Private"].map(toIsPublic)).toEqual([
		true,
		true,
		false,
		false,
	]);
	expect(toIsPublic("VISIBILITY_UNSPECIFIED")).toBeNull();
	expect(toIsPublic(undefined)).toBeNull();
});

test("text stays text inside Luau", () => {
	expect(quote('a "b"\\\nc')).toBe('"a \\"b\\"\\\\\\nc"');
});

test("a key's permissions are readable, and it's saved encrypted", () => {
	expect(
		toRobloxKey({
			authorizedUserId: 7,
			enabled: true,
			expired: false,
			scopes: [{ name: "asset", operations: ["read", "write"] }],
		}),
	).toEqual({
		userId: 7,
		scopes: ["asset:read", "asset:write"],
		problem: null,
	});
	const secret = protect("my key ✓") ?? "";
	expect(secret).not.toContain("my key");
	expect(unprotect(secret)).toBe("my key ✓");
});

test("pictures upload together, wait when Roblox is busy, and aren't uploaded twice", async () => {
	const folder = mkdtempSync(join(tmpdir(), "kubyx-upload-"));
	const files = ["a.png", "b.png", "same-as-a.png", "bad.gif"].map((name) =>
		join(folder, name),
	);
	const [a = "", b = "", same = "", bad = ""] = files;
	writeFileSync(a, "A");
	writeFileSync(b, "B");
	writeFileSync(same, "C");
	writeFileSync(bad, "D");
	let posts = 0;
	const request = (async (url: string, init: RequestInit) => {
		if (init.method === "POST") {
			posts += 1;
			if (posts === 1) return new Response("{}", { status: 429 });
			return Response.json({ path: `operations/${posts}`, done: false });
		}
		return Response.json({
			done: true,
			response: { assetId: `id-${url.split("/").at(-1)}` },
		});
	}) as unknown as typeof fetch;
	const known: Record<string, string> = {};
	const options = { key: "k", creator: { userId: 1 }, known, request };
	const first = await uploadPictures({ ...options, files: [a, b, bad] });
	expect(first.map(({ id }) => id !== undefined)).toEqual([true, true, false]);
	const before = posts;
	const again = await uploadPictures({ ...options, files: [b, a] });
	expect(again.map(({ id }) => id)).toEqual([first[1]?.id, first[0]?.id]);
	expect(posts).toBe(before);
}, 15_000);
