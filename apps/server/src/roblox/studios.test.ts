import { afterEach, beforeEach, expect, test } from "bun:test";
import { type StudioAnswer, type StudioLink, TookTooLong } from "./studio-mcp";
import {
	type SavedStudio,
	StudioLost,
	type StudioSystem,
	Studios,
	type StudioTimes,
	type Target,
} from "./studios";
import { isPlayChanging } from "./system";

/** Stands in for Roblox Studio and Windows. A test decides what crashes and when. */
class FakePc {
	readonly running = new Map<
		number,
		{
			startedAt: number;
			studioId: string;
			placeId?: number;
			file?: string;
			isFrozen?: boolean;
			isAsleep?: boolean;
			isShown?: boolean;
		}
	>();
	readonly calls: string[] = [];
	readonly starts: number[] = [];
	readonly muted = new Set<number>();
	readonly redrawn: number[] = [];
	isOpenToPrograms: boolean | null = true;
	/** Studio starts, but never says so. */
	isSilent = false;
	isAsking = false;
	readonly archived: string[] = [];
	/** Recovery copies that Studio would ask about, and when they were written. */
	readonly recovery = new Map<string, number>();
	/** The user works in whatever Studio is shown. */
	isUserIn = false;
	readonly isSuspended = new Set<number>();
	isSignedIn: boolean | null = true;
	isPlaying = false;
	/** Studio shows its start page, although its place was open. */
	isPlaceGone = false;
	/** After it slept, Studio needs this long to answer again. */
	wakesIn = 0;
	/** The game's server is gone then. */
	closesAt = 0;
	isInTheWay = false;
	canLetGo = false;
	letGo = 0;
	upload: "none" | "running" | "done" | "failed" | null = null;
	/** In GB. */
	memoryLeft = 50;
	/** Studio waits for a Play that never begins. */
	isStuck = false;
	#lastPid = 100;
	/** Calls of "slow" that haven't been answered. */
	readonly slow: (() => void)[] = [];

	add(studio: { placeId?: number; file?: string; age?: number } = {}) {
		this.#lastPid += 1;
		this.running.set(this.#lastPid, {
			startedAt: Date.now() - (studio.age ?? 0),
			studioId: `studio-${this.#lastPid}`,
			...studio,
		});
		return this.#lastPid;
	}

	get system(): StudioSystem {
		const edit = (pid: number, change: object) => {
			const studio = this.running.get(pid);
			if (studio) Object.assign(studio, change);
			return studio !== undefined;
		};
		return {
			isInstalled: () => true,
			isSignedIn: () => this.isSignedIn,
			isOpenToPrograms: () => this.isOpenToPrograms,
			start: () => {
				this.starts.push(Date.now());
				return this.add();
			},
			processes: () => [...this.running.keys()],
			info: (pid) => {
				const studio = this.running.get(pid);
				return studio && { startedAt: studio.startedAt, busyMs: 0, memory: 1 };
			},
			title: (pid) => `Place ${pid} - Roblox Studio`,
			hide: (pid) => void edit(pid, { isShown: false }),
			show: (pid) => void edit(pid, { isShown: true }),
			isVisible: (pid) => this.running.get(pid)?.isShown ?? false,
			isAsking: () => this.isAsking,
			showQuestions: () => {},
			pressPublish: () => {
				this.calls.push("publish");
				return true;
			},
			isForeground: (pid) =>
				this.isUserIn && (this.running.get(pid)?.isShown ?? false),
			archiveRecovery: (name, since, until = Number.POSITIVE_INFINITY) => {
				if (since > 0) this.archived.push(name);
				else if ((this.recovery.get(name) ?? until) < until) {
					this.recovery.delete(name);
					return [`Archived/${name}`];
				}
				return [];
			},
			isChanging: () => Date.now() < this.closesAt,
			uploadOf: () => this.upload,
			isInTheWay: () => this.isInTheWay && !this.canLetGo,
			letGo: () => void this.letGo++,
			questions: () => ["Lighting"],
			suspend: (pid) => {
				this.isSuspended.add(pid);
				return edit(pid, { isAsleep: true });
			},
			resume: (pid) => {
				const { startedAt = 0 } = this.running.get(pid) ?? {};
				setTimeout(() => {
					// Only if it wasn't frozen again meanwhile.
					if (this.running.get(pid)?.startedAt !== startedAt) return;
					if (!this.isSuspended.has(pid)) edit(pid, { isAsleep: false });
				}, this.wakesIn);
				this.isSuspended.delete(pid);
				if (this.wakesIn === 0) edit(pid, { isAsleep: false });
				return this.running.has(pid);
			},
			kill: (pid) => void this.running.delete(pid),
			mute: (pid, on) => {
				if (on) this.muted.add(pid);
				else this.muted.delete(pid);
			},
			letSound: (pid) => void this.muted.delete(pid),
			redraw: (pid) => void this.redrawn.push(pid),
			isAnswering: (pid) => !this.running.get(pid)?.isAsleep,
			memoryLeft: () => this.memoryLeft,
		};
	}

	get link(): StudioLink {
		const say = (text: string, failed = false): StudioAnswer => ({
			text,
			pictures: [],
			failed,
		});
		return {
			tools: async () => [],
			close: () => {},
			call: async (name, input, timeoutMs) => {
				if (name === "list_roblox_studios") {
					return say(
						JSON.stringify({
							studios: (this.isSilent ? [] : [...this.running.values()])
								.filter(({ isAsleep, isFrozen }) => !isAsleep && !isFrozen)
								.map(({ studioId, placeId, file }) => ({
									id: studioId,
									placeId,
									file,
								})),
						}),
					);
				}
				const studio = [...this.running.values()].find(
					({ studioId }) => studioId === input.studio_id,
				);
				if (!studio) return say("The studio_id is not connected", true);
				if (studio.isFrozen || studio.isAsleep) {
					await new Promise((resolve) => setTimeout(resolve, timeoutMs));
					throw new TookTooLong("Studio didn’t answer.");
				}
				this.calls.push(name);
				if (this.isPlaceGone && name !== "open_place") {
					return say("Place is not open", true);
				}
				if (name === "open_place") {
					this.isPlaceGone = false;
					Object.assign(studio, { placeId: input.place_id });
					return say(JSON.stringify({ studio_id: studio.studioId }));
				}
				if (name === "start_stop_play") {
					if (this.isStuck) return say("Start play hasn't finished yet", true);
					if (input.is_start && Date.now() < this.closesAt) {
						this.isStuck = true;
						await pause(timeoutMs);
						throw new TookTooLong("Studio didn’t answer.");
					}
					this.isPlaying = input.is_start === true;
					if (!this.isPlaying) this.closesAt = Date.now() + 60;
				}
				if (name === "get_studio_state") {
					return say(
						this.isPlaying
							? "Current Studio Mode: Play, Available DataModels: Client, Server"
							: "Current Studio Mode: Edit",
					);
				}
				if (
					name === "execute_luau" &&
					String(input.code).includes("ExecutePlayModeAsync")
				) {
					this.isPlaying = true;
					this.isStuck = false;
				}
				if (name === "slow") {
					await new Promise<void>((resolve) => this.slow.push(resolve));
				}
				return say("ok");
			},
		};
	}
}

