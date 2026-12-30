import { randomUUID } from "node:crypto";
import { cpus } from "node:os";
import type {
	Place,
	StudioAction,
	StudioState,
	StudioWindow,
} from "@kubyx-studio/api/contract";
import { openScriptLuau } from "./luau";
import {
	type StudioAnswer,
	type StudioLink,
	type StudioToolInfo,
	TookTooLong,
} from "./studio-mcp";
import type { Upload } from "./system";
import type { ProcessInfo } from "./windows";

/** What can be open in a Studio. */
export type Target = {
	name: string;
	projectId: string | null;
	/** The Rojo project that keeps its scripts up to date, as a full path. */
	rojo?: string;
} & (
	| { kind: "place"; placeId: number; universeId: number | null }
	| {
			kind: "file";
			path: string;
			/** A copy to work in, so scripts come in like into a place on Roblox. */
			isCopy?: boolean;
	  }
);

export const keyOf = (target: Target) =>
	target.kind === "place"
		? `place:${target.placeId}`
		: `file:${target.path.replaceAll("\\", "/").toLowerCase()}`;

/** What the computer does with Studio's processes. Tests have their own. */
export type StudioSystem = {
	isInstalled(): boolean;
	isSignedIn(): boolean | null;
	/** Studio's own switch for programs like this one. `null` when nobody chose yet. */
	isOpenToPrograms(): boolean | null;
	/** Starts a Studio without a place and gives its process id. */
	start(): number;
	processes(): number[];
	info(pid: number): ProcessInfo | undefined;
	/** The title of its main window. */
	title(pid: number): string;
	hide(pid: number): void;
	show(pid: number): void;
	isVisible(pid: number): boolean;
	/** Studio waits for an answer in a dialog. */
	isAsking(pid: number): boolean;
	/** The titles of those dialogs. */
	questions(pid: number): string[];
	/** It's in front, or shares the keyboard with another Studio. Frozen like that, it would hold the other one up. */
	isInTheWay(pid: number): boolean;
	/** Ends what it shares with other Studios. */
	letGo(pid: number): void;
	/** Brings those dialogs up, if they were hidden with the window. */
	showQuestions(pid: number): void;
	/** Presses Studio's own shortcut for publishing. Only works while it's in front. */
	pressPublish(pid: number): boolean;
	/** How far it is with sending its place to Roblox since then. `null` when that can't be known. */
	uploadOf(startedAt: number, since: number): Upload | null;
	/** The user works in one of its windows right now. */
	isForeground(pid: number): boolean;
	/** Puts away the recovery copies of a place that were written between then and `until`. Answers where they are now. */
	archiveRecovery(name: string, since: number, until?: number): string[];
	/** Whether Play is still starting or stopping in the Studio that started then. `null` when nobody knows. */
	isChanging(startedAt: number): boolean | null;
	suspend(pid: number): boolean;
	resume(pid: number): boolean;
	kill(pid: number): void;
	/** Turns the sound of a Studio off or on. Does nothing while it makes none. */
	mute(pid: number, on: boolean): void;
	/** Gives a Studio its sound back for good, before the app lets go of it. */
	letSound(pid: number): void;
	/** Draws its windows anew. One that was hidden while it slept can stay white. */
	redraw(pid: number): void;
	/** Whether it reacts to Windows at all, which takes a moment after it slept. */
	isAnswering(pid: number): boolean;
	/** How much more memory programs can ask Windows for, in GB. */
	memoryLeft?(): number;
};

/** What the app remembers about its Studios, to find them again after it was closed. */
export type SavedStudio = {
	target: Target;
	pid: number;
	startedAt: number;
	studioId: string;
	isUnsaved: boolean;
	wasShown?: boolean;
};

export type StudioTimes = typeof defaultTimes;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const defaultTimes = {
	/** Two Studios that start at once both renew the saved login, and that signs the user out. */
	betweenStarts: 60 * SECOND,
	start: 90 * SECOND,
	/** The same, when it isn't sure that Studio lets the app in at all. */
	startUnsure: 45 * SECOND,
	openPlace: 3 * MINUTE,
	/** How long a Studio that nobody uses stays awake. */
	sleepAfter: MINUTE,
	closeAfter: 15 * MINUTE,
	/** A Thread that has a Studio but stopped using it gives it to the next one. */
	handOver: 2 * MINUTE,
	waitForRoom: 15 * MINUTE,
	/** The user looks at an empty list meanwhile. */
	waitForStartPage: 20 * SECOND,
	/** After it slept, its window gets this long to react before it's shown anyway. */
	answer: 5 * SECOND,
	/** Studio is asked for a sign of life this long before it counts as frozen. */
	signOfLife: 15 * SECOND,
	startPlay: 2 * MINUTE,
	/** A place that's on its way to Roblox although Studio gave no good answer. */
	arrive: 3 * MINUTE,
	/** A game may take 30 seconds to close, and a little more. */
	closeGame: 45 * SECOND,
	/** A place that isn't open may still be loading for this long. */
	loadPlace: 20 * SECOND,
	/** So long the app waits for that when it closes. */
	endGame: 6 * SECOND,
	poll: 500,
	tick: SECOND,
};

/** A Studio with a large place takes up to ten. Below this, Windows may end any program. In GB. */
const ENOUGH_MEMORY = 6;

const CRASHES = 3;
const CRASH_TIME = 10 * MINUTE;

/** What `connect` answers when the user doesn't want Rojo for this place right now. */
export const ROJO_OFF = "off";

/** Studio is gone, so whatever ran in it is lost. */
export class StudioLost extends Error {}

const problems = {
	signedOut:
		"Roblox Studio is signed out, so no place can be opened. Only the user can sign in: ask them to open Roblox Studio and sign in, and do work that doesn't need Studio meanwhile.",
	notInstalled: "Roblox Studio isn't installed on this computer.",
	stopped: "Stopped.",
	notLetIn:
		"Roblox Studio doesn’t let Kubyx Studio in yet. Open any place in Studio, open the Assistant, choose Manage MCP Servers in its “…” menu, and turn on “Enable Studio as MCP server”. Then close Studio and try again.",
};

type Waiting = {
	threadId: string;
	resolve: () => void;
	reject: (error: Error) => void;
};

type Window = {
	id: string;
	target: Target;
	/** It only asks Roblox something, and never opens a place. */
	isStartPage?: boolean;
	isManaged: boolean;
	state: StudioState;
	since: number;
	note: string | null;
	isShown: boolean;
	isUnsaved: boolean;
	/** The user had it open, and may have changed something in it. */
	wasShown: boolean;
	/** When the user was last seen working in its window. */
	touchedAt?: number;
	/** Closed on purpose. Its Thread keeps the place, but there's nothing left to show. */
	isClosed?: boolean;
	pid?: number;
	startedAt?: number;
	studioId?: string;
	/** Rejects when this Studio is gone. */
	gone: Promise<never>;
	lose: (error: Error) => void;
	opening?: Promise<void>;
	/** Calls that run right now. */
	active: number;
	/** The Thread that had it is done, except for a call that still runs. */
	isLeaving: boolean;
	lastUsed: number;
	/** When Play was stopped the last time. */
	stoppedAt?: number;
	threadId: string | null;
	waiting: Waiting[];
	crashes: number[];
	rojo: StudioWindow["rojo"];
	/** Rojo was connected, and stopped by itself. A file only gets its connection back when it had one. */
	hadRojo?: boolean;
	/** Lines its output had before, without their numbers. */
	known: Set<string>;
	/** Rojo is being connected again in a Studio that was open already. */
	connecting?: Promise<void>;
	/** Its place is being opened again. */
	reopening?: Promise<void>;
	/** Its place is on the way to Roblox, and nobody waits for it. */
	saving?: Promise<void>;
};

