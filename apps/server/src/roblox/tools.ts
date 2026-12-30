import type {
	AccessMode,
	Place,
	PlayedPlaytest,
	PlaytestRun,
	StudioTool,
} from "@kubyx-studio/api/contract";
import { z } from "zod";
import { type AgentTool, defineTool, type ToolResult } from "../agents/agent";
import { EDIT_POINT, lookLuau, onlyReads, quote, withPrints } from "./luau";
import { cut } from "./output";
import { markPlayed } from "./played";
import {
	checkWaits,
	describeStep,
	LOADING,
	pictureInput,
	playtest,
	stepInput,
	takePicture,
} from "./playtest";
import type { StudioToolInfo } from "./studio-mcp";
import type { OpenStudio } from "./studios";
import type { WayIn } from "./way-in";

/** What the tools need from the Thread they belong to. */
export type StudioHost = {
	places(): Place[];
	accessMode(): AccessMode;
	/**
	 * Opens the place if it isn't, and runs something in its Studio. When it isn't free soon, it throws, and the agent hears
	 * later that it is. `patient` waits as long as it takes, and `looks` doesn't need a turn.
	 */
	use<Result>(
		place: string | undefined,
		run: (studio: OpenStudio) => Promise<Result>,
		how?: "patient" | "looks",
	): Promise<Result>;
	/** Asks the user. Throws when they don't allow it. */
	ask(tool: string, input: string): Promise<void>;
	/** Runs on after the tool answered. The agent gets the result as a message. */
	later(run: () => Promise<string>): void;
	/** How a place is entered, by its name. */
	wayIn(place: string): Promise<WayIn | null>;
	saveWayIn(place: string, wayIn: WayIn | null): Promise<void>;
	/** Playtests of this Thread that didn't work, one after the other. */
	tries: {
		check(changed: string | undefined): void;
		fail(): string;
		forget(): void;
	};
	/** A Luau file of the Project. */
	script(file: string): Promise<string>;
	/** The real name of a place, from what an agent called it. */
	nameOf(place: string | undefined): string;
	/** Shows the user how far a playtest is, or that it's over. */
	show(run: Omit<PlaytestRun, "threadId"> | null): void;
	/** Whether the user stopped the agent since this was asked for. */
	watchStop(): () => boolean;
	/** Saves the place. One on Roblox goes on without anybody waiting for it. */
	save(studio: OpenStudio): Promise<string>;
	/** Asks the user, and then players get what's in the place. */
	publish(place: string | undefined): Promise<string>;
	/** Closes a place's Studio and opens it again. Says what's wrong with Rojo, if anything is. */
	reopen(
		place: string | undefined,
		isDiscarding: boolean,
	): Promise<string | null>;
	/** Says so when Studio would play other scripts than the Project's files. */
	aboutOldScripts(
		place: string | undefined,
		studio: OpenStudio,
	): Promise<string | null>;
	/** Closes the Studio of a place, and gives back its name. */
	close(place: string | undefined, isDiscarding: boolean): Promise<string>;
	/** Brings a place's Studio window to the user, or takes it away again. */
	reveal(place: string | undefined, isShown: boolean): Promise<string>;
	upload(
		files: string[],
		group: number | undefined,
		studio: (run: (studio: OpenStudio) => Promise<string>) => Promise<string>,
		/** A file of the Project that gets the ids, so they aren't all in the answer. */
		into?: string,
	): Promise<string>;
	/** Who uses the places of the Project right now, and which of them take scripts from its files. */
	whoUses(): string;
	allTools(): Promise<StudioToolInfo[]>;
};

const line = (most: number) => z.string().trim().min(1).max(most);

export const toolName = (tool: StudioTool) => `studio_${tool}`;

/** New assets, and new versions of the user's own ones. Archiving one has another address. */
const ASSETS = /^\/?assets\/v1\/assets(\/\d+)?\/?$/;

/**
 * Reading, and uploads that cost nothing. What's uploaded is private, so nobody is asked about it. Roblox turns an upload
 * down that costs Robux, unless the call names a price. Publishing, deleting, passes, products and the settings of a game
 * still need a yes.
 */
