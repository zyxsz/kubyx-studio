import { describe, expect, test } from "bun:test";
import { toAddress } from "../components/browser-bar";
import { matchesCommand } from "../components/command-menu";
import { splitLink } from "../components/link-preview";
import {
	type ComposerOption,
	isSkill,
	nameImage,
	optionsFor,
	readTrigger,
} from "./composer-options";
import { formatDuration, formatExactDuration } from "./duration";
import { paintLight } from "./pixel-light";
import { isLit, PIXEL_ICON_SIZE, PIXEL_ICONS } from "./pixels";
import { toPreview } from "./preview";

describe("formatDuration", () => {
	test.each([
		[-5, "0s"],
		[0, "0s"],
		[59.9, "59s"],
		[60, "1m"],
		[3599, "59m"],
		[3600, "1h"],
		[86_399, "23h"],
		[86_400, "1d"],
	])("%p seconds is %p", (seconds, label) => {
		expect(formatDuration(seconds)).toBe(label);
	});
});

describe("the message box's menu", () => {
	const option = (label: string, more: Partial<ComposerOption> = {}) => ({
		id: label,
		label,
		...more,
	});
	const commands = [
		option("model", { options: [option("Opus 5.6"), option("Astra")] }),
		option("new"),
	];
	const skills = [
		option("superpowers:tdd"),
		option("design-model", { detail: "Models a domain" }),
		option("craft-floors"),
		option("craft", { detail: "Designs screens" }),
	];
	const found = (text: string) => {
		const trigger = readTrigger(text);
		return (
			trigger && optionsFor(trigger, commands, skills).map(({ label }) => label)
		);
	};

	test("$ works at the start of any word, and / only at the start of a line", () => {
		expect(readTrigger("use $cra")).toEqual({
			kind: "$",
			query: "cra",
			length: 4,
		});
		expect(readTrigger("costs 5$")).toBeNull();
		expect(readTrigger("$craft now")).toBeNull();
		expect(readTrigger("src /mo")).toBeNull();
	});

	test("! finds things by names with spaces", () => {
		expect(readTrigger("fix !")).toMatchObject({ kind: "!", query: "" });
		expect(readTrigger("fix !shop is d")).toEqual({
			kind: "!",
			query: "shop is d",
			length: 10,
		});
		expect(readTrigger("wow!")).toBeNull();
		expect(readTrigger("wow ! ")).toBeNull();
		const things = [
			{ id: "1", label: "Shop is dark", onSelect: () => {} },
			{ id: "2", label: "Lobby", onSelect: () => {} },
		];
		const trigger = readTrigger("!shop is");
		expect(trigger && optionsFor(trigger, [], [], things)).toEqual([
			things[0],
		] as never);
	});

	test("what a thing is finds it too", () => {
		const flow = {
			id: "1",
			label: "Pet pace",
			source: { icon: [] as never, label: "Workflow" },
			tag: { kind: "workflow" as const, id: "pet-pace" },
		};
		const things = [flow, { id: "2", label: "Shop", onSelect: () => {} }];
		for (const text of ["!workflow", "!workflow-pet", "!workflow pace"]) {
			const trigger = readTrigger(text);
			expect(trigger && optionsFor(trigger, [], [], things)).toEqual([flow]);
		}
		expect(isSkill(flow)).toBe(false);
	});

	test("the best matches come first", () => {
		expect(found("$td")).toEqual(["superpowers:tdd"]);
		expect(found("$craft")).toEqual(["craft", "craft-floors"]);
		expect(found("$screens")).toEqual(["craft"]);
		expect(found("/mod")).toEqual(["model", "design-model"]);
		expect(found("/skill:cr")).toEqual(["craft-floors", "craft"]);
	});

	test("a command can go on to its choices", () => {
		expect(found("/model ")).toEqual(["Opus 5.6", "Astra"]);
		expect(found("/model as")).toEqual(["Astra"]);
		expect(found("/new ")).toEqual(["new"]);
		expect(found("/new shop please")).toEqual([]);
		expect(isSkill(option("craft"))).toBe(true);
		expect(isSkill(option("goal", { isMessage: true }))).toBe(false);
		expect(found("/ just some text")).toEqual([]);
	});

	test("pasted images get names of their own", () => {
		expect(nameImage("image.png", [])).toBe("Image 1");
		expect(nameImage("image.png", ["Image 1", "Image 3"])).toBe("Image 2");
		expect(nameImage("lobby.png", ["Image 1"])).toBe("lobby.png");
		expect(nameImage("lobby.png", ["lobby.png"])).toBe("lobby.png (2)");
	});
});

