import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const events = {
	"login [end][success]": true,
	"login [end][failure]": false,
	"show login dialog [start]": false,
} as const;

/** The newest thing a Studio log says about signing in. Its lines start with the time. */
export function lastLogin(log: string): { at: string; isIn: boolean } | null {
	let last: { at: string; isIn: boolean } | null = null;
	for (const line of log.split("\n")) {
		for (const [words, isIn] of Object.entries(events)) {
			if (line.includes(words)) last = { at: line.slice(0, 24), isIn };
		}
	}
	return last;
}

/**
 * Whether Studio lets other programs work with it, or null when nobody chose yet. It's a switch in Studio's Assistant, saved for
 * each Roblox account, and off until the user turns it on.
 */
export function isStudioOpenToPrograms(
	folder = join(process.env.LOCALAPPDATA ?? "", "Roblox", "AssistantSettings"),
): boolean | null {
	try {
		const [newest] = readdirSync(folder)
			.filter((name) => name.endsWith(".json"))
			.map((name) => join(folder, name))
			.map((path) => ({ path, at: statSync(path).mtimeMs }))
			.sort((a, b) => b.at - a.at);
		if (!newest) return null;
		const isOn = JSON.parse(readFileSync(newest.path, "utf8"))?.["mcp-server"]
			?.enabled;
		return typeof isOn === "boolean" ? isOn : null;
	} catch {
		return null;
	}
}

/** Whether Studio is signed in to Roblox, or null when its logs don't say. Studio keeps no other trace of it. */
export function isStudioSignedIn(
	folder = join(process.env.LOCALAPPDATA ?? "", "Roblox", "logs"),
): boolean | null {
	try {
		const found = readdirSync(folder)
			.filter((name) => /_Studio_.*_last\.log$/.test(name))
			.map((name) => join(folder, name))
			.map((path) => ({ path, at: statSync(path).mtimeMs }))
			.sort((a, b) => b.at - a.at)
			.slice(0, 8)
			.flatMap(({ path }) => lastLogin(readFileSync(path, "utf8")) ?? [])
			.sort((a, b) => b.at.localeCompare(a.at));
		return found[0]?.isIn ?? null;
	} catch {
		return null;
	}
}
