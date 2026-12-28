import { expect, test } from "bun:test";
import apiTable from "@kubyx-studio/design/luau/api.luau" with { type: "text" };
import designLuau from "@kubyx-studio/design/luau/design.luau" with {
	type: "text",
};
import inputLuau from "@kubyx-studio/design/luau/input.luau" with {
	type: "text",
};
import instancesLuau from "@kubyx-studio/design/luau/instances.luau" with {
	type: "text",
};
import layoutLuau from "@kubyx-studio/design/luau/layout.luau" with {
	type: "text",
};
import typesLuau from "@kubyx-studio/design/luau/types.luau" with {
	type: "text",
};
import { start } from "@kubyx-studio/design/runtime";
import player from "./player.luau" with { type: "text" };

/** Runs the player in the app's stand-in for Roblox, and gives back what the script logged. */
async function play(code: string) {
	const logged: string[] = [];
	const errors: string[] = [];
	const engine = await start({
		files: {
			types: typesLuau,
			instances: instancesLuau,
			layout: layoutLuau,
			input: inputLuau,
			design: designLuau,
		},
		api: apiTable,
		tree: JSON.stringify({
			name: "Game",
			className: "DataModel",
			children: [
				{
					name: "ReplicatedStorage",
					className: "ReplicatedStorage",
					children: [
						{
							name: "ModelPlayer",
							className: "ModuleScript",
							filePaths: ["ModelPlayer.luau"],
						},
					],
				},
			],
		}),
		host: {
			source: () => player,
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
			source: `return { mount = function(gui, state, lab)
				local ModelPlayer = lab.require("ReplicatedStorage.ModelPlayer")
				local model = Instance.new("Model")
				local part = Instance.new("Part") part.Parent = model
				model.Parent = workspace
				local sounds = {
					Hit = { { at = 0.8, lead = 0.3, id = "rbxassetid://1", volume = 1, rate = 1, loops = false } },
					Walk = {
						{ at = 0.1, lead = 0.2, id = "rbxassetid://2", volume = 1, rate = 1, loops = false },
						{ at = 0.6, lead = 0, id = "rbxassetid://3", volume = 1, rate = 1, loops = false },
					},
				}
				local motion = { clips = { Hit = { seconds = 1, loops = false, tracks = {} }, Walk = { seconds = 1, loops = true, tracks = {} } } }
				local player = ModelPlayer.new(model, motion, sounds)
				local real = player._sound
				local time = 0
				player._sound = function(_, sound, skip) lab.log(string.format("%s at %.1f skips %.2f", string.sub(sound.id, -1), time, skip)) end
				local function run(seconds) for _ = 1, math.round(seconds * 20) do player:step(0.05) time += 0.05 end end
				${code}
				player:destroy()
			end }`,
			saved: {},
			size: { w: 800, h: 600, inset: 58 },
		}),
	);
	engine.close();
	return { logged, errors };
}

test("a sound starts early enough for its hit, also when the movement is faster", async () => {
	expect(await play(`player:play("Hit") run(1.5)`)).toEqual({
		logged: ["1 at 0.5 skips 0.00"],
		errors: [],
	});
	// At double speed the hit comes after 0.4 s, and the recording still needs 0.3 s until its own.
	expect(await play(`player:play("Hit", { speed = 2 }) run(1)`)).toEqual({
		logged: ["1 at 0.1 skips 0.00"],
		errors: [],
	});
});

test("a walk plays its steps every time around", async () => {
	expect(await play(`player:play("Walk") run(1.9)`)).toEqual({
		logged: [
			"2 at 0.0 skips 0.10",
			"3 at 0.6 skips 0.00",
			"2 at 1.0 skips 0.10",
			"3 at 1.6 skips 0.00",
		],
		errors: [],
	});
});

test("the real sound uses only what Roblox has", async () => {
	const { errors, logged } = await play(
		`real(player, sounds.Hit[1], 0.1)
		local audio = part:FindFirstChildWhichIsA("AudioPlayer", true)
		lab.log(audio.Asset .. " " .. audio.Parent.ClassName)`,
	);
	expect(errors).toEqual([]);
	expect(logged).toEqual(["rbxassetid://1 AudioEmitter"]);
});
