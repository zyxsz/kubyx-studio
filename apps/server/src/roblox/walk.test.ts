import { expect, test } from "bun:test";
import { arrive } from "./playtest";

const walk = (places: string[]) => {
	const left = [...places];
	return arrive(
		async () => (left.length > 1 ? left.shift() : left[0]) ?? "",
		[90, 6004, 40],
		"Navigation started",
		() => false,
		700,
	);
};

test("a walk is over once the character is there", async () => {
	await walk([
		"away=165.0 at=0, 6004, -100",
		"away=60.0 at=50, 6004, 0",
		"away=2.0 at=89, 6004, 39",
	]);
	// A game without the usual character: nobody can tell, so it goes on as before.
	await walk(["none"]);
});

test("one that never gets there fails, and says where it stands", async () => {
	expect(walk(["away=165.0 at=0, 6004, -100"])).rejects.toThrow(
		"It stands at 0, 6004, -100, 165 studs away",
	);
	await Bun.sleep(1200);
});
