import type {
	Approval,
	Item,
	Thread,
	ThreadEvent,
} from "@kubyx-studio/api/contract";
import * as React from "react";
import { api } from "./api";

export type ConversationState = {
	items: Item[];
	approval: Approval | null;
	/** What the user may want to say next. */
	suggestion: string | null;
};

export function applyEvent(
	state: ConversationState | null,
	event: ThreadEvent,
): ConversationState | null {
	if (event.type === "all") {
		const { items, approval, suggestion } = event;
		return { items, approval, suggestion };
	}
	if (!state) return state;
	if (event.type === "approval") return { ...state, approval: event.approval };
	if (event.type === "suggestion") return { ...state, suggestion: event.text };
	if (event.type === "remove") {
		const gone = new Set(event.ids);
		return { ...state, items: state.items.filter(({ id }) => !gone.has(id)) };
	}
	const { item, isLast } = event;
	if (isLast) {
		const others = state.items.filter(({ id }) => id !== item.id);
		return { ...state, items: [...others, item] };
	}
	const known = state.items.findLastIndex((other) => other.id === item.id);
	return {
		...state,
		items: known < 0 ? [...state.items, item] : state.items.with(known, item),
	};
}

type State = ConversationState | null;

/** A Thread's conversation, live. Whoever needs a part of it only hears about that part. */
export class ConversationStore {
	#state: State = null;
	readonly #listeners = new Set<() => void>();

	readonly get = () => this.#state;

	readonly subscribe = (listener: () => void) => {
		this.#listeners.add(listener);
		return () => void this.#listeners.delete(listener);
	};