const place = (placeId: number): Target => ({
	kind: "place",
	placeId,
	universeId: null,
	name: `Place ${placeId}`,
	projectId: "p",
});
const game = place(1);
const dungeon = place(2);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let pc: FakePc;
let studios: Studios;
let saved: SavedStudio[];
const times: Partial<StudioTimes> = {
	betweenStarts: 0,
	start: 300,
	openPlace: 300,
	sleepAfter: 100_000,
	closeAfter: 100_000,
	handOver: 100_000,
	waitForRoom: 300,
	signOfLife: 40,
	startPlay: 100,
	closeGame: 300,
	poll: 5,
	tick: 5,
};
const make = (change: Partial<StudioTimes> = {}) => {
	studios?.end();
	saved = [];
	studios = new Studios(
		pc.link,
		pc.system,
		{
			changed: () => {},
			save: (next) => {
				saved = next;
			},
		},
		{ ...times, ...change },
	);
	studios.begin([]);
};
const ping = (threadId: string, target = game) =>
	studios.use(
		threadId,
		target,
		async (studio) => (await studio.call("ping")).text,
	);
const only = () => {
	const [window] = studios.list();
	if (!window) throw new Error("no Studio");
	return window;
};
const crash = () => pc.running.clear();

beforeEach(() => {
	pc = new FakePc();
	make();
});
afterEach(() => studios.end());

test("a place is opened once, hidden, and shared by turns", async () => {
	expect(await ping("a")).toBe("ok");
	expect(await ping("a")).toBe("ok");
	expect(pc.starts).toHaveLength(1);
	expect(only()).toMatchObject({
		state: "ready",
		isShown: false,
		threadId: "a",
	});

	let isIn = false;
	const second = ping("b").then(() => {
		isIn = true;
	});
	await pause(20);
	expect(isIn).toBe(false);
	expect(only().waiting).toEqual(["b"]);
	studios.release("a");
	await second;
	expect(only()).toMatchObject({ threadId: "b", waiting: [] });
	expect(pc.starts).toHaveLength(1);
});

test("Studios never start at the same time, however many are needed", async () => {
	make({ betweenStarts: 60 });
	await Promise.all([ping("a", game), ping("b", dungeon), ping("c", place(3))]);
	const [first = 0, second = 0, third = 0] = pc.starts;
	expect(second - first).toBeGreaterThanOrEqual(55);
	expect(third - second).toBeGreaterThanOrEqual(55);
});

