// The page a hidden browser opens to take pictures of a Design. The server steers it through `window.kubyx`.
import {
	type Component,
	type DesignInfo,
	type Engine,
	openDesign,
	type Screen,
	type StartData,
	whyStuck,
} from "./engine";
import { isOnPage } from "./info";
import { guessedPictures, isLoadingPictures, lostPictures } from "./painter";
import { folderOf, idsOfPart, spotOf } from "./parts";
import type { Seen, Shot } from "./types";

type Opened = {
	info: Omit<DesignInfo, "state"> | null;
	problems: string[];
	/** What isn't real here. */
	notes: string[];
	size: Screen;
};

declare global {
	interface Window {
		kubyx: typeof kubyx;
	}
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

let engine: Engine | undefined;
let info: DesignInfo | null = null;
let size: Screen = { w: 1920, h: 1080, inset: 58 };
let problems: string[] = [];
let events: string[] = [];
const notes: string[] = [];

/** Until every picture is there and the first animations are over. */
async function settle(seconds: number) {
	await wait(120);
	for (const from = performance.now(); performance.now() - from < 12_000; ) {
		if (!isLoadingPictures()) break;
		await wait(60);
	}
	await wait(seconds * 1000);
}

const kubyx = {
	async open(
		base: string,
		query: string,
		wanted: Screen,
		backdrop: string,
	): Promise<Opened> {
		size = wanted;
		problems = [];
		events = [];
		const stage = document.createElement("div");
		stage.style.cssText = `position:fixed;left:0;top:0;width:${size.w}px;height:${size.h}px;overflow:hidden`;
		document.body.replaceChildren(stage);
		const answer = await fetch(`${base}start?${query}`);
		if (!answer.ok) throw new Error(await answer.text());
		const data = (await answer.json()) as StartData;
		const world = document.createElement("div");
		world.style.cssText = "position:absolute;inset:0";
		engine = await openDesign({
			data,
			base,
			query,
			stage: world,
			size,
			worker: () => new Worker("./worker.js", { type: "module" }),
			on: {
				design: (found) => {
					info = found;
				},
				state: () => {},
				error: (text) => {
					if (!problems.includes(text)) problems.push(text);
				},
				note: (kind, text) => notes.push(`${kind}: ${text}`),
				event: (kind, name, args) =>
					events.push(
						`${kind}: ${name}${args && args !== "[]" ? ` ${args}` : ""}`,
					),
			},
		});
		const back = info?.backdrop ?? backdrop;
		stage.style.background = /^#|^rgb/.test(back)
			? back
			: `center / cover url("${base}image?path=${encodeURIComponent(back)}")`;
		stage.append(world);
		await settle(0.2);
		for (let tries = 0; !info && problems.length === 0 && tries < 20; tries++) {
			await wait(200);
		}
		if (!info && problems.length === 0) {
			problems.push(
				(await whyStuck(engine)) ??
					"The design never finished opening. Something in design.luau or the stand-ins waits forever.",
			);
		}
		const { state: _, ...about } = info ?? { state: {} };
		return {
			info: info ? (about as Omit<DesignInfo, "state">) : null,
			problems,
			notes,
			size,
		};
	},

	async shoot({
		page,
		situation,
		set,
		actions = [],
		click = [],
		part,
		wait: seconds = 1.2,
	}: Shot): Promise<Seen> {
		problems = [];
		events = [];
		const missing: string[] = [];
		const stepping: string[] = [];
		engine?.painter.stepping();
		const whole = { x: 0, y: 0, width: size.w, height: size.h };
		if (!engine || !info) {
			return {
				clip: whole,
				problems,
				events,
				missing,
				stepping,
				isEmpty: true,
			};
		}
		const known = info;
		const same = (one: string, other: string) =>
			one.toLowerCase() === other.toLowerCase();
		const wanted = page
			? known.pages.find(({ id, name }) => same(id, page) || same(name, page))
			: undefined;
		if (page && !wanted) missing.push(`the page “${page}”`);
		const preset = situation
			? known.presets.find(
					(one) =>
						same(one.name, situation) && isOnPage(one, wanted?.id ?? null),
				)
			: undefined;
		if (situation && !preset) {
			missing.push(
				`the situation “${situation}”${wanted ? ` on the page “${wanted.name}”` : ""}`,
			);
		}
		// Without a page, it's the one the situation belongs to.
		const shown = wanted?.id ?? [preset?.page].flat()[0] ?? known.pages[0]?.id;
		for (const id of Object.keys(set ?? {})) {
			if (!known.controls.some((control) => control.id === id)) {
				missing.push(`the control “${id}”`);
			}
		}
		const defaults = Object.fromEntries(
			known.controls.map((control) => [control.id, control.default]),
		);
		engine.set(
			{ ...defaults, ...(shown && { page: shown }), ...preset?.set, ...set },
			true,
		);
		await settle(seconds);
		for (const name of actions) {
			const action = known.actions.find((one) => same(one.name, name));
			if (action) engine.action(action.name);
			else missing.push(`the action “${name}”`);
			await wait(350);
		}
		for (const text of click) {
			const at = placeOf(engine, text);
			if (!at) {
				missing.push(`something to click that says “${text}”`);
				continue;
			}
			engine.input({ k: "move", ...at });
			await wait(120);
			engine.input({ k: "down", b: 0, ...at });
			await wait(80);
			engine.input({ k: "up", b: 0, ...at });
			await wait(450);
		}
		if (actions.length + click.length > 0) await settle(seconds);
		let clip = whole;
		if (part) {
			const found = known.parts.find(({ name }) => same(name, part));
			const components: Component[] = await engine.components();
			const box =
				found && engine.painter.boxOf(idsOfPart(components, found.of));
			if (box) {
				const pad = 24;
				const x = Math.max(0, box.x - pad);
				const y = Math.max(0, box.y - pad);
				clip = {
					x,
					y,
					width: Math.max(1, Math.min(size.w, box.right + pad) - x),
					height: Math.max(1, Math.min(size.h, box.bottom + pad) - y),
				};
			} else missing.push(`the part “${part}” on screen`);
		}
		const folder = folderOf(await engine.components());
		for (const id of engine.painter.stepping().slice(0, 12)) {
			const about = await engine.inspect(id);
			if (!about) continue;
			const { name, file, line } = spotOf(about, folder);
			stepping.push(
				`${name}${file ? `, ${file}${line ? `:${line}` : ""}` : ` (${about.path})`}`,
			);
		}
		const isEmpty = !hasAnything(engine);
		if (isEmpty && problems.length === 0) {
			// A component that waits while it's drawn draws nothing, and React says nothing about it.
			const reason = await whyStuck(engine, "Nothing is on screen.");
			if (reason) problems.push(reason);
		}
		return {
			clip,
			problems,
			events: events.slice(-30),
			missing,
			stepping,
			isEmpty,
		};
	},

	/** After the page got another scale. */
	async repaint() {
		engine?.painter.setScale(devicePixelRatio);
		await wait(120);
	},

	/** Pictures whose real size nobody knows, where it matters. */
	guessed: () => (engine ? guessedPictures(engine.painter) : []),

	/** Pictures that couldn't be loaded. */
	lost: () => (engine ? lostPictures(engine.painter) : []),
};

/** Whether anything is drawn at all. A frame that nobody can see counts too: then the Design at least got that far. */
const hasAnything = ({ painter }: Engine) =>
	[...painter.nodes.values()].some(({ el, up }) => {
		// The ScreenGui itself is always there.
		if (!up) return false;
		const { width, height } = el.getBoundingClientRect();
		return width > 0 && height > 0;
	});

/** The middle of the smallest thing on screen with this text. */
function placeOf({ painter }: Engine, text: string) {
	const wanted = text.toLowerCase();
	const found = [...painter.nodes.values()]
		.filter((node) => node.look?.tx?.t.toLowerCase().includes(wanted))
		.map((node) => node.el.getBoundingClientRect())
		.filter(({ width, height, right, bottom }) =>
			Boolean(width && height && right > 0 && bottom > 0),
		)
		.sort((a, b) => a.width * a.height - b.width * b.height)[0];
	return (
		found && {
			x: found.x + found.width / 2,
			y: found.y + found.height / 2,
		}
	);
}

window.kubyx = kubyx;
