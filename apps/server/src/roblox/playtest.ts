import { z } from "zod";
import { frameLuau, holdLuau, loadedLuau, quote, withPrints } from "./luau";
import { cut, newOutput, tidyOutput } from "./output";
import {
	aimLuau,
	compileLuau,
	pathsIn,
	pathsLuau,
	pressedLuau,
	probeLuau,
	readAimed,
	readProbe,
	stirLuau,
	toAim,
} from "./probe";
import type { StudioPicture } from "./studio-mcp";
import type { OpenStudio } from "./studios";
import { StudioLost } from "./studios";
import type { WayIn } from "./way-in";

const point = z.array(z.number()).length(3);

export const pictureInput = {
	of: z
		.string()
		.optional()
		.describe("Frame this thing, such as Workspace.Shop."),
	from: point.optional().describe("Or put the camera at x, y, z…"),
	look_at: point.optional().describe("…looking at x, y, z."),
	hold: z
		.number()
		.min(0.5)
		.max(10)
		.optional()
		.describe(
			"With from and look_at, or of, while the game plays: keep the game's own camera there for so many seconds before the picture, so what the game draws by distance, such as near and far looks, is right for it. The player's camera comes back afterwards.",
		),
};

/** Waits that only guess. In the end they cost more than everything else in a playtest. */
const FIXED_WAIT = 8;
const FIXED_WAITS = 16;

export const stepInput = z.object({
	do: z.enum(["walk", "press", "type", "click", "wait", "run", "picture"]),
	to: z
		.union([z.string(), point])
		.optional()
		.describe("walk: a thing's path, or x, y, z."),
	key: z
		.string()
		.optional()
		.describe(
			'press: such as "E", "Space" or "W". Digits are "One", "Two"… "Escape" also opens Roblox\'s own menu, which the app then closes again.',
		),
	text: z.string().optional().describe("type: into the focused text box."),
	on: z
		.string()
		.optional()
		.describe(
			'click: the words on a button, such as "Buy", its path, such as LocalPlayer.PlayerGui.Shop.Buy, or "x, y" on the screen. Words are best: they still work when the screen changes. x, y are counted without Roblox\'s bar at the top, like AbsolutePosition, but pictures show that bar: take 58 off the y you read from a picture. run and wait: "server" or "client" (the default).',
		),
	seconds: z
		.number()
		.min(0)
		.max(600)
		.optional()
		.describe(
			`wait: with until or output, at most how long (20). Without them, how long: up to ${FIXED_WAIT} for one, and up to ${FIXED_WAITS} for all such waits of the call together. press and click: hold it this long.`,
		),
	until: z
		.string()
		.optional()
		.describe("wait: a Luau expression that becomes true."),
	output: z
		.string()
		.optional()
		.describe("wait: until this text is in the output."),
	patient: z
		.boolean()
		.optional()
		.describe(
			"wait: for something slow that shows nothing on the screen meanwhile. Without it, a wait ends early when nothing happens anymore, and after 60 seconds at most.",
		),
	code: z
		.string()
		.optional()
		.describe(
			'run: Luau. What it returns is kept. A camera it sets doesn\'t last, because the game takes it back: for a picture from somewhere else, use from, look_at and hold of the picture step. When it finds something wrong, end it with error("what"), or return a text that begins with FAILED: then the playtest counts as failed.',
		),
	file: z
		.string()
		.optional()
		.describe("run: a Luau file of the Project instead of `code`."),
	args: z
		.record(z.string(), z.unknown())
		.optional()
		.describe("run: values the script reads as args.name."),
	...pictureInput,
});
export type PlaytestStep = z.infer<typeof stepInput>;

/** What the user reads while it happens. */
export function describeStep({
	do: what,
	to,
	key,
	text,
	on,
	seconds,
	until,
	output,
	of,
	file,
}: PlaytestStep): string {
	const last = (path: string) => path.split(".").at(-1) || path;
	const short = (words: string) => cutLine(words.replace(/\s+/g, " "), 90);
	switch (what) {
		case "walk":
			return `Walk to ${typeof to === "string" ? last(to) : (to?.map(Math.round).join(", ") ?? "a place")}`;
		case "press":
			return seconds ? `Hold ${key} for ${seconds} s` : `Press ${key}`;
		case "type":
			return `Type “${short(text ?? "")}”`;
		case "click":
			return `Click ${/^[\d., ]+$/.test(on ?? "") ? `at ${on}` : /PlayerGui/.test(on ?? "") ? last(on ?? "") : `“${on}”`}`;
		case "wait":
			if (output) return `Wait for “${short(output)}” in the output`;
			if (until) return `Wait until ${short(until)}`;
			return `Wait ${seconds ?? 1} s`;
		case "run":
			return file
				? `Run ${file.split("/").at(-1)}`
				: `Check something on the ${/server/i.test(on ?? "") ? "server" : "player’s side"}`;
		case "picture":
			return of ? `Take a picture of ${last(of)}` : "Take a picture";
	}
}

