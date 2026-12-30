import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type Item, isUnsent } from "@kubyx-studio/api/contract";
import { kubyxSkills } from "../kubyx/kubyx";
import { Designs } from "./designs";
import guide from "./guide.md" with { type: "text" };
import { measurePictures, type Sizes } from "./measure";
import { DesignRoom } from "./room";
import { familiesIn, markOf, picturesIn, Sources } from "./sources";
import { designTools } from "./tools";
import { DesignUse } from "./use";

let folder = "";
let designs: Designs;
const projectOf = (name: string) => ({
	id: `00000000-0000-4000-8000-00000000000${name.length}`,
	name,
	path: join(folder, name),
	openedAt: 0,
});
let game: ReturnType<typeof projectOf>;

const write = async (path: string, text: string, project = game) => {
	const full = join(project.path, ".kubyx-studio", path);
	await mkdir(dirname(full), { recursive: true });
	await writeFile(full, text);
};
const KIT = `---
name: Pets
colors:
  - name: Grass
    value: "#6fbf4a"
    use: the one button that goes on
fonts:
  - family: FredokaOne
    use: titles
pieces:
  - name: Button
    path: ReplicatedStorage.UI.Button
---

# Rules

Never beige on beige.
`;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "kubyx-designs-"));
	game = projectOf("game");
	await mkdir(game.path);
	designs = new Designs(() => {});
	await write(
		"designs/pet-shop/design.luau",
		'return { title = "The \\"best\\" shop", about = "Where eggs are" }',
	);
	await write("designs/pet-shop/variants/vault.luau", "return {}");
	await write(
		"designs/pet-shop/variants/market.luau",
		'return { title = "Night market" }',
	);
});
afterEach(async () => {
	designs.close();
	await rm(folder, { recursive: true, force: true }).catch(() => {});
});

const comment = {
	id: "",
	design: "pet-shop",
	text: "Larger",
	variant: "vault",
	device: "phone" as const,
	x: 10,
	y: 20,
	element: {
		name: "Title",
		class: "TextLabel",
		path: "Shop.Title",
		file: "ui/Shop.luau",
		line: 12,
		inside: ["Header"],
	},
	state: { coins: 40 },
};

test("a Design is read from its files without running it", async () => {
	// Something that isn't a Design doesn't get in the way.
	await write("designs/notes/readme.md", "");
	const [design, ...others] = await designs.list(game);
	expect(others).toEqual([]);
	expect(design).toMatchObject({
		id: "pet-shop",
		title: 'The "best" shop',
		about: "Where eggs are",
		variants: [
			{ id: "market", title: "Night market" },
			{ id: "vault", title: "Vault" },
		],
		chosen: null,
		openComments: 0,
	});
});

test("only changes to how it looks change its stamp", async () => {
	const { stamp } = await designs.find(game, "pet-shop");
	await designs.comment(game, comment);
	await designs.choose(game, "pet-shop", "vault");
	const later = await designs.find(game, "pet-shop");
	expect(later).toMatchObject({ stamp, chosen: "vault", openComments: 1 });
	await write("designs/pet-shop/variants/vault.luau", "return { a = 1 }");
	expect((await designs.find(game, "pet-shop")).stamp).not.toBe(stamp);
});

test("a decision for a variant that was deleted doesn't count anymore", async () => {
	await designs.choose(game, "pet-shop", "vault");
	await rm(
		join(game.path, ".kubyx-studio/designs/pet-shop/variants/vault.luau"),
	);
	expect((await designs.find(game, "pet-shop")).chosen).toBeNull();
	expect(designs.choose(game, "pet-shop", "vault")).rejects.toThrow();
});

test("names can't lead out of the folder", async () => {
	for (const name of ["../../secrets", "..", "a/b", "C:"]) {
		expect(designs.find(game, name)).rejects.toThrow("isn’t the name");
		expect(designs.delete(game, name)).rejects.toThrow("isn’t the name");
	}
	const sources = new Sources(designs, join(folder, "cache"), () => null);
	const read = (path: string) => sources.file(game, "pet-shop", path);
	await write("secret.luau", "secret");
	expect(await read(".kubyx-studio/designs/pet-shop/design.luau")).toContain(
		"best",
	);
	expect(await read(".kubyx-studio/secret.luau")).toBeNull();
	expect(
		await read(".kubyx-studio/designs/pet-shop/../../secret.luau"),
	).toBeNull();
	expect(sources.image(game, "../other/picture.png")).toBeNull();
});

