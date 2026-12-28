import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { processInfo } from "../roblox/windows";
import { endTree } from "../shared/end-tree";
import exporter from "./export.py" with { type: "text" };
import { wayOfFile } from "./way";

// Runs Blender without a window, or a script that makes a model by itself, and follows how far it is.

const FOUNDATION = "Blender Foundation";
const PROGRESS = /^KUBYX_PROGRESS\s+([\d.]+)\s*(.*)$/;
const ANSWER = "KUBYX ";
/** An export may take hours, but a Blender that hangs would hold its agent up all night. */
const QUIET = 10 * 60_000;
/** Of what it printed, for an agent to read. */
const TAIL = 6000;

/** Older ones don't have what the exporter and the extensions need. */
const OLDEST = 4.2;
/** A script that draws a model takes seconds. After this long, it's stuck. */
const SCRIPT_TIME = 180_000;

/** What the user pointed at in the settings. */
let chosen = "";
export const useBlender = (path: string) => {
	chosen = path;
};

let known = { path: "", at: 0, version: null as string | null };

/** The Blender the app works with, and whether it's new enough. */
export async function aboutBlender() {
	const path = await findBlender();
	if (!path) {
		return { path, version: null, isTooOld: false, isChosen: false };
	}
	const at = statSync(path).mtimeMs;
	if (known.path !== path || known.at !== at || !known.version) {
		const version = await new Promise<string | null>((resolve) => {
			execFile(
				path,
				["--version"],
				{ windowsHide: true, timeout: 20_000 },
				(_, out) =>
					resolve(out?.match(/Blender (\d+\.\d+(?:\.\d+)?)/)?.[1] ?? null),
			);
		}).catch(() => null);
		known = { path, at, version };
	}
	const { version } = known;
	return {
		path,
		version,
		isTooOld: version !== null && Number.parseFloat(version) < OLDEST,
		isChosen: path === chosen,
	};
}

/** The one the user pointed at, or the newest Blender on this PC. */
export async function findBlender(): Promise<string | null> {
	if (chosen && existsSync(chosen)) return chosen;
	const own = process.env.KUBYX_BLENDER;
	if (own && existsSync(own)) return own;
	const found: { path: string; version: number }[] = [];
	for (const variable of ["ProgramFiles", "ProgramW6432", "LOCALAPPDATA"]) {
		const root = process.env[variable];
		if (!root) continue;
		for (const folder of [
			join(root, FOUNDATION),
			join(root, "Programs", FOUNDATION),
		]) {
			for (const name of await readdir(folder).catch(() => [])) {
				const path = join(folder, name, "blender.exe");
				const version = Number(name.match(/(\d+\.\d+)/)?.[1] ?? 0);
				if (existsSync(path)) found.push({ path, version });
			}
		}
	}
	const [newest] = found.sort((a, b) => b.version - a.version);
	if (newest) return newest.path;
	const steam = join(
		process.env["ProgramFiles(x86)"] ?? "",
		"Steam/steamapps/common/Blender/blender.exe",
	);
	return existsSync(steam) ? steam : (Bun.which("blender") ?? null);
}

export type Progress = (share: number, doing: string) => void;

/** Runs a script in Blender. Lines like "KUBYX_PROGRESS 0.4 Baking the fur" say how far it is. */
export async function runBlender({
	blend,
	script,
	args = [],
	cwd,
	isClean = false,
	onProgress,
	signal,
}: {
	blend?: string;
	script: string;
	args?: string[];
	cwd?: string;
	/** Without the user's own settings and add-ons, which only cost time. */
	isClean?: boolean;
	onProgress?: Progress;
	signal?: AbortSignal;
}) {
	const blender = await findBlender();
	if (!blender) {
		throw new Error(
			"Blender isn't installed on this PC. The user can get it for free from blender.org.",
		);
	}
	return follow(
		[
			blender,
			"--background",
			...(isClean ? ["--factory-startup", "--disable-autoexec"] : []),
			...(blend ? [blend] : []),
			"--python-exit-code",
			"1",
			"--python",
			script,
			"--",
			...args,
		],
		{ cwd, quiet: QUIET, onProgress, signal },
	);
}

