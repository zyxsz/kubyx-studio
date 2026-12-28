import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { RojoServer } from "@kubyx-studio/api/contract";
import { quote } from "./luau";
import type { OpenStudio } from "./studios";

const TOOLS = join(homedir(), ".rokit", "tool-storage", "rojo-rbx", "rojo");

/** The Rojo version a Project asks for, looking upwards from its Rojo project. */
function wantedVersion(folder: string): string | undefined {
	for (let current = folder; ; current = dirname(current)) {
		for (const name of ["rokit.toml", "aftman.toml"]) {
			const path = join(current, name);
			if (!existsSync(path)) continue;
			const version = readFileSync(path, "utf8").match(
				/rojo-rbx\/rojo@([\d.]+[\w.-]*)/i,
			)?.[1];
			if (version) return version;
		}
		if (dirname(current) === current) return undefined;
	}
}

/** Rojo as Rokit installed it: the version the Project asks for, or else the newest. */
export function findRojo(folder: string): string | undefined {
	const at = (version: string) => join(TOOLS, version, "rojo.exe");
	const wanted = wantedVersion(folder);
	if (wanted && existsSync(at(wanted))) return at(wanted);
	try {
		return readdirSync(TOOLS)
			.filter((version) => existsSync(at(version)))
			.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
			.map(at)[0];
	} catch {
		return undefined;
	}
}

/** The version that syncs this folder, or null without Rojo. */
export function rojoVersion(folder: string): string | null {
	const path = findRojo(folder);
	return wantedVersion(folder) ?? (path ? basename(dirname(path)) : null);
}

const isAnswering = (port: number) =>
	new Promise<boolean>((resolve) => {
		const socket = connect({ port, host: "127.0.0.1" });
		const end = (isUp: boolean) => {
			socket.destroy();
			resolve(isUp);
		};
		socket.setTimeout(500, () => end(false));
		socket.on("connect", () => end(true));
		socket.on("error", () => end(false));
	});

const freePort = () =>
	new Promise<number>((resolve, reject) => {
		const server = createServer();
		server.on("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			const port = typeof address === "object" && address ? address.port : 0;
			server.close(() => resolve(port));
		});
	});

/** The name and the port a Rojo project gives itself. */
function readProject(project: string) {
	try {
		const { name, servePort } = JSON.parse(readFileSync(project, "utf8")) as {
			name?: string;
			servePort?: number;
		};
		return { name, port: servePort };
	} catch {
		return {};
	}
}

/** Whether Rojo's answer (in MessagePack) says it serves the project with this name. */
export function servesProject(answer: Uint8Array, name: string) {
	const text = Buffer.from(name);
	const size =
		text.length < 32
			? [0xa0 | text.length]
			: [0xd9, Math.min(255, text.length)];
	return Buffer.from(answer).includes(
		Buffer.concat([Buffer.from("projectName"), Buffer.from(size), text]),
	);
}

/** The port of a Rojo that the user runs for this project, such as in a terminal. */
async function findOwn(project: string): Promise<number | null> {
	const { name, port } = readProject(project);
	if (!name || !port) return null;
	try {
		const answer = await fetch(`http://127.0.0.1:${port}/api/rojo`, {
			signal: AbortSignal.timeout(1000),
		});
		const isIt = servesProject(
			new Uint8Array(await answer.arrayBuffer()),
			name,
		);
		return isIt ? port : null;
	} catch {
		return null;
	}
}

type Server = {
	state: RojoServer["state"];
	port: number | null;
	/** The app started it, and not the user. */
	isOurs: boolean;
	problem: string | null;
	process?: ChildProcess;
	starting?: Promise<number>;
};

const OFF: Server = {
	state: "stopped",
	port: null,
	isOurs: true,
	problem: null,
};

/**
 * One Rojo for each Rojo project, each on its own port. If the user already runs one for a project, that one is used, and
 * the app never stops it.
 */
export class RojoServers {
	readonly #servers = new Map<string, Server>();

	constructor(
		private readonly on: {
			changed?: () => void;
			/** It ran, and then it was gone without anyone asking for it. */
			gone?: (project: string) => void;
		} = {},
	) {}

	about(project: string): Omit<Server, "process" | "starting"> {
		const { state, port, isOurs, problem } = this.#servers.get(project) ?? OFF;
		return { state, port, isOurs, problem };
	}