test("a kit is read, its rules can be changed, and other Projects can take it over", async () => {
	expect(await designs.kit(game)).toBeNull();
	await write("design-kit/kit.md", KIT);
	await write("design-kit/pieces/Card.luau", "return {}");
	await write("design-kit/stand-ins.luau", "");
	await designs.saveScreen(game, "pet-shop", new Uint8Array([1]));
	expect(await designs.kit(game)).toMatchObject({
		name: "Pets",
		colors: [{ name: "Grass", value: "#6fbf4a" }],
		fonts: [{ family: "FredokaOne", weight: "Regular", use: "titles" }],
		pieces: [{ name: "Button" }],
		screens: [{ id: "pet-shop", title: 'The "best" shop' }],
		problem: null,
	});
	await designs.saveRules(game, "Always loud.");
	expect(await designs.kit(game)).toMatchObject({
		rules: "Always loud.",
		colors: [{ name: "Grass" }],
	});

	const second = projectOf("second");
	await mkdir(second.path);
	await designs.importKit(second, game);
	expect(await designs.kit(second)).toMatchObject({
		name: "Pets",
		screens: [],
	});
	const at = (path: string) =>
		existsSync(join(second.path, ".kubyx-studio/design-kit", path));
	expect([at("pieces/Card.luau"), at("stand-ins.luau")]).toEqual([true, false]);
	expect(designs.importKit(second, game)).rejects.toThrow("already");
});

test("a kit that can't be read says why, and isn't overwritten", async () => {
	await write("design-kit/kit.md", "---\ncolors: red\n---\n\nRules");
	const kit = await designs.kit(game);
	expect(kit?.problem).toContain("colors");
});

test("the fonts a game uses are found in its scripts", () => {
	const source = `
		Font.new("rbxasset://fonts/families/Nunito.json", Enum.FontWeight.Heavy)
		label.Font = Enum.Font.GothamBold
		label.Font = Enum.Font.SourceSans
		Font.fromName("Montserrat")`;
	expect(familiesIn(source).sort()).toEqual([
		"GothamSSm",
		"Montserrat",
		"Nunito",
		"SourceSansPro",
	]);
});

test("pictures are measured once, and shared with the Project", async () => {
	await write(
		"designs/pet-shop/Art.luau",
		`return { a = "rbxassetid://1111111111", b = 2222222222, c = "rbxassetid://3333333333" }`,
	);
	const room = new DesignRoom({
		changed: () => {},
		projects: () => [game],
		places: () => [],
		dataFolder: folder,
		address: "",
	});
	let asked: string[] = [];
	const use = async () => {
		asked = [];
		const tool = designTools(room, game, async (code) => {
			const ids = code.match(/\d{10}/g) ?? [];
			asked.push(...ids);
			return ids
				.map((id) => (id === "3333333333" ? `${id} 0 0` : `${id} 1024 512`))
				.join("\n");
		}).find(({ name }) => name === "design_pictures");
		return String(await tool?.run({}));
	};
	expect(await use()).toContain("Measured 2 pictures");
	// The one that failed got a second chance.
	expect(asked.filter((id) => id === "3333333333")).toHaveLength(2);
	expect(await use()).toContain("measured already");
	expect(asked).toEqual([]);
	// Without the Project's file, this PC still knows them.
	await rm(join(game.path, ".kubyx-studio/design-kit/pictures.json"));
	expect(await use()).toContain("measured already");
	expect(asked).toEqual([]);
	const kept = await Bun.file(
		join(game.path, ".kubyx-studio/design-kit/pictures.json"),
	).json();
	expect(kept).toEqual({
		"1111111111": { size: [1024, 512] },
		"2222222222": { size: [1024, 512] },
		"3333333333": { size: null },
	});
	room.close();
});