export function isEverydayCloud({
	method,
	endpoint,
	body,
}: Record<string, unknown>) {
	const how = String(method ?? "").toUpperCase();
	if (how === "GET") return true;
	const path = String(endpoint ?? "")
		.replace(/^https:\/\/apis\.roblox\.com(?=\/)/i, "")
		.replace(/\?.*$/, "");
	if ((how !== "POST" && how !== "PATCH") || !ASSETS.test(path)) return false;
	try {
		const said = typeof body === "string" ? JSON.parse(body) : (body ?? {});
		const price = (said.request ?? said).creationContext?.expectedPrice;
		return price === undefined || Number(price) === 0;
	} catch {
		return false;
	}
}

/** Whether the user has to say yes first. Uploads never need it, and looking around neither. */
export function needsYes(
	mode: AccessMode,
	tool: string,
	input: Record<string, unknown>,
) {
	if (mode === "full" || onlyLooks(tool)) return false;
	if (tool === "open_cloud_invoke") return !isEverydayCloud(input);
	if (/^(upload_|store_image)/.test(tool)) return false;
	return mode === "ask" || tool === "request_permission_change";
}

/** What the app does itself, so agents never have to. */
const own = new Set([
	"open_place",
	"close_place",
	"list_place",
	"list_roblox_studios",
	"start_stop_play",
	"save_place",
	"upload_image",
	"submit_feedback",
	"create_skill",
	"edit_skill",
	"subagent",
]);

const describePlaces = (places: Place[]) =>
	places.length === 0
		? "This Project has no places yet. Give the path of a .rbxl or .rbxlx file as `place`, or ask the user to add one on the Places page."
		: `Places of this Project:\n${places
				.map(
					({ name, file, isStart }) =>
						`- ${name}${isStart ? " (players start here)" : ""}${file ? `, the file ${file}` : ""}`,
				)
				.join("\n")}`;

/** Studio's tools that can't change the place. Any other one may have, so the place counts as unsaved after it. */
export const onlyLooks = (tool: string) =>
	/^(get|list|search|inspect|http_get|wait|screen_capture|video_capture|capture)(_|$)|^script_(read|search|grep)$/.test(
		tool,
	);

