import { expect, test } from "bun:test";
import type { Item, ThreadEvent } from "@kubyx-studio/api/contract";
import { Channel, onlyLatest } from "./channel";
import { joinEvents } from "./studio";

test("a reader that sleeps only finds the newest state", async () => {
	const channel = new Channel<number>(onlyLatest);
	const stop = new AbortController();
	expect(channel.isHeard).toBe(false);
	const reader = channel.listen(stop.signal);
	const first = reader.next();
	for (let state = 1; state <= 1000; state++) channel.send(state);
	expect(channel.isHeard).toBe(true);
	expect((await first).value).toBe(1000);
	channel.send(1001);
	expect((await reader.next()).value).toBe(1001);
	stop.abort();
	await reader.next();
	expect(channel.isHeard).toBe(false);
});

test("a message that grows waits only once, and nothing changes its order", () => {
	const item = (id: string, text: string, isLast?: true): ThreadEvent => ({
		type: "item",
		item: { id, text } as unknown as Item,
		...(isLast && { isLast }),
	});
	const waiting: ThreadEvent[] = [];
	const say = (...events: ThreadEvent[]) => {
		for (const event of events) joinEvents(waiting, event);
	};
	say(item("a", "H"), item("b", "x"), item("a", "Hello"));
	expect(waiting).toEqual([item("a", "Hello"), item("b", "x")]);
	// It was taken away in between, so the new one has to come after that.
	say({ type: "remove", ids: ["a"] }, item("a", "again"));
	say(item("b", "moved", true), item("b", "y"));
	expect(waiting.slice(2)).toEqual([
		{ type: "remove", ids: ["a"] },
		item("a", "again"),
		item("b", "moved", true),
		item("b", "y"),
	]);
});
