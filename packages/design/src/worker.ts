// The Luau of a design runs in here, away from the app: a loop that never ends can be stopped, and nothing it does holds the
// window up. It gets inputs and the time that passed, and answers with what changed on screen.
import { type Call, type Host, start } from "./runtime";
import { loadFonts, measure } from "./text";
import type { Screen, StartData } from "./types";

export type ToWorker =
	| {
			type: "start";
			data: StartData;
			/** Where the server offers the design files, whole and with a slash at the end. */
			base: string;
			/** Whose files these are, added to each question for a source. */
			query: string;
			saved: Record<string, unknown>;
			size: Screen;
	  }
	| { type: "frame"; seconds: number; inputs: unknown[] }
	| { type: "call"; id: number; name: string; args: unknown[] };

export type FromWorker =
	/** It listens from now on. What's sent before is lost, because it still loads the Luau engine. */
	| { type: "hello" }
	| { type: "ready" }
	| { type: "frame"; out: string; cost: number }
	| { type: "answer"; id: number; value: unknown }
	| { type: "failed"; text: string }
	| {
			type: "host";
			name: Exclude<keyof Host, "source" | "measure">;
			args: unknown[];
	  };

const tell = (message: FromWorker) => postMessage(message);

let call: Call | undefined;
/** One call at a time: the engine can't be entered twice. */
let line: Promise<unknown> = Promise.resolve();
const inLine = <Value>(run: () => Promise<Value>) => {
	const next = line.then(run);
	line = next.catch(() => {});
	return next;
};

const messageOf = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

async function open({
	data,
	base,
	query,
	saved,
	size,
}: Extract<ToWorker, { type: "start" }>) {
	await loadFonts(data.fonts, base);
	const pass =
		(name: Extract<FromWorker, { type: "host" }>["name"]) =>
		(...args: unknown[]) =>
			tell({ type: "host", name, args });
	const engine = await start({
		...data,
		host: {
			source: (path) => {
				const known = data.sources[path];
				if (known !== undefined) return known;
				const ask = new XMLHttpRequest();
				ask.open(
					"GET",
					`${base}source?${query}&path=${encodeURIComponent(path)}`,
					false,
				);
				ask.send();
				return ask.status === 200
					? ask.responseText
					: `error(${JSON.stringify(`There's no file ${path}.`)}, 0)`;
			},
			measure,
			note: pass("note"),
			error: pass("error"),
			event: pass("event"),
			cursor: pass("cursor"),
			state: pass("state"),
			design: pass("design"),
			preload: pass("preload"),
		},
	});
	call = engine.call;
	const { folder, name, source, variant, standIns } = data;
	await call(
		"open",
		JSON.stringify({ folder, name, source, variant, standIns, saved, size }),
	);
}

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
	if (data.type === "start") {
		void inLine(() => open(data)).then(
			() => tell({ type: "ready" }),
			(error) => tell({ type: "failed", text: messageOf(error) }),
		);
		return;
	}
	if (data.type === "frame") {
		void inLine(async () => {
			const from = performance.now();
			const out = await call?.(
				"frame",
				data.seconds,
				data.inputs.length > 0 ? JSON.stringify(data.inputs) : "",
			);
			return { out: String(out ?? ""), cost: performance.now() - from };
		}).then(
			(frame) => tell({ type: "frame", ...frame }),
			(error) => {
				tell({ type: "failed", text: messageOf(error) });
				tell({ type: "frame", out: "", cost: 0 });
			},
		);
		return;
	}
	void inLine(async () => call?.(data.name, ...data.args)).then(
		(value) => tell({ type: "answer", id: data.id, value }),
		() => tell({ type: "answer", id: data.id, value: undefined }),
	);
};

tell({ type: "hello" });