type Listed = {
	id: string;
	name?: string | null;
	file?: string | null;
	placeId?: number;
	place_id?: number;
	mode?: string;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function newLife() {
	let lose = (_: Error) => {};
	const gone = new Promise<never>((_, reject) => {
		lose = reject;
	});
	// Nobody may be listening when it happens.
	gone.catch(() => {});
	return { gone, lose };
}

const isNotThere = (text: string) =>
	/is not connected|No Roblox Studio instances/i.test(text);
/** Play is just starting or stopping. The call never reached Studio, so it can be made again. */
const isBetween = (text: string) => /Target is not reachable/i.test(text);

/** What Studio calls the recovery copies of a place. */
const recoveryName = (target: Target) =>
	target.kind === "place"
		? String(target.placeId)
		: (target.path.split(/[\\/]/).at(-1) ?? "").replace(/\.rbxlx?$/i, "");

/** Studio runs, but shows its start page. The place was closed, or it's still on its way on a slow PC. */
const isPlaceGone = (text: string) => /^\W*Place is not open/i.test(text);

/** Plays the way a test does. Studio's own tool for it stays stuck once a start got lost. */
const START_PLAY = `task.spawn(function()
	game:GetService("StudioTestService"):ExecutePlayModeAsync({})
end)`;

/** A Studio that a Thread holds, with its place open. */
export class OpenStudio {
	constructor(
		private readonly studios: Studios,
		private readonly window: Window,
	) {}

	get isPlaying() {
		return this.window.state === "playing";
	}

	get name() {
		return this.window.target.name;
	}

	/** What its output said in earlier playtests. */
	get known() {
		return this.window.known;
	}

	call(
		name: string,
		input: Record<string, unknown> = {},
		timeoutMs = MINUTE,
	): Promise<StudioAnswer> {
		return this.studios.call(this.window, name, input, timeoutMs);
	}

	/** Starts or stops Play. */
	async play(isOn: boolean, tell: (doing: string) => void = () => {}) {
		if (this.isPlaying === isOn) return;
		if (isOn) {
			await this.settled(tell);
			tell("Starting the game");
			await this.studios.startPlay(this.window);
			return;
		}
		// Studio refuses it for a moment when the game has only just begun.
		for (let tries = 1; ; tries++) {
			const { text, failed } = await this.call(
				"start_stop_play",
				{ is_start: false },
				2 * MINUTE,
			);
			if (!failed || /already|not (in|running)/i.test(text)) break;
			if (tries === 10) throw new Error(text);
			await pause(SECOND);
		}
		this.studios.stopped(this.window);
	}

	/** Waits until the last Play is really over. Studio says so too early, and loses what it's asked meanwhile. */
	settled(tell?: (doing: string) => void) {
		return this.studios.settled(this.window, tell);
	}

	/** The place has changes that would be lost with this Studio. Or it was saved, with everything from before `since`. */
	markUnsaved(isUnsaved: boolean, since?: number) {
		this.studios.markUnsaved(this.window, isUnsaved, since);
	}

	/** Connects Rojo if it isn't anymore, such as after it stopped. */
	connect() {
		return this.studios.connectAgain(this.window);
	}

	/** Whether Roblox got the place after all, whatever Studio answered. Waits while it's still on its way. */
	arrived(since: number) {
		return this.studios.arrived(this.window, since);
	}
}

/**
 * Every Roblox Studio on this computer. The app opens its own ones hidden, one for each place. It puts them to sleep when
 * nobody needs them, shares them between Threads, and opens them again when they crash. It never hides, freezes or closes
 * a Studio the user opened.
 */
export class Studios {
	readonly #windows = new Map<string, Window>();
	readonly #times: StudioTimes;
	/** Processor time at the last look, for the user's own Studios too. */
	readonly #looks = new Map<
		number,
		{ at: number; busyMs: number; processor: number }
	>();
	/** The user's own Studios keep the same id while they're open. */
	readonly #others = new Map<number, { id: string; since: number }>();
	#turn: Promise<unknown> = Promise.resolve();
	#timer: ReturnType<typeof setInterval> | undefined;
	#limits = { maxStudios: 3, studiosSleep: true };
	/** The app closes, so nothing new may start. */
	#isClosing = false;

	constructor(
		private readonly link: StudioLink,
		private readonly system: StudioSystem,
		private readonly on: {
			changed: () => void;
			save: (saved: SavedStudio[]) => void;
			/** The place is open, so its scripts can come in. Answers with what went wrong, if anything did. */
			connect?: (studio: OpenStudio, target: Target) => Promise<string | null>;
			/** Recovery copies of a place were put away, so Studio doesn't ask about them. */
			recovered?: (target: Target, files: string[]) => void;
			/** Saves the place, and keeps a copy of a file's older state. */
			keep?: (studio: OpenStudio, target: Target) => Promise<unknown>;
		},
		times: Partial<StudioTimes> = {},
	) {
		this.#times = { ...defaultTimes, ...times };
	}

	/** Finds the Studios again that were still open when the app closed. */
	begin(saved: SavedStudio[]) {
		for (const { target, pid, startedAt, studioId, ...flags } of saved) {
			const info = this.system.info(pid);
			// Windows gives old process ids to new programs.
			if (!info || Math.abs(info.startedAt - startedAt) > 2000) continue;
			this.system.resume(pid);
			const window = this.#newWindow(target);
			Object.assign(window, { pid, startedAt, studioId, ...flags });
			// One with changes was left on the screen, and the user may be in the middle of something there.
			window.isShown = this.system.isVisible(pid);
			this.setState(window, "ready");
			// Rojo stopped together with the app.
			void this.#connecting(
				window,
				this.#findAgain(window).then((isThere) =>
					isThere ? this.#connect(window) : undefined,
				),
			);
		}
		this.#timer = setInterval(() => this.#tick(), this.#times.tick);
		this.#timer.unref?.();
	}

	/** Closes the app's Studios. One with changes that aren't saved is shown instead, so nothing is lost. */
	end() {
		clearInterval(this.#timer);
		for (const window of this.#windows.values()) {
			if (!window.isManaged || !window.pid) continue;
			this.system.resume(window.pid);
			if (window.isUnsaved || window.wasShown || window.isShown) {
				this.system.letSound(window.pid);
				this.system.show(window.pid);
			} else this.#kill(window);
		}
		this.link.close();
	}

	setLimits(limits: { maxStudios: number; studiosSleep: boolean }) {
		this.#limits = limits;
	}

	// Using a Studio

	/** Runs something in the Studio that has this place open. Waits for its turn, and opens or wakes Studio first. */
	async use<Result>(
		threadId: string,
		target: Target,
		run: (studio: OpenStudio) => Promise<Result>,
		/** Asked once it's its turn. Without a need for it anymore, Studio isn't opened or woken for nothing. */
		isWanted: () => boolean = () => true,
	): Promise<Result> {
		const window = this.#windows.get(keyOf(target)) ?? this.#newWindow(target);
		await this.#hold(window, threadId);
		if (!isWanted()) return undefined as never;
		// A file the app copied itself is only known as one afterwards.
		const isCopyNow =
			target.kind === "file" &&
			target.isCopy === true &&
			!(window.target.kind === "file" && window.target.isCopy);
		// Something about it is known by now, or changed, such as which Rojo project belongs to it.
		if (
			target.rojo !== undefined &&
			(window.target.rojo !== target.rojo || isCopyNow)
		) {
			window.target = target;
			window.rojo = { state: "off", problem: null };
		}
		window.active += 1;
		try {
			await this.#prepare(window);
			if (window.rojo?.state === "off") await this.connectAgain(window);
			return await run(new OpenStudio(this, window));
		} finally {
			window.active -= 1;
			window.lastUsed = Date.now();
			if (window.isLeaving && window.active === 0) this.#passOn(window);
			this.on.changed();
		}
	}

	/**
	 * Runs something that only looks, beside whoever uses this Studio. Nothing when it isn't open and awake: then it's
	 * worth its turn.
	 */
	async peek<Result>(
		target: Target,
		run: (studio: OpenStudio) => Promise<Result>,
	): Promise<{ result: Result } | undefined> {
		const window = this.#windows.get(keyOf(target));
		if (
			!window?.studioId ||
			window.opening ||
			window.connecting ||
			(window.state !== "ready" && window.state !== "playing")
		) {
			return undefined;
		}
		// Whoever has it may go meanwhile, and then it mustn't fall asleep in the middle of this.
		window.active += 1;
		try {
			return { result: await run(new OpenStudio(this, window)) };
		} finally {
			window.active -= 1;
			if (window.isLeaving && window.active === 0) this.#passOn(window);
			this.on.changed();
		}
	}

	/** Who uses the Studio of a place, and what the app says about it. */
	about(target: Target) {
		const window = this.#windows.get(keyOf(target));
		return {
			threadId: window?.threadId ?? null,
			note: window?.note ?? null,
			isShown: Boolean(window?.isManaged && window.isShown),
		};
	}

	/** The Thread is done with every Studio it had, and doesn't wait for one anymore. */
	release(threadId: string) {
		for (const window of this.#windows.values()) {
			const waiting = window.waiting.filter(
				(entry) => entry.threadId === threadId,
			);
			window.waiting = window.waiting.filter(
				(entry) => entry.threadId !== threadId,
			);
			for (const { reject } of waiting) reject(new Error(problems.stopped));
			if (window.threadId !== threadId) continue;
			if (window.active > 0) window.isLeaving = true;
			else this.#passOn(window);
		}
		this.on.changed();
	}

	/** The places this Thread has a Studio for right now. */
	heldBy(threadId: string): Target[] {
		return [...this.#windows.values()]
			.filter((window) => window.threadId === threadId)
			.sort((a, b) => b.lastUsed - a.lastUsed)
			.map(({ target }) => target);
	}

	#hold(window: Window, threadId: string): Promise<void> {
		if (!window.threadId || window.threadId === threadId) {
			window.threadId = threadId;
			window.isLeaving = false;
			window.lastUsed = Date.now();
			this.on.changed();
			return Promise.resolve();
		}
		return new Promise((resolve, reject) => {
			window.waiting.push({ threadId, resolve, reject });
			this.on.changed();
		});
	}

	#passOn(window: Window) {
		const next = window.waiting.shift();
		window.threadId = next?.threadId ?? null;
		window.isLeaving = false;
		window.lastUsed = Date.now();
		const start = () => next?.resolve();
		// The next Thread begins in a Studio that isn't in the middle of somebody else's playtest.
		if (window.state === "playing" && window.isManaged) {
			void new OpenStudio(this, window)
				.play(false)
				.catch(() => {})
				.then(start);
		} else start();
		this.on.changed();
	}

	/** Asks Studio something. A call never waits forever, and a Studio that stopped answering is closed. */
	async call(
		window: Window,
		name: string,
		input: Record<string, unknown>,
		timeoutMs: number,
		tries = 0,
	): Promise<StudioAnswer> {
		const { gone, studioId } = window;
		if (!studioId) throw new StudioLost("Studio isn’t open.");
		window.lastUsed = Date.now();
		let answer: StudioAnswer;
		try {
			answer = await Promise.race([
				this.link.call(name, { ...input, studio_id: studioId }, timeoutMs),
				gone,
			]);
		} catch (error) {
			if (!(error instanceof TookTooLong)) throw error;
			if (await this.#answers(window)) {
				throw new TookTooLong(
					`${error.message} Studio itself still works, so only this call was given up.`,
				);
			}
			throw this.#froze(window);
		} finally {
			window.lastUsed = Date.now();
		}
		if (answer.failed) {
			// Studio's own tools begin errors with where in their code it happened.
			answer = {
				...answer,
				text: answer.text.replace(/^[^\S\n]*sabuiltin_\S*?:\d+: /gm, ""),
			};
		}
		if (
			answer.failed &&
			isPlaceGone(answer.text) &&
			name !== "open_place" &&
			!window.isStartPage
		) {
			// The call never ran, so it can be made again.
			if (!window.reopening && tries < 4) {
				window.reopening = this.#openAgain(window).finally(() => {
					window.reopening = undefined;
				});
			}
			if (window.reopening) {
				await window.reopening;
				return this.call(window, name, input, timeoutMs, 4);
			}
			throw this.#lost(window, "Studio lost its place, so the app closed it.");
		}
		if (!answer.failed || tries >= 4) return answer;
		if (isBetween(answer.text)) {
			await pause(this.#times.poll);
			return this.call(window, name, input, timeoutMs, tries + 1);
		}
		if (isNotThere(answer.text)) {
			if (await this.#findAgain(window)) {
				return this.call(window, name, input, timeoutMs, tries + 1);
			}
			throw this.#froze(window);
		}
		return answer;
	}

	/** Gets the place back into a Studio that runs without it. */
	async #openAgain(window: Window) {
		const { target, isManaged } = window;
		if (!isManaged) {
			throw new Error(
				`“${target.name}” isn't open anymore in the user's own Studio. Ask them to open it, or to close that Studio.`,
			);
		}
		if (await this.#isPlaceThere(window)) return;
		this.#tell(window, "Opening the place again");
		await this.#openPlace(window);
		await this.#isPlaceThere(window);
		window.isUnsaved = false;
		this.setState(window, "ready");
		this.#save();
	}

	/** Gives a place that's still loading some time. */
	async #isPlaceThere(window: Window) {
		const giveUp = Date.now() + this.#times.loadPlace;
		do {
			const { text } = await Promise.race([
				this.link.call(
					"execute_luau",
					{
						studio_id: window.studioId,
						datamodel_type: "Edit",
						code: "return true",
					},
					this.#times.signOfLife,
				),
				window.gone,
			]);
			if (!isPlaceGone(text)) return true;
			await Promise.race([pause(this.#times.poll), window.gone]);
		} while (Date.now() < giveUp);
		return false;
	}

	/** Closes the Studio of a place and opens it again, such as for a plugin that's new. The agent keeps it. */
	async reopen(
		threadId: string,
		target: Target,
		isDiscarding: boolean,
		/** The user said yes to closing what they see. */
		isAllowed = false,
	) {
		await this.use(threadId, target, async () => {
			const window = this.#windows.get(keyOf(target));
			if (!window?.isManaged) {
				throw new Error(
					"The user opened this Studio, so only they can close it.",
				);
			}
			if (window.isShown && !isAllowed) {
				throw new Error(
					"The user has this Studio on their screen right now. Ask them first.",
				);
			}
			window.isShown = false;
			if ((window.isUnsaved || window.wasShown) && !isDiscarding) {
				throw new Error(
					"The place may have changes that aren't saved. Save it with studio_save first, or say `discard` if they aren't needed.",
				);
			}
			await this.#restart(window, "This Studio was opened again.");
		});
	}

	async #restart(window: Window, why: string) {
		this.#kill(window, true);
		window.isUnsaved = false;
		window.wasShown = false;
		window.lose(new StudioLost(why));
		Object.assign(window, newLife());
		this.setState(window, "crashed");
		await this.#prepare(window);
	}

	/** The game's server may still save and close, although Studio shows the place again. */
	#isClosingGame({ startedAt, stoppedAt = 0, isManaged }: Window) {
		const known =
			isManaged && startedAt ? this.system.isChanging(startedAt) : null;
		return known ?? Date.now() - stoppedAt < 32 * SECOND;
	}

	async settled(window: Window, tell: (doing: string) => void = () => {}) {
		const giveUp = Date.now() + this.#times.closeGame;
		while (this.#isClosingGame(window) && Date.now() < giveUp) {
			tell("Waiting for the last playtest to close");
			window.lastUsed = Date.now();
			await Promise.race([pause(this.#times.poll), window.gone]);
		}
	}

	stopped(window: Window) {
		window.stoppedAt = Date.now();
		this.setState(window, "ready");
	}

	/** Starts Play, and gets it going again when Studio waits for a start that never came. */
	async startPlay(window: Window) {
		let problem: string;
		try {
			const { text, failed } = await this.call(
				window,
				"start_stop_play",
				{ is_start: true },
				this.#times.startPlay,
			);
			if (!failed || /already/i.test(text)) {
				this.setState(window, "playing");
				return;
			}
			problem = text;
		} catch (error) {
			if (!(error instanceof TookTooLong)) throw error;
			problem = error.message;
		}
		// It may have started without saying so. Otherwise Studio refuses every start after this one, until Play begins
		// some other way.
		if (!(await this.#isInPlay(window))) {
			await this.settled(window);
			await this.call(
				window,
				"execute_luau",
				{ datamodel_type: "Edit", code: START_PLAY },
				MINUTE,
			);
			const giveUp = Date.now() + this.#times.startPlay / 2;
			while (!(await this.#isInPlay(window))) {
				if (Date.now() > giveUp) {
					throw new Error(
						`The game didn’t start. ${problem} Look with studio_look whether the place is fine, and try once more.`,
					);
				}
				await pause(this.#times.poll);
			}
		}
		this.setState(window, "playing");
	}

	async #isInPlay(window: Window) {
		const { text } = await this.call(window, "get_studio_state", {}, 20_000);
		return /Studio Mode: Play/i.test(text) && /\bClient\b/.test(text);
	}

	tools(): Promise<StudioToolInfo[]> {
		return this.link.tools();
	}

	/** A Studio without a place, to ask Roblox about the user's games. It's closed right after. */
	async withStartPage<Result>(
		run: (call: StudioLink["call"]) => Promise<Result>,
	): Promise<Result> {
		const window = this.#newWindow({
			kind: "file",
			path: `start-page-${randomUUID()}`,
			name: "Looking up your games",
			projectId: null,
		});
		window.threadId = USER;
		window.isStartPage = true;
		try {
			await this.#keepHidden(window, () => this.#launch(window));
			return await run((name, input, timeoutMs) =>
				this.call(window, name, input, timeoutMs),
			);
		} finally {
			window.threadId = null;
			this.#close(window);
		}
	}

	/** What the hidden Studio of a place asks the user, or nothing. */
	questionsOf(target: Target) {
		const window = this.#windows.get(keyOf(target));
		return window?.pid && window.isManaged && !window.isShown
			? this.system.isAsking(window.pid)
				? this.system.questions(window.pid)
				: []
			: [];
	}

	/** Closes the Studio of a place that an agent doesn't need anymore. Its changes aren't lost by accident. */
	async closeFor(
		threadId: string,
		target: Target,
		isDiscarding: boolean,
		isAllowed = false,
	) {
		const window = this.#windows.get(keyOf(target));
		if (!window?.pid || !window.isManaged) {
			throw new Error(
				window && !window.isManaged
					? "The user opened this Studio, so only they can close it."
					: "This place isn't open in a Studio of the app.",
			);
		}
		if (window.threadId && window.threadId !== threadId) {
			throw new Error("Another agent uses this Studio right now.");
		}
		if (window.isShown && !isAllowed) {
			throw new Error(
				"The user has this Studio on their screen right now. Ask them first.",
			);
		}
		await window.saving;
		if ((window.isUnsaved || window.wasShown) && !isDiscarding) {
			throw new Error(
				"The place may have changes that aren't saved. Save it with studio_save first, or say `discard` if they aren't needed.",
			);
		}
		if (window.threadId === threadId) window.threadId = null;
		this.#close(window, true);
	}

	markUnsaved(window: Window, isUnsaved: boolean, since = Date.now()) {
		this.#noticeUser(window);
		// What the user did in it before is saved with it, or there was nothing to save. They may have gone on meanwhile.
		const wasShown =
			window.wasShown && (isUnsaved || (window.touchedAt ?? 0) >= since);
		if (window.isUnsaved === isUnsaved && window.wasShown === wasShown) return;
		window.wasShown = wasShown;
		window.isUnsaved = isUnsaved;
		this.#save();
		this.on.changed();
	}

	/** Only someone who works in its window can change something there. */
	#noticeUser(window: Window) {
		const { pid, isShown, isManaged } = window;
		if (!pid || !isShown || !isManaged || !this.system.isForeground(pid))
			return;
		window.touchedAt = Date.now();
		if (window.wasShown) return;
		window.wasShown = true;
		this.#save();
		this.on.changed();
	}

	async arrived(window: Window, since: number) {
		const { pid, startedAt } = window;
		if (!startedAt) return false;
		const giveUp = Date.now() + this.#times.arrive;
		for (;;) {
			const upload = this.system.uploadOf(startedAt, since);
			if (upload !== "running") return upload === "done";
			// It doesn't go on without its Studio.
			if (!pid || !this.system.info(pid) || Date.now() > giveUp) return false;
			await pause(this.#times.poll);
		}
	}

	// Opening, sleeping and closing

	#newWindow(target: Target): Window {
		const window: Window = {
			id: randomUUID(),
			target,
			isManaged: true,
			state: "waiting",
			since: Date.now(),
			note: null,
			isShown: false,
			isUnsaved: false,
			wasShown: false,
			...newLife(),
			active: 0,
			isLeaving: false,
			lastUsed: Date.now(),
			threadId: null,
			waiting: [],
			crashes: [],
			known: new Set(),
			rojo: target.rojo ? { state: "off", problem: null } : null,
		};
		this.#windows.set(keyOf(target), window);
		return window;
	}

	/** Makes sure the place is open and Studio is awake. */
	async #prepare(window: Window) {
		await window.connecting;
		// What changes meanwhile might be missing from what's saved.
		await window.saving;
		window.opening ??= this.#keepHidden(window, () =>
			this.#openOrWake(window),
		).finally(() => {
			window.opening = undefined;
		});
		await window.opening;
	}

	/** Studio shows a window several times while it starts. It's gone again before anyone notices. */
	async #keepHidden(window: Window, run: () => Promise<void>) {
		const timer = setInterval(() => {
			if (window.pid && window.isManaged && !window.isShown) {
				this.system.hide(window.pid);
			}
		}, 25);
		try {
			await run();
		} finally {
			clearInterval(timer);
		}
	}

	async #openOrWake(window: Window) {
		if (window.pid && !this.#isAlive(window)) this.#crashed(window);
		if (window.state === "asleep") {
			await this.#roomFor(window);
			await this.#wake(window);
			await this.#connect(window);
		}
		if (window.state === "ready" || window.state === "playing") return;
		const recent = window.crashes.filter((at) => at > Date.now() - CRASH_TIME);
		if (recent.length >= CRASHES) {
			throw new Error(
				`Studio stopped working ${recent.length} times in the last ten minutes with “${window.target.name}”. Don't try again right away. Do other work, or tell the user what you did when it happened.`,
			);
		}
		if (await this.#borrow(window)) return;
		for (let attempt = 1; ; attempt++) {
			try {
				await this.#launch(window);
				await this.#openPlace(window);
				break;
			} catch (error) {
				this.#kill(window);
				const isWorthIt =
					error instanceof StudioLost || error instanceof TookTooLong;
				if (!isWorthIt || attempt === 2) {
					window.note = error instanceof Error ? error.message : String(error);
					this.setState(window, "crashed");
					throw error;
				}
			}
		}
		this.setState(window, "ready");
		this.#save();
		await this.#connect(window);
	}

	/** Makes sure the scripts from the Project's files come in. It never touches a Studio the user opened. */
	async #connect(window: Window, run = this.on.connect, isAsked = false) {
		const { target, isManaged, state } = window;
		if (!target.rojo || !run || !isManaged || state !== "ready") return;
		// A file may be an older copy or a test, so nothing changes in it unless the user asks.
		if (target.kind === "file" && !target.isCopy && !isAsked) return;
		if (window.rojo?.state !== "connected") {
			window.rojo = { state: "connecting", problem: null };
			this.on.changed();
		}
		window.active += 1;
		try {
			const problem = await run(new OpenStudio(this, window), target);
			window.rojo =
				problem === ROJO_OFF
					? { state: "off", problem: null }
					: { state: problem === null ? "connected" : "failed", problem };
		} finally {
			window.active -= 1;
			window.lastUsed = Date.now();
			if (window.isLeaving && window.active === 0) this.#passOn(window);
			this.on.changed();
		}
	}

	/** Whoever uses this Studio next waits until it's done. */
	#connecting(window: Window, work: Promise<unknown>) {
		const connecting = work
			.then(
				() => {},
				() => {},
			)
			.finally(() => {
				if (window.connecting === connecting) window.connecting = undefined;
			});
		window.connecting = connecting;
		return connecting;
	}

	/** For an agent that's about to rely on the scripts in Studio. */
	async connectAgain(window: Window) {
		await (window.connecting ??
			this.#connecting(
				window,
				this.#connect(window, undefined, window.hadRojo),
			));
	}

	/** Closes every Studio the app opened. With `save`, none closes unless everything could be saved. */
	async closeAll(save: boolean) {
		const own = () =>
			[...this.#windows.values()].filter(({ isManaged }) => isManaged);
		if (save) {
			const failed: string[] = [];
			for (const window of own()) {
				await window.saving;
				const mayHaveChanges =
					window.isUnsaved || window.wasShown || window.isShown;
				if (!window.pid || !mayHaveChanges) continue;
				await this.#saveNow(window).catch((error) =>
					failed.push(
						`“${window.target.name}” wasn’t saved. ${error instanceof Error ? error.message : error}`,
					),
				);
			}
			if (failed.length > 0) {
				throw new Error(`Nothing was closed. ${failed.join(" ")}`);
			}
		}
		this.#isClosing = true;
		try {
			await this.#endGames(own());
			const opening = own().flatMap((window) => window.opening ?? []);
			for (const window of own()) if (window.pid) this.#close(window, true);
			// One that was just starting would try again otherwise.
			await Promise.allSettled(opening);
		} finally {
			this.#isClosing = false;
		}
	}

	/** A game that's cut off can't save, and then keeps the player's save locked for minutes. So Play ends first, if it can. */
	async #endGames(windows: Window[]) {
		const games = windows.filter(
			(window) => window.pid && window.state === "playing",
		);
		await Promise.race([
			pause(this.#times.endGame),
			Promise.all(
				games.map(async (window) => {
					const studio = new OpenStudio(this, window);
					await studio.play(false).catch(() => {});
					await studio.settled().catch(() => {});
				}),
			),
		]);
	}

	/** Runs something while none of the app's Studios is open. The next one opens after it's done. */
	async whileClosed(run: () => Promise<void>) {
		const open = this.list().filter(({ state }) => state !== "crashed");
		const busy = open.filter(
			(studio) =>
				!studio.isManaged ||
				studio.threadId ||
				studio.isUnsaved ||
				studio.wasShown ||
				studio.isShown ||
				studio.state === "waiting" ||
				studio.state === "starting",
		);
		if (busy.length > 0) {
			throw new Error(
				`Studio can only update while it’s closed. Save and close ${busy.map(({ name }) => `“${name}”`).join(", ")} first.`,
			);
		}
		for (const window of [...this.#windows.values()]) {
			if (window.pid) this.#close(window);
		}
		this.link.close();
		const turn = this.#turn.then(run);
		this.#turn = turn.catch(() => {});
		await turn;
	}

	/** The user already has this place open, so agents work in that window. */
	async #borrow(window: Window) {
		const { target } = window;
		const own = new Set(
			[...this.#windows.values()].flatMap(({ studioId }) => studioId ?? []),
		);
		if (this.system.processes().length <= own.size) return false;
		const open = (await this.#list()).find((studio) => {
			if (own.has(studio.id)) return false;
			if (target.kind === "place") {
				return (studio.placeId ?? studio.place_id) === target.placeId;
			}
			const file = target.path.replaceAll("\\", "/").split("/").at(-1);
			return target.projectId !== null && studio.file === file;
		});
		if (!open) return false;
		Object.assign(window, newLife(), {
			studioId: open.id,
			isManaged: false,
			isShown: true,
			pid: undefined,
		});
		this.setState(window, open.mode === "Play" ? "playing" : "ready");
		return true;
	}

	/** The Studio that has a place of this Project open. None is opened or woken up. One that plays comes first. */
	async #openIn(projectId: string, places: Place[]) {
		const own = [...this.#windows.values()]
			.filter(
				({ target, studioId, state }) =>
					target.projectId === projectId &&
					studioId &&
					(state === "ready" || state === "playing"),
			)
			.sort(
				(a, b) =>
					Number(b.state === "playing") - Number(a.state === "playing") ||
					b.lastUsed - a.lastUsed,
			)[0];
		if (own?.studioId) {
			return {
				id: own.id,
				studioId: own.studioId,
				name: own.target.name,
				isPlaying: own.state === "playing",
			};
		}
		const known = new Set(
			[...this.#windows.values()].flatMap(({ studioId }) => studioId ?? []),
		);
		if (this.system.processes().length <= known.size) return null;
		const nameOf = (path: string) => path.split(/[\\/]/).at(-1);
		for (const studio of await this.#list()) {
			if (known.has(studio.id)) continue;
			const place = places.find(
				({ placeId, file }) =>
					(placeId !== null &&
						(studio.placeId ?? studio.place_id) === placeId) ||
					(file !== null && studio.file === nameOf(file)),
			);
			if (!place) continue;
			return {
				id: null,
				studioId: studio.id,
				name: place.name,
				isPlaying: studio.mode === "Play",
			};
		}
		return null;
	}

	/** What it said so far. Only looking doesn't keep a Studio awake. */
	async output(projectId: string, places: Place[]) {
		const studio = await this.#openIn(projectId, places);
		if (!studio) return null;
		const { name, isPlaying, studioId } = studio;
		const { text, failed } = await this.link.call(
			"get_console_output",
			{ studio_id: studioId },
			8000,
		);
		return { name, isPlaying, text: failed ? "" : text };
	}

	/** Shows a script in Studio's editor, and Studio itself. */
	async openScript(
		projectId: string,
		places: Place[],
		path: string,
		line: number,
	) {
		const studio = await this.#openIn(projectId, places);
		if (!studio) {
			throw new Error(
				"No Studio has a place of this Project open. Open one on the Places page first.",
			);
		}
		const { text, failed } = await this.link.call(
			"execute_luau",
			{
				studio_id: studio.studioId,
				datamodel_type: "Edit",
				code: openScriptLuau(path, line),
			},
			15_000,
		);
		if (failed || text.trim() !== "ok") {
			throw new Error(text.trim() || "Studio didn’t open the script.");
		}
		if (studio.id) {
			await this.change(studio.id, "show");
			return;
		}
		// The user's own one. Its window has the name of the place.
		const other = this.list().find(
			({ isManaged, name }) => !isManaged && name.startsWith(studio.name),
		);
		if (other) await this.change(other.id, "show");
	}

	/** Starts a Studio on its start page, hidden. Only one starts at a time. */
	async #launch(window: Window) {
		if (!this.system.isInstalled()) throw new Error(problems.notInstalled);
		this.setState(window, "waiting");
		// Before its turn, or one that finds no room for a quarter of an hour would hold up all others behind it.
		const giveUp =
			Date.now() +
			(window.isStartPage
				? this.#times.waitForStartPage
				: this.#times.waitForRoom);
		await this.#roomFor(window, giveUp);
		const turn = this.#turn.then(() => this.#start(window, giveUp));
		this.#turn = turn.catch(() => {});
		await turn;
	}

	async #start(window: Window, noLaterThan: number) {
		await this.#roomFor(window, noLaterThan);
		const { betweenStarts, start, startUnsure, poll } = this.#times;
		for (;;) {
			// The user's own Studios count too.
			const youngest = Math.max(
				0,
				...this.system
					.processes()
					.map((pid) => this.system.info(pid)?.startedAt ?? 0),
			);
			const left = youngest + betweenStarts - Date.now();
			if (this.#isClosing) throw new Error(problems.stopped);
			if (left <= 0) break;
			this.#tell(window, "Another Studio just started");
			await pause(Math.min(left, poll));
		}
		if (this.system.isSignedIn() === false) throw new Error(problems.signedOut);
		const isLetIn = this.system.isOpenToPrograms();
		if (isLetIn === false) throw new Error(problems.notLetIn);
		const known = new Set((await this.#list()).map(({ id }) => id));
		const pid = this.system.start();
		const startedAt = this.system.info(pid)?.startedAt ?? Date.now();
		Object.assign(window, newLife(), {
			pid,
			startedAt,
			studioId: undefined,
			isManaged: true,
			isShown: false,
			isUnsaved: false,
			wasShown: false,
			note: null,
		});
		this.setState(window, "starting");
		const giveUp = Date.now() + (isLetIn ? start : startUnsure);
		while (!window.studioId) {
			// It runs and is signed in, but never said hello. Trying again wouldn't change that.
			if (
				Date.now() > giveUp &&
				this.#isAlive(window) &&
				this.system.isSignedIn() !== false &&
				!this.system.isOpenToPrograms()
			) {
				throw new Error(problems.notLetIn);
			}
			if (Date.now() > giveUp || !this.#isAlive(window)) {
				throw new StudioLost(
					this.system.isSignedIn() === false
						? problems.signedOut
						: "Studio didn’t start.",
				);
			}
			await pause(poll);
			window.studioId = (await this.#list()).find(
				({ id }) => !known.has(id),
			)?.id;
		}
	}

	/**
	 * Studio asks about every recovery copy before a place can be used, and in a hidden one nobody could answer. So they go
	 * where Studio puts them after "Ignore". Nothing is deleted.
	 */
	#putRecoveryAway(window: Window) {
		const name = recoveryName(window.target);
		const own = [...this.#windows.values()].filter(({ pid }) => pid);
		// Another Studio may still write to its copy.
		const others = this.system.processes().filter((pid) => {
			const other = own.find((one) => one.pid === pid);
			return (
				other !== window && (!other || recoveryName(other.target) === name)
			);
		});
		const until = Math.min(
			...others.map((pid) => this.system.info(pid)?.startedAt ?? 0),
		);
		const files = this.system.archiveRecovery(name, 0, until);
		if (files.length > 0) this.on.recovered?.(window.target, files);
	}

	async #openPlace(window: Window) {
		const { target } = window;
		this.#putRecoveryAway(window);
		const { text, failed } = await this.call(
			window,
			"open_place",
			target.kind === "place"
				? {
						place_id: target.placeId,
						...(target.universeId && { universe_id: target.universeId }),
					}
				: { file_path: target.path.replaceAll("/", "\\") },
			this.#times.openPlace,
		);
		if (failed) throw new Error(`“${target.name}” didn’t open. ${text}`);
		window.studioId =
			text.match(/"studio_id":\s*"([^"]+)"/)?.[1] ?? window.studioId;
	}

	/** Waits until one more Studio may be awake. One that nobody uses goes to sleep for it. Memory is up to Windows. */
	async #roomFor(
		window: Window,
		giveUp = Date.now() + this.#times.waitForRoom,
	) {
		for (;;) {
			const problem = this.#noRoom(window);
			if (!problem) {
				this.#tell(window, null);
				return;
			}
			if (Date.now() > giveUp) {
				if (window.isStartPage) {
					throw new Error(
						`${problem}. Close something you don’t need, and try again.`,
					);
				}
				throw new Error(
					`${problem}, and that didn't change for a while. Do work that doesn't need Studio, or tell the user.`,
				);
			}
			if (!window.threadId || this.#isClosing) {
				throw new Error(problems.stopped);
			}
			this.#tell(window, problem);
			await pause(this.#times.poll);
		}
	}

	#noRoom(window: Window): string | null {
		const others = [...this.#windows.values()].filter(
			(other) => other !== window && other.pid && other.isManaged,
		);
		const isIdle = ({ active, isShown, lastUsed, threadId }: Window) =>
			active === 0 &&
			!isShown &&
			(!threadId || Date.now() - lastUsed > this.#times.sleepAfter / 2);
		// One that sleeps already has its memory.
		const left = window.pid ? null : (this.system.memoryLeft?.() ?? null);
		if (left !== null && left < ENOUGH_MEMORY && others.length > 0) {
			const spare = others.find(
				(other) =>
					isIdle(other) &&
					!other.threadId &&
					!other.isUnsaved &&
					!other.wasShown &&
					!other.waiting.length,
			);
			if (spare) this.#close(spare);
			return `This PC has only ${Math.max(0, left).toFixed(1)} GB of memory left, and one more Studio could make programs crash`;
		}
		const awake =
			this.system.processes().length -
			[...this.#windows.values()].filter(({ state }) => state === "asleep")
				.length;
		if (awake >= this.#limits.maxStudios) {
			const idle = others.find(
				(other) => other.state === "ready" && isIdle(other),
			);
			if (!idle || !this.#sleep(idle)) {
				return awake === 1
					? "Another Studio is working"
					: `${awake} Studios are already working`;
			}
		}
		return null;
	}

	#sleep(window: Window) {
		const { pid } = window;
		if (!pid || this.#isClosingGame(window)) return false;
		// A question holds the keyboard, and nobody could answer it.
		if (this.system.isAsking(pid)) return false;
		if (this.system.isInTheWay(pid)) this.system.letGo(pid);
		if (this.system.isInTheWay(pid)) return false;
		if (!this.system.suspend(pid)) return false;
		// It may have come to the front in the last moment.
		if (this.system.isInTheWay(pid)) {
			this.system.letGo(pid);
			if (this.system.isInTheWay(pid)) {
				this.system.resume(pid);
				return false;
			}
		}
		this.setState(window, "asleep");
		return true;
	}

	async #wake(window: Window) {
		if (!window.pid) return;
		this.system.resume(window.pid);
		this.setState(window, "ready");
		// Unused ones fall asleep, and this one was unused until now.
		window.active += 1;
		try {
			if (await this.#findAgain(window)) return;
		} finally {
			window.active -= 1;
			window.lastUsed = Date.now();
		}
		this.#froze(window);
	}

	async #answers(window: Window) {
		try {
			const { failed } = await this.link.call(
				"get_studio_state",
				{ studio_id: window.studioId },
				this.#times.signOfLife,
			);
			return !failed;
		} catch {
			return false;
		}
	}

	/** Studio sometimes loses its connection for a moment, such as after it slept. */
	async #findAgain(window: Window) {
		const giveUp = Date.now() + this.#times.signOfLife;
		while (Date.now() < giveUp && (!window.pid || this.#isAlive(window))) {
			if ((await this.#list()).some(({ id }) => id === window.studioId)) {
				return true;
			}
			await pause(this.#times.poll);
		}
		return false;
	}

	async #list(): Promise<Listed[]> {
		try {
			const { text } = await this.link.call("list_roblox_studios", {}, 10_000);
			return (JSON.parse(text) as { studios?: Listed[] }).studios ?? [];
		} catch {
			return [];
		}
	}

	#isAlive({ pid, startedAt }: Window) {
		if (!pid) return false;
		const info = this.system.info(pid);
		return (
			info !== undefined && Math.abs(info.startedAt - (startedAt ?? 0)) < 2000
		);
	}

	#froze(window: Window) {
		const isOurs = window.isManaged && window.pid !== undefined;
		return this.#lost(
			window,
			isOurs
				? "Studio stopped answering, so the app closed it."
				: "The user’s Studio stopped answering.",
		);
	}

	#crashed(window: Window) {
		// The user can close a Studio that's shown. That isn't a crash.
		if (window.isShown) {
			window.lose(new StudioLost("The user closed this Studio."));
			this.#forget(window);
			return;
		}
		this.#lost(window, "Studio crashed.");
	}

	#lost(window: Window, what: string) {
		const lost = window.isUnsaved
			? " Changes that weren’t saved are lost, except for scripts in the Project’s files."
			: "";
		const error = new StudioLost(
			`${what}${lost} It opens again by itself the next time you use it. Check what is really there before you go on.`,
		);
		this.#kill(window);
		window.crashes = [...window.crashes, Date.now()].slice(-10);
		window.isUnsaved = false;
		window.note = what;
		this.setState(window, "crashed");
		window.lose(error);
		this.#save();
		return error;
	}

	/** With `isWanted`, the user decided to close it, so whatever it had is saved or given up. */
	#kill(window: Window, isWanted = false) {
		const { target, isUnsaved, wasShown, startedAt } = window;
		if (window.rojo) window.rojo = { state: "off", problem: null };
		if (window.isManaged && window.pid) {
			if (this.#isAlive(window)) this.system.kill(window.pid);
			if ((isWanted || (!isUnsaved && !wasShown)) && startedAt) {
				this.system.archiveRecovery(recoveryName(target), startedAt);
			}
		}
		window.pid = undefined;
		window.studioId = undefined;
	}

	#close(window: Window, isWanted = false) {
		this.#kill(window, isWanted);
		window.lose(new StudioLost("This Studio was closed."));
		this.#forget(window);
	}

	/** Threads that still need this place get a new Studio. */
	#forget(window: Window) {
		window.pid = undefined;
		window.studioId = undefined;
		if (window.threadId || window.waiting.length > 0) {
			Object.assign(window, newLife(), {
				isManaged: true,
				isShown: false,
				isUnsaved: false,
				wasShown: false,
			});
			this.setState(window, "crashed");
			window.isClosed = true;
			// Whoever waits for it doesn't have to wait until somebody notices that it's free.
			if (!window.threadId && !this.#isClosing) this.#passOn(window);
		} else this.#windows.delete(keyOf(window.target));
		this.#save();
		this.on.changed();
	}

	setState(window: Window, state: StudioState) {
		if (window.state !== state) window.since = Date.now();
		window.state = state;
		window.isClosed = false;
		if (state === "ready" || state === "playing") window.note = null;
		this.on.changed();
	}

	#tell(window: Window, note: string | null) {
		if (window.note === note) return;
		window.note = note;
		this.on.changed();
	}

	#save() {
		this.on.save(
			[...this.#windows.values()].flatMap(
				({ pid, startedAt, studioId, isManaged, ...window }) => {
					const { target, isUnsaved, wasShown } = window;
					return isManaged && pid && startedAt && studioId
						? [{ target, pid, startedAt, studioId, isUnsaved, wasShown }]
						: [];
				},
			),
		);
	}

	#tick() {
		const now = Date.now();
		this.#keepOthersLoud();
		this.#missBorrowed();
		const { sleepAfter, closeAfter, handOver } = this.#times;
		for (const window of [...this.#windows.values()]) {
			if (window.pid && !this.#isAlive(window) && window.state !== "waiting") {
				this.#crashed(window);
				continue;
			}
			this.#noticeUser(window);
			// Whatever joined them, the user's own Studio comes first.
			if (
				window.pid &&
				window.state === "asleep" &&
				this.system.isInTheWay(window.pid)
			) {
				this.system.letGo(window.pid);
				if (this.system.isInTheWay(window.pid)) {
					this.system.resume(window.pid);
					window.lastUsed = now;
					this.setState(window, "ready");
				}
			}
			// Studio shows its windows by itself while it starts, and when a place opens.
			if (window.pid && !window.isShown && window.state !== "asleep") {
				this.system.hide(window.pid);
			} else if (window.pid && window.isShown) {
				this.system.showQuestions(window.pid);
			}
			// Nobody wants to hear a game they can't see. Its sound only begins once something plays.
			if (window.pid && window.isManaged && window.state !== "asleep") {
				this.system.mute(window.pid, !window.isShown);
			}
			if (window.active > 0) continue;
			const unusedFor = now - window.lastUsed;
			if (window.waiting.length > 0 && unusedFor > handOver) {
				this.#passOn(window);
				continue;
			}
			if (window.state === "waiting" && !window.threadId && !window.opening) {
				// Its turn came when nobody needed it anymore.
				if (window.waiting.length === 0) {
					this.#windows.delete(keyOf(window.target));
					this.on.changed();
				}
				continue;
			}
			if (window.state === "crashed" && !window.threadId) {
				if (window.isClosed || now - window.since > closeAfter) {
					this.#windows.delete(keyOf(window.target));
					this.on.changed();
				}
				continue;
			}
			if (!window.isManaged) {
				if (!window.threadId) this.#windows.delete(keyOf(window.target));
				continue;
			}
			if (window.isShown || !window.pid) continue;
			if (
				window.state === "ready" &&
				this.#limits.studiosSleep &&
				unusedFor > sleepAfter
			) {
				this.#sleep(window);
			} else if (
				!window.threadId &&
				!window.isUnsaved &&
				!window.wasShown &&
				unusedFor > closeAfter
			) {
				this.#close(window);
			}
		}
	}

	/** Which process a borrowed Studio is isn't known. But when the user has none open anymore, it's gone too. */
	#missBorrowed() {
		const borrowed = [...this.#windows.values()].filter(
			({ isManaged }) => !isManaged,
		);
		if (borrowed.length === 0) return;
		const own = new Set(
			[...this.#windows.values()].flatMap(({ pid }) => pid ?? []),
		);
		if (this.system.processes().some((pid) => !own.has(pid))) return;
		for (const window of borrowed) {
			window.lose(new StudioLost("The user closed this Studio."));
			this.#forget(window);
		}
	}

	/** Windows would start the user's own Studio without a sound, because it remembers that a hidden one is muted. */
	#keepOthersLoud() {
		const own = [...this.#windows.values()].filter(
			({ isManaged }) => isManaged,
		);
		if (!own.some(({ pid, isShown }) => pid && !isShown)) return;
		for (const pid of this.system.processes()) {
			if (!own.some((window) => window.pid === pid)) {
				this.system.mute(pid, false);
			}
		}
	}

	// What the user sees and does

	list(): StudioWindow[] {
		const own = [...this.#windows.values()];
		const ownPids = new Set(own.flatMap(({ pid }) => pid ?? []));
		const others = this.system.processes().filter((pid) => !ownPids.has(pid));
		for (const pid of this.#others.keys()) {
			if (!others.includes(pid)) this.#others.delete(pid);
		}
		// A borrowed window is already in the list, but which process it is isn't known.
		const borrowed = own.filter(({ isManaged }) => !isManaged);
		return [
			...own
				.filter(({ isClosed }) => !isClosed)
				.map((window) => ({
					id: window.id,
					name: window.target.name,
					projectId: window.target.projectId,
					isManaged: window.isManaged,
					state: window.state,
					since: window.since,
					isShown: window.isShown,
					isUnsaved: window.isUnsaved,
					wasShown: window.wasShown,
					isAsking: this.#isAsking(window),
					threadId: window.threadId === USER ? null : window.threadId,
					waiting: window.waiting.map(({ threadId }) => threadId),
					...this.#look(window.pid),
					note: window.note,
					rojo: window.isManaged ? window.rojo : null,
				})),
			...others.flatMap((pid) => {
				const name = this.system
					.title(pid)
					.replace(/ - Roblox Studio$/, "")
					.replace(/^.*[\\/]/, "");
				if (borrowed.some(({ target }) => name.startsWith(target.name))) {
					return [];
				}
				const other = this.#others.get(pid) ?? {
					id: randomUUID(),
					since: this.system.info(pid)?.startedAt ?? Date.now(),
				};
				this.#others.set(pid, other);
				return [
					{
						...other,
						name: name || "Roblox Studio",
						projectId: null,
						isManaged: false,
						state: "ready" as const,
						isShown: true,
						isUnsaved: false,
						wasShown: true,
						isAsking: false,
						threadId: null,
						waiting: [],
						...this.#look(pid),
						note: null,
						rojo: null,
					},
				];
			}),
		];
	}

	#isAsking({ pid, state }: Window) {
		const isOpen =
			state === "ready" || state === "playing" || state === "asleep";
		return isOpen && pid !== undefined && this.system.isAsking(pid);
	}

	#look(pid: number | undefined) {
		const info = pid === undefined ? undefined : this.system.info(pid);
		if (!pid || !info) return { memory: 0, processor: 0 };
		const now = Date.now();
		const before = this.#looks.get(pid);
		if (!before || now - before.at >= 1500) {
			const processor = before
				? (info.busyMs - before.busyMs) / (now - before.at) / cpus().length
				: 0;
			this.#looks.set(pid, { at: now, busyMs: info.busyMs, processor });
		}
		return {
			memory: info.memory,
			processor: this.#looks.get(pid)?.processor ?? 0,
		};
	}

	async change(id: string, action: StudioAction) {
		const window = [...this.#windows.values()].find(
			(candidate) => candidate.id === id,
		);
		if (!window) {
			const [pid] =
				[...this.#others].find(([, other]) => other.id === id) ?? [];
			if (pid && action === "show") this.system.show(pid);
			return;
		}
		const { pid, isManaged } = window;
		// It stopped by itself, and the user doesn't want to see that anymore.
		if (action === "close" && window.state === "crashed") this.#forget(window);
		if (!pid || !isManaged) return;
		switch (action) {
			case "show":
				window.lastUsed = Date.now();
				// Before anything else, so it doesn't fall asleep again while it wakes up.
				window.isShown = true;
				window.wasShown = true;
				if (window.state === "asleep") {
					this.system.resume(pid);
					this.setState(window, "ready");
					await this.#untilAnswering(pid);
				}
				this.system.mute(pid, false);
				this.system.show(pid);
				this.#redrawSoon(window);
				this.#save();
				// The user sees it at once. Agents can use it as soon as it's connected again.
				void this.#connecting(
					window,
					this.#findAgain(window).then((isThere) => {
						if (window.pid === pid && window.isShown) this.system.redraw(pid);
						return isThere ? this.#connect(window) : undefined;
					}),
				);
				break;
			case "hide":
				window.isShown = false;
				window.lastUsed = Date.now();
				this.system.hide(pid);
				this.system.mute(pid, true);
				break;
			case "sleep":
				if (window.active === 0 && window.state === "ready") {
					window.isShown = false;
					this.system.hide(pid);
					this.#sleep(window);
				}
				break;
			case "wake":
				window.lastUsed = Date.now();
				if (window.state === "asleep") await this.#wake(window);
				this.#connectSoon(window);
				break;
			case "save":
				await this.#saveNow(window);
				break;
			case "sync":
				if (window.active > 0) break;
				if (window.state === "asleep") await this.#wake(window);
				await this.#connect(window, undefined, true);
				if (window.rojo?.problem) throw new Error(window.rojo.problem);
				break;
			case "close":
				this.#close(window, true);
				break;
			case "restart":
				await this.#restart(
					window,
					"The user restarted this Studio. It opens again the next time you use it.",
				);
		}
		this.on.changed();
	}

	/** Windows puts a white picture over a window that doesn't react, so it's only shown once it does. */
	async #untilAnswering(pid: number) {
		const giveUp = Date.now() + this.#times.answer;
		while (!this.system.isAnswering(pid) && Date.now() < giveUp) {
			await pause(50);
		}
	}

	/** Studio may still be busy when it comes up, and misses that it has to draw itself. */
	#redrawSoon(window: Window) {
		const { pid } = window;
		if (!pid) return;
		this.system.redraw(pid);
		for (const ms of [400, 1500, 4000]) {
			setTimeout(() => {
				if (window.pid === pid && window.isShown) this.system.redraw(pid);
			}, ms).unref?.();
		}
	}

	/** Shows the Studio of a place, because the user asked an agent to see it. */
	async showFor(threadId: string, target: Target) {
		await this.use(threadId, target, async () => {});
		const opened = this.#windows.get(keyOf(target));
		if (!opened?.isManaged) {
			throw new Error(
				"This place is open in a Studio the user opened themselves, so they have its window already.",
			);
		}
		await this.change(opened.id, "show");
	}

	/** Takes a window away again that an agent brought to the user. */
	async hideFor(target: Target) {
		const window = this.#windows.get(keyOf(target));
		if (!window?.isManaged || !window.isShown) {
			throw new Error("This place has no window of the app on the screen.");
		}
		await this.change(window.id, "hide");
	}

	/**
	 * Saves without holding up the one who asked. Roblox takes about 40 seconds for a place, whatever changed in it. The
	 * Studio stays in use until it's done.
	 */
	saveSoon<Result>(target: Target, run: () => Promise<Result>) {
		const window = this.#windows.get(keyOf(target));
		if (!window) throw new StudioLost("Studio isn’t open.");
		window.active += 1;
		this.#tell(window, "Saving to Roblox");
		const saved = run();
		window.saving = saved
			.then(
				() => {},
				() => {},
			)
			.finally(() => {
				window.saving = undefined;
				this.#tell(window, null);
				window.active -= 1;
				window.lastUsed = Date.now();
				if (window.isLeaving && window.active === 0) this.#passOn(window);
				this.on.changed();
			});
		return saved;
	}

	/** Saves because the user asked for it, also while an agent uses this Studio. */
	async #saveNow(window: Window) {
		await window.connecting;
		await window.saving;
		if (window.state === "asleep") await this.#wake(window);
		if (window.state === "playing" && window.threadId && !window.isLeaving) {
			throw new Error(
				"An agent is playtesting in this Studio. Save when it’s done.",
			);
		}
		// Studio also saves while it asks something.
		window.active += 1;
		try {
			const studio = new OpenStudio(this, window);
			await studio.play(false);
			await studio.settled();
			this.#tell(window, "Saving to Roblox");
			await this.on.keep?.(studio, window.target);
			// Out of sight, nobody can have changed anything since.
			if (!window.isShown) window.wasShown = false;
		} finally {
			this.#tell(window, null);
			window.active -= 1;
			window.lastUsed = Date.now();
			if (window.isLeaving && window.active === 0) this.#passOn(window);
			this.#save();
		}
	}

	/** The names of the Studios that get their scripts from this Rojo project. */
	connectedTo(project: string) {
		return [...this.#windows.values()]
			.filter(
				({ target, rojo }) =>
					target.rojo === project && rojo?.state === "connected",
			)
			.map(({ target }) => target.name);
	}

	/** How Rojo is doing in the Studio of a place. */
	rojoOf(target: Target) {
		const window = this.#windows.get(keyOf(target));
		return window?.rojo
			? { ...window.rojo, isManaged: window.isManaged }
			: null;
	}

	/** Rojo for this project started, moved or stopped. */
	rojoChanged(project: string, isOn: boolean) {
		for (const window of this.#windows.values()) {
			if (window.target.rojo !== project || !window.isManaged) continue;
			window.hadRojo =
				isOn && (window.hadRojo || window.rojo?.state === "connected");
			window.rojo = { state: "off", problem: null };
			if (!isOn || !window.pid) continue;
			this.#connectSoon(window);
		}
		this.on.changed();
	}

	/** Without holding up what the user does. One that's in use is connected before it's used the next time. */
	#connectSoon(window: Window) {
		if (window.active > 0) return;
		void this.#connecting(
			window,
			this.#connect(window, undefined, window.hadRojo),
		);
	}

	/** Opens a place because the user asked for it, and shows it. */
	async openFor(target: Target) {
		const window = this.#windows.get(keyOf(target)) ?? this.#newWindow(target);
		// Nobody else may take it away while it opens.
		window.threadId ??= USER;
		try {
			await this.#prepare(window);
		} finally {
			if (window.threadId === USER) this.#passOn(window);
		}
		await this.change(window.id, "show");
	}

	/**
	 * Publishes a place the way the user would in Studio. Uploading a file instead would leave out some kinds of
	 * objects, such as SurfaceAppearance. `isOut` waits until Roblox has the new version. `sync` answers with why the
	 * scripts in Studio aren't the Project's, and then nothing is published. `by` is the Thread whose agent does it.
	 */
	async publish<Result>(
		target: Target,
		isOut: (upload: () => Upload | null) => Promise<Result>,
		{
			sync,
			before,
			by = USER,
		}: {
			sync?: (studio: OpenStudio, target: Target) => Promise<string | null>;
			/** Runs in the place before anything goes out. */
			before?: (studio: OpenStudio) => Promise<unknown>;
			by?: string;
		} = {},
	) {
		const window = this.#windows.get(keyOf(target)) ?? this.#newWindow(target);
		if (window.threadId && window.threadId !== by) {
			throw new Error(
				"An agent is working in this place. Wait until it’s done, or stop it.",
			);
		}
		window.threadId = by;
		window.active += 1;
		const { isShown: wasOpen } = window;
		try {
			await this.#prepare(window);
			const { pid } = window;
			if (!window.isManaged || !pid) {
				throw new Error(
					"This place is open in your own Studio. Publish it there with File › Publish to Roblox.",
				);
			}
			const studio = new OpenStudio(this, window);
			await studio.play(false);
			await studio.settled();
			await before?.(studio);
			if (target.rojo && sync) {
				this.#tell(window, "Syncing scripts with Rojo");
				await this.#connect(window, sync, true);
				const problem = window.rojo?.problem;
				if (problem) throw new Error(`Nothing was published. ${problem}`);
			}
			this.#tell(window, "Publishing");
			window.isShown = true;
			this.system.show(pid);
			await pause(700);
			if (this.system.isAsking(pid)) {
				throw new Error(
					"Studio asks something first. Answer it there, then publish again.",
				);
			}
			this.system.show(pid);
			await pause(150);
			const since = Date.now();
			if (!this.system.pressPublish(pid)) {
				throw new Error(
					"Another window came in front of Studio. Try again, or press Alt+P in Studio.",
				);
			}
			const result = await isOut(() => {
				const upload = window.startedAt
					? this.system.uploadOf(window.startedAt, since)
					: null;
				// Once it's on its way, Studio needs nobody anymore, and the user gets their screen back.
				if (upload === "running" && !wasOpen && window.isShown) {
					window.isShown = false;
					this.system.hide(pid);
					this.on.changed();
				}
				if (upload === "failed" && !window.isShown) {
					window.isShown = true;
					this.system.show(pid);
				}
				return upload;
			});
			window.isUnsaved = false;
			// Publishing saved whatever was in it.
			window.wasShown = wasOpen;
			if (!wasOpen) {
				window.isShown = false;
				this.system.hide(pid);
			}
			return result;
		} finally {
			this.#tell(window, null);
			// Whatever went wrong, the user can see it in Studio.
			if (window.isShown) window.wasShown = true;
			window.active -= 1;
			window.lastUsed = Date.now();
			if (window.threadId === USER) this.#passOn(window);
			this.#save();
		}
	}
}

const USER = "user";
