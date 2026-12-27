import {
	type DesignComment,
	type DesignDevice,
	type DesignSummary,
	designDevices,
	isUnsent,
} from "@kubyx-studio/api/contract";
import {
	type Component,
	type DesignInfo,
	type Element,
	type Engine,
	openDesign,
	type State,
	type Value,
	whyStuck,
} from "@kubyx-studio/design/engine";
import { isOnPage, pageOf } from "@kubyx-studio/design/info";
import { folderOf, idsOfPart, spotOf } from "@kubyx-studio/design/parts";
import type { StartData } from "@kubyx-studio/design/types";
import * as React from "react";
import { api, attempt, designUrl } from "./api";
import { useOverview, useProject } from "./overview";

/** Behind a Design that says nothing about it. The same as in the pictures agents take. */
const BACKDROP = "#6f7b74";
/** An agent that saves several files in a row opens the Design once. */
const SOON = 250;

export type Mode = "play" | "inspect" | "comment";

/** What's outlined in the Design. */
export type Mark = { name: string; ids: number[]; info?: Element };

export type LogLine = {
	id: number;
	kind: string;
	name: string;
	args: string;
	times: number;
};

/** What a Design was set to, so switching between Designs, variants and Threads loses nothing. */
const kept = new Map<
	string,
	{ state?: State; device?: DesignDevice; variant?: string | null }
>();

const startWorker = () =>
	new Worker(new URL("@kubyx-studio/design/worker", import.meta.url), {
		type: "module",
	});