	apply(event: ThreadEvent) {
		const next = applyEvent(this.#state, event);
		if (next === this.#state) return;
		this.#state = next;
		for (const listener of this.#listeners) listener();
	}
}

export function useConversationStore(threadId: string | null) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: every Thread has its own.
	const store = React.useMemo(() => new ConversationStore(), [threadId]);
	React.useEffect(() => {
		if (!threadId) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let stop = () => {};
		const watch = () => {
			const { unsubscribe } = api.thread.watch.subscribe(
				{ id: threadId },
				{
					onData: (event) => store.apply(event),
					// It would stay as it is forever otherwise, or never show at all.
					onError: (error) => {
						console.warn(`A Thread couldn't be watched: ${error.message}`);
						timer = setTimeout(watch, 2000);
					},
				},
			);
			stop = unsubscribe;
		};
		watch();
		return () => {
			clearTimeout(timer);
			stop();
		};
	}, [threadId, store]);
	return store;
}

/** One part of a conversation. It only draws again when that part is another one. */
export function usePart<Part>(
	store: ConversationStore,
	select: (state: State) => Part,
	isSame: (before: Part, next: Part) => boolean = Object.is,
): Part {
	const last = React.useRef<{ part: Part } | null>(null);
	return React.useSyncExternalStore(store.subscribe, () => {
		const part = select(store.get());
		if (!last.current || !isSame(last.current.part, part)) {
			last.current = { part };
		}
		return last.current.part;
	});
}

const itself = (state: State) => state;

/** All of it. For what shows every change. */
export const useConversation = (threadId: string | null) =>
	usePart(useConversationStore(threadId), itself);

/** The last item, as long as only its content changes. Enough to know how long ago something happened. */
export const lastOf = (state: State) => state?.items.at(-1);
export const isSameMoment = (a: Item | undefined, b: Item | undefined) =>
	a === b ||
	(a?.id === b?.id &&
		a?.at === b?.at &&
		(a?.kind === "step" && a.endedAt) === (b?.kind === "step" && b.endedAt));

export type StepItem = Extract<Item, { kind: "step" }>;
export type ReportItem = Extract<Item, { kind: "report" }>;

export type StepRow = {
	kind: "step";
	id: string;
	step: StepItem;
	/** What the sub-agent that this step started answered. */
	report?: ReportItem;
	/** The sub-agent already existed, and got another message. */
	isFollowUp?: boolean;
};
/** Sub-agents that answered after the agent went on with something else. */
export type ReportsRow = { kind: "reports"; id: string; reports: ReportItem[] };

/** Steps in a row are shown as one list. */
export type Block =
	| { kind: "steps"; id: string; rows: (StepRow | ReportsRow)[] }
	/** Something the agent showed stands by itself, not among its steps. */
	| { kind: "page"; id: string; step: StepItem; pageId: string }
	/** Sounds to hear and to choose from. */
	| { kind: "sounds"; id: string; step: StepItem; soundIds: string[] }
	| Exclude<Item, StepItem | ReportItem>;

export type UserItem = Extract<Item, { kind: "user" }>;

/** Messages the agent hasn't got to wait below everything else. */
export function splitUnread(items: Item[]) {
	const isUnread = (item: Item): item is UserItem =>
		item.kind === "user" && item.isUnread === true;
	const unread = items.filter(isUnread);
	return {
		read: unread.length > 0 ? items.filter((item) => !isUnread(item)) : items,
		unread,
	};
}

/** After this long, the Provider forgot what it had ready of a conversation, and reads all of it again. */
const FORGOTTEN_AFTER = 60 * 60_000;
/** Shorter ones aren't worth losing any detail for. */
const LONG = 100_000;

/** Whether older messages should be summarized before the next one. */
export function isWorthShortening(
	items: Item[],
	tokens: number,
	now = Date.now(),
) {
	const last = items.at(-1);
	return (
		last !== undefined && tokens >= LONG && now - last.at >= FORGOTTEN_AFTER
	);
}

/** Below this, reading everything again costs next to nothing. */
const NOTICEABLE = 20_000;

export type Cache = {
	isWarm: boolean;
	until: number;
	tokens: number;
	/** Claude forgets it right then. Codex only promises to keep it until then. */
	isExact: boolean;
	/** Sending now costs enough to say so first. */
	isCostly: boolean;
};

/** What Codex promises, when it hasn't said anything yet. */
const CODEX_KEEPS = 30 * 60_000;

/** Whether the Provider still has a conversation ready. */
export function cacheOf(
	thread: Thread,
	items: Item[],
	now = Date.now(),
): Cache | null {
	const { provider, tokens, status, cacheUntil } = thread;
	const last = items.at(-1);
	if (tokens === 0 || !last) return null;
	// Nobody can say it for Gemini.
	if (provider === "gemini" && !cacheUntil) return null;
	const isExact = provider === "claude";
	const lastAt = (last.kind === "step" && last.endedAt) || last.at;
	const until =
		cacheUntil ?? lastAt + (isExact ? FORGOTTEN_AFTER : CODEX_KEEPS);
	// Each step of a working agent makes it last longer.
	const isWarm = now < until || status === "working";
	return {
		isWarm,
		until,
		tokens,
		isExact,
		isCostly: isExact && !isWarm && tokens >= NOTICEABLE,
	};
}

/** An answer belongs to the step that asked for it. It only gets a row of its own when that step is further up. */
export function toBlocks(items: Item[]): Block[] {
	const blocks: Block[] = [];
	const asked = new Map<string, StepRow>();
	const add = (row: StepRow | ReportsRow) => {
		const last = blocks.at(-1);
		if (last?.kind === "steps") last.rows.push(row);
		else blocks.push({ kind: "steps", id: row.id, rows: [row] });
	};
	for (const item of items) {
		if (
			item.kind === "step" &&
			item.action.type === "page" &&
			item.action.pageId
		) {
			const { pageId } = item.action;
			blocks.push({ kind: "page", id: item.id, step: item, pageId });
		} else if (
			item.kind === "step" &&
			item.action.type === "sound" &&
			item.action.tool === "show" &&
			item.action.soundIds
		) {
			const { soundIds } = item.action;
			blocks.push({ kind: "sounds", id: item.id, step: item, soundIds });
		} else if (item.kind === "step") {
			const row: StepRow = { kind: "step", id: item.id, step: item };
			if (item.action.type === "delegate" && item.action.threadId) {
				row.isFollowUp = asked.has(item.action.threadId);
				asked.set(item.action.threadId, row);
			}
			add(row);
		} else if (item.kind === "report") {
			const row = asked.get(item.threadId);
			if (row) row.report = item;
			const last = blocks.at(-1);
			const rows = last?.kind === "steps" ? last.rows : [];
			if (row && rows.includes(row)) continue;
			const before = rows.at(-1);
			if (before?.kind === "reports") before.reports.push(item);
			else add({ kind: "reports", id: item.id, reports: [item] });
		} else blocks.push(item);
	}
	return blocks;
}

const isSameRow = (a: StepRow | ReportsRow, b: StepRow | ReportsRow) =>
	a.kind === "step"
		? b.kind === "step" &&
			a.step === b.step &&
			a.report === b.report &&
			a.isFollowUp === b.isFollowUp
		: b.kind === "reports" &&
			a.reports.length === b.reports.length &&
			a.reports.every((report, index) => report === b.reports[index]);

/** Takes over every part that didn't change, so only the ones that did are drawn again. */
export function keepSame(before: Block[], next: Block[]): Block[] {
	return next.map((block, index) => {
		const old = before[index];
		if (block.kind === "page" && old?.kind === "page") {
			return old.step === block.step ? old : block;
		}
		if (block.kind === "sounds" && old?.kind === "sounds") {
			return old.step === block.step ? old : block;
		}
		if (block.kind !== "steps" || old?.kind !== "steps") return block;
		if (old.id !== block.id) return block;
		const rows = block.rows.map((row, at) => {
			const same = old.rows[at];
			return same && isSameRow(same, row) ? same : row;
		});
		const isSame =
			rows.length === old.rows.length &&
			rows.every((row, at) => row === old.rows[at]);
		return isSame ? old : { ...block, rows };
	});
}

/** So many rows are on the page at first. A row is a step or a message. */
export const MANY_ROWS = 50;
/** And so many more each time. */
export const MORE_ROWS = 25;

const sizeOf = (block: Block) =>
	block.kind === "steps" ? block.rows.length : 1;

export const rowsIn = (blocks: Block[]) =>
	blocks.reduce((sum, block) => sum + sizeOf(block), 0);

/** How many rows of a conversation aren't worth drawing yet. */
export const hiddenAt = (total: number) => Math.max(0, total - MANY_ROWS);

/** Without the first rows. */
export function withoutFirst(blocks: Block[], hidden: number): Block[] {
	let left = hidden;
	return blocks.flatMap((block) => {
		const size = sizeOf(block);
		const gone = Math.min(left, size);
		left -= gone;
		if (gone === 0) return block;
		return gone === size || block.kind !== "steps"
			? []
			: { ...block, rows: block.rows.slice(gone) };
	});
}

/**
 * Whether the agent is busy without showing it: nothing is being written, and no step is running.
 * It's a key that changes with every step, or null.
 */
export function thinkingKey(items: Item[]): string | null {
	const last = items.at(-1);
	if (!last) return "start";
	if (last.kind === "agent" && last.streaming) return null;
	if (last.kind === "notice" && last.notice === "shortening") return null;
	if (last.kind !== "step") return last.id;
	const isBusy = items
		.slice(items.findLastIndex(({ kind }) => kind !== "step") + 1)
		.some(
			(item) =>
				item.kind === "step" &&
				(item.status === "running" || item.status === "needs-you"),
		);
	return isBusy ? null : `${last.id}-${last.endedAt}`;
}

/** Whether the only thing that still runs in this turn is other agents' work. */
export function isWaitingForAgents(items: Item[]) {
	const last = items.at(-1);
	if (last?.kind === "agent" && last.streaming) return false;
	const running = items.filter(
		(item) => item.kind === "step" && item.status === "running",
	);
	return (
		running.length > 0 &&
		running.every(
			(item) => item.kind === "step" && item.action.type === "delegate",
		)
	);
}

export type FileChange = {
	path: string;
	added: number;
	removed: number;
	patches: string[];
};

/** Everything one turn changed, file by file. The turn ends with `outcomeId`. */
export function changesOf(items: Item[], outcomeId: string): FileChange[] {
	const end = items.findIndex(({ id }) => id === outcomeId);
	if (end < 0) return [];
	const start = items.findLastIndex(
		(item, index) => index < end && item.kind === "user" && !item.steered,
	);
	const files = new Map<string, FileChange>();
	for (const item of items.slice(Math.max(0, start), end)) {
		if (item.kind !== "step" || item.status !== "done") continue;
		if (item.action.type !== "edit") continue;
		const { path, added, removed, patch } = item.action;
		const file = files.get(path) ?? { path, added: 0, removed: 0, patches: [] };
		files.set(path, {
			path,
			added: file.added + added,
			removed: file.removed + removed,
			patches: patch ? [...file.patches, patch] : file.patches,
		});
	}
	return [...files.values()];
}