test("a crash ends the running call at once, and the next one opens the place again", async () => {
	const running = studios.use("a", game, async (studio) => {
		studio.markUnsaved(true);
		return studio.call("slow");
	});
	await pause(60);
	crash();
	const error = await running.catch((reason) => reason);
	expect(error).toBeInstanceOf(StudioLost);
	expect(error.message).toContain("weren’t saved");
	expect(only()).toMatchObject({ state: "crashed", note: "Studio crashed." });
	expect(await ping("a")).toBe("ok");
	expect(only().state).toBe("ready");
	expect(pc.starts).toHaveLength(2);
});

test("the next Play waits until the last game is closed", async () => {
	await studios.use("a", game, async (studio) => {
		await studio.play(true);
		await studio.play(false);
		const said: string[] = [];
		await studio.play(true, (doing) => said.push(doing));
		expect(said[0]).toContain("last playtest to close");
		expect(said.at(-1)).toBe("Starting the game");
		expect(studio.isPlaying).toBe(true);
	});
	expect(pc.isStuck).toBe(false);
});

test("a Play that Studio lost starts anyway", async () => {
	await studios.use("a", game, async (studio) => {
		pc.isStuck = true;
		await studio.play(true);
		expect(studio.isPlaying).toBe(true);
	});
	expect(pc.isPlaying).toBe(true);
	expect(pc.running.size).toBe(1);
});

test("Studio's log says when Play is really over", () => {
	const stop =
		"stopPlaySoloImpl: PlaceStateTransitionStatus becomes StopPlaySolo";
	const start =
		"initiatePlaySolo: PlaceStateTransitionStatus becomes StartingPlayTest";
	const over = "PlaceStateTransitionStatus reset in StopPlaySolo";
	expect(isPlayChanging("")).toBe(false);
	expect(isPlayChanging(start)).toBe(true);
	expect(isPlayChanging([start, over, stop].join("\n"))).toBe(true);
	expect(isPlayChanging([start, over, stop, over].join("\n"))).toBe(false);
});

test("a frozen Studio is closed instead of being waited for", async () => {
	await ping("a");
	for (const studio of pc.running.values()) studio.isFrozen = true;
	const error = await studios
		.use("a", game, (studio) => studio.call("ping", {}, 30))
		.catch((reason) => reason);
	expect(error).toBeInstanceOf(StudioLost);
	expect(pc.running.size).toBe(0);
	expect(await ping("a")).toBe("ok");
});

test("a Studio that doesn't let the app in says which switch to turn on", async () => {
	pc.isOpenToPrograms = false;
	expect(studios.withStartPage(async () => "ok")).rejects.toThrow(
		"Enable Studio as MCP server",
	);
	expect(pc.starts).toHaveLength(0);

	// Nobody chose yet, so only trying shows it.
	pc.isOpenToPrograms = null;
	pc.isSilent = true;
	make({ startUnsure: 30 });
	const error = await ping("a").catch((reason) => reason);
	expect(error.message).toContain("Enable Studio as MCP server");
	expect(pc.starts).toHaveLength(1);
	expect(pc.running.size).toBe(0);
});

test("a hidden Studio makes no sound, and a shown one and the user's own do", async () => {
	make({ tick: 5 });
	const own = pc.add({ placeId: 9 });
	pc.muted.add(own);
	await ping("a");
	const pid = [...pc.running.keys()].find((id) => id !== own) ?? 0;
	await pause(30);
	expect([...pc.muted]).toEqual([pid]);
	await studios.change(studios.list()[0]?.id ?? "", "show");
	await pause(30);
	expect(pc.muted.size).toBe(0);
	await studios.change(studios.list()[0]?.id ?? "", "hide");
	expect([...pc.muted]).toEqual([pid]);
	studios.end();
	expect(pc.muted.size).toBe(0);
});

test("an agent can show the user its Studio, and opens the place for it", async () => {
	make({ tick: 5 });
	await studios.showFor("a", game);
	expect(only()).toMatchObject({ isShown: true, state: "ready" });
	expect(pc.redrawn.length).toBeGreaterThan(0);
	expect(await ping("a")).toBe("ok");
});

test("a sleeping Studio that wakes up slowly is shown, and doesn't fall asleep again", async () => {
	make({ sleepAfter: 20, tick: 5, signOfLife: 400 });
	await ping("a");
	studios.release("a");
	await pause(60);
	expect(only().state).toBe("asleep");
	pc.wakesIn = 120;
	await studios.change(only().id, "show");
	// At once, before it answers.
	expect(only()).toMatchObject({ state: "ready", isShown: true });
	await pause(250);
	expect(only()).toMatchObject({ state: "ready", isShown: true });
	expect(pc.running.size).toBe(1);
	expect(await ping("a")).toBe("ok");
	expect(pc.starts).toHaveLength(1);
});

