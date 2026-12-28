import { randomBytes, randomUUID } from "node:crypto";
import type {
	SaveSchedule,
	Schedule,
	ScheduleRequest,
	Settings,
	ThreadStatus,
} from "@kubyx-studio/api/contract";
import type { Store } from "../store";
import { Door } from "./door";
import {
	brokenFilter,
	fill,
	type Incoming,
	isSame,
	isSigned,
	keyOf,
	plainHeaders,
	plainQuery,
} from "./requests";
import { LATE, nextRun } from "./times";

const KEY = "schedules";
const REQUESTS = "scheduleRequests";
const MINUTE = 60_000;
const LOOKS_EVERY = 5000;
/** Agents may set them up too, so there's an end to it. */
const MOST = 100;
const MOST_REQUESTS = 30;
const MOST_WAITING = 20;
/** Runs from requests that may go on at the same time, when each has a Thread of its own. */
const MOST_AT_ONCE = 3;
const MOST_A_MINUTE = 60;
const LONGEST_BODY = 16 * 1024;
const REMEMBERS = 7 * 24 * 60 * MINUTE;
/** What happens to a Thread right after its turn comes first, such as a message of the user that waited. */
const SETTLES = 80;

/** A run that couldn't start yet. */
type Waiting = {
	text: string;
	isRequest: boolean;
	/** Until then, newer requests with the same key take its place. */
	notBefore?: number;
	mergeKey?: string;
};

type Saved = Omit<Schedule, "request"> & {
	/** Part of the address, so nobody can guess it. */
	token: string;
	secret: string | null;
	waiting: Waiting[];
	/** Threads that work for it right now. */
	active: string[];
	/** What came already, and when that may be forgotten. */
	known: Record<string, number>;
};

export type SchedulesHost = {
	changed(): void;
	settings(): Pick<Settings, "requestPort" | "requestAddress">;
	/** Its Project is there, and wasn't removed. */
	isShown(projectId: string): boolean;
	/** `free`: a message starts a turn. `working`: a message reaches the agent in its turn. `blocked`: it waits for the user or a limit. */
	stateOf(threadId: string): "free" | "working" | "blocked" | "gone";
	/** Starts the run, and says in which Thread. */
	run(schedule: Schedule, text: string, isRequest: boolean): Promise<string>;
	/** What went wrong in a Thread that didn't end well. */
	whyStopped(threadId: string): Promise<string | undefined>;
	/** Runs the command in the Project's folder. */
	check(projectId: string, command: string): Promise<Checked>;
};
export type Checked = { isOk: boolean; problem?: string };

/** What agents do by themselves, later or again and again. */
export class Schedules {
	readonly #all = new Map<string, Saved>();
	#requests: Record<string, ScheduleRequest[]> = {};
	/** Being started right now. */
	readonly #busy = new Set<string>();
	readonly #rates = new Map<string, { since: number; count: number }>();
	readonly #door: Door;
	#timer: ReturnType<typeof setInterval> | undefined;

	private constructor(
		private readonly store: Pick<Store, "value" | "saveValue">,
		private readonly host: SchedulesHost,
	) {
		this.#door = new Door((...request) => this.receive(...request));
	}

	static async open(
		store: Pick<Store, "value" | "saveValue">,
		host: SchedulesHost,
	) {
		const schedules = new Schedules(store, host);
		for (const one of (await store.value<Saved[]>(KEY)) ?? []) {
			schedules.#all.set(one.id, one);
		}
		schedules.#requests = (await store.value(REQUESTS)) ?? {};
		return schedules;
	}

	/** From now on they run. Before, the Threads that were cut off have to go on. */
	start(now = Date.now()) {
		for (const one of this.#all.values()) {
			for (const threadId of one.active) {
				const state = this.host.stateOf(threadId);
				if (state === "free" || state === "gone") {
					this.#over(one, threadId, "failed", "The app closed while it ran.");
				}
			}
			// The PC may be somewhere else by now, where it's another time.
			if (one.isOn && one.when.type === "daily" && (one.nextAt ?? 0) > now) {
				one.nextAt = nextRun(one.when, now);
			}
		}
		this.#keep();
		this.#timer = setInterval(() => void this.tick(), LOOKS_EVERY);
		this.#timer.unref();
	}

