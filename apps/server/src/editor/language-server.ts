import { type FSWatcher, watch } from "node:fs";
import { pathToFileURL } from "node:url";
import type { EditorTool } from "@kubyx-studio/api/editor";
import { type GameMap, merge } from "./game-map";
import type { FoundTool } from "./tools";

// One language server, for as long as the editor's connection lasts. It's a program of its own that can take a lot of
// memory, so nothing keeps it alive: when the editor lets go, it ends.

type Message = {
	id?: number | string | null;
	method?: string;
	params?: unknown;
};

/** What each one is told about the Project, when it asks. */
const configurations: Partial<Record<EditorTool, Record<string, unknown>>> = {
	"luau-lsp": {
		"luau-lsp": {
			platform: { type: "roblox" },
			// Only files that are open. The whole Project would keep the processor busy for a long time.
			diagnostics: { workspace: false, includeDependents: false },
			completion: {
				enabled: true,
				autocompleteEnd: true,
				addParentheses: true,
				addTabstopAfterParentheses: true,
				fillCallArguments: false,
				imports: {
					enabled: true,
					suggestServices: true,
					suggestRequires: true,
				},
			},
			hover: {
				enabled: true,
				showTableKinds: true,
				multilineFunctionDefinitions: true,
			},
			signatureHelp: { enabled: true },
			inlayHints: {
				variableTypes: true,
				parameterTypes: true,
				functionReturnTypes: true,
				parameterNames: "none",
				hideHintsForErrorTypes: true,
				hideHintsForMatchingParameterNames: true,
				typeHintMaxLength: 40,
				makeInsertable: false,
			},
			ignoreGlobs: ["**/_Index/**", "**/node_modules/**"],
			index: { enabled: false },
		},
	},
	json: { json: { validate: { enable: true }, format: { enable: true } } },
	python: {
		python: { analysis: { diagnosticMode: "openFilesOnly" } },
	},
};

/** Kept as it is, whatever the Project says: each of these would keep the processor busy. */
const fixed = {
	diagnostics: { workspace: false, includeDependents: false },
	index: { enabled: false },
};

const frame = (message: unknown) => {
	const body = Buffer.from(
		typeof message === "string" ? message : JSON.stringify(message),
	);
	return Buffer.concat([
		Buffer.from(`Content-Length: ${body.length}\r\n\r\n`),
		body,
	]);
};

/** Takes a stream of messages apart. They come in pieces of any size. */
export function reader(onMessage: (body: string) => void) {
	let chunks: Buffer[] = [];
	let size = 0;
	let wanted = -1;
	return (chunk: Uint8Array) => {
		chunks.push(Buffer.from(chunk));
		size += chunk.length;
		while (true) {
			// Joining on every piece of a large answer would take forever.
			if (wanted >= 0 && size < wanted) return;
			const data =
				chunks.length === 1 ? (chunks[0] as Buffer) : Buffer.concat(chunks);
			chunks = [data];
			if (wanted < 0) {
				const end = data.indexOf("\r\n\r\n");
				if (end < 0) return;
				const head = data.subarray(0, end).toString("latin1");
				wanted = Number(head.match(/Content-Length: *(\d+)/i)?.[1] ?? 0);
				chunks = [data.subarray(end + 4)];
				size = data.length - end - 4;
				continue;
			}
			onMessage(data.subarray(0, wanted).toString("utf8"));
			chunks = [data.subarray(wanted)];
			size = data.length - wanted;
			wanted = -1;
			if (size === 0) return;
		}
	};
}

/** Questions the app asks itself. The editor doesn't know about them. */
const OWN = "own";
const QUIET = 600;
/** An agent that writes one file after the other shouldn't keep it busy. */
const BETWEEN = 6000;

export class LanguageServer {
	readonly #process: Bun.Subprocess<"pipe", "pipe", "ignore">;
	readonly #folder: string;
	readonly #settings: Record<string, unknown>;
	#watcher: FSWatcher | undefined;
	#isOver = false;
	/** The file the editor shows. */
	#open = "";
	/** The open file was saved, and the others don't know yet. */
	#isOld = false;
	#refreshing: ReturnType<typeof setTimeout> | undefined;
	#refreshedAt = 0;
	readonly #isLuau: boolean;
	#version = 0;
	#hasForgotten = false;
	/** Nothing was written since it last looked at the file. */
	#isChecked = false;

