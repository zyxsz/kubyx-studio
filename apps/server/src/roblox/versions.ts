import { execFile, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Version } from "@kubyx-studio/api/contract";
import { read } from "./places";
import { findStudio } from "./studio-mcp";
import { fileVersion } from "./windows";

const HOUR = 60 * 60_000;
const UPDATING = 10 * 60_000;
const ENVIRONMENTS = "HKCU\\Software\\ROBLOX Corporation\\Environments";

/** Whether `latest` came out after `installed`. Roblox sometimes takes a version back, and that's no update. */
export function isNewer(latest: string | null, installed: string | null) {
	if (!latest || !installed) return false;
	const parts = (version: string) => version.split(/[.-]/).map(Number);
	const [a, b] = [parts(latest), parts(installed)];
	for (let index = 0; index < 4; index++) {
		const difference = (a[index] || 0) - (b[index] || 0);
		if (difference !== 0) return difference > 0;
	}
	return false;
}

export const toVersion = (
	installed: string | null,
	latest: string | null,
): Version => ({ installed, latest, isOutdated: isNewer(latest, installed) });

/** Asks at most once an hour. An answer that didn't come is asked for again the next time. */
export function hourly(ask: () => Promise<string | null>) {
	let last: { at: number; answer: Promise<string | null> } | undefined;
	return () => {
		if (!last || Date.now() - last.at > HOUR) {
			const next = { at: Date.now(), answer: ask().catch(() => null) };
			last = next;
			void next.answer.then((answer) => {
				// Not at every look, or GitHub stops answering.
				if (answer === null) next.at -= HOUR - 5 * 60_000;
			});
		}
		return last.answer;
	};
}

const registry = (key: string, name: string) =>
	new Promise<string | null>((resolve) => {
		execFile(
			"reg",
			["query", `${ENVIRONMENTS}\\${key}`, "/v", name],
			{ windowsHide: true },
			(_, out) => resolve(out?.match(/REG_SZ\s+(\S+)/)?.[1] ?? null),
		);
	});

export const latestRojo = hourly(async () => {
	const release = await read<{ tag_name?: string }>(
		"https://api.github.com/repos/rojo-rbx/rojo/releases/latest",
	);
	return release?.tag_name?.replace(/^v/, "") ?? null;
});

/** Roblox gives some computers a version of their own, named by a channel. */
export const latestStudio = hourly(async () => {
	const channel = await registry("RobloxStudio\\Channel", "www.roblox.com");
	const url =
		"https://clientsettingscdn.roblox.com/v2/client-version/WindowsStudio64";
	const ask = (address: string) => read<{ version?: string }>(address);
	const own = channel
		? await ask(`${url}/channel/${encodeURIComponent(channel)}`)
		: undefined;
	return (own ?? (await ask(url)))?.version ?? null;
});

export function installedStudio(): string | null {
	const path = findStudio();
	return path ? fileVersion(path) : null;
}

const plugins = () => join(process.env.LOCALAPPDATA ?? "", "Roblox", "Plugins");

/** The version is written as it is in the plugin's file, right before the part that begins with "PRNT". */
export const versionInPlugin = (file: string) =>
	file.match(/(\d+\.\d+\.\d+(?:-[\w.]+?)?)PRNT/)?.[1] ?? null;

let plugin = { path: "", at: 0, version: null as string | null };

/** The Rojo plugin that Rojo itself put into Studio. */
export function installedRojoPlugin(): string | null {
	try {
		const name = readdirSync(plugins()).find((file) =>
			/^rojo.*\.rbxmx?$/i.test(file),
		);
		if (!name) return null;
		const path = join(plugins(), name);
		const at = statSync(path).mtimeMs;
		if (plugin.path !== path || plugin.at !== at) {
			const version = versionInPlugin(readFileSync(path, "latin1"));
			plugin = { path, at, version };
		}
		return plugin.version;
	} catch {
		return null;
	}
}

/** Runs Roblox's own installer, and waits until it put a newer Studio in place. */
export async function updateStudio() {
	const before = findStudio();
	if (!before) throw new Error("Roblox Studio isn’t installed.");
	const installer = [dirname(before), dirname(dirname(before))]
		.map((folder) => join(folder, "RobloxStudioInstaller.exe"))
		.find((path) => existsSync(path));
	if (!installer) {
		throw new Error(
			"Roblox’s installer isn’t on this PC. Open Roblox Studio yourself, and it updates.",
		);
	}
	const child = spawn(installer, [], { detached: true, stdio: "ignore" });
	const failed = new Promise<never>((_, reject) => {
		child.on("error", () =>
			reject(new Error("Roblox’s installer didn’t start.")),
		);
	});
	failed.catch(() => {});
	child.unref();
	const giveUp = Date.now() + UPDATING;
	while (Date.now() < giveUp) {
		await Promise.race([
			failed,
			new Promise((resolve) => setTimeout(resolve, 2000)),
		]);
		const now = findStudio();
		if (!now || now === before) continue;
		// The installer names the new version when all its files are there.
		const done = await registry("roblox-studio", "version");
		if (done === basename(dirname(now))) return;
	}
	throw new Error(
		"Studio didn’t update within ten minutes. Look at Roblox’s installer, or open Roblox Studio yourself.",
	);
}