const cutLine = (text: string, max: number) =>
	text.length > max ? `${text.slice(0, max)}…` : text;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Takes a picture. Studio draws it even while its window is hidden. */
export async function takePicture(
	studio: OpenStudio,
	{ of, from, look_at, hold }: z.infer<z.ZodObject<typeof pictureInput>>,
): Promise<StudioPicture & { isLoading?: boolean }> {
	const view = studio.isPlaying ? "Client" : "Edit";
	let camera = from && look_at ? { from, at: look_at } : undefined;
	if (of) {
		const { text } = await studio.call("execute_luau", {
			datamodel_type: view,
			code: frameLuau(of),
		});
		const numbers = text
			.match(/camera ([-\d. e]+)/)?.[1]
			?.trim()
			.split(" ");
		if (!numbers) throw new Error(text);
		const [x = 0, y = 0, z = 0, ...at] = numbers.map(Number);
		camera = { from: [x, y, z], at };
	}
	const input = {
		capture_id: `kubyx_${Date.now()}`,
		datamodel_type: view,
		...(camera && {
			camera_position: camera.from,
			look_at_position: camera.at,
		}),
	};
	const luau = async (code: string, timeoutMs: number) =>
		(
			await studio
				.call("execute_luau", { datamodel_type: view, code }, timeoutMs)
				.catch((error) => {
					if (error instanceof StudioLost) throw error;
					return { text: "" };
				})
		).text;
	const isHeld = Boolean(hold && camera && studio.isPlaying);
	if (isHeld && camera) {
		await luau(holdLuau(camera, hold ?? 0), (hold ?? 0) * 1000 + 15_000);
	}
	// What was just put there arrives a moment later. A picture without it would look like a mistake.
	const isLoading = /still loading/.test(
		await luau(loadedLuau(of, camera?.at), 15_000),
	);
	// A picture takes half a second. One that takes much longer never comes, but the next one does.
	for (let attempt = 1; ; attempt++) {
		try {
			const { text, pictures, failed } = await studio.call(
				"screen_capture",
				input,
				15_000,
			);
			const [picture] = pictures;
			if (picture) return isLoading ? { ...picture, isLoading } : picture;
			throw new Error(failed ? text : "Studio took no picture.");
		} catch (error) {
			if (error instanceof StudioLost || attempt === 2) throw error;
		} finally {
			if (isHeld) await luau(holdLuau(null, 0), 15_000);
		}
	}
}

/** Said beside a picture that may miss something. */
export const LOADING =
	"Some meshes or textures were still loading after six seconds, so what's missing or grey in it may be fine. Take it again before you judge that.";

const side = (on: string | undefined) =>
	/server/i.test(on ?? "") ? "Server" : "Client";

/** The output since Play began. */
const outputOf = async (studio: OpenStudio) =>
	(await studio.call("get_console_output", {}, 20_000)).text;

const LOOK_FOR_KICK = 8000;
/** So long nothing may change on the screen before a wait counts as stuck. */
const STILL = 12_000;
const LONGEST = 60;

/** The game threw the player out, so nothing that's waited for will happen. */
export function kickIn(output: string) {
	const why = output.match(
		/Server Kick Message: ?([^\n]*?)(?:; Metadata:.*)?$/m,
	);
	return why
		? `the game kicked the player: “${why[1]?.trim() || "no reason given"}”. If that's about a save that's still open on another server, the last Play ended before the game let go of it. Play with a test save whose name is new for every Play, such as one with os.time() in it.`
		: null;
}

/** What really stopped a step: after a kick, a button that isn't there is only a symptom. */
async function whyNot(studio: OpenStudio, error: unknown) {
	const what = error instanceof Error ? error.message : String(error);
	if (what.startsWith("the game kicked")) return what;
	return kickIn(await outputOf(studio).catch(() => "")) ?? what;
}

