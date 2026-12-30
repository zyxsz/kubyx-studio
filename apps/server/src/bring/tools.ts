import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { z } from "zod";
import { type AgentTool, defineTool } from "../agents/agent";
import { isInside } from "../files";
import {
	describePull,
	EMPTY_PLACE,
	fillWhole,
	forgetPull,
	type PulledStudio,
	pullModel,
	pullScripts,
	readWhole,
	toFileName,
	type Whole,
} from "./pull";
import { layouts, setUp } from "./setup";

/** What the tools need of a Project and its places. */
export type BringHost = {
	/** Where the Project is. */
	folder: string;
	/** Asks the user first, if this Thread asks before it changes something. */
	mayChange(tool: string, input: string): Promise<void>;
	nameOf(place: string | undefined): string;
	use<Result>(
		place: string | undefined,
		run: (studio: PulledStudio) => Promise<Result>,
	): Promise<Result>;
	/** The same, however long it takes until it's free and open. */
	patient: BringHost["use"];
	/** Only reads, also beside another Thread that works in this place. */
	read: BringHost["use"];
	/** Goes on after the tool answered. The agent gets the text as a message. */
	later(run: () => Promise<string>): void;
	/** Whether the user stopped the agent since then. */
	watchStop(): () => boolean;
	/** Adds a place file to the Project's places, and connects the Rojo project beside it. Says how that went. */
	addCopy(file: string, name: string): Promise<string | null>;
	/** Saves what's in a place file's Studio. */
	saveCopy(file: string): Promise<void>;
};

/** So long an agent waits for a copy itself. A large place that has to be opened first takes several minutes. */
const COPY_NOW = 45_000;

const slash = (path: string) => path.replaceAll("\\", "/");