/** The comments of a Design. They're read again whenever a Design changed. */
export function useDesignComments(design: string) {
	const { designRevision } = useOverview();
	const id = useProject()?.id;
	const [comments, setComments] = React.useState<DesignComment[]>([]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means something changed.
	React.useEffect(() => {
		if (!id) return;
		let isCurrent = true;
		void api.design.comments.query({ id, design }).then(
			(found) => isCurrent && setComments(found),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [id, design, designRevision]);
	return comments;
}

/** One Design that runs, and everything the user does with it. The stage shows it, and the panel turns its settings. */
export function useDesignSession(
	design: DesignSummary,
	/** Where the server offers its files. */
	files: string,
	/** The variant somebody asked for. */
	asked?: { variant?: string; device?: DesignDevice },
) {
	const project = useProject();
	const { id, variants, chosen, stamp } = design;
	const key = `${project?.id}/${id}`;
	const before = kept.get(key);
	const remember = (change: Partial<NonNullable<typeof before>>) =>
		kept.set(key, { ...kept.get(key), ...change });

	const [picked, setPicked] = React.useState<string | null>(
		asked?.variant ?? before?.variant ?? null,
	);
	// Asked for another one while it's open. Coming back from somewhere else isn't asking again.
	const [device, setDevice] = React.useState<DesignDevice>(
		asked?.device ?? before?.device ?? "pc",
	);
	const [answered, setAnswered] = React.useState(asked);
	if ((asked?.variant || asked?.device) && asked !== answered) {
		setAnswered(asked);
		if (asked.variant) setPicked(asked.variant);
		if (asked.device) setDevice(asked.device);
	}
	const variant =
		(
			variants.find((one) => one.id === picked) ??
			variants.find((one) => one.id === chosen) ??
			variants[0]
		)?.id ?? null;
	const [info, setInfo] = React.useState<DesignInfo | null>(null);
	const [state, setState] = React.useState<State>(before?.state ?? {});
	const [trouble, setTrouble] = React.useState<string | null>(null);
	const [log, setLog] = React.useState<LogLine[]>([]);
	const [notes, setNotes] = React.useState<string[]>([]);
	/** What moved on whole pixels, and where it's made. */
	const [stepping, setStepping] = React.useState<string[]>([]);
	const [isOpening, setIsOpening] = React.useState(true);
	const [round, setRound] = React.useState(0);
	const [speed, setSpeed] = React.useState(1);
	const [mode, setMode] = React.useState<Mode>("play");
	const [part, setPart] = React.useState<string | null>(null);
	const [isAlone, setIsAlone] = React.useState(false);
	const [components, setComponents] = React.useState<Component[]>([]);
	const [hovered, setHovered] = React.useState<Mark | null>(null);
	const [selected, setSelected] = React.useState<Mark | null>(null);
	const engine = React.useRef<Engine | null>(null);
	/** The Design is drawn in here, one layer for each time it's opened. */
	const world = React.useRef<HTMLDivElement>(null);
	const latest = React.useRef({ state, speed });
	latest.current = { state, speed };
	const comments = useDesignComments(id);

	const base = designUrl(files);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `stamp` says the files changed, and `round` that the user wants it again.
	React.useEffect(() => {
		const parent = world.current;
		if (!parent) return;
		let isGone = false;
		let mine: Engine | undefined;
		const stop = new AbortController();
		const query = new URLSearchParams({
			design: id,
			...(variant && { variant }),
		}).toString();
		setIsOpening(true);
		const open = async () => {
			const answer = await fetch(`${base}start?${query}`, {
				signal: stop.signal,
			});
			if (!answer.ok) throw new Error(await answer.text());
			const data = (await answer.json()) as StartData;
			if (isGone) return;
			// The last version stays on screen until this one is there.
			const layer = document.createElement("div");
			layer.style.cssText = "position:absolute;inset:0;visibility:hidden";
			parent.append(layer);
			const problems: string[] = [];
			let found: DesignInfo | undefined;
			let lines = 0;
			setTrouble(null);
			setNotes([]);
			setStepping([]);
			setLog([]);
			const { w, h, inset, touch } = designDevices[device];
			mine = await openDesign({
				data,
				base,
				query,
				stage: layer,
				size: { w, h, inset, touch },
				saved: latest.current.state,
				worker: startWorker,
				on: {
					design: (next) => {
						if (isGone) return;
						found = next;
						setInfo(next);
						setState(next.state);
					},
					state: (next) => !isGone && setState(next),
					error: (text) => {
						if (isGone || problems.includes(text)) return;
						problems.push(text);
						setTrouble(problems.join("\n\n").slice(0, 6000));
					},
					note: (kind, text) =>
						!isGone &&
						setNotes((all) => [
							...all.slice(-150),
							`${kind}: ${text.split("\n")[0]}`,
						]),
					event: (kind, name, args) =>
						!isGone &&
						setLog((all) => {
							const [last] = all;
							if (last?.name === name && last.args === args) {
								return [{ ...last, times: last.times + 1 }, ...all.slice(1)];
							}
							lines++;
							return [
								{ id: lines, kind, name, args, times: 1 },
								...all.slice(0, 60),
							];
						}),
				},
			});
			if (isGone) {
				mine.close();
				layer.remove();
				return;
			}
			mine.clock.speed = latest.current.speed;
			// The first pictures of it are there after a moment.
			await new Promise((done) => setTimeout(done, 120));
			if (isGone) return;
			if (found || parent.childElementCount === 1) {
				for (const old of [...parent.children]) {
					if (old !== layer) old.remove();
				}
				layer.style.visibility = "";
				engine.current = mine;
			} else {
				// It's broken, so the last one that worked stays in view.
				layer.remove();
			}
			if (!found && problems.length === 0) {
				// It may still be busy with a large game.
				await new Promise((done) => setTimeout(done, 4000));
				if (isGone) return;
				if (!found) setTrouble(await whyStuck(mine));
			}
			setSelected(null);
			setHovered(null);
			setComponents(await mine.components());
			if (!isGone) setIsOpening(false);
		};
		const timer = setTimeout(
			() =>
				void open().catch((error) => {
					if (isGone) return;
					setTrouble(error instanceof Error ? error.message : String(error));
					setIsOpening(false);
				}),
			engine.current ? SOON : 0,
		);
		return () => {
			isGone = true;
			clearTimeout(timer);
			stop.abort();
			if (engine.current === mine) engine.current = null;
			mine?.close();
		};
	}, [base, id, variant, device, stamp, round]);

	React.useEffect(() => {
		if (engine.current) engine.current.clock.speed = speed;
	}, [speed]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: what's kept follows what's shown.
	React.useEffect(() => {
		if (info) remember({ state });
	}, [state, info]);

	// What's on screen changes while it runs, and the parts follow it.
	React.useEffect(() => {
		const timer = setInterval(async () => {
			if (document.hidden || !engine.current) return;
			const running = engine.current;
			const found = await running.components();
			for (const one of running.painter.stepping().slice(0, 8)) {
				const about = await running.inspect(one);
				if (!about) continue;
				const { name, file, line } = spotOf(about, folderOf(found));
				const text = file ? `${name}, ${file}${line ? `:${line}` : ""}` : name;
				setStepping((all) =>
					all.includes(text) ? all : [...all.slice(-20), text],
				);
			}
			if (found.length === 0) return;
			setComponents((old) =>
				JSON.stringify(old) === JSON.stringify(found) ? old : found,
			);
		}, 1000);
		return () => clearInterval(timer);
	}, []);

	const folder = React.useMemo(() => folderOf(components), [components]);
	const defaults = React.useMemo(
		(): State =>
			Object.fromEntries(
				(info?.controls ?? []).map((control) => [control.id, control.default]),
			),
		[info],
	);
	const idsOf = React.useCallback(
		(name: string) =>
			idsOfPart(
				components,
				info?.parts.find((one) => one.name === name)?.of ?? [],
			),
		[components, info],
	);
	const page = info ? pageOf({ pages: info.pages, state }) : null;
	/** What each page was set to, so going back to one loses nothing. */
	const byPage = React.useRef(new Map<string, State>());
	/** What counts on this page. */
	const here = React.useMemo(() => {
		const only = <One extends { page?: string | string[] }>(
			all: One[] | undefined,
		) => (all ?? []).filter((one) => isOnPage(one, page));
		return {
			presets: only(info?.presets),
			actions: only(info?.actions),
			controls: only(info?.controls),
		};
	}, [info, page]);
	const partIds = React.useMemo(() => (part ? idsOf(part) : []), [part, idsOf]);

	// Hiding the rest changes nothing about how it runs.
	React.useEffect(() => {
		engine.current?.painter.keep(isAlone && partIds.length ? partIds : null);
	}, [isAlone, partIds]);

	const change = (patch: State, isFresh = false) => {
		setState((all) => ({ ...all, ...patch }));
		engine.current?.set(patch, isFresh);
	};

	const setPage = (next: string) => {
		if (next === page) return;
		if (page) byPage.current.set(page, state);
		setSelected(null);
		change({ ...defaults, ...byPage.current.get(next), page: next }, true);
	};

	/** What's under the pointer, and the line of the game's files that makes it. */
	const look = async (x: number, y: number): Promise<Mark | null> => {
		const { w, h } = designDevices[device];
		const all = (await engine.current?.pick(x, y)) ?? [];
		let about: Element | null | undefined;
		// Something over the whole screen, such as a shade, is rarely what anyone points at.
		for (const one of all.slice(0, 8)) {
			const found = await engine.current?.inspect(one);
			about ??= found;
			if (!found || found.w * found.h > w * h * 0.8) continue;
			about = found;
			break;
		}
		return about
			? { name: spotOf(about, folder).name, ids: [about.id], info: about }
			: null;
	};

	return {
		id,
		projectId: project?.id,
		design,
		base,
		variant,
		setVariant: (next: string) => {
			remember({ variant: next });
			setPicked(next);
		},
		device,
		setDevice: (next: DesignDevice) => {
			remember({ device: next });
			setDevice(next);
		},
		info,
		pages: info?.pages ?? [],
		page,
		setPage,
		here,
		state,
		defaults,
		change,
		/** Everything as the Design has it by itself, and then this on top. */
		setSituation: (set: State) => change({ ...defaults, ...set }, true),
		act: (name: string) => engine.current?.action(name),
		replay: () => change({}, true),
		reopen: () => setRound((count) => count + 1),
		speed,
		setSpeed,
		step: () => {
			if (engine.current) engine.current.clock.step = 1 / 60;
		},
		mode,
		setMode,
		part,
		setPart,
		partIds,
		idsOf,
		isAlone,
		setIsAlone,
		components,
		folder,
		hovered,
		setHovered,
		selected,
		setSelected,
		look,
		comments,
		/** What no agent knows about yet. */
		unsent: comments.filter(isUnsent),
		comment: (input: {
			text: string;
			x: number;
			y: number;
			info?: Element;
		}) => {
			if (!project) return;
			const { info: about, ...rest } = input;
			const { name, file, line } = about ? spotOf(about, folder) : {};
			void attempt(
				api.design.comment.mutate({
					id: project.id,
					design: id,
					...rest,
					variant,
					device,
					state,
					page: info?.pages.find((one) => one.id === page),
					situation: here.presets.find(({ set }) =>
						isInSituation(state, defaults, set),
					)?.name,
					element:
						about && name
							? {
									name,
									file,
									line,
									class: about.class,
									path: about.path.slice(0, 1000),
									text: about.props.Text?.slice(0, 1000) || undefined,
									box: {
										x: Math.round(about.x),
										y: Math.round(about.y),
										w: Math.round(about.w),
										h: Math.round(about.h),
									},
									inside: about.chain
										.slice(0, 5)
										.map((one) => one.name.slice(0, 300)),
								}
							: null,
				}),
			);
		},
		trouble,
		setTrouble,
		log,
		notes,
		stepping,
		isOpening,
		engine,
		world,
		backdrop: backdropOf(info?.backdrop, base),
	};
}

export type DesignSession = ReturnType<typeof useDesignSession>;

function backdropOf(backdrop: string | undefined, base: string) {
	if (!backdrop) return BACKDROP;
	return /^#|^rgb/.test(backdrop)
		? backdrop
		: `center / cover url("${base}image?path=${encodeURIComponent(backdrop)}")`;
}

/** Whether everything in a situation is set the way it says. */
export const isInSituation = (state: State, defaults: State, set: State) =>
	Object.entries({ ...defaults, ...set }).every(
		([id, value]: [string, Value]) => state[id] === value,
	);