test("an agent can wake a slow one too", async () => {
	make({ sleepAfter: 20, tick: 5, signOfLife: 400 });
	await ping("a");
	studios.release("a");
	await pause(60);
	pc.wakesIn = 120;
	expect(await ping("a")).toBe("ok");
	expect(pc.starts).toHaveLength(1);
});

test("a place that's gone from its Studio is opened again, and the call goes on", async () => {
	make({ loadPlace: 30 });
	await ping("a");
	pc.isPlaceGone = true;
	expect(await Promise.all([ping("a"), ping("a")])).toEqual(["ok", "ok"]);
	expect(pc.calls.filter((name) => name === "open_place")).toHaveLength(2);
	expect(pc.starts).toHaveLength(1);

	// Only slow: nothing is opened twice.
	make({ loadPlace: 400 });
	pc.isPlaceGone = false;
	await ping("a");
	const opened = pc.calls.filter((name) => name === "open_place").length;
	pc.isPlaceGone = true;
	setTimeout(() => {
		pc.isPlaceGone = false;
	}, 40);
	expect(await ping("a")).toBe("ok");
	expect(pc.calls.filter((name) => name === "open_place")).toHaveLength(opened);
});

test("an agent can open a place again, but not over what the user or a change needs", async () => {
	await ping("a");
	await studios.reopen("a", game, false);
	expect(pc.starts).toHaveLength(2);
	expect(pc.running.size).toBe(1);
	expect(await ping("a")).toBe("ok");
	await studios.use("a", game, async (studio) => studio.markUnsaved(true));
	await expect(studios.reopen("a", game, false)).rejects.toThrow("discard");
	await studios.change(only().id, "show");
	await expect(studios.reopen("a", game, true)).rejects.toThrow("screen");
	expect(pc.starts).toHaveLength(2);
});

test("a place that keeps crashing isn't opened forever", async () => {
	for (let count = 0; count < 3; count++) {
		await ping("a");
		crash();
		await pause(20);
	}
	expect(ping("a")).rejects.toThrow("stopped working 3 times");
});

test("an unused Studio sleeps, wakes up when it's needed, and closes later", async () => {
	make({ sleepAfter: 20, closeAfter: 120 });
	await ping("a");
	studios.release("a");
	await pause(50);
	expect(only().state).toBe("asleep");
	expect(await ping("a")).toBe("ok");
	expect(pc.starts).toHaveLength(1);
	studios.release("a");
	await pause(180);
	expect(studios.list()).toEqual([]);
	expect(pc.running.size).toBe(0);
});

test("changes that aren't saved keep a Studio from being closed", async () => {
	make({ sleepAfter: 10, closeAfter: 30 });
	await studios.use("a", game, async (studio) => studio.markUnsaved(true));
	studios.release("a");
	await pause(80);
	expect(only()).toMatchObject({ state: "asleep", isUnsaved: true });
	studios.end();
	// The user can still save it.
	expect([...pc.running.values()]).toMatchObject([
		{ isShown: true, isAsleep: false },
	]);
});

test("a Studio the user had open is never closed by itself", async () => {
	make({ sleepAfter: 10, closeAfter: 30 });
	await ping("a");
	studios.release("a");
	await studios.change(only().id, "show");
	await studios.change(only().id, "hide");
	await pause(80);
	expect(only()).toMatchObject({ state: "asleep", wasShown: true });
	expect(pc.archived).toEqual([]);
	studios.end();
	expect([...pc.running.values()]).toMatchObject([{ isShown: true }]);
});

test("recovery copies of the app's own Studios are put away, but not when something wasn't saved", async () => {
	await ping("a", game);
	await studios.use("a", dungeon, async (studio) => studio.markUnsaved(true));
	crash();
	await pause(30);
	expect(pc.archived).toEqual(["1"]);
	// The user knows what they close.
	await studios.openFor(place(3));
	const shown = studios.list().find(({ name }) => name === "Place 3");
	await studios.change(shown?.id ?? "", "close");
	expect(pc.archived).toEqual(["1", "3"]);
});

test("publishing happens in Studio, and not while an agent works or Studio asks something", async () => {
	await ping("a");
	const out = async () => 54;
	expect(studios.publish(game, out)).rejects.toThrow("agent is working");
	studios.release("a");
	pc.isAsking = true;
	const refused = await studios.publish(game, out).catch((e) => e.message);
	expect(refused).toContain("asks something");
	expect(only().isShown).toBe(true);
	expect(pc.calls).not.toContain("publish");
	pc.isAsking = false;
	await studios.change(only().id, "hide");
	expect(await studios.publish(game, out)).toBe(54);
	expect(pc.calls).toContain("publish");
	expect(only()).toMatchObject({ isShown: false, threadId: null });
});

