import { randomUUID } from "node:crypto";
import type {
	Item,
	StepAction,
	StepItem,
	StepStatus,
} from "@kubyx-studio/api/contract";
import { throttle } from "../channel";
import { foundNothing } from "./search-miss";

type AgentText = Extract<Item, { kind: "agent" }>;

/** A step that was cut off. An edit that never finished changed nothing. */
export function toStopped(step: StepItem): StepItem {
	const { action } = step;
	return {
		...step,
		status: "stopped",
		isQueued: undefined,
		endedAt: Date.now(),
		action:
			action.type === "edit"
				? { ...action, live: undefined, added: 0, removed: 0 }
				: action,
	};
}

/** Two looks in a row as one, or nothing when they're of different kinds. */
function join(before: StepAction, next: StepAction): StepAction | null {
	if (before.type === "explore" && next.type === "explore") {
		return {
			type: "explore",
			files: [...new Set([...before.files, ...next.files])],
			searches: [...before.searches, ...next.searches],
		};
	}
	return before.type === "images" && next.type === "images"
		? { type: "images", files: [...new Set([...before.files, ...next.files])] }
		: null;
}

/**
 * Turns what one agent says and does into items, whichever Provider it's from. Every text and tool call has the
 * Provider's own id. Reading and searching in a row share one step.
 */
export class Transcript {
	/** Steps that haven't finished. */
	readonly #running = new Map<string, StepItem>();
	readonly #texts = new Map<string, AgentText>();
	/** The step that collects reading and searching, or pictures, while nothing else happened. */
	#explore: StepItem | undefined;
	#dirty = new Map<string, Item>();
	readonly #flush = throttle(() => this.#sendDirty(), 60);

	constructor(private readonly emit: (item: Item, final: boolean) => void) {}