test("a preview of a message is plain words", () => {
	expect(
		toPreview(
			"# Trends\n\n1. **Steal An Egg** is *big*, see [here](https://a.b)\n- `snake_case` stays\n\n```luau\nprint(1)\n```\n> Done.",
		),
	).toBe("Trends Steal An Egg is big, see here snake_case stays Done.");
});

describe("toAddress", () => {
	test.each([
		["https://roblox.com/a", "https://roblox.com/a"],
		["create.roblox.com/docs", "https://create.roblox.com/docs"],
		["localhost:5173", "http://localhost:5173"],
		["leaderstats", "https://www.google.com/search?q=leaderstats"],
		[
			"how to save data",
			"https://www.google.com/search?q=how%20to%20save%20data",
		],
		[
			"javascript:alert(1)",
			"https://www.google.com/search?q=javascript%3Aalert(1)",
		],
		["  ", null],
	])("%p goes to %p", (typed, address) => {
		expect(toAddress(typed)).toBe(address);
	});
});

describe("pixels", () => {
	const count = (name: keyof typeof PIXEL_ICONS, progress: number) => {
		const isOn = PIXEL_ICONS[name].draw(progress);
		let total = 0;
		for (let y = 0; y < PIXEL_ICON_SIZE; y++) {
			for (let x = 0; x < PIXEL_ICON_SIZE; x++) if (isOn(x, y)) total++;
		}
		return total;
	};

	test("dithering goes from nothing to everything", () => {
		const lit = (level: number) =>
			Array.from({ length: 16 }, (_, i) => isLit(level, i % 4, i >> 2)).filter(
				Boolean,
			).length;
		expect([lit(0), lit(0.5), lit(1)]).toEqual([0, 8, 16]);
	});

	test("every icon draws something in every frame", () => {
		for (const name of Object.keys(
			PIXEL_ICONS,
		) as (keyof typeof PIXEL_ICONS)[]) {
			for (let step = 0; step <= 20; step++) {
				expect(count(name, step / 20)).toBeGreaterThan(20);
			}
		}
	});

	test("the triangle keeps its exclamation mark readable while the ripple passes", () => {
		for (let step = 0; step <= 20; step++) {
			const isOn = PIXEL_ICONS["needs-you"].draw(step / 20);
			for (let y = 5; y <= 9; y++) {
				expect([isOn(6, y), isOn(7, y), isOn(8, y), isOn(9, y)]).toEqual([
					true,
					false,
					false,
					true,
				]);
			}
		}
	});
});

describe("paintLight", () => {
	const paint = (options: Parameters<typeof paintLight>[4]) => {
		const data = new Uint8ClampedArray(100 * 100 * 4);
		paintLight(data, 100, 100, 2, options);
		return (from: number, to: number) => {
			let total = 0;
			for (let y = 0; y < 100; y++) {
				for (let x = from; x < to; x++)
					total += data[(y * 100 + x) * 4 + 3] ?? 0;
			}
			return total;
		};
	};

	test("no sources means no light", () => {
		expect(paint({ sources: [] })(0, 100)).toBe(0);
	});

	test("light is dimmer behind text", () => {
		const sources = [{ type: "pool", x: 0.5, y: 0.5, size: 400 }] as const;
		const bright = paint({ sources: [...sources] })(30, 70);
		const calm = paint({
			sources: [...sources],
			quiet: { from: 0.2, to: 0.8 },
		})(30, 70);
		expect(calm).toBeLessThan(bright);
	});
});

test("exact durations show their two largest units", () => {
	expect([9, 60, 252, 3600, 3785].map(formatExactDuration)).toEqual([
		"9s",
		"1m",
		"4m 12s",
		"1h",
		"1h 3m",
	]);
});

test("the command menu matches every word, in any order", () => {
	const item = {
		id: "1",
		label: "Coin pickup sounds",
		detail: "main",
		icon: [],
		onSelect: () => {},
	};
	expect(matchesCommand(item, "")).toBe(true);
	expect(matchesCommand(item, "sounds coin")).toBe(true);
	expect(matchesCommand(item, "coin boat")).toBe(false);
	expect(matchesCommand({ ...item, show: "searching" }, "")).toBe(false);
	expect(matchesCommand({ ...item, show: "searching" }, "coin")).toBe(true);
	expect(matchesCommand({ ...item, show: "always" }, "boat")).toBe(true);
});

test("a link preview shows the real site first", () => {
	expect(splitLink("https://www.roblox.com/games?a=1#b")).toEqual({
		site: "roblox.com",
		rest: "/games?a=1#b",
	});
	expect(splitLink("https://roblox.com/")).toEqual({
		site: "roblox.com",
		rest: "",
	});
	expect(splitLink("https://roblox.com@evil.example/x").site).toBe(
		"evil.example",
	);
	expect(splitLink("src/a.luau")).toEqual({ site: "", rest: "src/a.luau" });
});
