import { expect, test } from "bun:test";
import { StudioBusy, takeTurn } from "./busy";

const quick = { patience: 30, opening: 60, look: 5 };

function setUp(by: { title: string } | undefined) {
	let free = () => {};
	let lose = (_: Error) => {};
	const turn = new Promise<void>((resolve, reject) => {
		free = resolve;
		lose = reject;
	});
	const heard: string[] = [];
	const coming = new Set<string>();
	const ran: string[] = [];
	const wanted: boolean[] = [];
	const call = (what: string) =>
		takeTurn(
			async () => {
				ran.push(what);
				return what;
			},
			{
				...quick,
				key: "a game",
				name: "Game",
				coming,
				use: async (run, isWanted) => {
					await turn;
					wanted.push(isWanted());
					return run(undefined);
				},
				about: () => ({ by, note: null }),
				later: (run) => void run().then((text) => heard.push(text)),
			},
		);
	return { call, free, lose, heard, ran, coming, wanted };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("an agent doesn't sit and wait for a Studio that another one uses", async () => {
	const { call, free, heard, ran, coming, wanted } = setUp({ title: "Shop" });
	const from = Date.now();
	const [first, second] = await Promise.allSettled([call("one"), call("two")]);
	expect(Date.now() - from).toBeLessThan(500);
	expect(first).toMatchObject({ status: "rejected" });
	expect(second).toMatchObject({ status: "rejected" });
	const { reason } = first as PromiseRejectedResult;
	expect(reason).toBeInstanceOf(StudioBusy);
	expect(reason.message).toContain("the Thread “Shop” works in it");
	expect(reason.message).toContain("Read the code first");
	// Asking again answers right away.
	expect(call("three")).rejects.toThrow("Your turn is saved");
	free();
	await settle();
	// One message for all of them, and nothing old runs behind the agent's back.
	expect(heard).toEqual([expect.stringContaining("is free now")]);
	expect(ran).toEqual([]);
	// So a Studio that was closed isn't opened before anybody hears that it's free.
	expect(wanted).toEqual([false, false]);
	expect(coming.size).toBe(0);
	expect(await call("four")).toBe("four");
});

test("a turn that comes soon is simply used", async () => {
	const { call, free, heard } = setUp({ title: "Shop" });
	const answer = call("one");
	free();
	expect(await answer).toBe("one");
	expect(heard).toEqual([]);
});

test("an agent hears when it can't be opened at all", async () => {
	const { call, lose, heard } = setUp(undefined);
	expect(call("one")).rejects.toThrow("isn't ready yet");
	await new Promise((resolve) => setTimeout(resolve, 120));
	lose(new Error("Roblox Studio is signed out"));
	await settle();
	expect(heard).toEqual(["“Game” can't be used: Roblox Studio is signed out"]);
});
