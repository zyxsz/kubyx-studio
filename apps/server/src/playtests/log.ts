import { open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// Roblox writes down what it does while someone plays. Reading that file is all this does: the game itself is never
// touched.

export const robloxLogs = () =>
	process.env.KUBYX_ROBLOX_LOGS ??
	join(
		process.env.LOCALAPPDATA ?? join(homedir(), "AppData/Local"),
		"Roblox/logs",
	);

export type LogEvent = { at: number } & (
	| { type: "join"; serverId: string; placeId: number }
	/** Follows right after a join. */
	| { type: "game"; placeId: number; universeId: number }
	| { type: "server"; version: string }
	| { type: "leave" }
	/** Back on Roblox's home page, or closed for good. */
	| { type: "quit" }
	/** From the game's own scripts, or about them. */
	| { type: "output"; level: "info" | "warning" | "error"; text: string }
);

/** What Roblox itself prints among the output of scripts. */
const noise =
	/^(! Joining game|AnalyticsSessionId|Server RobloxGitHash|Server Prefix|settingsUrl|RobloxChannel|Connecting to|Connection accepted|Memory tracking is currently disabled)/;

export function readLine(line: string): LogEvent | null {
	const [, time, level = "", source = "", text = ""] =
		line.match(
			/^(\d{4}-\S+?Z),[\d.]+,\w+,\d+(?:,(\w+))? \[D?FLog::(\w+)\] (.*?)\s*$/,
		) ?? [];
	if (!time) return null;
	const at = Date.parse(time);
	if (source === "SingleSurfaceApp") {
		if (text.startsWith("leaveUGCGame")) return { type: "leave", at };
		// Teleporting to another place stays on the stage of games.
		const stage = text.match(/^setStage: \(stage:(\w+)\)/)?.[1];
		return stage && stage !== "UGCGame" ? { type: "quit", at } : null;
	}
	if (source === "GameJoinLoadTime") {
		const [, place, universe] =
			text.match(/placeid:(\d+),.*?universeid:(\d+)/) ?? [];
		return place && universe
			? {
					type: "game",
					at,
					placeId: Number(place),
					universeId: Number(universe),
				}
			: null;
	}
	if (source !== "Output" && !source.startsWith("Creator")) return null;
	const [, serverId, place] =
		text.match(/^! Joining game '([^']+)' place (\d+)/) ?? [];
	if (serverId && place) {
		return { type: "join", at, serverId, placeId: Number(place) };
	}
	const version = text.match(/^Server Prefix: ([\d.]+)_/)?.[1];
	if (version) return { type: "server", at, version };
	const words = text.replace(/^(Warning|Error|Info): /, "");
	if (!words || noise.test(words)) return null;
	const isError = /error/i.test(`${source} ${level}`);
	const isWarning = /warning/i.test(`${source} ${level}`);
	return {
		type: "output",
		at,
		level: isError ? "error" : isWarning ? "warning" : "info",
		text: words.slice(0, 1000),
	};
}

/** Which Roblox wrote it: "0.751.0.7511602_20261224T205356Z_Player_EC3DE_last.log". */
export const clientOf = (name: string) => name.split("_")[0] ?? "";

const isPlayerLog = (name: string) =>
	/_Player_.*\.log$/.test(name) && !name.includes("CrashHandler");

/** A game that's older than this when the app starts is over. */
const RECENT = 5 * 60_000;

/** Every launch leaves a log or two behind, and only the last ones can still grow. */
const FOLLOWED = 10;

type Log = { name: string; offset: number; rest: string };

/**
 * Follows the logs of the Roblox player, for as long as the app runs. The newest one alone isn't enough: Roblox waits in
 * the tray, and playing starts a second one that writes a small log of its own, hands the game to the first, and closes.
 */
export function followLog(
	folder: string,
	onEvent: (event: LogEvent, clientVersion: string) => void,
	every = 1000,
) {
	let logs: Log[] | undefined;
	const seen = new Set<string>();
	let isLooking = false;
	const readOn = async (log: Log) => {
		const added = await readFrom(join(folder, log.name), log.offset);
		log.offset += added.length;
		const lines = (log.rest + added.toString("utf8")).split("\n");
		log.rest = lines.pop() ?? "";
		for (const line of lines) {
			const event = readLine(line);
			if (event) onEvent(event, clientOf(log.name));
		}
	};
	/** What's there when the app starts is over, except for the log that was written last. */
	const begin = async (names: string[]) => {
		const found = await Promise.all(
			names.slice(-FOLLOWED).map(async (name) => {
				const { mtimeMs, size } = await stat(join(folder, name));
				return { name, mtimeMs, size };
			}),
		);
		const last = Math.max(...found.map(({ mtimeMs }) => mtimeMs));
		const isRecent = Date.now() - last <= RECENT;
		return found.map(({ name, mtimeMs, size }) => ({
			name,
			offset: isRecent && mtimeMs === last ? 0 : size,
			rest: "",
		}));
	};
	const look = async () => {
		if (isLooking) return;
		isLooking = true;
		try {
			// The name begins with the version, and then the time it was started.
			const names = (await readdir(folder))
				.filter(isPlayerLog)
				.sort((a, b) => startOf(a).localeCompare(startOf(b)));
			const added = names.filter((name) => !seen.has(name));
			logs = logs
				? [...logs, ...added.map((name) => ({ name, offset: 0, rest: "" }))]
				: await begin(names);
			for (const name of added) seen.add(name);
			// The oldest first: when Roblox closes, a new one starts in the tray right away.
			for (const log of logs) await readOn(log).catch(() => {});
			logs = logs.slice(-FOLLOWED);
		} catch {
			// Roblox isn't installed, or it just removed an old log.
		} finally {
			isLooking = false;
		}
	};
	void look();
	const timer = setInterval(() => void look(), every);
	timer.unref?.();
	return () => clearInterval(timer);
}

const startOf = (name: string) => name.split("_")[1] ?? "";

async function readFrom(path: string, offset: number) {
	const file = await open(path, "r");
	try {
		const { size } = await file.stat();
		if (size <= offset) return Buffer.alloc(0);
		const buffer = Buffer.alloc(size - offset);
		const { bytesRead } = await file.read(buffer, 0, buffer.length, offset);
		return buffer.subarray(0, bytesRead);
	} finally {
		await file.close();
	}
}
