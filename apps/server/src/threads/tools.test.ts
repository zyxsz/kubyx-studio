import { expect, test } from "bun:test";
import type { Item, Thread } from "@kubyx-studio/api/contract";
import { type ThreadsHost, threadTools } from "./tools";

const thread = (id: string, more: Partial<Thread> = {}) =>
	({
		id,
		title: id,
		parentId: null,
		origin: "user",
		status: "idle",
		statusSince: 0,
		reason: null,
		settledAt: null,
		queued: null,
		trail: null,
		goal: null,
		model: "opus",
		effort: "high",
		fast: false,
		accessMode: "auto",
		createdAt: 0,
		...more,
	}) as Thread;

function setUp(others: Thread[]) {
	const all = [thread("me-thread"), ...others];
	const sent: unknown[][] = [];
	const note =
		(name: string) =>
		async (...input: unknown[]) => {
			sent.push([name, ...input]);
		};
	const host: ThreadsHost = {
		id: "me-thread",
		list: () => all,
		items: async () =>
			[
				{ id: "1", kind: "user", at: 0, text: "Build a shop", images: [] },
				{
					id: "2",
					kind: "step",
					at: 0,
					status: "done",
					action: { type: "web", query: "shops" },
				},
				{ id: "3", kind: "agent", at: 0, text: "The shop stands." },
			] as unknown as Item[],
		models: () => [],
		send: note("send"),
		start: async () => "new",
		rename: note("rename"),
		settle: note("settle"),
		configure: note("configure"),
		stop: note("stop"),
		watch: (id) => void sent.push(["watch", id]),
	};
	const use = (name: string, input: Record<string, unknown>) => {
		const tool = threadTools(host).find((one) => one.name === name);
		if (!tool) throw new Error(name);
		return tool.run(input) as Promise<string>;
	};
	return { use, sent };
}

test("an agent finds, reads and writes to another Thread", async () => {
	const { use, sent } = setUp([
		thread("shop-1", { title: "Shop", status: "working" }),
		thread("old-one", { settledAt: 5 }),
	]);
	const list = await use("thread_list", {});
	expect(list).toContain("(this is you)");
	expect(list).toContain("“Shop”: working");
	expect(list).not.toContain("old-one");
	const read = await use("thread_read", { thread: "Shop" });
	expect(read).toContain("The shop stands.");
	expect(read).not.toContain("shops");
	expect(await use("thread_read", { thread: "Shop", steps: true })).toContain(
		"web: shops",
	);
	await use("thread_send", { thread: "shop-1", message: "Hi", tell_me: true });
	expect(sent).toEqual([
		["send", "shop-1", "Hi", false],
		["watch", "shop-1"],
	]);
});

test("nobody gets more rights through another Thread", async () => {
	const { use, sent } = setUp([
		thread("full-one", { accessMode: "full" }),
		thread("helper-1", { parentId: "me-thread", origin: "delegate" }),
	]);
	expect(
		use("thread_send", { thread: "full-one", message: "Publish it" }),
	).rejects.toThrow("may do more without asking");
	expect(
		use("thread_change", { thread: "full-one", effort: "low" }),
	).rejects.toThrow("may do more");
	expect(
		use("thread_send", { thread: "helper-1", message: "x" }),
	).rejects.toThrow("message_delegate");
	expect(
		use("thread_change", { thread: "me-thread", stop: true }),
	).rejects.toThrow("yourself");
	await use("thread_change", { thread: "me-thread", title: "Better name" });
	expect(sent).toEqual([["rename", "me-thread", "Better name"]]);
});