	constructor(
		id: EditorTool,
		tool: FoundTool,
		args: string[],
		folder: string,
		private readonly tell: (message: string) => void,
		onEnd: () => void,
		/** What the Project wants, and where its scripts sit in the game. */
		{ settings = {}, map }: { settings?: object; map?: GameMap } = {},
	) {
		this.#isLuau = id === "luau-lsp";
		const own = configurations[id] ?? {};
		this.#settings =
			id === "luau-lsp"
				? {
						"luau-lsp": merge(
							merge(own["luau-lsp"] as Record<string, unknown>, {
								...settings,
							}),
							{
								...fixed,
								sourcemap: {
									enabled: true,
									autogenerate: false,
									...(map && { sourcemapFile: map.file }),
								},
							},
						),
					}
				: own;
		this.#folder = folder;
		this.#process = Bun.spawn([...tool.command, ...args], {
			cwd: folder,
			env: { ...process.env, ...tool.env },
			stdin: "pipe",
			stdout: "pipe",
			stderr: "ignore",
			windowsHide: true,
		});
		void this.#read();
		void this.#process.exited.then(() => {
			if (!this.#isOver) onEnd();
			this.#watcher?.close();
		});
		if (id === "luau-lsp") this.#watchScripts(map);
	}

	get pid() {
		return this.#process.pid;
	}

	async #read() {
		const take = reader((body) => this.#receive(body));
		for await (const chunk of this.#process.stdout) take(chunk);
	}

	#send(message: unknown) {
		if (this.#isOver) return;
		this.#process.stdin.write(frame(message));
		this.#process.stdin.flush();
	}

	/** From the editor. */
	forward(message: string) {
		if (message.includes('"textDocument/didOpen"')) {
			const [, uri = ""] = message.match(/"uri"\s*:\s*"([^"]+)"/) ?? [];
			this.#open = decodeURIComponent(uri).toLowerCase();
			if (this.#isOld) this.refresh();
		}
		if (this.#isLuau) this.#keepSuggesting(message);
		if (!message.includes('"initialize"')) {
			this.#send(message);
			return;
		}
		const parsed = JSON.parse(message) as Message & {
			params: Record<string, unknown> & {
				capabilities?: { workspace?: object };
			};
		};
		if (parsed.method !== "initialize") {
			this.#send(message);
			return;
		}
		const uri = pathToFileURL(this.#folder).href;
		// The editor only talks about its files. The rest is said here.
		this.#send({
			...parsed,
			params: {
				...parsed.params,
				processId: process.pid,
				rootUri: uri,
				rootPath: this.#folder,
				workspaceFolders: [{ uri, name: "Project" }],
				capabilities: {
					...parsed.params.capabilities,
					workspace: {
						...parsed.params.capabilities?.workspace,
						configuration: true,
						workspaceFolders: true,
						didChangeConfiguration: { dynamicRegistration: false },
						didChangeWatchedFiles: { dynamicRegistration: true },
					},
				},
			},
		});
	}

	/**
	 * `luau-lsp` (1.70) forgets what it could suggest once it's asked about anything else, such as what's under the mouse,
	 * and from then on says there's nothing. It comes back when it has to check the file again for another question first.
	 */
	#keepSuggesting(message: string) {
		const [, method = ""] =
			message.slice(0, 300).match(/"method"\s*:\s*"textDocument\/(\w+)"/) ?? [];
		if (method === "didOpen" || method === "didChange") {
			this.#version = Number(message.match(/"version"\s*:\s*(\d+)/)?.[1] ?? 0);
			this.#isChecked = false;
			return;
		}
		if (!method || method === "didClose") return;
		if (method !== "completion") {
			this.#hasForgotten = true;
			this.#isChecked = true;
			return;
		}
		const { params } = JSON.parse(message) as {
			params: { textDocument: { uri: string } };
		};
		const { uri } = params.textDocument;
		const start = { line: 0, character: 0 };
		if (this.#hasForgotten) {
			// A space comes and goes. Unless something was written since, it wouldn't check anything.
			const end = { line: 0, character: 1 };
			const changes = [
				{ range: { start, end: start }, text: " " },
				{ range: { start, end }, text: "" },
			];
			for (const change of this.#isChecked ? changes : []) {
				this.#send({
					jsonrpc: "2.0",
					method: "textDocument/didChange",
					params: {
						textDocument: { uri, version: this.#version },
						contentChanges: [change],
					},
				});
			}
			this.#send({
				jsonrpc: "2.0",
				id: OWN,
				method: "textDocument/inlayHint",
				params: { textDocument: { uri }, range: { start, end: start } },
			});
			this.#hasForgotten = false;
		}
		this.#isChecked = true;
	}

	/** From the program. What it asks is answered here, and everything else goes to the editor. */
	#receive(body: string) {
		// Large answers aren't taken apart: only a question has both.
		const start = body.slice(0, 400);
		if (/"id"\s*:\s*"own"/.test(start)) return;
		if (!(start.includes('"method"') && /"id"\s*:/.test(body))) {
			this.tell(body);
			return;
		}
		const { id, method, params } = JSON.parse(body) as Message;
		if (id === undefined || id === null || !method) {
			this.tell(body);
			return;
		}
		this.#send({ jsonrpc: "2.0", id, result: this.#answer(method, params) });
	}

	#answer(method: string, params: unknown) {
		if (method === "workspace/configuration") {
			const { items = [] } = params as { items?: { section?: string }[] };
			const all = this.#settings;
			return items.map(({ section }) =>
				section
					? (section
							.split(".")
							.reduce<unknown>(
								(value, key) =>
									(value as Record<string, unknown> | undefined)?.[key],
								all,
							) ?? null)
					: all,
			);
		}
		if (method === "workspace/workspaceFolders") {
			return [{ uri: pathToFileURL(this.#folder).href, name: "Project" }];
		}
		if (method === "workspace/applyEdit") return { applied: false };
		return null;
	}

	/**
	 * Something isn't the way it was, so it has to be read again. That takes the processor a moment, so what changes right
	 * after waits for the next time. `luau-lsp` doesn't react to single files, only to this.
	 */
	refresh() {
		clearTimeout(this.#refreshing);
		const wait = Math.max(QUIET, this.#refreshedAt + BETWEEN - Date.now());
		this.#refreshing = setTimeout(() => {
			this.#refreshedAt = Date.now();
			this.#isOld = false;
			this.#send({
				jsonrpc: "2.0",
				method: "workspace/didChangeConfiguration",
				params: { settings: null },
			});
		}, wait);
	}

	/**
	 * Agents, Git and other editors write scripts too, and the types of one are used by the others. A script that comes or
	 * goes, or a Rojo project that changes, also moves things in the game.
	 */
	#watchScripts(map: GameMap | undefined) {
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			this.#watcher = watch(
				this.#folder,
				{ recursive: true },
				(event, name) => {
					const path = String(name ?? "").replaceAll("\\", "/");
					if (/(^|\/)(node_modules|\.git)(\/|$)/.test(path)) return;
					const isScript = /\.luau?$|(^|\/)\.luaurc$/.test(path);
					const isProject = path.endsWith(".project.json");
					if (!isScript && !isProject) return;
					if (isProject || event === "rename") {
						clearTimeout(timer);
						timer = setTimeout(() => {
							if (!this.#isOver) void map?.make();
						}, QUIET);
					}
					if (!isScript) return;
					// It knows the open one from the editor, and only the others use what's in it.
					if (this.#open.endsWith(`/${path.toLowerCase()}`)) this.#isOld = true;
					else this.refresh();
				},
			);
			this.#watcher.on("error", () => {});
		} catch {
			// Then the types are those from when it started.
		}
	}

	end() {
		if (this.#isOver) return;
		this.#send({ jsonrpc: "2.0", id: "end", method: "shutdown" });
		this.#send({ jsonrpc: "2.0", method: "exit" });
		this.#isOver = true;
		this.#watcher?.close();
		clearTimeout(this.#refreshing);
		const { exited } = this.#process;
		const timer = setTimeout(() => this.#process.kill(), 1500);
		void exited.then(() => clearTimeout(timer));
	}
}