/** Starts a program, reads its lines about how far it is, and waits for it. */
async function follow(
	command: string[],
	{
		cwd,
		env,
		onProgress,
		signal,
		quiet,
	}: {
		/** It's stuck when it says nothing and does nothing for this long. */
		quiet?: number;
		cwd?: string;
		env?: Record<string, string>;
		onProgress?: Progress;
		signal?: AbortSignal;
	},
) {
	const running = Bun.spawn(command, {
		cwd,
		env: { ...process.env, ...env },
		stdout: "pipe",
		stderr: "pipe",
		stdin: "ignore",
		windowsHide: true,
	});
	// Scripts start programs of their own, and those hold on to its output.
	const stop = () => endTree(running.pid);
	if (signal?.aborted) stop();
	signal?.addEventListener("abort", stop);
	let output = "";
	let isStuck = false;
	let alive = { at: Date.now(), busyMs: 0 };
	const watch =
		quiet === undefined
			? undefined
			: setInterval(
					() => {
						const { busyMs = 0 } = processInfo(running.pid) ?? {};
						// A program that waits still does a tiny bit, now and then.
						if (busyMs - alive.busyMs > (Date.now() - alive.at) / 100) {
							alive = { at: Date.now(), busyMs };
						} else if (Date.now() - alive.at > quiet) {
							isStuck = true;
							stop();
						}
					},
					Math.min(15_000, quiet / 4),
				);
	let answer: string | null = null;
	const read = async (stream: ReadableStream<Uint8Array>) => {
		const decoder = new TextDecoder();
		let rest = "";
		const take = (line: string) => {
			const progress = line.match(PROGRESS);
			if (progress) {
				const share = Math.min(1, Math.max(0, Number(progress[1]) || 0));
				onProgress?.(share, progress[2]?.trim() ?? "");
			} else if (line.startsWith(ANSWER)) answer = line.slice(ANSWER.length);
			else if (line.trim()) output = `${output}${line}\n`.slice(-TAIL * 2);
		};
		for await (const chunk of stream) {
			alive = { ...alive, at: Date.now() };
			const lines = (rest + decoder.decode(chunk, { stream: true })).split(
				/\r?\n/,
			);
			rest = lines.pop() ?? "";
			for (const line of lines) take(line);
		}
		if (rest) take(rest);
	};
	try {
		await Promise.all([read(running.stdout), read(running.stderr)]);
		const code = await running.exited;
		if (isStuck) {
			const note = `It was stuck: it printed nothing and did nothing for ${Math.round((quiet ?? 0) / 60_000)} minutes, so the app ended it.`;
			return {
				code: code || 1,
				output: `${output.slice(-TAIL)}\n${note}`,
				answer,
			};
		}
		return { code, output: output.slice(-TAIL), answer };
	} finally {
		clearInterval(watch);
		signal?.removeEventListener("abort", stop);
	}
}

/** What to take from a file. */
export type Source = {
	/** A .blend, .fbx or .glb, or a script that makes the model. */
	file: string;
	/** What to take from a script, when it doesn't export only one. */
	part?: string;
	collection?: string;
	objects?: string[];
	scene?: string;
	/** Collections or objects with the effects of attacks. */
	effects?: string[];
};

export type Exported = {
	/** Null for a GLB, which says it for each animation. */
	fps: number | null;
	/** The first and last frame of each clip, as in Blender. */
	clips: Record<string, [number, number]>;
	/** In studs a second, for the clips whose Action has a property “speed”. */
	speeds: Record<string, number>;
	/** Only a script says it. */
	loops?: Record<string, boolean>;
	/** In studs, with Z up. */
	size: [number, number, number] | null;
	floor: number | null;
	problems: string[];
	notes: string[];
};

