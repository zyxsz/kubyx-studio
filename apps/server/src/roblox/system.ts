import { spawn } from "node:child_process";
import {
	closeSync,
	fstatSync,
	mkdirSync,
	openSync,
	readdirSync,
	readSync,
	renameSync,
	statSync,
} from "node:fs";
import { extname, join } from "node:path";
import { isStudioOpenToPrograms, isStudioSignedIn } from "./login";
import { letSound, mute } from "./sound";
import { findStudio } from "./studio-mcp";
import type { StudioSystem } from "./studios";
import {
	hideWindow,
	isAnswering,
	isForeground,
	isTangled,
	memoryLeft,
	pressAlt,
	processesNamed,
	processInfo,
	questionsOf,
	redrawWindow,
	resume,
	showQuestions,
	showWindow,
	suspend,
	untangle,
	windowsOf,
} from "./windows";

/** Studio has more windows with its name, such as the one it starts with. The main one names its place first. */
function mainWindow(pid: number) {
	const windows = windowsOf(pid);
	return (
		windows.find(({ title }) => title.endsWith(" - Roblox Studio")) ??
		windows.find(({ title }) => title === "Roblox Studio")
	);
}

const SIGN_IN_FRESH = 5000;
let signIn = { at: 0, value: null as boolean | null };

/**
 * Studio keeps a recovery copy of every place that wasn't closed the usual way, and asks about it the next time. This puts
 * them where Studio does after "Ignore", so it doesn't ask and nothing is lost.
 */
export function archiveRecovery(
	name: string,
	since: number,
	until = Number.POSITIVE_INFINITY,
	folder = join(
		process.env.LOCALAPPDATA ?? "",
		"Roblox",
		"RobloxStudio",
		"AutoSaves",
	),
): string[] {
	const moved: string[] = [];
	try {
		const archive = join(folder, "Archived");
		const now = new Date().toISOString().replace(/[-:]|\..*$/g, "");
		for (const file of readdirSync(folder)) {
			if (!file.startsWith(`${name}_AutoRecovery_`)) continue;
			const path = join(folder, file);
			const end = extname(file);
			const next = join(
				archive,
				`${file.slice(0, -end.length)}_${now.replace("T", "_")}${end}`,
			);
			try {
				const { mtimeMs } = statSync(path);
				if (mtimeMs < since || mtimeMs >= until) continue;
				mkdirSync(archive, { recursive: true });
				renameSync(path, next);
				moved.push(next);
			} catch {
				// A Studio still has it open. The others can go anyway.
			}
		}
	} catch {
		// Studio never kept any here.
	}
	return moved;
}

const LOGS = join(process.env.LOCALAPPDATA ?? "", "Roblox", "logs");
const LOG_END = 4 * 1024 * 1024;

