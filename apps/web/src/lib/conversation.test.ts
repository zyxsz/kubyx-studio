// The module also talks to the server, which isn't needed here.
import { expect, mock, test } from "bun:test";
import type { Item } from "@kubyx-studio/api/contract";

mock.module("./api", () => ({ api: {} }));
const { applyEvent, changesOf, isWaitingForAgents, thinkingKey, toBlocks } =
	await import("./conversation");

const user = (id: string, steered = false): Item => ({
	id,
	kind: "user",
	at: 0,
	text: id,
	images: [],
	steered,
});
const edit = (id: string, path: string, patch: string): Item => ({
	id,
	kind: "step",
	at: 0,
	status: "done",
	action: { type: "edit", path, isNew: false, added: 1, removed: 0, patch },
});
const outcome = (id: string): Item => ({
	id,
	kind: "outcome",
	at: 0,
	seconds: 1,
	files: [],
});

test("events add, replace, and start over", () => {
	const first = applyEvent(null, {
		type: "all",
		items: [user("a")],
		approval: null,
	});
	const added = applyEvent(first, { type: "item", item: user("b") });
	const replaced = applyEvent(added, { type: "item", item: user("a", true) });
	expect(replaced?.items).toEqual([user("a", true), user("b")]);
});

test("steps in a row become one block, which keeps its id as it grows", () => {
	const items = [
		user("a"),
		edit("1", "x", ""),
		edit("2", "y", ""),
		user("b"),
		edit("3", "z", ""),
	];
	expect(toBlocks(items).map(({ id }) => id)).toEqual(["a", "1", "b", "3"]);
});

test("an answer joins the step that asked, or gets one line once the agent went on", () => {
	const ask = (id: string): Item => ({
		id: `ask-${id}`,
		kind: "step",
		at: 0,
		status: "done",
		action: { type: "delegate", about: id, threadId: id },
	});
	const answer = (id: string): Item => ({
		id: `answer-${id}`,
		kind: "report",
		at: 0,
		threadId: id,
		title: id,
		result: "done",
	});
	const talk: Item = {
		id: "talk",
		kind: "agent",
		at: 0,
		text: "Waiting",
		streaming: false,
	};
	const rows = (items: Item[]) =>
		toBlocks(items).map((block) =>
			block.kind === "steps"
				? block.rows.map((row) =>
						row.kind === "reports"
							? row.reports.map(({ id }) => id)
							: [row.id, row.report?.id],
					)
				: block.id,
		);
	expect(rows([ask("a"), ask("b"), answer("b"), answer("a")])).toEqual([
		[
			["ask-a", "answer-a"],
			["ask-b", "answer-b"],
		],
	]);
	expect(rows([ask("a"), ask("b"), talk, answer("b"), answer("a")])).toEqual([
		[
			["ask-a", "answer-a"],
			["ask-b", "answer-b"],
		],
		"talk",
		[["answer-b", "answer-a"]],
	]);
});

test("a turn that only runs other agents is waiting", () => {
	const delegate: Item = {
		id: "d",
		kind: "step",
		at: 0,
		status: "running",
		action: { type: "delegate", about: "Read" },
	};
	const command: Item = {
		...delegate,
		id: "c",
		action: { type: "command", command: "x" },
	};
	expect(isWaitingForAgents([user("a")])).toBe(false);
	expect(isWaitingForAgents([user("a"), delegate])).toBe(true);
	expect(isWaitingForAgents([delegate, command])).toBe(false);
	expect(isWaitingForAgents([{ ...delegate, status: "done" }])).toBe(false);
});

test("changes only cover their own turn, steering included", () => {
	const items = [
		user("a"),
		edit("1", "x", "p1"),
		outcome("o1"),
		user("b"),
		edit("2", "x", "p2"),
		user("c", true),
		edit("3", "x", "p3"),
		outcome("o2"),
	];
	expect(changesOf(items, "o2")).toEqual([
		{ path: "x", added: 2, removed: 0, patches: ["p2", "p3"] },
	]);
});

test("the agent looks busy whenever nothing else moves", () => {
	const running = { ...edit("1", "x", ""), status: "running" } as Item;
	const reply = (streaming: boolean): Item => ({
		id: "r",
		kind: "agent",
		at: 0,
		text: "a",
		streaming,
	});
	expect(thinkingKey([user("a")])).not.toBeNull();
	expect(thinkingKey([user("a"), running])).toBeNull();
	expect(thinkingKey([user("a"), running, edit("2", "y", "")])).toBeNull();
	expect(thinkingKey([user("a"), edit("1", "x", "")])).not.toBeNull();
	expect(thinkingKey([user("a"), reply(true)])).toBeNull();
	expect(thinkingKey([user("a"), reply(false)])).not.toBeNull();
});
