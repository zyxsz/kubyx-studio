import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@kubyx-studio/api/contract";
import { createDb, prepareDb } from "@kubyx-studio/db";
import { Attachments } from "../attachments";
import { Store } from "../store";
import { followLog, type LogEvent, readLine } from "./log";
import { Playtests } from "./playtests";

const projectId = randomUUID();
const place = (placeId: number, name: string): Place => ({
	id: name,
	projectId,
	name,
	placeId,
	universeId: 7,
	file: null,
	rojo: null,
	isStart: placeId === 1,
	source: "project",
	icon: null,
});

let folder: string;
let db: ReturnType<typeof createDb>;
let store: Store;
let playtests: Playtests;
const open = () =>
	Playtests.open(
		store,
		new Attachments(join(folder, "pictures")),
		{
			changed: () => {},
			places: () => [place(1, "Lobby"), place(2, "Dungeon")],
			about: async () => ({ version: 12, branch: "main", commit: "abc1234" }),
			title: async (_, text) => `About ${text.split("\n")[0]}`,
		},
		undefined,
		30,
	);
const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const only = () => {
	const [first] = playtests.list();
	if (!first) throw new Error("nothing");
	return first;
};
const join1 = (at: number, placeId = 1, serverId = "s1"): LogEvent => ({
	type: "join",
	at,
	placeId,
	serverId,
});

beforeEach(async () => {
	folder = mkdtempSync(join(tmpdir(), "kubyx-playtests-"));
	db = createDb({
		DATABASE_URL: `file:${join(folder, "test.db").replaceAll("\\", "/")}`,
	});
	await prepareDb(db);
	store = new Store(db);
	await store.saveProject({
		id: projectId,
		name: "Game",
		path: folder,
		openedAt: 1,
	});
	playtests = await open();
});
afterEach(async () => {
	playtests.close();
	await settle();
	db.$client.close();
	try {
		rmSync(folder, { recursive: true, force: true });
	} catch {
		// Windows can hold on to a database file a little longer.
	}
});

test("reads what matters from Roblox's log", () => {
	const line = (rest: string) =>
		readLine(`2026-12-24T20:54:12.624Z,16.624372,66b8,6${rest}`);
	expect(
		line(" [FLog::Output] ! Joining game '0bb3-d4' place 114 at 10.0.0.1"),
	).toMatchObject({ type: "join", serverId: "0bb3-d4", placeId: 114 });
	expect(
		line(
			" [FLog::GameJoinLoadTime] Report game_join_loadtime: placeid:114, join_time:15.1, universeid:107, referral_page:DeepLink",
		),
	).toMatchObject({ type: "game", placeId: 114, universeId: 107 });
	expect(line(" [FLog::SingleSurfaceApp] leaveUGCGameInternal")).toMatchObject({
		type: "leave",
		at: Date.parse("2026-12-24T20:54:12.624Z"),
	});
	expect(
		line(
			",Warning [FLog::CreatorWarning] Warning: Player:Move called, but player currently has no character.",
		),
	).toMatchObject({ type: "output", level: "warning" });
	const stage = (name: string) =>
		line(` [FLog::SingleSurfaceApp] setStage: (stage:${name})`);
	expect(stage("LuaApp")).toMatchObject({ type: "quit" });
	expect(stage("Native")).toMatchObject({ type: "quit" });
	expect(stage("UGCGame")).toBeNull();
	expect(line(",Error [FLog::Graphics] something")).toBeNull();
	expect(line(" [FLog::Output] Server RobloxGitHash: 97")).toBeNull();
});

test("a playtest covers sub-places, and gets a name from its comments", async () => {
	const start = Date.now() - 60_000;
	playtests.hear(join1(start), "0.751");
	await settle(10);
	const { id } = only();
	expect(only()).toMatchObject({
		endedAt: null,
		version: 12,
		commit: "abc1234",
		clientVersion: "0.751",
	});
	const warning: LogEvent = {
		type: "output",
		at: start + 1000,
		level: "warning",
		text: "Hm",
	};
	playtests.hear(warning);
	playtests.hear(warning);
	await playtests.comment({ id, at: start + 5000, text: "The shop is dark" });
	playtests.hear({ type: "leave", at: start + 9000 });
	// Teleported within the gap.
	playtests.hear(join1(start + 9010, 2, "s2"));
	await playtests.comment({
		id,
		at: start + 20_000,
		text: "",
		image: {
			id: randomUUID(),
			name: "Picture",
			type: "image/png",
			data: "aGk=",
		},
	});
	playtests.hear({ type: "leave", at: start + 30_000 });
	await settle();
	expect(playtests.list()).toHaveLength(1);
	expect(only()).toMatchObject({
		endedAt: start + 30_000,
		title: "About The shop is dark",
		comments: 2,
		pictures: 1,
		problems: 1,
	});
	const { comments, title } = playtests.get(id);
	const parts = await playtests.toParts({
		id,
		title,
		comments: comments.map((comment) => comment.id),
	});
	expect(parts.map(({ type }) => type)).toEqual([
		"text",
		"text",
		"text",
		"image",
		"text",
		"text",
	]);
	const text = parts.map((part) => ("text" in part ? part.text : "")).join("");
	expect(text).toContain("1. At 0:05 in Lobby: The shop is dark");
	expect(text).toContain("2. At 0:20 in Dungeon: (only a picture)");
	expect(text).toContain("published version 12");
	expect(text).toContain("0:01 warning: Hm (2 times)");
});