test("Rojo is connected whenever a Studio opens, wakes up or is found again", async () => {
	let problem: string | null = null;
	const connected: string[] = [];
	const on = {
		changed: () => {},
		save: (next: SavedStudio[]) => {
			saved = next;
		},
		connect: async (_: unknown, { name }: Target) => {
			connected.push(name);
			return problem;
		},
	};
	const synced: Target = { ...game, rojo: "default.project.json" };
	const first = new Studios(pc.link, pc.system, on, times);
	first.begin([]);
	const run = async () => "ran";
	await first.use("a", synced, run);
	await first.use("a", synced, run);
	expect(connected).toHaveLength(1);
	first.release("a");
	const { id } = first.list()[0] as { id: string };
	await first.change(id, "sleep");
	problem = "Rojo didn’t connect.";
	await first.use("a", synced, run);
	expect(connected).toHaveLength(2);
	expect(first.list()[0]?.rojo).toEqual({ state: "failed", problem });
	expect(first.change(id, "sync")).rejects.toThrow("didn’t connect");
	problem = null;
	const next = new Studios(pc.link, pc.system, on, times);
	next.begin([...saved]);
	await next.use("b", synced, run);
	expect(next.list()[0]?.rojo?.state).toBe("connected");
	expect(next.connectedTo("default.project.json")).toEqual(["Place 1"]);
	next.rojoChanged("default.project.json", false);
	expect(next.list()[0]?.rojo?.state).toBe("off");
	// A file is only connected when the user asks for it.
	const file: Target = {
		kind: "file",
		path: "C:/game.rbxl",
		name: "game",
		projectId: "p",
		rojo: "file.project.json",
	};
	const count = connected.length;
	await next.use("b", file, run);
	expect(connected).toHaveLength(count);
	const own = next.list().find(({ name }) => name === "game");
	next.release("b");
	await next.change(own?.id ?? "", "sync");
	expect(next.connectedTo("file.project.json")).toEqual(["game"]);
	// A place without a Rojo project has nothing to connect.
	const before = connected.length;
	await next.use("b", dungeon, run);
	expect(connected).toHaveLength(before);
	first.end();
	next.end();
});

test("the user can save a Studio, also one that sleeps, and it may close afterwards", async () => {
	const kept: string[] = [];
	let problem = "";
	const own = new Studios(
		pc.link,
		pc.system,
		{
			changed: () => {},
			save: (next) => {
				saved = next;
			},
			keep: async (studio, { name }) => {
				if (problem) throw new Error(problem);
				kept.push(name);
				studio.markUnsaved(false);
			},
		},
		times,
	);
	own.begin([]);
	await own.use("a", game, async (studio) => studio.markUnsaved(true));
	own.release("a");
	const { id } = own.list()[0] as { id: string };
	await own.change(id, "show");
	await own.change(id, "hide");
	await own.change(id, "sleep");
	problem = "Roblox is down.";
	expect(own.change(id, "save")).rejects.toThrow("Roblox is down.");
	await pause(10);
	expect(own.list()[0]).toMatchObject({ isUnsaved: true, wasShown: true });
	problem = "";
	await own.change(id, "save");
	expect(kept).toEqual(["Place 1"]);
	expect(own.list()[0]).toMatchObject({ isUnsaved: false, wasShown: false });
	// What was saved is saved, but the user may go on in one that's on the screen.
	await own.change(id, "show");
	await own.change(id, "save");
	expect(own.list()[0]).toMatchObject({ isShown: true, wasShown: false });
	pc.isUserIn = true;
	await own.change(id, "save");
	await pause(20);
	expect(own.list()[0]).toMatchObject({ wasShown: true });
	// It's still on the screen when the app comes back.
	const next = new Studios(
		pc.link,
		pc.system,
		{ changed: () => {}, save: () => {} },
		times,
	);
	next.begin([...saved]);
	expect(next.list()[0]?.isShown).toBe(true);
	own.end();
	next.end();
});