	close() {
		clearInterval(this.#timer);
		this.#door.close();
	}

	get door() {
		return { isOpen: this.#door.isOpen, problem: this.#door.problem };
	}

	list(): Schedule[] {
		return [...this.#all.values()]
			.filter(({ projectId }) => this.host.isShown(projectId))
			.map((one) => this.#shown(one))
			.sort((a, b) => a.createdAt - b.createdAt);
	}

	get(id: string): Schedule {
		return this.#shown(this.#find(id));
	}

	save(
		{ id, secret, ...input }: SaveSchedule,
		madeBy: Schedule["madeBy"] = null,
		now = Date.now(),
	): Schedule {
		const before = id ? this.#find(id) : undefined;
		if (!before && this.#all.size >= MOST) {
			throw new Error(
				`There are ${MOST} scheduled tasks already. Delete one first.`,
			);
		}
		const { when } = input;
		const prompt = before?.prompt;
		const isSameTime =
			before?.isOn && JSON.stringify(before.when) === JSON.stringify(when);
		if (when.type === "once" && input.isOn && when.at <= now) {
			throw new Error("This time is over already. Choose one that comes.");
		}
		const nextSecret = secret || (before?.secret ?? null);
		if (when.type === "request" && when.signature && !nextSecret) {
			throw new Error("Enter the secret that the sender signs with.");
		}
		const next: Saved = {
			nextAt: null,
			lastAt: null,
			last: "never",
			lastError: null,
			skipped: null,
			lastThreadId: null,
			runs: 0,
			madeBy,
			createdAt: now,
			token: randomBytes(24).toString("base64url"),
			waiting: [],
			active: [],
			known: {},
			...before,
			...input,
			id: before?.id ?? randomUUID(),
			// Runs that all have a new Thread belong to none.
			threadId: input.target === "new" ? null : input.threadId,
			secret: when.type === "request" && when.signature ? nextSecret : null,
		};
		next.nextAt = !next.isOn
			? null
			: isSameTime
				? next.nextAt
				: nextRun(when, now);
		// What waited was meant for how it was before.
		if (!next.isOn || prompt !== next.prompt || !isSameTime) {
			next.waiting = [];
			if (next.last === "waiting") next.last = "never";
		}
		// The same one, because a run of it may just be starting.
		const saved = before ? Object.assign(before, next) : next;
		this.#all.set(saved.id, saved);
		this.#keep();
		return this.#shown(saved);
	}

	switch(id: string, isOn: boolean, now = Date.now()) {
		const one = this.#find(id);
		if (one.isOn === isOn) return;
		if (isOn && one.when.type === "once" && one.when.at <= now) {
			throw new Error("This time is over already. Choose one that comes.");
		}
		one.isOn = isOn;
		one.nextAt = isOn ? nextRun(one.when, now) : null;
		if (!isOn) {
			one.waiting = [];
			if (one.last === "waiting") one.last = "never";
		}
		this.#keep();
	}

	remove(id: string) {
		this.#find(id);
		this.#drop([id]);
	}

	/** One that belongs to a Thread goes with it. */
	forgetThread(threadId: string) {
		this.#drop(
			[...this.#all.values()]
				.filter((one) => one.threadId === threadId)
				.map(({ id }) => id),
		);
		for (const one of this.#all.values()) {
			if (!one.active.includes(threadId)) continue;
			this.#over(one, threadId, "failed", "Its Thread was deleted.");
		}
	}

	renew(id: string) {
		this.#find(id).token = randomBytes(24).toString("base64url");
		this.#keep();
	}

	requests(id: string) {
		return this.#requests[id] ?? [];
	}

	/** The user, or an agent, wants it right now. No check, and it also works while it's off. */
	async runNow(id: string) {
		const one = this.#find(id);
		if (one.waiting.some(({ isRequest }) => !isRequest)) {
			throw new Error("It waits already, until its Thread is free.");
		}
		one.waiting.push({ text: one.prompt, isRequest: false });
		await this.#flush(one);
	}

	/** Starts what's due. */
	async tick(now = Date.now()) {
		for (const one of [...this.#all.values()]) {
			if (!this.host.isShown(one.projectId)) continue;
			if (one.isOn && one.nextAt !== null && one.nextAt <= now) {
				await this.#due(one, one.nextAt, now);
			}
			if (one.waiting.length > 0) await this.#flush(one, now);
		}
	}

	async #due(one: Saved, due: number, now: number) {
		one.nextAt = nextRun(one.when, now, due);
		const skip = (
			why: NonNullable<Schedule["skipped"]>["why"],
			detail?: string,
		) => {
			one.skipped = { at: due, why, ...(detail && { detail }) };
			if (one.when.type === "once") one.isOn = false;
			this.#keep();
		};
		if (one.when.type === "daily" && now - due > LATE) return skip("late");
		if (
			one.waiting.some(({ isRequest }) => !isRequest) ||
			(one.target === "new" && one.active.length > 0)
		) {
			return skip("busy");
		}
		if (one.check) {
			const { prompt, check } = one;
			const { isOk, problem } = await this.host.check(one.projectId, check);
			// Somebody changed it, or turned it off, while the command ran.
			const isStill =
				this.#all.get(one.id) === one &&
				one.isOn &&
				one.prompt === prompt &&
				one.check === check;
			if (!isStill) return;
			if (!isOk) return skip("check", problem);
		}
		one.waiting.push({ text: one.prompt, isRequest: false });
		this.#keep();
	}

	/** Starts what waits, as far as its Thread is free. */
	async #flush(one: Saved, now = Date.now()) {
		if (this.#busy.has(one.id)) return;
		this.#busy.add(one.id);
		try {
			while (this.#all.get(one.id) === one) {
				const next = one.waiting.find(({ notBefore = 0 }) => notBefore <= now);
				if (!next) break;
				if (!this.#isFree(one)) {
					if (one.active.length === 0) one.last = "waiting";
					break;
				}
				one.waiting = one.waiting.filter((other) => other !== next);
				await this.#run(one, next);
			}
		} finally {
			this.#busy.delete(one.id);
			this.#keep();
		}
	}

	#isFree(one: Saved) {
		if (one.target === "new") return one.active.length < MOST_AT_ONCE;
		if (!one.threadId) return true;
		const state = this.host.stateOf(one.threadId);
		if (state === "gone") {
			one.threadId = null;
			return true;
		}
		return (
			state === "free" ||
			(state === "working" && one.target === "own" && one.whenBusy === "steer")
		);
	}

	async #run(one: Saved, { text, isRequest }: Waiting) {
		one.lastAt = Date.now();
		one.lastError = null;
		one.last = "running";
		try {
			const threadId = await this.host.run(this.#shown(one), text, isRequest);
			one.runs += 1;
			one.lastThreadId = threadId;
			if (one.target !== "new") one.threadId = threadId;
			// It may be over already, when its Provider isn't signed in.
			if (this.host.stateOf(threadId) === "free") {
				this.#over(
					one,
					threadId,
					"failed",
					await this.host.whyStopped(threadId),
				);
			} else if (!one.active.includes(threadId)) one.active.push(threadId);
		} catch (error) {
			one.last = "failed";
			one.lastError = error instanceof Error ? error.message : String(error);
			if (one.when.type === "once" && one.nextAt === null) one.isOn = false;
		}
	}

	/** A Thread's work is over, one way or the other. */
	heard(threadId: string, status: ThreadStatus) {
		if (status !== "done" && status !== "idle") return;
		const own = [...this.#all.values()].filter(({ active }) =>
			active.includes(threadId),
		);
		for (const one of own) {
			if (status === "done") this.#over(one, threadId, "done");
			else {
				this.#over(one, threadId, "failed");
				void this.host.whyStopped(threadId).then((why) => {
					if (!why || one.last !== "failed") return;
					one.lastError = why;
					this.#keep();
				});
			}
		}
		if (own.length > 0) this.#keep();
		setTimeout(() => {
			for (const one of [...this.#all.values()]) {
				if (one.waiting.length === 0) continue;
				if (one.threadId === threadId || own.includes(one)) {
					void this.#flush(one);
				}
			}
		}, SETTLES).unref();
	}

	#over(one: Saved, threadId: string, how: "done" | "failed", why?: string) {
		one.active = one.active.filter((id) => id !== threadId);
		one.last = one.active.length > 0 ? "running" : how;
		one.lastError = how === "failed" ? (why ?? null) : null;
		if (one.when.type !== "once" || one.nextAt !== null || !one.isOn) return;
		// It did what it was for. One that failed stays, so the user sees it.
		if (how === "done") this.#drop([one.id]);
		else one.isOn = false;
	}

	/** Somebody sent a request. */
	receive(
		id: string,
		token: string,
		request: Incoming,
		raw: Uint8Array,
		now = Date.now(),
	): { status: number; body: Record<string, string> } {
		const one = this.#all.get(id);
		if (
			one?.when.type !== "request" ||
			!this.host.isShown(one.projectId) ||
			!isSame(token, one.token)
		) {
			return { status: 404, body: { error: "not_found" } };
		}
		const rate = this.#rates.get(id);
		if (!rate || now - rate.since > MINUTE) {
			this.#rates.set(id, { since: now, count: 1 });
		} else if (rate.count >= MOST_A_MINUTE) {
			return { status: 429, body: { error: "too_many" } };
		} else rate.count += 1;

		const rules = one.when;
		const { text, missing } = fill(
			one.prompt,
			request,
			randomUUID().slice(0, 8),
		);
		const note = (
			outcome: ScheduleRequest["outcome"],
			status: number,
			why?: string,
		): { status: number; body: Record<string, string> } => {
			const isRun = outcome === "run" || outcome === "merged";
			const seen: ScheduleRequest = {
				id: randomUUID(),
				at: now,
				method: request.method,
				query: plainQuery(request.query),
				headers: plainHeaders(request.headers),
				body: request.body.slice(0, LONGEST_BODY),
				isCut: request.body.length > LONGEST_BODY,
				outcome,
				...(why && { why }),
				missing,
				...(isRun && { prompt: text.slice(0, LONGEST_BODY) }),
			};
			this.#requests[id] = [seen, ...this.requests(id)].slice(0, MOST_REQUESTS);
			void this.store.saveValue(REQUESTS, this.#requests);
			this.#keep();
			return {
				status,
				body: status < 300 ? { id: seen.id, outcome } : { error: outcome },
			};
		};
		if (
			rules.signature &&
			!isSigned(rules.signature, one.secret ?? "", request.headers, raw)
		) {
			return note("unsigned", 401);
		}
		if (!one.isOn) return note("off", 409);
		const broken = brokenFilter(rules.filters, request);
		if (broken) return note("filtered", 202, broken);
		one.known = Object.fromEntries(
			Object.entries(one.known).filter(([, until]) => until > now),
		);
		const onceKey = keyOf(rules.onceKey, request);
		if (onceKey && one.known[onceKey]) return note("repeated", 202);
		const mergeKey = keyOf(rules.mergeKey, request) ?? undefined;
		const same =
			mergeKey &&
			one.waiting.find(
				(other) => other.mergeKey === mergeKey && (other.notBefore ?? 0) > now,
			);
		if (!same && one.waiting.length >= MOST_WAITING) {
			return note("too-many", 429);
		}
		if (onceKey) one.known[onceKey] = now + REMEMBERS;
		if (same) {
			same.text = text;
			return note("merged", 202);
		}
		one.waiting.push({
			text,
			isRequest: true,
			...(mergeKey && {
				mergeKey,
				notBefore: now + rules.mergeSeconds * 1000,
			}),
		});
		const answer = note("run", 202);
		// Whoever sent it doesn't wait for an agent.
		if (!mergeKey) void this.#flush(one);
		return answer;
	}

	/** The port or the address for requests changed. */
	settingsChanged() {
		this.#openDoor();
	}

	#openDoor() {
		const isWanted =
			this.#timer !== undefined &&
			[...this.#all.values()].some(
				({ when, isOn, projectId }) =>
					when.type === "request" && isOn && this.host.isShown(projectId),
			);
		if (this.#door.set(isWanted, this.host.settings().requestPort)) {
			this.host.changed();
		}
	}

	#find(id: string) {
		const one = this.#all.get(id);
		if (!one) throw new Error("This scheduled task no longer exists.");
		return one;
	}

	#drop(ids: string[]) {
		if (ids.length === 0) return;
		for (const id of ids) {
			this.#all.delete(id);
			this.#rates.delete(id);
			delete this.#requests[id];
		}
		void this.store.saveValue(REQUESTS, this.#requests);
		this.#keep();
	}

	#keep() {
		void this.store.saveValue(KEY, [...this.#all.values()]);
		this.#openDoor();
		this.host.changed();
	}

	#shown({
		token,
		secret,
		waiting: _,
		active: __,
		known: ___,
		...one
	}: Saved): Schedule {
		const { requestAddress, requestPort } = this.host.settings();
		return {
			...one,
			request:
				one.when.type === "request"
					? {
							url: `${requestAddress || `http://localhost:${requestPort}`}/run/${one.id}/${token}`,
							hasSecret: secret !== null,
						}
					: null,
		};
	}
}