/** Runs a script of the user's Project in a process of its own, where it finds three.js and the app's library. */
async function runScript(
	{ file, part }: Source,
	out: string,
	{ onProgress, signal }: { onProgress?: Progress; signal?: AbortSignal },
): Promise<Exported> {
	await mkdir(dirname(out), { recursive: true });
	const late = AbortSignal.timeout(SCRIPT_TIME);
	const { code, output, answer } = await follow(
		[
			process.execPath,
			"--no-install",
			fileURLToPath(import.meta.resolve("@kubyx-studio/modeling/run")),
			file,
			out,
			...(part ? [part] : []),
		],
		{
			// Scripts read and write what lies beside them.
			cwd: dirname(file),
			// Otherwise the line that failed can be missing from an error.
			env: { BUN_JSC_useTailCalls: "false" },
			onProgress,
			signal: signal ? AbortSignal.any([signal, late]) : late,
		},
	);
	if (signal?.aborted) throw new Error("The script was stopped.");
	if (late.aborted) {
		throw new Error(
			`The script wasn't done after ${SCRIPT_TIME / 60_000} minutes, so it was stopped. Look for a loop without an end, or make it lighter.\n${output.slice(-1500)}`,
		);
	}
	if (!answer) {
		throw new Error(
			`The script stopped with ${code} before there was a model.\n${output.slice(-2500)}`,
		);
	}
	const { ok, ...result } = JSON.parse(answer) as Exported & { ok: boolean };
	if (!ok) throw new Error(result.problems.join("\n"));
	return result;
}

/** Turns a model into a GLB at `out`. A file that is one already is only copied. */
export async function exportModel(
	source: Source,
	out: string,
	{
		folder,
		clips,
		isDraft = false,
		onProgress,
		signal,
	}: {
		/** For files that are only needed meanwhile. */
		folder: string;
		clips?: string[];
		/** Only the shape, and quickly. */
		isDraft?: boolean;
		onProgress?: Progress;
		signal?: AbortSignal;
	},
): Promise<Exported> {
	const info = await stat(source.file).catch(() => null);
	if (!info?.isFile()) {
		throw new Error(`There's no file ${source.file}. Save it first.`);
	}
	if (wayOfFile(source.file) === "code") {
		return runScript(source, out, { onProgress, signal });
	}
	const kind = source.file.toLowerCase().match(/\.(blend|fbx|glb)$/)?.[1];
	if (!kind) {
		throw new Error(
			"Only .blend, .fbx and .glb files can be shown, and scripts (.ts, .mjs, .js) that make a model.",
		);
	}
	if (kind === "glb") {
		await Bun.write(out, Bun.file(source.file));
		onProgress?.(1, "Copied");
		return {
			fps: null,
			clips: {},
			speeds: {},
			size: null,
			floor: null,
			problems: [],
			notes: [],
		};
	}
	const id = randomUUID();
	const script = join(folder, `${id}.py`);
	const job = join(folder, `${id}.json`);
	await mkdir(folder, { recursive: true });
	await writeFile(script, exporter);
	await writeFile(
		job,
		JSON.stringify({
			out,
			collection: source.collection,
			objects: source.objects,
			scene: source.scene,
			effects: source.effects,
			clips,
			draft: isDraft,
			...(kind === "fbx" && { source: source.file }),
		}),
	);
	try {
		const { code, output, answer } = await runBlender({
			...(kind === "blend" && { blend: source.file }),
			script,
			args: [job],
			isClean: true,
			onProgress,
			signal,
		});
		if (signal?.aborted) throw new Error("The export was stopped.");
		if (!answer) {
			throw new Error(
				`Blender stopped with ${code} before the model was written.\n${output.slice(-2500)}`,
			);
		}
		const { ok, ...result } = JSON.parse(answer) as Exported & { ok: boolean };
		if (!ok) throw new Error(result.problems.join("\n"));
		return result;
	} finally {
		for (const path of [script, job, `${out}.colors.webp`]) {
			await rm(path, { force: true }).catch(() => {});
		}
	}
}
