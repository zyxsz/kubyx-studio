// One design that runs: its Luau in a worker, the painter on this side, and the clock between them.
import { readInfo } from "./info";
import { Painter, picture, setPictures } from "./painter";
import { loadFonts } from "./text";
import type {
	Component,
	DesignInfo,
	Element,
	Screen,
	StartData,
	State,
} from "./types";
import type { FromWorker, ToWorker } from "./worker";

export type {
	Component,
	Control,
	DesignInfo,
	Element,
	Screen,
	StartData,
	State,
	Value,
} from "./types";

export type Input =
	| { k: "move" | "down" | "up"; x: number; y: number; b?: number }
	| { k: "wheel"; x: number; y: number; d: number }
	| { k: "key"; c: string; v: boolean }
	| { k: "leave" };

export type Listeners = {
	design(info: DesignInfo): void;
	/** It changed its own state. */
	state(state: State): void;
	/** Something broke. The rest goes on. */
	error(text: string): void;
	note(kind: string, text: string): void;
	event(kind: string, name: string, args: string): void;
	/** It had to be stopped. */
	stuck?(): void;
};

export type Engine = {
	painter: Painter;
	/** `speed` 0 stops it, and `step` then goes on by that many seconds, once. */
	clock: { speed: number; step?: number; fps: number; cost: number };
	input(event: Input): void;
	set(patch: State, isFresh?: boolean): void;
	action(name: string): void;
	components(): Promise<Component[]>;
	inspect(id: number): Promise<Element | null>;
	/** Modules that never finished loading, the innermost first. */
	unfinished(): Promise<string[]>;
	/** What's at this place, the topmost first. */
	pick(x: number, y: number): Promise<number[]>;
	close(): void;
};

/** Opening loads the whole game's interface, so it may take a while. A single frame may not. */
const SLOWEST_START = 15_000;
const SLOWEST_FRAME = 6_000;

const STUCK =
	"The design stopped answering, so it was closed. There’s probably a loop in it that never ends.";

/** Why a Design doesn't show anything, or null when nothing holds it up. */
export async function whyStuck(
	engine: Engine,
	what = "The design never finished opening.",
): Promise<string | null> {
	const [inner, ...others] = await engine.unfinished();
	if (!inner) return null;
	return [
		`${what} ${inner} is still loading, so it waits for something that isn't here, such as an object, an attribute or an answer from the server. Give it that in the stand-ins, or answer the whole module with lab.mocks.`,
		...others.map((path) => `  asked for by ${path}`),
	].join("\n");
}