export function bringTools(host: BringHost): AgentTool[] {
	const inside = (path: string) => {
		const full = resolve(host.folder, path);
		if (!isInside(host.folder, full) || full === resolve(host.folder)) {
			throw new Error("This has to be a path in the Project.");
		}
		return full;
	};
	const notPlaying = (studio: PulledStudio) => {
		if (studio.isPlaying) {
			throw new Error(
				"The game is being played in Studio. Stop it first, with studio_playtest and empty steps.",
			);
		}
	};
	const place = z
		.string()
		.optional()
		.describe(
			"A place's name, or the path of a place file. Leave it out for the one you used last, or the start place.",
		);
	return [
		defineTool({
			name: "studio_pull",
			rare: "writes a whole game from Studio into files: every script, or menus and models as .rbxm",
			description: `Copies a game out of Studio into the Project's files, exactly as it is. It only reads, so nothing in the place changes. It takes seconds, also for thousands of scripts, so never copy scripts by hand.

Without \`models\`: every script goes into \`into\`/scripts, in the folders it has in the game, with an index of all scripts and remotes, the tree of the game, and the settings of its services. Run it again to compare later.

With \`models\`: saves menus, models or folders as .rbxm files, which Rojo can bring back into the game. Workspace.Terrain works too, and a service gives everything in it.`,
			input: {
				place,
				into: z
					.string()
					.max(300)
					.optional()
					.describe(
						"A folder in the Project for the scripts. original/ and the place's name if you leave it out.",
					),
				models: z
					.array(
						z.object({
							paths: z
								.array(z.string().min(1).max(500))
								.min(1)
								.max(200)
								.describe("Such as StarterGui.Shop. They share one file."),
							file: z
								.string()
								.max(300)
								.regex(/\.rbxm$/i, "It has to end with .rbxm.")
								.describe("A path in the Project."),
						}),
					)
					.max(100)
					.optional(),
			},
			run: async ({ place: wanted, into, models }) => {
				if (models?.length) {
					const files = models.map(({ paths, file }) => ({
						paths,
						file,
						full: inside(file),
					}));
					return host.use(wanted, async (studio) => {
						notPlaying(studio);
						const lines: string[] = [];
						for (const { paths, file, full } of files) {
							try {
								const size = await pullModel(studio, paths, full);
								lines.push(
									size === 0
										? `- ${file}: there was nothing at ${paths.join(", ")}`
										: `- ${file}: ${paths.length === 1 ? paths[0] : `${paths.length} things`}, ${Math.max(1, Math.round(size / 1024)).toLocaleString("en")} KB`,
								);
							} catch (error) {
								lines.push(
									`- ${file} didn't work: ${error instanceof Error ? error.message : error}`,
								);
							}
						}
						await forgetPull(studio);
						return lines.join("\n");
					});
				}
				const folder = slash(
					into ?? `original/${toFileName(host.nameOf(wanted))}`,
				);
				const full = inside(folder);
				return host.use(wanted, async (studio) => {
					notPlaying(studio);
					const pulled = await pullScripts(studio, full);
					await forgetPull(studio);
					return describePull(pulled, folder);
				});
			},
		}),
		defineTool({
			name: "studio_copy",
			rare: "makes a working copy of a whole place as a file, so the real game stays untouched",
			description:
				"Makes a complete second copy of a place as a file on this PC: map, terrain, menus, scripts and settings. Work and playtest there while a game is being rebuilt, so nobody who plays or builds the real one notices anything. The copy becomes one of the Project's places. When there's a default.project.json in the same folder, Rojo keeps its scripts the same as the files. Data stores don't work in it, because it isn't on Roblox.",
			input: {
				place,
				file: z
					.string()
					.max(300)
					.regex(/\.rbxl$/i, "It has to end with .rbxl.")
					.describe(
						"A new file in the Project, beside the Rojo project that belongs to it, such as copy.rbxl or places/lobby/lobby-copy.rbxl.",
					),
			},
			run: async ({ place: wanted, file }) => {
				const full = inside(file);
				if (await stat(full).catch(() => null)) {
					throw new Error(
						`${file} is there already. Use it as the place, or choose another name.`,
					);
				}
				await host.mayChange("studio_copy", file);
				// Before the copy is the place this Thread worked in last.
				const original = host.nameOf(wanted);
				const name = file.split(/[\\/]/).at(-1)?.slice(0, -5) ?? file;
				const isStopped = host.watchStop();
				let doing = `opening and reading “${original}”`;
				const next = (what: string) => {
					if (isStopped()) throw new Error("The user stopped it.");
					doing = what;
				};
				const make = async () => {
					const whole = await host.read(wanted, async (studio) => {
						notPlaying(studio);
						return readWhole(studio);
					});
					next("opening a second Studio for the copy and filling it");
					await mkdir(dirname(full), { recursive: true });
					await writeFile(full, EMPTY_PLACE, { flag: "wx" });
					try {
						await host.patient(full, (studio) => fillWhole(studio, whole));
						next("saving the copy");
						await host.saveCopy(full);
					} catch (error) {
						// Half a copy would only be in the way of the next try.
						await rm(full, { force: true }).catch(() => {});
						throw error;
					}
					doing = "connecting Rojo";
					const rojo = await host
						.addCopy(full, name)
						.catch(
							(error) =>
								`Rojo isn't connected yet: ${error instanceof Error ? error.message : error}`,
						);
					return describe(whole, rojo);
				};
				const describe = (whole: Whole, rojo: string | null) =>
					`“${name}” has everything “${original}” has: ${whole.homes.length.toLocaleString("en")} things directly in its services, ${Math.round(whole.data.length / 1024).toLocaleString("en")} KB. It's in ${slash(relative(host.folder, full))}. Say \`place\`: "${name}" in the studio_ tools from now on, so the real game stays as it is.${rojo ? `\n\n${rojo}` : ""}`;
				const making = make();
				const early = await Promise.race([
					making,
					new Promise<null>((resolve) => setTimeout(resolve, COPY_NOW, null)),
				]);
				if (early !== null) return early;
				host.later(() =>
					making.catch(
						(error) =>
							`${file} wasn't made. It stopped while ${doing}: ${error instanceof Error ? error.message : error}`,
					),
				);
				return `The copy of “${original}” isn't ready yet, and goes on without you. Right now: ${doing}. You get a message when ${file} is ready, or why it isn't. Don't call it again before that, and don't use the file. Do something else meanwhile, or end your turn.`;
			},
		}),
		defineTool({
			name: "studio_setup",
			rare: "writes the base of a structured Roblox project: Rojo, tools, checks, safe remotes, docs",
			description: `Writes the base of a structured game into the Project: folders for client, server and common code, a Rojo project for each place, tools with fixed versions (rokit.toml), \`lune run check\` and \`lune run test\`, a loader for services, remotes that check every argument and limit how often they come, a README, and docs. Files that are there already stay as they are.

- single: one place, with its code in src/
- several: several places, with what they share in shared/ and each place's own code in places/<folder>/src`,
			input: {
				name: z.string().trim().min(1).max(60).describe("The game's name."),
				layout: z.enum(layouts),
				places: z
					.array(
						z.object({
							folder: z
								.string()
								.regex(/^[a-z][a-z0-9-]{0,30}$/)
								.describe("Small letters, such as lobby."),
							title: z.string().max(60).optional(),
						}),
					)
					.max(20)
					.optional()
					.describe("Only for several."),
			},
			run: async ({ name, layout, places = [] }) => {
				if (layout === "several" && places.length < 2) {
					throw new Error("Say the folder of each place, at least two.");
				}
				await host.mayChange("studio_setup", `${name}, ${layout}`);
				const { made, kept } = await setUp(host.folder, {
					name,
					layout,
					places,
				});
				return [
					`Made ${made.length} files:\n${made.map((path) => `- ${path}`).join("\n")}`,
					kept.length > 0 &&
						`These were there already, so they stayed. Compare them with what the base needs:\n${kept.map((path) => `- ${path}`).join("\n")}`,
					"Next: `rokit install`, then `lune run check`. Read docs/architecture.md, which says where code goes.",
				]
					.filter(Boolean)
					.join("\n\n");
			},
		}),
	];
}