	/** Notices Rojos that the user started or stopped. */
	async look(projects: string[]) {
		await Promise.all(
			projects.map(async (project) => {
				const known = this.#servers.get(project);
				if (known?.starting || (known?.state === "running" && known.isOurs)) {
					return;
				}
				const port = await findOwn(project);
				// It may have been started while this looked.
				if (this.#servers.get(project) !== known) return;
				if (port !== null && known?.port !== port) {
					this.#set(project, { ...OFF, state: "running", port, isOurs: false });
				} else if (port === null && known?.state === "running") {
					this.#set(project, OFF);
					this.on.gone?.(project);
				}
			}),
		);
	}

	/** Whether one that the user runs is still there. The app's own ones say so themselves when they stop. */
	async check(project: string) {
		const known = this.#servers.get(project);
		if (known?.state === "running" && !known.isOurs) await this.look([project]);
	}

	/** The port where this Rojo project is served. Starts Rojo if nobody did. */
	async serve(project: string): Promise<number> {
		const known = this.#servers.get(project);
		if (known?.starting) return known.starting;
		if (known?.state === "running" && known.port !== null) {
			if (await isAnswering(known.port)) return known.port;
			const now = this.#servers.get(project);
			if (now?.starting) return now.starting;
		}
		const server: Server = { ...OFF, state: "starting" };
		server.starting = this.#start(project, server, known).finally(() => {
			server.starting = undefined;
			this.on.changed?.();
		});
		this.#set(project, server);
		return server.starting;
	}

	async #start(
		project: string,
		server: Server,
		known: Server | undefined,
	): Promise<number> {
		known?.process?.kill();
		const own = await findOwn(project);
		if (this.#servers.get(project) !== server) throw new Error("Stopped.");
		if (own !== null) {
			Object.assign(server, { state: "running", port: own, isOurs: false });
			return own;
		}
		const fail = (problem: string) => {
			Object.assign(server, { state: "failed", port: null, problem });
			return new Error(problem);
		};
		const rojo = findRojo(dirname(project));
		if (!rojo) throw fail("Rojo isn’t installed. Rokit can install it.");
		const port = await freePort();
		const child = spawn(rojo, ["serve", project, "--port", String(port)], {
			cwd: dirname(project),
			windowsHide: true,
			stdio: ["ignore", "ignore", "pipe"],
		});
		server.process = child;
		let said = "";
		let isOver = false;
		child.stderr.on("data", (data) => {
			said = `${said}${data}`.slice(-2000);
		});
		const end = () => {
			isOver = true;
		};
		child.on("error", end);
		child.on("exit", end);
		// A large project takes a while before it's served.
		for (let tries = 0; tries < 240 && !isOver; tries++) {
			if (await isAnswering(port)) {
				Object.assign(server, { state: "running", port });
				this.#watch(project, server, child);
				return port;
			}
			await new Promise((resolve) => setTimeout(resolve, 250));
		}
		child.kill();
		throw fail(`Rojo didn’t start. ${said.trim()}`.trim());
	}

	#watch(project: string, server: Server, child: ChildProcess) {
		child.once("exit", () => {
			// Stopped on purpose, or replaced by another one.
			if (this.#servers.get(project) !== server) return;
			this.#set(project, {
				...OFF,
				state: "failed",
				problem: "Rojo stopped by itself.",
			});
			this.on.gone?.(project);
		});
	}

	#set(project: string, server: Server) {
		this.#servers.set(project, server);
		this.on.changed?.();
	}

	/** Only one that the app started. */
	stop(project: string) {
		const known = this.#servers.get(project);
		if (!known?.isOurs) return;
		this.#set(project, OFF);
		known.process?.kill();
	}

	close() {
		for (const project of [...this.#servers.keys()]) this.stop(project);
	}
}

/** Lua that finds Rojo's window in Studio. It can be used while it's hidden. */
const FIND = `local window
for _, gui in game:GetService("PluginGuiService"):GetChildren() do
	if gui:IsA("DockWidgetPluginGui") and gui.Title:match("^Rojo %d") then window = gui end
end
if not window then return "no plugin" end
local function button(name)
	for _, item in window:GetDescendants() do
		if item:IsA("TextLabel") and item.Text == name then
			local at = item.AbsolutePosition + item.AbsoluteSize / 2
			return math.round(at.X) .. "," .. math.round(at.Y)
		end
	end
end
`;

/** Whether it's connected, without opening its window. */
const check = (port: number) => `${FIND}
return if button("Disconnect") and button("localhost:${port}") then "connected" else "no"`;

/** One step on the way to the page with the Connect button. Its other pages have a button that leads there. */
const prepare = (port: number, isAnew: boolean) => `${FIND}
window.Enabled = true
for _ = 1, 40 do
	if button("Connect") or button("Disconnect") or button("Okay") then break end
	task.wait(0.1)
end
-- Its buttons move to their places after the window appears.
task.wait(0.6)
if button("Disconnect") then
	if ${!isAnew} and button("localhost:${port}") then return "connected" end
	return "press " .. button("Disconnect")
end
-- It lost its connection, and says so until somebody reads it.
if button("Okay") then return "press " .. button("Okay") end
local boxes = {}
for _, item in window:GetDescendants() do
	if item:IsA("TextBox") then table.insert(boxes, item) end
end
table.sort(boxes, function(a, b) return a.AbsolutePosition.X < b.AbsolutePosition.X end)
if #boxes < 2 or not button("Connect") then return "unknown" end
boxes[1].Text = "localhost"
boxes[2].Text = "${port}"
return "connect " .. button("Connect")`;

const LOOK = `${FIND}
local accept = button("Accept")
if accept then return "press " .. accept end
if button("Disconnect") then return "connected" end
local out = {}
for _, item in window:GetDescendants() do
	if (item:IsA("TextLabel") or item:IsA("TextBox")) and #item.Text > 20 then table.insert(out, item.Text) end
end
return (if button("Okay") then "failed " else "waiting ") .. table.concat(out, " ")`;

const HIDE = `${FIND}
window.Enabled = false`;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Presses Connect in Rojo's own window, the way the user would. Returns what went wrong, if anything did. With `isAnew`
 * it also leaves a connection that works, because Rojo only compares everything when it connects.
 */
export async function connectRojo(
	studio: OpenStudio,
	port: number,
	isAnew = false,
): Promise<string | null> {
	const luau = async (code: string) => {
		const { text, failed } = await studio.call("execute_luau", {
			datamodel_type: "Edit",
			code,
		});
		if (failed) throw new Error(`Studio couldn’t look at Rojo. ${text}`);
		return text.trim();
	};
	const press = async (at: string) => {
		const { text } = await studio.call("list_plugin_guis");
		const id = text
			.split("\n")
			.find((line) => /Rojo \d/.test(line))
			?.match(/plugin_gui_id:\s*([^|]+?)\s*(\||$)/)?.[1];
		const [x, y] = at.split(",").map(Number);
		if (!id || !x || !y) return false;
		const { failed } = await studio.call("user_mouse_input", {
			datamodel_type: "Edit",
			plugin_gui_id: id,
			actions: [{ action: "mouseButtonClick", mouse_button: "left", x, y }],
		});
		return !failed;
	};
	let now = await luau(check(port));
	// Studio loads its plugins after the place, so right after it opened, the plugin may only be on its way.
	for (let tries = 0; now === "no plugin" && tries < 20; tries++) {
		await pause(1000);
		now = await luau(check(port));
	}
	if (now === "no plugin") {
		return "The Rojo plugin isn’t installed in Studio, so scripts from the Project’s files don’t come in. “rojo plugin install” installs it, and Studio loads it once the place is opened again.";
	}
	if (now === "connected" && !isAnew) return null;
	try {
		let said = await luau(prepare(port, isAnew));
		for (let steps = 0; steps < 4 && said.startsWith("press "); steps++) {
			await press(said.slice(6));
			await pause(500);
			said = await luau(prepare(port, false));
		}
		// Right after a place opened, its window is still being put together.
		for (let tries = 0; tries < 6 && said === "unknown"; tries++) {
			await pause(1000);
			said = await luau(prepare(port, false));
		}
		if (said === "connected") return null;
		if (!said.startsWith("connect ")) {
			// Whatever its window looks like, it may be connected all the same.
			if ((await luau(check(port))) === "connected") return null;
			return "Rojo’s window in Studio looks different than expected, so it wasn’t connected.";
		}
		// Its text boxes tell the plugin about the port a moment later.
		await pause(300);
		if (!(await press(said.slice(8)))) {
			return "Rojo’s Connect button couldn’t be pressed.";
		}
		for (let tries = 0; tries < 60; tries++) {
			await pause(500);
			said = await luau(LOOK);
			if (said === "connected") return null;
			if (said.startsWith("failed ")) break;
			if (said.startsWith("press ")) await press(said.slice(6));
		}
		return `Rojo didn’t connect. ${said.replace(/^\w+ /, "").slice(0, 300)}`.trim();
	} finally {
		// Left open, it would take the user's key presses.
		await luau(HIDE).catch(() => {});
	}
}

type Mapped = {
	name: string;
	filePaths?: string[];
	children?: Mapped[];
};
/** An instance's name, the start of its script's checksum or "", and its children. */
type Expected = [name: string, sum: string, children: Expected[]];

const sumOf = (text: string) =>
	createHash("md5")
		.update(text.replaceAll("\r\n", "\n"))
		.digest("hex")
		.slice(0, 12);

/** Every script that Rojo makes out of the Project's files, and what's in it. */
export async function expectedScripts(project: string): Promise<Expected[]> {
	const folder = dirname(project);
	const rojo = findRojo(folder);
	if (!rojo) throw new Error("Rojo isn't installed. Rokit can install it.");
	const map = await new Promise<string>((done, reject) => {
		execFile(
			rojo,
			["sourcemap", project],
			{ cwd: folder, windowsHide: true, maxBuffer: 256 * 1024 * 1024 },
			(error, out, problem) =>
				error
					? reject(
							new Error(
								`Rojo couldn’t read the Project. ${problem.trim().slice(0, 300)}`,
							),
						)
					: done(out),
		);
	});
	const read = async (node: Mapped): Promise<Expected> => {
		const file = node.filePaths?.find((path) => /\.luau?$/i.test(path));
		return [
			node.name,
			file ? sumOf(await readFile(resolve(folder, file), "utf8")) : "",
			await Promise.all((node.children ?? []).map(read)),
		];
	};
	return (await read(JSON.parse(map) as Mapped))[2];
}

const compare = (expected: Expected[]) => `
local encoding = game:GetService("EncodingService")
local different = {}
local function sumOf(item)
	local source = string.gsub(item.Source, "\\r\\n", "\\n")
	local sum = encoding:ComputeStringHash(source, Enum.HashAlgorithm.Md5)
	return (string.gsub(string.sub(sum, 1, 6), ".", function(byte)
		return string.format("%02x", string.byte(byte))
	end))
end
local function walk(parent, nodes, path)
	local named = {}
	for _, child in if parent then parent:GetChildren() else {} do
		named[child.Name] = named[child.Name] or {}
		table.insert(named[child.Name], child)
	end
	for _, node in nodes do
		local name, sum, children = node[1], node[2], node[3]
		local found = named[name] and named[name][1]
		if sum ~= "" then
			local same
			for _, item in named[name] or {} do
				if item:IsA("LuaSourceContainer") and sumOf(item) == sum then same = item break end
			end
			if not same then table.insert(different, path .. name) end
			found = same or found
		end
		walk(found, children, path .. name .. ".")
	end
end
walk(game, game:GetService("HttpService"):JSONDecode(${quote(JSON.stringify(expected))}), "")
local count = #different
return game:GetService("HttpService"):JSONEncode({ count = count, names = table.move(different, 1, math.min(count, 20), 1, {}) })`;

/** The scripts in Studio that aren't what the Project's files say. */
export async function differentScripts(
	studio: OpenStudio,
	project: string,
): Promise<{ count: number; names: string[] }> {
	const { text, failed } = await studio.call(
		"execute_luau",
		{
			datamodel_type: "Edit",
			code: compare(await expectedScripts(project)),
		},
		120_000,
	);
	const found = failed ? undefined : text.match(/\{.*\}/s)?.[0];
	if (!found) {
		throw new Error(`The scripts in Studio couldn’t be checked. ${text}`);
	}
	const { count, names } = JSON.parse(found) as {
		count: number;
		// Luau writes an empty list as an empty object or list.
		names: string[] | Record<string, never>;
	};
	return { count, names: Array.isArray(names) ? names : [] };
}