export function studioTools(host: StudioHost): AgentTool[] {
	const place = z
		.string()
		.optional()
		.describe(
			"A place's name, or the path of a place file. Of files, only copies made with studio_copy get the Project's scripts by Rojo. Leave it out for the one you used last, or the start place.",
		);
	const mayChange = async (tool: StudioTool, input: string) => {
		if (host.accessMode() === "ask") await host.ask(toolName(tool), input);
	};
	const text = (result: string, max = 12_000) =>
		cut(result.trim() || "Nothing came back.", max);
	return [
		defineTool({
			name: toolName("look"),
			description: `Looks at the game in Roblox Studio: a part of its tree, or a search. Every studio_ tool opens, wakes and restarts Studio by itself. This one works also while another agent uses the same place. The others then tell you right away that it's busy, and you get a message when it's your turn: never wait for it, go on with the code or another part. Studio is hidden, so never ask the user to open or focus it. When they want to see it themselves, use studio_show.

Scripts are files in the Project and sync into Studio by themselves. Read and change them as files, never in Studio.

${describePlaces(host.places())}`,
			input: {
				place,
				path: z
					.string()
					.optional()
					.describe("Where to look, such as Workspace.Shop."),
				find: z.string().optional().describe("Part of a name to search for."),
				class: z
					.string()
					.optional()
					.describe("Only this class, such as ProximityPrompt."),
				depth: z.number().int().min(1).max(8).optional(),
				limit: z.number().int().min(1).max(500).optional(),
				who: z
					.boolean()
					.optional()
					.describe(
						"Only says who uses which place right now, whose turn is next, and which open places take scripts from the Project's files. Opens and touches nothing. Look here before you edit scripts while others work: a changed file is in every such place at once, also in the middle of somebody's playtest.",
					),
			},
			run: async ({ place: wanted, who, ...input }) =>
				who
					? host.whoUses()
					: host.use(
							wanted,
							async (studio) => {
								const answer = await studio.call("execute_luau", {
									datamodel_type: studio.isPlaying ? "Client" : "Edit",
									code: lookLuau(input),
								});
								if (answer.failed) throw new Error(text(answer.text));
								return text(answer.text, 20_000);
							},
							"looks",
						),
		}),
		defineTool({
			name: toolName("run"),
			description: `Runs Luau in Studio and gives back what it returns and prints. Use it to build and change the world: parts, models, terrain, lighting. Do many things in one script instead of many small calls.

- \`edit\` is the place itself. Changes stay until they're undone, and every run can be undone as one step. Save with studio_save.
- \`server\` and \`client\` only exist while the game plays, and are gone after it.
- Don't wait in loops for something to happen: use studio_playtest with \`wait\`, or \`background\` for long work. You then end your turn and get the result as a message.
- A Studio nobody uses goes to sleep, and everything in it stands still. So what a script leaves running after it returned, such as with task.spawn or task.delay, isn't finished. Do the work inside of the script and return at its end. With \`background\`, Studio stays awake until then, for up to 900 \`seconds\`.
- Never require the game's own data or save modules from here. That loads a second copy, which can overwrite a player's save.`,
			input: {
				place,
				code: z.string().max(200_000).optional().describe("Or `file`."),
				file: z
					.string()
					.optional()
					.describe(
						"A Luau file of the Project, so you don't write it out again.",
					),
				args: z
					.record(z.string(), z.unknown())
					.optional()
					.describe("Values the script reads as args.name."),
				about: z.string().max(100).describe("What it does, in a few words."),
				in: z
					.enum(["edit", "server", "client"])
					.optional()
					.describe("`edit` if you leave it out."),
				seconds: z
					.number()
					.min(1)
					.max(900)
					.optional()
					.describe("When to give up. 60 if you leave it out."),
				background: z.boolean().optional(),
			},
			run: async ({
				place: wanted,
				code: written,
				file,
				args,
				in: where = "edit",
				seconds = 60,
				background,
				about,
			}) => {
				const source = file ? await host.script(file) : written;
				if (!source) throw new Error("Say the script in `code` or `file`.");
				const code = args
					? `local args = game:GetService("HttpService"):JSONDecode(${quote(JSON.stringify(args))}) ${source}`
					: source;
				await mayChange("run", code);
				const isChange = where === "edit" && !onlyReads(code);
				const run = () =>
					host.use(
						wanted,
						async (studio) => {
							if (where !== "edit") await studio.play(true);
							// Before it runs, because code that fails or takes too long may have changed something too.
							else if (isChange) studio.markUnsaved(true);
							const answer = await studio.call(
								"execute_luau",
								{
									datamodel_type: {
										edit: "Edit",
										server: "Server",
										client: "Client",
									}[where],
									code: withPrints(code, isChange ? EDIT_POINT : ""),
									timeout: seconds,
								},
								(seconds + 10) * 1000,
							);
							if (answer.failed) throw new Error(text(answer.text));
							return text(answer.text);
						},
						background ? "patient" : undefined,
					);
				if (!background) return run();
				host.later(async () => {
					try {
						return `“${about}” is done:\n\n${await run()}`;
					} catch (error) {
						return `“${about}” didn't work: ${error instanceof Error ? error.message : error}`;
					}
				});
				return "Started. When you have nothing else to do, end your turn: you get the result as a message.";
			},
		}),
		defineTool({
			name: toolName("playtest"),
			description: `Plays the game like a player would, in one call: starts Play, does the steps, and gives back what each one did, errors, the output and pictures. Then it stops Play.

It's slow, so first ask whether you need it. What can be calculated, read in the code, seen with studio_look or shown on the 3D or Designs page needs no playtest. One at the end, when everything is in place, is usually enough.

When the place's way in is known, every call begins in the game, past the title screen. If it isn't, find it once and save it with studio_entry.

Plan the whole test in one call. Scripts are checked before Play. It stops at the first step that fails, with the reason and a picture. Wait with \`until\` or \`output\`, never by guessing. For measurements, one \`run\` that starts your script, one \`wait\` until it's done, and one \`run\` that returns the result. Look at pictures only for what a value can't tell.

Example steps: {"do":"walk","to":"Workspace.Shop.Door"}, {"do":"press","key":"E"}, {"do":"wait","until":"game.Players.LocalPlayer.PlayerGui.Shop.Enabled"}, {"do":"picture"}, {"do":"click","on":"Buy"}, {"do":"run","on":"server","code":"return game.Players:GetPlayers()[1].leaderstats.Coins.Value"}`,
			input: {
				place,
				about: z.string().max(200).describe("What you test, in a few words."),
				steps: z
					.array(stepInput)
					.max(60)
					.describe("Empty only starts the game, or stops it."),
				keep_playing: z
					.boolean()
					.optional()
					.describe(
						"Keep the game running, to go on with it in another call. That saves the start.",
					),
				restart: z
					.boolean()
					.optional()
					.describe(
						"Begin anew if the game still runs, such as after you changed a script.",
					),
				changed: z
					.string()
					.max(400)
					.optional()
					.describe(
						"After two playtests that didn't work: what was wrong, and what's different now.",
					),
				skip_entry: z
					.boolean()
					.optional()
					.describe(
						"Begin right after Play, to test the title screen or loading, or for tests that don't need the player in the game. Only the steps of the way in are left out: a test save it chooses is still used.",
					),
			},
			run: async ({
				place: wanted,
				about,
				steps: given,
				keep_playing = false,
				restart = false,
				skip_entry = false,
				changed,
			}) => {
				host.tries.check(changed);
				checkWaits(given);
				const steps = await Promise.all(
					given.map(async (step) =>
						step.do === "run" && step.file
							? { ...step, code: await host.script(step.file) }
							: step,
					),
				);
				await mayChange(
					"playtest",
					steps.map((step) => JSON.stringify(step)).join("\n"),
				);
				const isStopped = host.watchStop();
				const run: Omit<PlaytestRun, "threadId"> = {
					about,
					startedAt: Date.now(),
					doing: "Getting Studio ready",
					steps: steps.map((step) => ({
						text: describeStep(step),
						state: "waiting",
						startedAt: null,
						seconds: null,
						limit:
							step.until || step.output
								? (step.seconds ?? 20)
								: (step.seconds ?? null),
					})),
				};
				host.show(run);
				const over = () => host.show(null);
				const played = host.use(wanted, async (studio) => {
					const wayIn = await host.wayIn(studio.name);
					const wasPlaying = studio.isPlaying;
					const old =
						wasPlaying && !restart
							? null
							: await host.aboutOldScripts(wanted, studio);
					const { isOk, lines, output, pictures, took, results, notIn } =
						await playtest(studio, {
							steps,
							keepPlaying: keep_playing,
							restart,
							wayIn,
							skipsWay: skip_entry,
							onEntered: (usual) => {
								if (wayIn)
									void host.saveWayIn(studio.name, { ...wayIn, usual });
							},
							isStopped,
							onDoing: (doing) => {
								run.doing = doing;
								host.show(run);
							},
							onStep: (index, state) => {
								const step = run.steps[index];
								if (!step) return;
								step.state = state;
								if (state === "running") step.startedAt = Date.now();
								else if (step.startedAt) {
									step.seconds = Math.round(
										(Date.now() - step.startedAt) / 1000,
									);
								}
								host.show(run);
							},
						});
					const played: PlayedPlaytest = {
						steps: run.steps.map(({ text, state, seconds }, index) => ({
							text,
							state: state === "running" ? "waiting" : state,
							seconds,
							...results[index],
						})),
						...(notIn && { problem: notIn.said, pictures: notIn.pictures }),
						...(took && { took }),
						...(output && { output }),
					};
					return {
						isFailure: !isOk,
						pictures,
						text: markPlayed(
							[
								!isOk
									? "It didn't work."
									: steps.length === 0
										? keep_playing
											? "The game runs."
											: "The game is stopped."
										: "All steps ran. Whether that's good depends on what came back:",
								old,
								lines.join("\n"),
								output,
								took && `Took ${took}.`,
								isOk ? (host.tries.forget(), "") : host.tries.fail(),
								isOk &&
									!wayIn &&
									!skip_entry &&
									!wasPlaying &&
									"This place has no way in yet. If a player passes a title screen, a menu or loading before they can act, save how with studio_entry, so the next playtest begins in the game.",
							]
								.filter(Boolean)
								.join("\n\n"),
							played,
						),
					};
				});
				return played.finally(over);
			},
		}),
		defineTool({
			name: toolName("entry"),
			rare: "saves how a playtest gets into the game, past its title screen and onto a test save",
			description:
				"How every playtest of a place gets from Play to where a player can act. The app does it by itself from then on, for every agent, and it's saved in the Project. Find out from the game's own code what says that it's ready, such as an attribute or a value, and not from how long it takes. Save it, then try it once with studio_playtest and empty steps. Without anything but the place, it shows what's saved.",
			input: {
				place,
				before: z
					.string()
					.max(4000)
					.optional()
					.describe(
						"Luau in the place before Play, such as switching to a test save, so the user's own progress stays as it is. If the game locks a save while it's played, use a new name for every Play, such as one with os.time() in it: the lock of the last Play would still hold.",
					),
				after: z
					.string()
					.max(4000)
					.optional()
					.describe(
						"Luau that undoes `before`. It also runs before the place is saved.",
					),
				steps: z
					.array(stepInput)
					.max(12)
					.optional()
					.describe("What a player does to get in, each as soon as it can."),
				inside: z
					.string()
					.max(1000)
					.optional()
					.describe(
						"A Luau expression on the client that's true once the player can act.",
					),
				about: line(300)
					.optional()
					.describe("What the next agent should know about it."),
				forget: z.boolean().optional().describe("Take it away again."),
			},
			run: async ({ place: wanted, forget, inside, ...next }) => {
				const name = host.nameOf(wanted);
				if (forget) {
					await host.saveWayIn(name, null);
					return `${name} has no way in anymore.`;
				}
				const known = await host.wayIn(name);
				if (!inside) {
					return known
						? `The way into ${name}:\n${JSON.stringify(known, null, 2)}`
						: `${name} has no way in yet. Save one with \`inside\` and what it takes to get there.`;
				}
				const { before = "", after = "", steps = [], about = "" } = next;
				checkWaits(steps);
				if (before && !after) {
					throw new Error(
						"Say in `after` how `before` is undone, or it would stay in the place and be saved with it.",
					);
				}
				await host.saveWayIn(name, {
					before,
					after,
					steps,
					inside,
					about,
					usual: null,
				});
				return `Saved. Try it now: studio_playtest with empty steps${wanted ? ` and the place ${name}` : ""}, and \`keep_playing\` if you go on testing.`;
			},
		}),
		defineTool({
			name: toolName("picture"),
			description:
				"Takes a picture of the game: of one thing, from any point, or as the camera stands. While the game plays, it shows what the player sees. Look at your work with it before you say that something looks right.",
			input: { place, ...pictureInput },
			run: async ({ place: wanted, ...input }) =>
				host.use(wanted, async (studio): Promise<ToolResult> => {
					const { isLoading, ...picture } = await takePicture(studio, input);
					return {
						text: `Here it is, in ${studio.name}${studio.isPlaying ? ", while playing" : ""}.${isLoading ? ` ${LOADING}` : ""}`,
						pictures: [picture],
					};
				}),
		}),
		defineTool({
			name: toolName("save"),
			rare: "saves the place",
			description:
				"Saves the place. A local file is copied first, so an older state is never lost. A place on Roblox gets a new version there, but players don't see it before it's published. That takes Roblox about 40 seconds however little changed, so save once after a piece of work and not after every step, and don't save right before studio_publish, which saves too. It goes on by itself, and you only hear if it fails.",
			input: { place },
			run: async ({ place: wanted }) => {
				await mayChange("save", wanted ?? "");
				return host.use(wanted, async (studio) => {
					await studio.play(false);
					await studio.settled();
					// A test save that's still chosen would go to every player.
					const wayIn = await host.wayIn(studio.name);
					if (wayIn?.after) {
						await studio.call("execute_luau", {
							datamodel_type: "Edit",
							code: wayIn.after,
						});
					}
					return host.save(studio);
				});
			},
		}),
		defineTool({
			name: toolName("publish"),
			rare: "publishes a place to players, after the user said yes",
			description:
				"Publishes a place on Roblox, so players get what's in Studio now. Only when the user asked for it. The app asks them for a yes every time, in every Access Mode, and brings Studio to the front for a moment. It syncs the scripts first and saves as well, so don't save before. Takes about a minute, and waits until it's out.",
			input: { place },
			run: async ({ place: wanted }) => host.publish(wanted),
		}),
		defineTool({
			name: toolName("reopen"),
			rare: "closes a place and opens it again, with its plugins and Rojo",
			description:
				"Closes the Studio of a place, opens the place again and connects Rojo, or says why it didn't. For a plugin you just installed, or when Studio behaves strangely. Local copies work too. Nothing else is needed after a crash or when Studio sleeps: the other tools open it by themselves. Never open or close places another way.",
			input: {
				place,
				discard: z
					.boolean()
					.optional()
					.describe("Give up changes that aren't saved."),
			},
			run: async ({ place: wanted, discard = false }) => {
				await mayChange("reopen", wanted ?? "");
				const problem = await host.reopen(wanted, discard);
				return problem
					? `The place is open again. ${problem}`
					: "The place is open again.";
			},
		}),
		defineTool({
			name: toolName("close"),
			rare: "closes the Studio of a place that nobody needs anymore",
			description:
				"Closes the Studio the app opened for a place, such as a copy you're done with. When it's on the user's screen, the app asks them first. Never needed for tidying up: one that nobody uses sleeps, and closes by itself when nothing is unsaved in it. Never end Studio's processes another way.",
			input: {
				place,
				discard: z
					.boolean()
					.optional()
					.describe("Give up changes that aren't saved."),
			},
			run: async ({ place: wanted, discard = false }) =>
				`${await host.close(wanted, discard)} is closed.`,
		}),
		defineTool({
			name: toolName("show"),
			rare: "brings the Studio of a place to the user's screen, when they ask to see it",
			description:
				"Shows the user the Studio window of a place, in front of everything else, and opens the place first if it isn't open. Only when they ask to see or open it: it covers what they're doing. You can go on using it. With `hide` it goes away again, when they want that or are done with it.",
			input: {
				place,
				hide: z.boolean().optional().describe("Take it off their screen."),
			},
			run: async ({ place: wanted, hide = false }) => {
				const name = await host.reveal(wanted, !hide);
				if (hide) return `“${name}” is hidden again.`;
				return `“${name}” is on the user's screen now.`;
			},
		}),
		defineTool({
			name: toolName("upload"),
			rare: "puts pictures and mesh files (FBX, GLB) on Roblox and gives back their ids, many at once",
			description:
				"Uploads pictures and mesh files from the Project to Roblox and gives back their ids, many at once. It needs no place for that. A model gets the id of a Model, with its meshes inside. A picture that was uploaded before keeps its id. Pass all of them in one call. Nobody is asked, and what's up there stays there for good, so be sure before you call it: you looked at every file, it's the finished one the game will use and no try, screenshot or reference, and nothing private is in it.",
			input: {
				about: line(300).describe(
					"What they are, and where the game uses them.",
				),
				files: z
					.array(z.string())
					.min(1)
					.max(500)
					.describe(
						"PNG, JPG, BMP, TGA, FBX or GLB files. A folder means every such file right in it, and a pattern such as assets/icons/**/*.png works too, so you never write out a long list.",
					),
				ids_file: z
					.string()
					.max(300)
					.regex(/\.json$/i, "It has to end with .json.")
					.optional()
					.describe(
						"A new or existing JSON file in the Project that gets each file with its id. The answer is then only a summary. For more than a few files.",
					),
				group: z
					.number()
					.int()
					.optional()
					.describe("The Roblox group that should own them, if not the user."),
				place,
			},
			run: async ({ files, group, place: wanted, ids_file }) =>
				host.upload(files, group, (run) => host.use(wanted, run), ids_file),
		}),
		defineTool({
			name: toolName("more"),
			rare: "the Creator Store, making meshes, textures and animations, Roblox's guides and best practices",
			description:
				"Everything else Studio can do: the Creator Store, making meshes, textures and animations, recording video, Roblox's guides and best practices, Open Cloud, plugins. Uploading a file with Open Cloud needs no yes, but it stays on Roblox for good: only the finished file the game will use, after you checked it, once, for the right owner. Without `tool` it lists what there is. With only `tool` it explains that one. With `input` it uses it.",
			input: {
				tool: z.string().optional(),
				input: z.record(z.string(), z.unknown()).optional(),
				place,
			},
			run: async ({ tool, input, place: wanted }) => {
				const tools = (await host.allTools()).filter(
					({ name }) => !own.has(name),
				);
				if (!tool) {
					return tools
						.map(
							({ name, description }) =>
								`- ${name}: ${description.split(/(?<=\.)\s|\n/)[0]?.slice(0, 160)}`,
						)
						.join("\n");
				}
				const found = tools.find(({ name }) => name === tool);
				if (!found) throw new Error(`There's no "${tool}".`);
				if (!input) {
					return `${found.description}\n\nInput, without studio_id: ${JSON.stringify(found.inputSchema)}`;
				}
				const mode = host.accessMode();
				if (needsYes(mode, tool, input)) {
					await host.ask(tool, JSON.stringify(input, null, 2));
				}
				return host.use(wanted, async (studio) => {
					if (!onlyLooks(tool)) studio.markUnsaved(true);
					const answer = await studio.call(tool, input, 6 * 60_000);
					if (answer.failed) {
						throw new Error(
							/^.*Scope '.+' has not been granted/s.test(answer.text)
								? `${text(answer.text)}\n\nRoblox gives these rights to a game, and a local place file belongs to none. Use a place on Roblox as \`place\`. For pictures, FBX and GLB files, studio_upload needs no place at all.`
								: text(answer.text),
						);
					}
					return { text: text(answer.text, 30_000), pictures: answer.pictures };
				});
			},
		}),
	];
}