test("when the app closes, everything is saved and closed, or nothing is", async () => {
	const kept: string[] = [];
	let problem = "";
	const own = new Studios(
		pc.link,
		pc.system,
		{
			changed: () => {},
			save: () => {},
			keep: async (studio, { name }) => {
				if (problem) throw new Error(problem);
				kept.push(name);
				studio.markUnsaved(false);
			},
		},
		times,
	);
	own.begin([]);
	const mine = pc.add({ placeId: 9 });
	await own.use("a", game, async (studio) => studio.markUnsaved(true));
	await own.use("a", dungeon, async () => {});
	own.release("a");
	problem = "Roblox is down.";
	const refused = await own.closeAll(true).catch((error) => error.message);
	expect(refused).toContain("“Place 1” wasn’t saved. Roblox is down.");
	expect(pc.running.size).toBe(3);
	problem = "";
	await own.closeAll(true);
	expect(kept).toEqual(["Place 1"]);
	// The user's own Studio stays.
	expect([...pc.running.keys()]).toEqual([mine]);
	// Without saving, one that's still starting doesn't come back either.
	const starting = own.use("b", place(3), async () => "opened");
	starting.catch(() => {});
	while (pc.running.size < 2) await pause(1);
	own.release("b");
	await own.closeAll(false);
	expect(starting).rejects.toThrow();
	expect(kept).toHaveLength(1);
	expect([...pc.running.keys()]).toEqual([mine]);
	own.end();
});

test("nothing is published while the scripts in Studio are different", async () => {
	const synced: Target = { ...game, rojo: "default.project.json" };
	const out = async () => 54;
	const refused = await studios
		.publish(synced, out, { sync: async () => "1 script isn’t the same." })
		.catch((error) => error.message);
	expect(refused).toBe("Nothing was published. 1 script isn’t the same.");
	expect(pc.calls).not.toContain("publish");
	expect(only()).toMatchObject({ isShown: false, threadId: null, note: null });
	expect(await studios.publish(synced, out, { sync: async () => null })).toBe(
		54,
	);
	expect(pc.calls).toContain("publish");
});

test("a Studio that holds the keyboard or asks something is never frozen", async () => {
	make({ sleepAfter: 20, tick: 5, signOfLife: 400 });
	pc.isAsking = true;
	await ping("a");
	studios.release("a");
	await pause(150);
	expect(only().state).toBe("ready");
	expect(studios.questionsOf(game)).toEqual(["Lighting"]);
	pc.isAsking = false;
	pc.isInTheWay = true;
	await pause(150);
	expect(only().state).toBe("ready");
	expect(pc.letGo).toBeGreaterThan(0);
	pc.isInTheWay = false;
	while (only().state !== "asleep") await pause(5);
	// It got in the way of the user's own Studio while it slept.
	pc.isInTheWay = true;
	while (only().state === "asleep") await pause(5);
	expect(only()).toMatchObject({ state: "ready", isShown: false });
});

test("an agent closes a place, but not with changes or on the user's screen", async () => {
	await studios.use("a", game, async (studio) => studio.markUnsaved(true));
	expect(studios.closeFor("a", game, false)).rejects.toThrow("aren't saved");
	expect(studios.closeFor("b", game, true)).rejects.toThrow("Another agent");
	await studios.closeFor("a", game, true);
	expect(pc.running.size).toBe(0);
	expect(studios.list()).toEqual([]);
});

test("an agent publishes from the Studio it has, and the window goes away once it's on its way", async () => {
	await ping("a");
	const shown: boolean[] = [];
	const out = async (upload: () => string | null) => {
		for (const next of ["none", "running", "done"] as const) {
			pc.upload = next;
			upload();
			shown.push(only()?.isShown ?? false);
		}
		return 7;
	};
	expect(studios.publish(game, out)).rejects.toThrow("An agent is working");
	expect(await studios.publish(game, out, { by: "a" })).toBe(7);
	expect(shown).toEqual([true, false, false]);
	expect(only()).toMatchObject({ threadId: "a", isShown: false });
});

test("a save goes on by itself, and the next one in that place waits for it", async () => {
	const done: string[] = [];
	let finish = () => {};
	await studios.use("a", game, async () => {
		void studios.saveSoon(
			game,
			() =>
				new Promise<void>((resolve) => {
					finish = () => {
						done.push("saved");
						resolve();
					};
				}),
		);
	});
	expect(only()?.note).toBe("Saving to Roblox");
	studios.release("a");
	const next = studios.use("b", game, async () => void done.push("next"));
	await pause(20);
	expect(done).toEqual([]);
	finish();
	await next;
	expect(done).toEqual(["saved", "next"]);
	expect(only()).toMatchObject({ note: null, threadId: "b" });
});

test("Studio only updates while nobody needs one, and nothing opens meanwhile", async () => {
	await ping("a");
	let isUpdating = false;
	const update = async () => {
		isUpdating = true;
		expect(pc.running.size).toBe(0);
		await pause(30);
		isUpdating = false;
	};
	expect(studios.whileClosed(update)).rejects.toThrow("“Place 1”");
	studios.release("a");
	const done = studios.whileClosed(update);
	await studios.use("b", dungeon, async () => expect(isUpdating).toBe(false));
	await done;
	const own = pc.add({ placeId: 9 });
	studios.release("b");
	expect(studios.whileClosed(update)).rejects.toThrow("closed");
	expect(pc.running.has(own)).toBe(true);
});

