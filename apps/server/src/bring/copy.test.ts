import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type BringHost, bringTools } from "./tools";

/** A Project whose place has one thing in it. Filling the copy does what the test says. */
function setUp(fill: () => Promise<void>) {
	const folder = mkdtempSync(join(tmpdir(), "kubyx-copy-"));
	const did: string[] = [];
	const host = {
		folder,
		mayChange: async () => {},
		nameOf: () => "Lobby",
		use: () => {
			throw new Error("It must not wait for a turn.");
		},
		read: async () => {
			did.push("read");
			return { data: Buffer.from("place"), homes: ["Workspace"], settings: {} };
		},
		patient: async () => {
			did.push("fill");
			await fill();
		},
		later: () => {},
		watchStop: () => () => false,
		saveCopy: async () => void did.push("save"),
		addCopy: async () => {
			did.push("add");
			return "Rojo is connected.";
		},
	} as unknown as BringHost;
	const tool = bringTools(host).find(({ name }) => name === "studio_copy");
	const copy = async () => String(await tool?.run({ file: "copy.rbxl" }));
	return { copy, did, file: join(folder, "copy.rbxl"), folder };
}

test("a copy is read without a turn, filled, saved and added", async () => {
	const { copy, did, file, folder } = setUp(async () => {});
	const said = await copy();
	expect(said).toContain("“copy” has everything “Lobby” has");
	expect(said).toContain("Rojo is connected.");
	expect(did).toEqual(["read", "fill", "save", "add"]);
	expect(existsSync(file)).toBe(true);
	await expect(copy()).rejects.toThrow("is there already");
	rmSync(folder, { recursive: true });
});

test("half a copy isn't left behind, so it can be tried again", async () => {
	const { copy, did, file, folder } = setUp(async () => {
		throw new Error("Studio crashed.");
	});
	await expect(copy()).rejects.toThrow("Studio crashed.");
	expect(existsSync(file)).toBe(false);
	await expect(copy()).rejects.toThrow("Studio crashed.");
	expect(did).toEqual(["read", "fill", "read", "fill"]);
	rmSync(folder, { recursive: true });
});