test("a Studio that can't load anything doesn't mark every picture as impossible", async () => {
	const kept: Sizes[] = [];
	const ids = Array.from({ length: 12 }, (_, index) => String(1e9 + index));
	const measuring = measurePictures(
		ids,
		async () => ids.map((id) => `${id} 0 0`).join("\n"),
		async (sizes) => void kept.push(sizes),
	);
	expect(measuring).rejects.toThrow("signed in");
	await measuring.catch(() => {});
	expect(kept.flatMap((sizes) => Object.keys(sizes))).toEqual([]);
});

test("numbers only count as pictures beside real ones", () => {
	expect(picturesIn("local price = 1234567890")).toEqual([]);
	expect(
		picturesIn('local a = "rbxassetid://1234567" local b = { 9876543210 }'),
	).toEqual(["1234567", "9876543210"]);
});

test("agents hear what the user wrote and decided, and that a kit is missing", async () => {
	const room = new DesignRoom({
		changed: () => {},
		projects: () => [game],
		places: () => [],
		dataFolder: folder,
		address: "http://127.0.0.1:1",
	});
	const use = async (name: string, input = {}) => {
		const tool = designTools(room, game, async () => "", "thread").find(
			(one) => one.name === name,
		);
		const result = await tool?.run(input);
		return typeof result === "string" ? result : (result?.text ?? "");
	};
	expect(await use("design_list")).toContain("no design kit yet");
	expect(await use("design_kit")).toContain("ask the user");
	await write("design-kit/kit.md", KIT);
	expect(await use("design_kit")).toContain("Never beige on beige.");

	await room.designs.comment(game, comment);
	const heard = await use("design_comments", { design: "pet-shop" });
	expect(heard).toContain("On Title (TextLabel), ui/Shop.luau:12");
	expect(heard).toContain("on Phone, in the variant `vault`, with coins = 40");
	const [{ id } = { id: "" }] = await room.designs.comments(game, "pet-shop");
	expect(
		await use("design_comments", {
			design: "pet-shop",
			set: [{ id, status: "done", note: "It's twice as large." }],
		}),
	).toContain("no open comments");
	expect(await room.designs.comments(game, "pet-shop")).toMatchObject([
		{ status: "done", note: "It's twice as large.", threadId: "thread" },
	]);
	room.close();
});

test("a comment says where an agent is with it, until the user changes it", async () => {
	await designs.comment(game, comment);
	const read = async () => {
		const [one] = await designs.comments(game, "pet-shop");
		if (!one) throw new Error("It's gone.");
		return one;
	};
	const { id } = await read();
	const at = { design: "pet-shop", commentId: id };
	expect(isUnsent(await read())).toBe(true);
	await designs.pass(game, "pet-shop", [id], "a", true);
	expect(isUnsent(await read())).toBe(false);
	await designs.pass(game, "pet-shop", [id], "a", false);
	expect(isUnsent(await read())).toBe(true);
	await designs.pass(game, "pet-shop", [id], "a", true);
	await designs.changeComment(game, {
		...at,
		status: "waiting",
		note: "Which color?",
		threadId: "a",
	});
	expect(await read()).toMatchObject({ status: "waiting", threadId: "a" });
	await designs.changeComment(game, { ...at, text: "Larger, in red" });
	const changed = await read();
	expect(isUnsent(changed)).toBe(true);
	expect(changed).toMatchObject({ text: "Larger, in red", status: "todo" });
	expect(changed.note).toBeUndefined();
	// Several at once don't undo each other.
	await Promise.all(
		["b", "c", "d"].map((text) => designs.comment(game, { ...comment, text })),
	);
	expect(await designs.comments(game, "pet-shop")).toHaveLength(4);
});

test("comments from before they had a status are still read", async () => {
	const { id: _, design: __, ...old } = comment;
	await write(
		"designs/pet-shop/design.json",
		JSON.stringify({
			comments: [
				{ ...old, id: "1", at: 1, isDone: true, note: "Done" },
				{ ...old, id: "2", at: 2, isDone: false },
			],
		}),
	);
	expect(
		(await designs.comments(game, "pet-shop")).map(({ status }) => status),
	).toEqual(["done", "todo"]);
	expect((await designs.find(game, "pet-shop")).openComments).toBe(1);
});