const seconds = (from: number) => ((Date.now() - from) / 1000).toFixed(1);

/** Asks again and again, so nothing in Studio ever has to sit and wait. It ends early when it can't come true anymore. */
async function waitFor(
	studio: OpenStudio,
	{ until, output, on, seconds: wanted = 20, patient = false }: PlaytestStep,
	isStopped: () => boolean,
) {
	const most = patient ? wanted : Math.min(wanted, LONGEST);
	const startedAt = Date.now();
	let kickAt = startedAt + LOOK_FOR_KICK;
	let why = "";
	let screen = "";
	let changedAt = startedAt;
	let screenAt = 0;
	for (let every = 200; ; every = Math.min(every * 1.3, 1000)) {
		if (isStopped()) throw new Error("Stopped.");
		let isTrue: boolean;
		if (output) {
			isTrue = (await outputOf(studio)).includes(output);
			why = "It isn't in the output.";
		} else {
			const { text } = await studio.call("execute_luau", {
				datamodel_type: side(on),
				code: probeLuau(until ?? "true"),
			});
			const probe = readProbe(text);
			isTrue = probe.is === "yes";
			why =
				probe.missing.length > 0
					? `Not true yet: ${probe.missing.join("; ")}.`
					: probe.is === "error"
						? `It can't be read: ${probe.value}.`
						: `It is ${probe.value}.`;
		}
		if (isTrue) return `came true after ${seconds(startedAt)} s`;
		if (Date.now() > kickAt) {
			kickAt = Date.now() + LOOK_FOR_KICK;
			const kick = kickIn(await outputOf(studio).catch(() => ""));
			if (kick) throw new Error(kick);
		}
		if (!patient && Date.now() - screenAt > 1500) {
			screenAt = Date.now();
			const { text, failed } = await studio.call("execute_luau", {
				datamodel_type: "Client",
				code: stirLuau,
			});
			// While the game only loads, there may be nothing to look at yet.
			const next = `${failed ? "" : text} ${why}`;
			if (next !== screen) changedAt = Date.now();
			screen = next;
			if (Date.now() - changedAt > STILL) {
				throw new Error(
					`ended after ${seconds(startedAt)} s, because nothing on the screen changed for ${STILL / 1000} s. ${why}`,
				);
			}
		}
		if (Date.now() - startedAt >= most * 1000) {
			throw new Error(`didn't happen within ${most} seconds. ${cut(why, 600)}`);
		}
		await pause(every);
	}
}

/** Presses a button the way a player would, and says which one it was. */
async function click(studio: OpenStudio, on: string, hold: number) {
	const aim = toAim(on);
	const luau = async (code: string) =>
		(
			await studio.call("execute_luau", { datamodel_type: "Client", code })
		).text.trim();
	const giveUp = Date.now() + 5000;
	for (let tries = 1; ; tries++) {
		const found = readAimed(await luau(aimLuau(aim)));
		const { is, x, y, name, by, near } = found;
		const others =
			near.length > 0
				? ` Buttons a player could press now: ${near.join("; ")}.`
				: " There's no button on the screen.";
		const problem = {
			missing: `There's no button “${on}”.${others}`,
			hidden: `“${on}” is there, but not on the screen.${others}`,
			covered: `${name} is covered by ${by}.${others}`,
			off: `${name} can't be pressed right now.${others}`,
			ready: "",
			world: "",
		}[is];
		if (!problem && x !== undefined && y !== undefined) {
			const at = { x: Math.round(x), y: Math.round(y) };
			const { text, failed } = await studio.call(
				"user_mouse_input",
				{
					datamodel_type: "Client",
					actions: hold
						? [
								{ action: "mouseButtonDown", mouse_button: "left", ...at },
								{ action: "wait", wait_time_ms: Math.min(hold, 10_000) },
								{ action: "mouseButtonUp", mouse_button: "left" },
							]
						: [{ action: "mouseButtonClick", mouse_button: "left", ...at }],
				},
				60_000,
			);
			if (failed) throw new Error(cut(text, 1000));
			if (is === "world") {
				return `clicked ${at.x}, ${at.y}, where there's no button.${others}`;
			}
			if ((await luau(pressedLuau)) === "yes") {
				return `clicked ${name} at ${at.x}, ${at.y}, and it reacted`;
			}
			if (Date.now() > giveUp || tries === 4) {
				throw new Error(
					`${name} at ${at.x}, ${at.y} was clicked ${tries} times and didn't react. The game may not be ready for it, or something else takes the click.${others}`,
				);
			}
		} else if (Date.now() > giveUp) throw new Error(problem);
		await pause(400);
	}
}

