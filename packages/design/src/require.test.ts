import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RUNTIME, start } from "./runtime";

const luau = (name: string) =>
	readFileSync(join(import.meta.dir, "luau", `${name}.luau`), "utf8");

const module = (path: string, children: object[] = []) => ({
	name: path.split("/").at(-1),
	className: "ModuleScript",
	filePaths: [`${path}.luau`],
	children,
});

/** Opens a Design whose `mount` runs this code, and gives back what it logged and what broke. */
async function open(code: string, files: Record<string, string>) {
	const logged: string[] = [];
	const errors: string[] = [];
	const tree = {
		name: "Game",
		className: "DataModel",
		children: [
			{
				name: "ReplicatedStorage",
				className: "ReplicatedStorage",
				children: [
					module("shared/Theme"),
					module("shared/Kit", [module("shared/Kit/Button")]),
				],
			},
			{
				name: "StarterPlayer",
				className: "StarterPlayer",
				children: [
					{
						name: "StarterPlayerScripts",
						className: "StarterPlayerScripts",
						children: [
							{
								name: "UI",
								className: "Folder",
								children: [module("client/Shop"), module("client/Card")],
							},
							module("client/Money"),
						],
					},
				],
			},
		],
	};
	const engine = await start({
		files: Object.fromEntries(RUNTIME.map((name) => [name, luau(name)])),
		api: luau("api"),
		tree: JSON.stringify(tree),
		host: {
			source: (path) => files[path] ?? `error("no ${path}", 0)`,
			measure: () => "10|1",
			note: () => {},
			error: (text) => void errors.push(text),
			event: (kind, name) => void (kind === "log" && logged.push(name)),
			cursor: () => {},
			state: () => {},
			design: () => {},
			preload: () => {},
		},
	});
	await engine.call(
		"open",
		JSON.stringify({
			folder: "d",
			name: "d/design.luau",
			source: `return { mount = function(gui, state, lab) ${code} end }`,
			saved: {},
			size: { w: 800, h: 600, inset: 58 },
		}),
	);
	await engine.call("frame", 0.1, "");
	engine.close();
	return { logged, errors };
}

const FILES = {
	"shared/Theme.luau": 'return "theme"',
	"shared/Kit.luau":
		'return "kit " .. require("@self/Button") .. " " .. require("./Theme")',
	"shared/Kit/Button.luau": 'return "button " .. require("../Theme")',
	"client/Card.luau": 'return "card"',
	"client/Money.luau": 'return "money"',
	"client/Shop.luau":
		'return table.concat({ require("./Card"), require("../Money"), require("@game/ReplicatedStorage/Kit"), require(script.Parent.Card) }, ", ")',
};

test("a Design uses modules from StarterPlayer that require with strings", async () => {
	expect(
		await open(
			'lab.log(require(game:GetService("StarterPlayer").StarterPlayerScripts.UI.Shop)) lab.log(require("@game/ReplicatedStorage/Theme")) lab.log(lab.require("StarterPlayer.StarterPlayerScripts.Money"))',
			FILES,
		),
	).toEqual({
		logged: ["card, money, kit button theme theme, card", "theme", "money"],
		errors: [],
	});
});

test("a require that leads nowhere says why", async () => {
	const broken = async (path: string) =>
		(
			await open('lab.require("ReplicatedStorage.Theme")', {
				...FILES,
				"shared/Theme.luau": `return require("${path}")`,
			})
		).errors.join("\n");
	expect(await broken("./Nothing")).toContain(
		'require("./Nothing"): ReplicatedStorage has no Nothing',
	);
	expect(await broken("Kit")).toContain("has to begin with");
	expect((await open('require("./Card")', FILES)).errors.join()).toContain(
		"lab.file",
	);
});

test("a module with all of Luau's locals can require with strings too", async () => {
	const locals = Array.from({ length: 199 }, (_, at) => `local a${at} = ${at}`);
	const { logged, errors } = await open(
		'lab.log(lab.require("ReplicatedStorage.Kit"))',
		{
			...FILES,
			"shared/Kit.luau": `${locals.join("\n")}\nreturn require("./Theme") .. a198`,
		},
	);
	expect({ logged, errors }).toEqual({ logged: ["theme198"], errors: [] });
});

test("what's replaced or changes isn't taken from Luau's own shortcuts", async () => {
	const { logged, errors } = await open(
		'lab.log(lab.require("ReplicatedStorage.Theme"))',
		{
			...FILES,
			"shared/Theme.luau": `
				local function size() return workspace.CurrentCamera.ViewportSize.X end
				local function kept() return shared.kept end
				local before = size()
				kept()
				shared.kept = "kept"
				workspace.CurrentCamera = { ViewportSize = { X = 5 } }
				return table.concat({ typeof(game), type(game), typeof(Vector2.zero), before, size(), kept() }, " ")`,
		},
	);
	expect({ logged, errors }).toEqual({
		logged: ["Instance userdata Vector2 800 5 kept"],
		errors: [],
	});
});

test("Luau's fast paths stay on", async () => {
	const source = await Bun.file(
		join(import.meta.dir, "luau", "design.luau"),
	).text();
	expect(source).not.toContain("getfenv(");
});

test("a part's Position and CFrame are the same place, and points can be counted from it", async () => {
	const { logged, errors } = await open(
		`local part = Instance.new("Part")
		local told = 0
		part:GetPropertyChangedSignal("Position"):Connect(function() told += 1 end)
		part.CFrame = CFrame.new(10, 2, 0) * CFrame.Angles(0, math.rad(90), 0)
		local inside = part.CFrame:PointToObjectSpace(Vector3.new(10, 2, -5))
		local back = part.CFrame:PointToWorldSpace(inside)
		local way = part.CFrame:VectorToObjectSpace(Vector3.new(0, 0, -5))
		lab.log(string.format("%d %d %d | %d %d | %d | %d | %d", part.Position.X, told, 0, math.round(inside.X), math.round(inside.Z), math.round(back.Z), math.round(way.X), math.round(part.CFrame:ToObjectSpace(part.CFrame).X)))
		part.Position = Vector3.new(1, 1, 1)
		lab.log(string.format("%d %d", part.CFrame.X, math.round(part.CFrame.LookVector.X)))`,
		FILES,
	);
	expect({ logged, errors }).toEqual({
		logged: ["10 1 0 | 5 0 | -5 | 5 | 0", "1 -1"],
		errors: [],
	});
});