test("a Design knows the Threads it was in", () => {
	const use = new DesignUse();
	const step = (action: unknown, at: number) =>
		({ kind: "step", id: "", at, action }) as Item;
	const say = (text: string, at: number) =>
		({ kind: "agent", id: "", at, text }) as Item;
	expect(use.add("a", step({ type: "design", designId: "shop" }, 1))).toBe(
		true,
	);
	expect(use.add("a", say("Look at ![Shop](design:shop)", 5))).toBe(false);
	use.add(
		"b",
		step(
			{ type: "edit", path: ".kubyx-studio\\designs\\shop\\design.luau" },
			3,
		),
	);
	use.add(
		"child",
		step(
			{ type: "edit", path: "C:/game/.kubyx-studio/designs/hud/Bar.luau" },
			4,
		),
	);
	use.add("b", step({ type: "edit", path: "src/designs/hud/Bar.luau" }, 9));
	const rootOf = (id: string) => (id === "child" ? "a" : id);
	expect(use.threadsOf("shop", rootOf)).toEqual(["a", "b"]);
	expect(use.threadsOf("hud", rootOf)).toEqual(["a"]);
	expect(use.threadsOf("shop", (id) => (id === "a" ? undefined : id))).toEqual([
		"b",
	]);
});

test("nobody gets a Project's files without the right address", async () => {
	const room = new DesignRoom({
		changed: () => {},
		projects: () => [game],
		places: () => [],
		dataFolder: folder,
		address: "",
	});
	const routes = room.routes();
	const path = "/source?design=pet-shop&path=";
	const file = ".kubyx-studio/designs/pet-shop/design.luau";
	const right = room
		.path(game)
		.replace(/^design/, "")
		.replace(/\/$/, "");
	expect((await routes.request(`${right}${path}${file}`)).status).toBe(200);
	const wrong = `/00000000-0000-4000-8000-000000000000/${game.id}`;
	expect((await routes.request(`${wrong}${path}${file}`)).status).toBe(404);
	room.close();
});

test("the guide and the skills name the same files and tools", () => {
	const texts = [
		guide,
		kubyxSkills.design.text,
		kubyxSkills["design-kit"].text,
	];
	const names = designTools({} as DesignRoom, game, async () => "").map(
		({ name }) => name,
	);
	for (const text of texts) {
		for (const [name] of text.matchAll(/design_\w+/g)) {
			expect(names).toContain(name);
		}
	}
	expect(guide).toContain("kit-pieces");
});

test("the game's map is only made again when Rojo would make another one", async () => {
	const at = (path: string) => join(game.path, path);
	const put = async (path: string, text: string) => {
		await mkdir(dirname(at(path)), { recursive: true });
		await writeFile(at(path), text);
	};
	const project = at("default.project.json");
	await put(
		"default.project.json",
		'{ "tree": { "A": { "$path": "src" }, "B": { "$path": { "optional": "more" } } } }',
	);
	await put("src/Shop.luau", "return 1");
	await put("src/init.meta.json", "{}");
	const first = await markOf(project);
	// What a script says doesn't change where it is.
	await put("src/Shop.luau", "return 'something longer'");
	await put("elsewhere/Other.luau", "return 1");
	expect(await markOf(project)).toBe(first);

	const marks = [first];
	for (const change of [
		() => put("src/deep/Card.luau", "return 1"),
		() => rm(at("src/Shop.luau")),
		() => put("src/init.meta.json", '{ "ignoreUnknownInstances": true }'),
		() => put("more/Late.luau", "return 1"),
	]) {
		await change();
		marks.push(await markOf(project));
	}
	expect(new Set(marks).size).toBe(marks.length);
});

test("the scripts a Design used come at once the next time, also after a restart", async () => {
	const own = ".kubyx-studio/designs/pet-shop/Shelf.luau";
	await write("designs/pet-shop/Shelf.luau", "return 1");
	const cache = join(folder, "cache");
	const before = new Sources(designs, cache, () => null);
	expect((await before.start(game, "pet-shop", null)).sources).toEqual({});
	await before.file(game, "pet-shop", own);
	await Bun.sleep(1200);

	const restarted = new Designs(() => {});
	const after = new Sources(restarted, cache, () => null);
	expect((await after.start(game, "pet-shop", null)).sources).toEqual({
		[own]: "return 1",
	});
	restarted.close();
});