/** The log of the Studio that started then. Its name has the second in it. */
export function findLog(startedAt: number, folder = LOGS) {
	let best: { path: string; away: number } | undefined;
	for (const file of readdirSync(folder)) {
		const [, y, mo, d, h, mi, s] =
			file.match(/_(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z_Studio_/) ?? [];
		if (!s) continue;
		const at = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
		const away = Math.abs(at - startedAt);
		if (away < 10_000 && (!best || away < best.away)) {
			best = { path: join(folder, file), away };
		}
	}
	return best?.path;
}

/** Whether Play is starting or stopping, by the last thing a log says about it. */
export function isPlayChanging(log: string) {
	const begun = Math.max(
		log.lastIndexOf("PlaceStateTransitionStatus becomes StopPlaySolo"),
		log.lastIndexOf("PlaceStateTransitionStatus becomes StartingPlayTest"),
	);
	return begun > log.lastIndexOf("PlaceStateTransitionStatus reset");
}

/** The end of what the Studio that started then wrote down, or null when there's no log. */
function readLog(startedAt: number, folder = LOGS) {
	const path = findLog(startedAt, folder);
	if (!path) return null;
	const file = openSync(path, "r");
	try {
		const { size } = fstatSync(file);
		const end = Buffer.alloc(Math.min(size, LOG_END));
		readSync(file, end, 0, end.length, size - end.length);
		return end.toString("latin1");
	} finally {
		closeSync(file);
	}
}

export type Upload = "none" | "running" | "done" | "failed";

/** How far Studio is with sending a place to Roblox, by what it wrote down since then. Saving and publishing look the same. */
export function uploadIn(log: string, since: number): Upload {
	let state: Upload = "none";
	for (const [, at = "", step = ""] of log.matchAll(
		/^(\S+Z),[^\n]*\[FLog::PublishSessionStateController\] Go to (\w+)/gm,
	)) {
		if (Date.parse(at) < since) continue;
		state = /success/i.test(step)
			? "done"
			: /fail|error|cancel|abort/i.test(step)
				? "failed"
				: "running";
	}
	return state;
}

/** `null` without a log. */
function uploadOf(startedAt: number, since: number): Upload | null {
	try {
		const log = readLog(startedAt);
		return log === null ? null : uploadIn(log, since);
	} catch {
		return null;
	}
}

/**
 * Studio says it's back in the place a second after Play stops, but the game's server may take another 30 seconds to
 * close. Only its log tells. `null` when there's none.
 */
function isChanging(startedAt: number, folder = LOGS): boolean | null {
	try {
		const log = readLog(startedAt, folder);
		return log === null ? null : isPlayChanging(log);
	} catch {
		return null;
	}
}

const studios = () =>
	processesNamed("RobloxStudioBeta.exe").filter(
		(pid) => processInfo(pid) !== undefined,
	);

/** Other Studios that share the keyboard and the active window with this one. */
function tangledWith(pid: number) {
	const own = mainWindow(pid);
	if (!own) return [];
	return studios().flatMap((other) => {
		const window = other === pid ? undefined : mainWindow(other);
		return window && isTangled(own, window) ? [{ own, window }] : [];
	});
}

/** Whether a Studio that's frozen would hold up something the user does. */
function isInTheWay(pid: number) {
	return isForeground(pid) || tangledWith(pid).length > 0;
}

function letGo(pid: number) {
	for (const { own, window } of tangledWith(pid)) untangle(own, window);
}

export const studioSystem: StudioSystem = {
	isChanging,
	isInTheWay,
	isForeground,
	letGo,
	uploadOf,
	isInstalled: () => findStudio() !== undefined,
	isSignedIn: () => {
		if (Date.now() - signIn.at > SIGN_IN_FRESH) {
			signIn = { at: Date.now(), value: isStudioSignedIn() };
		}
		return signIn.value;
	},
	isOpenToPrograms: () => isStudioOpenToPrograms(),
	start: () => {
		const path = findStudio();
		const child = path
			? spawn(path, [], { detached: true, stdio: "ignore", windowsHide: true })
			: undefined;
		if (!child?.pid) throw new Error("Roblox Studio didn’t start.");
		child.unref();
		return child.pid;
	},
	// One that just ended is still listed for a moment.
	processes: studios,
	info: processInfo,
	title: (pid) => mainWindow(pid)?.title ?? "",
	hide: (pid) => {
		for (const window of windowsOf(pid)) {
			if (window.visible) hideWindow(window);
		}
	},
	show: (pid) => {
		const main = mainWindow(pid);
		if (!main) return;
		showWindow(main);
		showQuestions(main);
	},
	isVisible: (pid) => mainWindow(pid)?.visible ?? false,
	isAsking: (pid) => {
		const main = mainWindow(pid);
		return main !== undefined && questionsOf(main).length > 0;
	},
	questions: (pid) => {
		const main = mainWindow(pid);
		return main ? questionsOf(main).map(({ title }) => title) : [];
	},
	showQuestions: (pid) => {
		const main = mainWindow(pid);
		if (main) showQuestions(main);
	},
	pressPublish: (pid) => {
		const main = mainWindow(pid);
		return main !== undefined && pressAlt(main, "p");
	},
	archiveRecovery,
	suspend,
	resume,
	kill: (pid) => {
		letSound(pid);
		try {
			process.kill(pid);
		} catch {
			// It was gone already.
		}
	},
	mute,
	letSound,
	redraw: (pid) => {
		for (const window of windowsOf(pid)) {
			if (window.visible) redrawWindow(window);
		}
	},
	isAnswering: (pid) => {
		const main = mainWindow(pid);
		return main === undefined || isAnswering(main);
	},
	memoryLeft,
};