test("only so many are awake: an idle one sleeps for the next", async () => {
	studios.setLimits({ maxStudios: 1, studiosSleep: true });
	await ping("a", game);
	studios.release("a");
	expect(await ping("b", dungeon)).toBe("ok");
	expect(studios.list().map(({ name, state }) => `${name} ${state}`)).toEqual([
		"Place 1 asleep",
		"Place 2 ready",
	]);
});

test("nothing starts while Studio is signed out", async () => {
	pc.isSignedIn = false;
	expect(ping("a")).rejects.toThrow("signed out");
	await pause(20);
	expect(pc.starts).toEqual([]);
});

test("a Studio the user opened is used, and never hidden, frozen or closed", async () => {
	make({ sleepAfter: 5, closeAfter: 10 });
	pc.add({ placeId: 1, age: 100_000 });
	expect(await ping("a")).toBe("ok");
	expect(pc.starts).toEqual([]);
	expect(only()).toMatchObject({ isManaged: false, isShown: true });
	studios.release("a");
	await pause(60);
	expect([...pc.running.values()][0]?.isAsleep).toBeUndefined();
	studios.end();
	expect(pc.running.size).toBe(1);
});

test("stopping an agent takes it out of the queue", async () => {
	await ping("a");
	const waiting = ping("b").catch((reason) => reason.message);
	await pause(10);
	studios.release("b");
	expect(await waiting).toBe("Stopped.");
	expect(only()).toMatchObject({ threadId: "a", waiting: [] });
});

test("a Thread that forgot its Studio passes it on", async () => {
	make({ handOver: 30 });
	await ping("a");
	expect(await ping("b")).toBe("ok");
	expect(only().threadId).toBe("b");
});

test("Studios that were open when the app closed are found again", async () => {
	await ping("a");
	const before = [...saved];
	const [pid] = pc.running.keys();
	const next = new Studios(
		pc.link,
		pc.system,
		{ changed: () => {}, save: () => {} },
		times,
	);
	next.begin([
		...before,
		// Another program has this process id by now.
		...before.map((studio) => ({ ...studio, target: dungeon, startedAt: 5 })),
	]);
	expect(next.list().map(({ name }) => name)).toEqual(["Place 1"]);
	expect(await next.use("b", game, async () => "used")).toBe("used");
	expect(pc.starts).toHaveLength(1);
	expect([...pc.running.keys()]).toEqual([pid as number]);
	next.end();
});

test("looking needs no turn, and never opens a Studio", async () => {
	const look = async (studio: {
		call(name: string): Promise<{ text: string }>;
	}) => (await studio.call("ping")).text;
	expect(await studios.peek(game, look)).toBeUndefined();
	expect(pc.starts).toHaveLength(0);
	await ping("a");
	expect(await studios.peek(game, look)).toEqual({ result: "ok" });
	expect(only()).toMatchObject({ threadId: "a", waiting: [] });
	expect(studios.about(game)).toMatchObject({ threadId: "a", isShown: false });
});

test("a place with nothing to save counts as saved, also after the user saw it", async () => {
	await ping("a");
	await studios.showFor("a", game);
	await studios.hideFor(game);
	expect(studios.reopen("a", game, false)).rejects.toThrow("aren't saved");
	await studios.use("a", game, async (studio) => studio.markUnsaved(false));
	await studios.reopen("a", game, false);
	expect(only().state).toBe("ready");
});

test("a window on the user's screen only closes once they said yes", async () => {
	await ping("a");
	await studios.showFor("a", game);
	expect(studios.closeFor("a", game, true)).rejects.toThrow("Ask them first");
	await studios.closeFor("a", game, true, true);
	expect(studios.list()).toHaveLength(0);
});

test("a Studio that was closed is gone from the list, also while its agent works on", async () => {
	await ping("a");
	await studios.change(only().id, "close");
	expect(studios.list()).toEqual([]);
	// The agent still knows its place, and opens it again when it needs it.
	expect(studios.heldBy("a")).toEqual([game]);
	expect(await ping("a")).toBe("ok");
	expect(only().state).toBe("ready");
	// The same when the user closes its window.
	await studios.showFor("a", game);
	crash();
	await pause(20);
	expect(studios.list()).toEqual([]);
	studios.release("a");
	await pause(20);
	expect(studios.heldBy("a")).toEqual([]);
});

test("one that crashed says so, until the user closes it", async () => {
	await ping("a");
	crash();
	await pause(20);
	expect(only()).toMatchObject({ state: "crashed", note: "Studio crashed." });
	await studios.change(only().id, "close");
	expect(studios.list()).toEqual([]);
});

test("the user's own Studio is gone from the list once they close it", async () => {
	pc.add({ placeId: 1, age: 100_000 });
	await ping("a");
	expect(only().isManaged).toBe(false);
	crash();
	await pause(20);
	expect(studios.list()).toEqual([]);
	expect(await ping("a")).toBe("ok");
	expect(only().isManaged).toBe(true);
});