const need = <Value>(value: Value | undefined, what: string): Value => {
	if (value === undefined) throw new Error(`needs \`${what}\``);
	return value;
};

async function runStep(
	studio: OpenStudio,
	step: PlaytestStep,
	pictures: StudioPicture[],
	isStopped: () => boolean,
): Promise<string> {
	const ask = async (
		name: string,
		input: Record<string, unknown>,
		timeoutMs = 60_000,
	) => {
		const { text, failed } = await studio.call(
			name,
			{ datamodel_type: "Client", ...input },
			timeoutMs,
		);
		if (failed) throw new Error(cut(text, 1000));
		return text;
	};
	const hold = Math.min(step.seconds ?? 0, 120) * 1000;
	switch (step.do) {
		case "walk": {
			const to = need(step.to, "to");
			const said = await ask(
				"character_navigation",
				typeof to === "string"
					? { instance_path: to.replace(/^workspace\b/i, "game.Workspace") }
					: { x: to[0], y: to[1], z: to[2] },
				120_000,
			);
			await arrive(ask, to, said, isStopped);
			// What's near the character, such as a prompt, shows up a moment later.
			await pause(300);
			return `walked to ${typeof to === "string" ? to : to.join(", ")}`;
		}
		case "press": {
			const key = need(step.key, "key");
			const key_code = /^[a-z]$/.test(key) ? key.toUpperCase() : key;
			if (!hold) {
				const press = () =>
					ask("user_keyboard_input", {
						actions: [{ action: "keyPress", key_code }],
					});
				await press();
				if (key_code !== "Escape") return `pressed ${key}`;
				// No picture shows it, and it swallows every key after this one.
				const isMenuOpen = async () => {
					await pause(400);
					const said = await ask("execute_luau", {
						code: 'return tostring(game:GetService("GuiService").MenuIsOpen)',
					}).catch(() => "");
					return /\btrue\b/.test(said);
				};
				if (!(await isMenuOpen())) return `pressed ${key}`;
				await press();
				return (await isMenuOpen())
					? `pressed ${key}. It also opened Roblox's own menu, which isn't in pictures and swallows other keys, and that didn't close again`
					: `pressed ${key}. It also opened Roblox's own menu, so that was closed again`;
			}
			// Studio lets go of every key when a call ends, and one wait can't be longer than ten seconds.
			const waits = Array.from(
				{ length: Math.ceil(hold / 10_000) },
				(_, at) => ({
					action: "wait",
					wait_time_ms: Math.min(10_000, hold - at * 10_000),
				}),
			);
			await ask(
				"user_keyboard_input",
				{
					actions: [
						{ action: "keyDown", key_code },
						...waits,
						{ action: "keyUp", key_code },
					],
				},
				hold + 30_000,
			);
			return `held ${key} for ${step.seconds} s`;
		}
		case "type":
			await ask("user_keyboard_input", {
				actions: [{ action: "textInput", text: need(step.text, "text") }],
			});
			return `typed “${step.text}”`;
		case "click": {
			return click(studio, need(step.on, "on"), hold);
		}
		case "wait": {
			if (step.until || step.output) {
				return `${step.output ? `“${step.output}” in the output` : step.until} ${await waitFor(studio, step, isStopped)}`;
			}
			const seconds = step.seconds ?? 1;
			for (let left = seconds; left > 0; left -= 1) {
				if (isStopped()) throw new Error("Stopped.");
				await pause(Math.min(left, 1) * 1000);
			}
			return `waited ${seconds} s`;
		}
		case "run": {
			const text = await ask("execute_luau", {
				datamodel_type: side(step.on),
				code: withPrints(need(step.code, "code"), argsOf(step)),
			});
			const said = cut(text.trim() || "nothing", 3000);
			if (saysFailed(said)) throw new Error(`the script says: ${said}`);
			return `returned ${said}`;
		}
		case "picture": {
			const { isLoading, ...picture } = await takePicture(studio, step);
			pictures.push(picture);
			return `took picture ${pictures.length}${isLoading ? `. ${LOADING}` : ""}`;
		}
	}
}