	/** More words arrived. */
	write(id: string, words: string) {
		const text = this.#texts.get(id) ?? {
			id: randomUUID(),
			kind: "agent",
			at: Date.now(),
			text: "",
			streaming: true,
		};
		const next: AgentText = { ...text, text: text.text + words };
		this.#texts.set(id, next);
		if (!next.text.trim()) return;
		this.#explore = undefined;
		this.#show(next);
	}

	/** The text is complete. `whole` replaces what arrived, if the Provider sends it. */
	finishText(id: string, whole?: string) {
		if (!this.#texts.has(id) && whole) this.write(id, whole);
		const text = this.#texts.get(id);
		if (!text) return;
		this.#texts.delete(id);
		const next = { ...text, text: whole ?? text.text, streaming: false };
		if (next.text.trim()) this.#save(next);
	}

	/** An item of its own, such as a note. */
	add(item: Item) {
		this.#explore = undefined;
		this.#save(item);
	}

	has(id: string) {
		return this.#running.has(id);
	}

	/** The running steps of one tool call that changes several files. */
	idsStartingWith(start: string) {
		return [...this.#running.keys()].filter((id) => id.startsWith(start));
	}

	action(id: string) {
		return this.#running.get(id)?.action;
	}

	/** A file that's being written, or anything else that changes many times a second. */
	preview(id: string, action: StepAction) {
		this.#explore = undefined;
		const step = {
			...(this.#running.get(id) ?? this.#newStep(action)),
			action,
		};
		this.#running.set(id, step);
		this.#show(step);
	}

	/** Whether something runs that a new tool may have to wait for. */
	get isBusy() {
		return [...this.#running.values()].some(
			({ endedAt, action }) =>
				endedAt === undefined &&
				action.type !== "delegate" &&
				action.type !== "explore" &&
				action.type !== "images",
		);
	}

	/** It waited for another tool, and runs only now. */
	begin(id: string) {
		const step = this.#running.get(id);
		if (!step?.isQueued) return;
		const next = { ...step, isQueued: undefined, at: Date.now() };
		this.#running.set(id, next);
		this.#show(next);
	}

	/**
	 * It's over, though its result comes later: Claude hands over the results of one reply all at once. What the user
	 * sees ends here, and `finish` only adds what came out of it.
	 */
	settle(id: string) {
		const step = this.#running.get(id);
		if (!step || step.endedAt !== undefined || step.status !== "running") {
			return;
		}
		// These are shared by several calls.
		if (step.action.type === "explore" || step.action.type === "images") return;
		const next: StepItem = {
			...step,
			status: "done",
			isQueued: undefined,
			endedAt: Date.now(),
		};
		this.#running.set(id, next);
		this.#show(next);
	}

	/** The agent called a tool, and its input is complete. */
	start(id: string, action: StepAction, isQueued = false) {
		if (action.type !== "explore" && action.type !== "images") {
			this.#explore = undefined;
			const started = this.#running.get(id);
			const live =
				started?.action.type === "edit" && action.type === "edit"
					? { ...started.action, path: action.path }
					: action;
			const step = {
				...(started ?? this.#newStep(live)),
				action: live,
				...(isQueued && !started && { isQueued }),
			};
			this.#running.set(id, step);
			this.#save(step);
			return;
		}
		const group = this.#explore;
		const joined = group && join(group.action, action);
		const step: StepItem = joined
			? { ...group, status: "running", action: joined }
			: this.#newStep(action);
		this.#updateExplore(step);
		this.#running.set(id, step);
		this.#save(step);
	}

	finish(
		id: string,
		{
			status,
			action,
			error,
			exitCode,
		}: {
			status: StepStatus;
			/** With what came out of it. */
			action?: StepAction;
			error?: string;
			/** Of a command, when the Provider says it. */
			exitCode?: number | null;
		},
	) {
		const step = this.#running.get(id);
		if (!step) return;
		this.#running.delete(id);
		if (step.action.type === "explore" || step.action.type === "images") {
			const isOver = ![...this.#running.values()].some(
				(running) => running.id === step.id,
			);
			if (!isOver) return;
			// A file that isn't there is a normal part of looking around.
			const done: StepItem = { ...step, status: "done", endedAt: Date.now() };
			if (this.#explore?.id === step.id) this.#explore = done;
			this.#save(done);
			return;
		}
		const what = action ?? step.action;
		const isFine =
			status === "failed" &&
			what.type === "command" &&
			foundNothing(what.command, what.output ?? "", exitCode);
		this.#save({
			...step,
			status: isFine ? "done" : status,
			isQueued: undefined,
			endedAt: step.endedAt ?? Date.now(),
			action: what,
			error: status === "failed" && !isFine ? error?.slice(0, 2000) : undefined,
		});
	}

	setStatus(id: string, status: StepStatus) {
		const step = this.#running.get(id);
		if (!step) return;
		const next = { ...step, status, isQueued: undefined, endedAt: undefined };
		this.#running.set(id, next);
		this.#save(next);
	}

	/** The turn is over. Whatever didn't finish was cut off. */
	end() {
		this.#sendDirty();
		for (const id of [...this.#texts.keys()]) this.finishText(id);
		for (const step of new Set(this.#running.values())) {
			this.#save(toStopped(step));
		}
		this.#running.clear();
		this.#explore = undefined;
	}

	close() {
		this.#flush.cancel();
	}

	#newStep(action: StepAction): StepItem {
		return {
			id: randomUUID(),
			kind: "step",
			at: Date.now(),
			status: "running",
			action,
		};
	}

	/** Every call in the group points at the same, newest step. */
	#updateExplore(step: StepItem) {
		this.#explore = step;
		for (const [id, running] of this.#running) {
			if (running.id === step.id) this.#running.set(id, step);
		}
	}

	/** Fast changes, such as words arriving, are grouped. */
	#show(item: Item) {
		this.#dirty.set(item.id, item);
		this.#flush.request();
	}

	#sendDirty() {
		this.#flush.cancel();
		const items = this.#dirty;
		this.#dirty = new Map();
		for (const item of items.values()) this.emit(item, false);
	}

	#save(item: Item) {
		this.#dirty.delete(item.id);
		this.#sendDirty();
		this.emit(item, true);
	}
}