test("Studio never asks about recovery copies, but one that's in use stays", async () => {
	pc.recovery.set("1", Date.now() - 1000);
	await ping("a", game);
	expect(pc.recovery.size).toBe(0);
	// The user's own Studio may be writing this one.
	pc.add({ placeId: 9, age: 50_000 });
	pc.recovery.set("2", Date.now() - 1000);
	await ping("a", dungeon);
	expect(pc.recovery.size).toBe(1);
});

test("a place that was published can be closed", async () => {
	await ping("a");
	await studios.showFor("a", game);
	await studios.hideFor(game);
	await studios.publish(game, async () => 1, { by: "a" });
	await studios.closeFor("a", game, false);
	expect(pc.running.size).toBe(0);
});

test("a save counts when Roblox got it, whatever Studio answered", async () => {
	await studios.use("a", game, async (studio) => {
		pc.upload = "failed";
		expect(await studio.arrived(0)).toBe(false);
		pc.upload = "running";
		setTimeout(() => {
			pc.upload = "done";
		}, 20);
		expect(await studio.arrived(0)).toBe(true);
	});
});

test("Rojo is connected again when it stopped while an agent used the Studio", async () => {
	const connected: string[] = [];
	const own = new Studios(
		pc.link,
		pc.system,
		{
			changed: () => {},
			save: () => {},
			connect: async (_, { rojo = "" }) => {
				connected.push(rojo);
				return null;
			},
		},
		times,
	);
	const run = async () => "ran";
	const synced: Target = { ...game, rojo: "old.project.json" };
	await own.use("a", synced, async () => {
		own.rojoChanged("old.project.json", true);
	});
	expect(own.rojoOf(synced)?.state).toBe("off");
	await Promise.all([own.use("a", synced, run), own.use("a", synced, run)]);
	expect(own.rojoOf(synced)?.state).toBe("connected");
	expect(connected).toEqual(["old.project.json", "old.project.json"]);
	// The place gets its scripts from another Rojo project now.
	const moved: Target = { ...game, rojo: "new.project.json" };
	await own.use("a", moved, run);
	expect(own.connectedTo("new.project.json")).toEqual(["Place 1"]);
	expect(connected.at(-1)).toBe("new.project.json");
	// Looking works beside it again once it's connected.
	expect(await own.peek(moved, run)).toEqual({ result: "ran" });
	own.end();
});

test("a Studio the user opened says that Rojo isn't the app's there", async () => {
	pc.add({ placeId: 1, age: 100_000 });
	await ping("a", { ...game, rojo: "default.project.json" });
	expect(studios.rojoOf(game)).toMatchObject({ isManaged: false });
});

test("whoever waits for a place gets it at once when its Studio is closed", async () => {
	await ping("a");
	const waiting = ping("b");
	await pause(10);
	await studios.closeFor("a", game, true);
	expect(await waiting).toBe("ok");
	expect(only().threadId).toBe("b");
	expect(pc.starts).toHaveLength(2);
});

test("a turn that nobody needs anymore opens nothing", async () => {
	await ping("a");
	const waiting = studios.use(
		"b",
		game,
		async () => "ran",
		() => false,
	);
	await pause(10);
	await studios.closeFor("a", game, true);
	expect(await waiting).toBeUndefined();
	expect(pc.starts).toHaveLength(1);
	studios.release("b");
	await pause(20);
	expect(studios.list()).toEqual([]);
});

test("one that finds no room doesn't add its wait to the ones behind it", async () => {
	studios.setLimits({ maxStudios: 1, studiosSleep: true });
	const busy = studios.use("a", game, (studio) => studio.call("slow"));
	await pause(40);
	const from = Date.now();
	const others = await Promise.allSettled([
		ping("b", dungeon),
		ping("c", place(3)),
		ping("d", place(4)),
	]);
	expect(others.map(({ status }) => status)).toEqual(
		Array.from({ length: 3 }, () => "rejected"),
	);
	// Each waits 300 ms for room, and all of them at the same time.
	expect(Date.now() - from).toBeLessThan(800);
	for (const answer of pc.slow) answer();
	await busy;
});

test("no Studio is added when memory runs out, and one that nobody needs makes room", async () => {
	await ping("a");
	pc.memoryLeft = 3;
	const error = await ping("b", dungeon).catch((reason) => reason);
	expect(error.message).toContain("only 3.0 GB of memory left");
	// The one that's open goes on.
	expect(await ping("a")).toBe("ok");
	studios.release("a");
	expect(await ping("b", dungeon)).toBe("ok");
	expect(studios.list().map(({ name }) => name)).toEqual(["Place 2"]);
});