export async function openDesign({
	data,
	base,
	query,
	stage,
	size,
	saved = {},
	worker: createWorker,
	on,
}: {
	data: StartData;
	base: string;
	query: string;
	stage: HTMLElement;
	size: Screen;
	saved?: State;
	/** Starts `worker.ts`. How that's done is up to whoever bundles it. */
	worker: () => Worker;
	on: Listeners;
}): Promise<Engine> {
	setPictures(base);
	// Both take a moment, and neither needs the other.
	const worker = createWorker();
	const fonts = loadFonts(data.fonts, base);
	const painter = new Painter(stage);
	const inputs: (Input | { k: "loaded"; t: number })[] = [];
	const waiting = new Map<number, (value: unknown) => void>();
	const clock: Engine["clock"] = { speed: 1, fps: 60, cost: 0 };
	let calls = 0;
	let isClosed = false;
	let isBusy = false;
	/** Its first frames still load what the interface needs. */
	let hasDrawn = false;
	let watchdog: ReturnType<typeof setTimeout> | undefined;
	const tell = (message: ToWorker) => worker.postMessage(message);

	const close = () => {
		if (isClosed) return;
		isClosed = true;
		clearTimeout(watchdog);
		worker.terminate();
		for (const answer of waiting.values()) answer(undefined);
		waiting.clear();
	};
	const watch = (ms: number, after?: () => void) => {
		clearTimeout(watchdog);
		watchdog = setTimeout(() => {
			close();
			on.error(STUCK);
			on.stuck?.();
			after?.();
		}, ms);
	};

	const heard = {
		note: (kind: string, text: string) => on.note(kind, text),
		error: (text: string) => on.error(text),
		event: (kind: string, name: string, args: string) =>
			on.event(kind, name, args),
		cursor: (shape: string) => {
			stage.style.cursor = shape;
		},
		state: (json: string) => on.state(JSON.parse(json)),
		design: (json: string) => {
			on.design(readInfo(json));
		},
		preload: (token: number, json: string) => {
			void Promise.all(
				(JSON.parse(json) as string[]).map((id) =>
					picture(id).catch(() => null),
				),
			).then(() => inputs.push({ k: "loaded", t: token }));
		},
	};

	await new Promise<void>((done) => {
		worker.onmessage = ({ data: message }: MessageEvent<FromWorker>) => {
			if (isClosed) return;
			switch (message.type) {
				case "hello":
					tell({ type: "start", data, base, query, saved, size });
					return;
				case "ready":
					clearTimeout(watchdog);
					done();
					return;
				case "failed":
					clearTimeout(watchdog);
					on.error(message.text);
					done();
					return;
				case "answer":
					waiting.get(message.id)?.(message.value);
					waiting.delete(message.id);
					return;
				case "host":
					(heard[message.name] as (...args: unknown[]) => void)(
						...message.args,
					);
					return;
				case "frame":
					clearTimeout(watchdog);
					isBusy = false;
					clock.cost += (message.cost - clock.cost) * 0.05;
					if (message.out) {
						hasDrawn = true;
						painter.apply(JSON.parse(message.out));
					}
					painter.settle();
			}
		};
		worker.onerror = (event) => {
			on.error(event.message || "The design couldn’t start.");
			close();
			done();
		};
		watch(SLOWEST_START, done);
	});
	await fonts;

	let last = performance.now();
	const frame = (now: number) => {
		if (isClosed) return;
		requestAnimationFrame(frame);
		if (isBusy) return;
		isBusy = true;
		const real = Math.min(0.1, Math.max(0, now - last) / 1000);
		last = now;
		if (real > 0) clock.fps += (1 / real - clock.fps) * 0.05;
		watch(hasDrawn ? SLOWEST_FRAME : SLOWEST_START);
		tell({
			type: "frame",
			seconds: clock.step ?? Math.min(real, 1 / 20) * clock.speed,
			inputs: inputs.splice(0),
		});
		clock.step = undefined;
	};
	requestAnimationFrame(frame);

	const call = (name: string, ...args: unknown[]) =>
		new Promise<unknown>((answer) => {
			if (isClosed) return answer(undefined);
			calls += 1;
			waiting.set(calls, answer);
			tell({ type: "call", id: calls, name, args });
		});
	const ask = async <Answer>(
		fallback: Answer,
		name: string,
		...args: unknown[]
	) => {
		const json = await call(name, ...args);
		return json ? ((JSON.parse(String(json)) as Answer) ?? fallback) : fallback;
	};

	return {
		painter,
		clock,
		input: (event) => {
			// Only the last move of a frame counts.
			if (event.k === "move" && inputs.at(-1)?.k === "move") inputs.pop();
			inputs.push(event);
		},
		set: (patch, isFresh = false) =>
			void call("setState", JSON.stringify(patch), isFresh),
		action: (name) => void call("action", name),
		components: () => ask<Component[]>([], "components"),
		inspect: (id) => ask<Element | null>(null, "inspect", id),
		unfinished: async () => {
			const found = await ask<string[]>([], "unfinished");
			return Array.isArray(found) ? found : [];
		},
		pick: (x, y) => ask<number[]>([], "pick", x, y),
		/** What it drew last stays until its stage is removed. */
		close,
	};
}