test("quitting ends it at once, also when Roblox crashed", async () => {
	const start = Date.now() - 60_000;
	playtests.hear(join1(start));
	playtests.hear({ type: "leave", at: start + 30_000 });
	playtests.hear({ type: "quit", at: start + 31_000 });
	expect(only().endedAt).toBe(start + 30_000);
	playtests.hear(join1(start + 40_000, 1, "s2"));
	const { id } = only();
	expect(only().endedAt).toBeNull();
	playtests.gone(id);
	expect(only().endedAt).not.toBeNull();
});

test("other games, and joining by accident, leave nothing behind", async () => {
	playtests.hear(join1(Date.now(), 99));
	expect(playtests.list()).toHaveLength(0);
	const start = Date.now();
	playtests.hear(join1(start));
	playtests.hear({ type: "leave", at: start + 3000 });
	await settle();
	expect(playtests.list()).toHaveLength(0);
});

test("a game that's still open goes on after the app was closed", async () => {
	const start = Date.now() - 40_000;
	playtests.hear(join1(start));
	const { id } = only();
	await playtests.comment({ id, at: start + 1000, text: "One" });
	playtests.close();
	await settle();
	playtests = await open();
	expect(only().endedAt).not.toBeNull();
	// The log is read from its beginning again.
	playtests.hear(join1(start));
	expect(only()).toMatchObject({ id, endedAt: null, comments: 1 });
});

test("follows the newest log as Roblox writes it", async () => {
	const line = (rest: string) =>
		`2026-12-24T20:54:12.624Z,16.624372,66b8,6 ${rest}\r\n`;
	const old = join(folder, "0.751.0.1_20261224T100000Z_Player_AAAA_last.log");
	const now = join(folder, "0.751.0.2_20261224T110000Z_Player_BBBB_last.log");
	const seen: string[] = [];
	writeFileSync(old, line("[FLog::Output] ! Joining game 'old' place 1 at x"));
	const stop = followLog(
		folder,
		(event, client) =>
			seen.push(
				`${client} ${event.type}${event.type === "join" ? ` ${event.serverId}` : ""}`,
			),
		20,
	);
	await settle(80);
	writeFileSync(now, line("[FLog::Output] ! Joining game 'new' place 1 at x"));
	await settle(80);
	// Half a line is read once the rest is there.
	appendFileSync(now, "2026-12-24T20:54:12.624Z,16.62,66b8,6 [FLog::Single");
	await settle(80);
	appendFileSync(now, "SurfaceApp] leaveUGCGameInternal\r\n");
	await settle(80);
	stop();
	expect(seen).toEqual([
		"0.751.0.1 join old",
		"0.751.0.2 join new",
		"0.751.0.2 leave",
	]);
});

test("the small log of a launch doesn't hide the game's own", async () => {
	const line = (rest: string) =>
		`2026-12-28T15:49:20.112Z,8.447944,777c,6 ${rest}\r\n`;
	const seen: string[] = [];
	const follow = () =>
		followLog(
			folder,
			(event) =>
				seen.push(
					event.type === "join" ? `join ${event.serverId}` : event.type,
				),
			20,
		);
	// Roblox waits in the tray, and its log is there already.
	const game = join(folder, "0.751.0.1_20261228T150447Z_Player_AAAA_last.log");
	const over = join(folder, "0.751.0.1_20261228T140000Z_Player_CCCC_last.log");
	writeFileSync(
		over,
		line("[FLog::Output] ! Joining game 'over' place 1 at x"),
	);
	await settle(20);
	writeFileSync(game, line("[FLog::RobloxStarter] waiting"));
	let stop = follow();
	await settle(80);
	// Play starts a second Roblox, which hands the game to the first one and closes.
	writeFileSync(
		join(folder, "0.751.0.1_20261228T154600Z_Player_BBBB_last.log"),
		line("[FLog::RobloxStarter] RobloxStarter destroyed"),
	);
	await settle(80);
	appendFileSync(
		game,
		line("[FLog::Output] ! Joining game 'new' place 1 at x"),
	);
	await settle(80);
	stop();
	expect(seen).toEqual(["join new"]);
	// The app starts again while the game goes on.
	seen.length = 0;
	stop = follow();
	await settle(80);
	appendFileSync(game, line("[FLog::SingleSurfaceApp] leaveUGCGameInternal"));
	await settle(80);
	stop();
	expect(seen).toEqual(["join new", "leave"]);
});