type Where = { away: number; at: string };

/** Close enough, from the character to the nearest side of what it walks to. In studs. */
const THERE = 8;
/** It stands still for this long, so it won't get any closer. */
const STUCK = 2500;
const LONGEST_WALK = 60_000;

/**
 * Studio says that it walked, also when the character never got there or is still on its way. So this waits until it stands
 * there, and otherwise the playtest ends here instead of at a wait that can't come true.
 */
export async function arrive(
	ask: (
		name: string,
		input: Record<string, unknown>,
		timeoutMs?: number,
	) => Promise<string>,
	to: string | number[],
	said: string,
	isStopped: () => boolean,
	stuck = STUCK,
) {
	const look = async (): Promise<Where | null> => {
		const text = await ask("execute_luau", { code: whereLuau(to) }, 15_000);
		const found = text.match(/away=(-?[\d.]+) at=([^\n"]+)/);
		return found ? { away: Number(found[1]), at: found[2] ?? "" } : null;
	};
	const giveUp = Date.now() + LONGEST_WALK;
	let best = Number.POSITIVE_INFINITY;
	let closerAt = Date.now();
	for (;;) {
		const where = await look();
		// The game may have no usual character, and then nobody can tell.
		if (!where || where.away <= THERE) return;
		if (where.away < best - 0.5) {
			best = where.away;
			closerAt = Date.now();
		}
		if (isStopped()) throw new Error("Stopped.");
		if (Date.now() - closerAt > stuck || Date.now() > giveUp) {
			throw new Error(
				`the character didn't get there. It stands at ${where.at}, ${Math.round(where.away)} studs away. Something may be in the way, or there's no path. Walk in shorter parts, or move it with a run step.${said.trim() ? ` Studio said: ${cut(said.trim(), 300)}` : ""}`,
			);
		}
		await pause(300);
	}
}

/** How far the character is from a point, or from the nearest side of a thing. Height doesn't count much, as it floats a little. */
const whereLuau = (to: string | number[]) => `
local character = game:GetService("Players").LocalPlayer.Character
local root = character and (character.PrimaryPart or character:FindFirstChild("HumanoidRootPart"))
if not root then return "none" end
local at = root.Position
${
	typeof to === "string"
		? `local thing = game
for _, name in string.split(${quote(to.replace(/^(game\.)?workspace\b\.?/i, ""))}, ".") do
	if name ~= "" then
		thing = (thing == game and workspace or thing):FindFirstChild(name)
		if not thing then return "none" end
	end
end
if thing == game then return "none" end
local frame, size
if thing:IsA("Model") then frame, size = thing:GetBoundingBox()
elseif thing:IsA("BasePart") then frame, size = thing.CFrame, thing.Size
elseif thing:IsA("Attachment") then frame, size = thing.WorldCFrame, Vector3.zero
else return "none" end
local inside = frame:PointToObjectSpace(at)
local half = size / 2
local near = Vector3.new(math.clamp(inside.X, -half.X, half.X), math.clamp(inside.Y, -half.Y, half.Y), math.clamp(inside.Z, -half.Z, half.Z))
local gap = inside - near`
		: `local gap = at - Vector3.new(${to.map(Number).join(", ")})`
}
local away = math.max(Vector3.new(gap.X, 0, gap.Z).Magnitude, math.abs(gap.Y) - 6)
return string.format("away=%.1f at=%d, %d, %d", away, at.X, at.Y, at.Z)`;

/** A script's own verdict counts, also when it ran without an error. */
export const saysFailed = (said: string) =>
	/^(?:returned )?["“]?FAIL(?:ED)?\b/m.test(said);

const argsOf = ({ args }: PlaytestStep) =>
	args
		? `local args = game:GetService("HttpService"):JSONDecode(${quote(JSON.stringify(args))}) `
		: "";

export function checkWaits(steps: PlaytestStep[]) {
	const fixed = steps.filter(
		(step) => step.do === "wait" && !step.until && !step.output,
	);
	const longest = Math.max(0, ...fixed.map((step) => step.seconds ?? 1));
	const total = fixed.reduce((sum, step) => sum + (step.seconds ?? 1), 0);
	if (longest <= FIXED_WAIT && total <= FIXED_WAITS) return;
	throw new Error(
		`Nothing was played, because it waits ${total} seconds without knowing for what. Wait with \`until\` for what you need, such as an attribute the game sets, a button, or a value of your own script like shared.MyTest.done. Then it goes on as soon as that's true. Without it, one wait can take ${FIXED_WAIT} seconds, and all together ${FIXED_WAITS}.`,
	);
}

/** Finds mistakes in the scripts before anything is started. Answers with paths that aren't in the place, which may be fine. */
async function checkScripts(studio: OpenStudio, steps: PlaytestStep[]) {
	const scripts = steps.flatMap((step, index) => {
		const name = `Step ${index + 1}`;
		if (step.do === "run") {
			const code = need(step.code, "code");
			return [{ name, code, source: `local args = nil ${code}` }];
		}
		return step.until
			? [{ name, code: step.until, source: probeLuau(step.until) }]
			: [];
	});
	if (scripts.length === 0) return "";
	const problems: string[] = [];
	const look = async (code: string) =>
		await studio.call("execute_luau", { datamodel_type: "Edit", code }, 20_000);
	await Promise.all(
		scripts.map(async ({ name, source }) => {
			let { text } = await look(compileLuau(source));
			if (text.trim() === "unknown") {
				// Without running it: it's only put into a function.
				const { text: said, failed } = await look(
					`local _ = function() ${source}\nend return "ok"`,
				);
				text = failed ? `problem ${said}` : "ok";
			}
			const problem = text.trim().match(/^problem ([\s\S]*)$/)?.[1];
			if (problem) problems.push(`${name}: ${cut(problem, 400)}`);
		}),
	);
	if (problems.length > 0) {
		throw new Error(
			`Nothing was played, because a script can't be read:\n${problems.sort().join("\n")}`,
		);
	}
	const paths = pathsIn(scripts.map(({ code }) => code).join("\n"));
	if (paths.length === 0) return "";
	const { text, failed } = await look(pathsLuau(paths));
	return failed ? "" : text.trim();
}

/** Starts the game and gets to where a player can act. Answers with what went wrong, if anything did. */
async function enter(
	studio: OpenStudio,
	wayIn: WayIn,
	isFresh: boolean,
	pictures: StudioPicture[],
	isStopped: () => boolean,
): Promise<string | null> {
	if (!isFresh) {
		const { text } = await studio.call("execute_luau", {
			datamodel_type: "Client",
			code: probeLuau(wayIn.inside),
		});
		if (readProbe(text).is === "yes") return null;
	}
	const steps: PlaytestStep[] = [
		...wayIn.steps,
		{ do: "wait", until: wayIn.inside, seconds: 30 },
	];
	for (const [index, step] of steps.entries()) {
		if (isStopped()) throw new Error("Stopped.");
		try {
			await runStep(studio, step, pictures, isStopped);
		} catch (error) {
			if (error instanceof StudioLost || isStopped()) throw error;
			const what = await whyNot(studio, error);
			return `The way into the game didn't work, at “${describeStep(step)}”${index === steps.length - 1 ? ", which says that the player is in" : ""}: ${what}`;
		}
	}
	return null;
}

/** Plays the game step by step. Stops at the first step that doesn't work, with a picture of that moment. */
export async function playtest(
	studio: OpenStudio,
	{
		steps,
		keepPlaying,
		restart = false,
		wayIn = null,
		skipsWay = false,
		isStopped,
		onEntered = () => {},
		onDoing = () => {},
		onStep = () => {},
	}: {
		steps: PlaytestStep[];
		keepPlaying: boolean;
		/** With the newest scripts, when the game runs already. */
		restart?: boolean;
		/** How this place is entered. */
		wayIn?: WayIn | null;
		/** Leaves out its steps. What it does before and after Play, such as choosing a test save, stays. */
		skipsWay?: boolean;
		isStopped: () => boolean;
		/** With how many seconds it took from Play until the player was in. */
		onEntered?: (seconds: number) => void;
		/** What happens around the steps. Empty while they run. */
		onDoing?: (doing: string) => void;
		onStep?: (index: number, state: "running" | "done" | "failed") => void;
	},
) {
	checkWaits(steps);
	onDoing("Checking the scripts");
	const notThere = await checkScripts(studio, steps);
	const pictures: StudioPicture[] = [];
	const lines: string[] = [];
	const results: { said?: string; pictures: number[] }[] = [];
	let notIn: { said: string; pictures: number[] } | null = null;
	/** The pictures that were taken since then. */
	const since = (count: number) =>
		pictures.slice(count).map((_, index) => count + index);
	const took: string[] = [];
	let from = Date.now();
	const lap = (what: string) => {
		const passed = Math.round((Date.now() - from) / 1000);
		if (passed > 0) took.push(`${passed} s ${what}`);
		from = Date.now();
		return passed;
	};
	const edit = async (code: string) => {
		const { text, failed } = await studio.call("execute_luau", {
			datamodel_type: "Edit",
			code,
		});
		if (failed) throw new Error(cut(text, 600));
	};
	const stop = async () => {
		onDoing("Stopping the game");
		await studio.play(false);
		if (wayIn?.after) await edit(wayIn.after);
	};
	if (
		studio.isPlaying &&
		// Nothing works anymore in a game that threw the player out.
		(restart || kickIn(await outputOf(studio).catch(() => "")))
	) {
		await stop();
	}
	const isFresh = !studio.isPlaying;
	const heard = isFresh ? "" : await outputOf(studio).catch(() => "");
	let isOk = true;
	let output = "";
	const fail = async (what: string, hasPicture = false) => {
		isOk = false;
		lines.push(what);
		if (hasPicture) return;
		await takePicture(studio, {})
			.then(({ isLoading: _, ...picture }) => {
				pictures.push(picture);
				lines.push(`Picture ${pictures.length} shows that moment.`);
			})
			.catch(() => {});
	};
	try {
		if (isFresh) {
			if (wayIn?.before) await edit(wayIn.before);
			await studio.play(true, onDoing);
			lap("to start");
			if (!wayIn || skipsWay) {
				onDoing("Waiting for the player");
				// The character comes a moment after Play starts.
				await studio
					.call(
						"execute_luau",
						{
							datamodel_type: "Client",
							code: `local player = game:GetService("Players").LocalPlayer
for _ = 1, 50 do
	if player.Character and player.Character:FindFirstChild("HumanoidRootPart") then break end
	task.wait(0.1)
end`,
						},
						30_000,
					)
					.catch((error) => {
						if (error instanceof StudioLost) throw error;
					});
			}
		}
		if (wayIn && !skipsWay) {
			onDoing("Getting into the game");
			const problem = await enter(studio, wayIn, isFresh, pictures, isStopped);
			const passed = lap("to get in");
			if (problem) {
				const had = pictures.length;
				await fail(
					`${problem}\nNone of your steps ran. Repair the way in with studio_entry.`,
				);
				notIn = { said: problem, pictures: since(had) };
			} else if (isFresh) onEntered(passed);
		}
		onDoing("");
		for (const [index, step] of isOk ? steps.entries() : []) {
			if (isStopped()) throw new Error("Stopped.");
			onStep(index, "running");
			const had = pictures.length;
			try {
				const said = await runStep(studio, step, pictures, isStopped);
				lines.push(`${index + 1}. ${said}`);
				results[index] = {
					...(step.do === "run" && { said: said.replace(/^returned /, "") }),
					pictures: since(had),
				};
				onStep(index, "done");
			} catch (error) {
				onStep(index, "failed");
				if (error instanceof StudioLost || isStopped()) throw error;
				const what = await whyNot(studio, error);
				const left = steps.length - index - 1;
				await fail(
					[
						`${index + 1}. FAILED, ${step.do}: ${what}`,
						left > 0 &&
							`The other ${left} ${left === 1 ? "step" : "steps"} didn't run.`,
						notThere &&
							`Your scripts name things that aren't in the place before Play:\n${notThere}`,
					]
						.filter(Boolean)
						.join("\n"),
					step.do === "picture",
				);
				results[index] = { said: what, pictures: since(had) };
				break;
			}
		}
		lap("to test");
		const all = await outputOf(studio).catch(() => "");
		output = tidyOutput(newOutput(all, heard), studio.known);
	} finally {
		if (!keepPlaying && studio.isPlaying) await stop().catch(() => {});
	}
	return {
		isOk,
		lines,
		output,
		pictures,
		took: took.join(", "),
		results,
		notIn,
	};
}
