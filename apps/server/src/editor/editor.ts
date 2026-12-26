import { join } from "node:path";
import type { Provider } from "@kubyx-studio/api/contract";
import type {
	AgentEdit,
	Editor,
	EditorSettings,
	EditorTool,
	HistoryInput,
	SearchInput,
	StudioOutput,
} from "@kubyx-studio/api/editor";
import { defaultEditorSettings, editorTools } from "@kubyx-studio/api/editor";
import type { ServerWebSocket } from "bun";
import type { Channel } from "../channel";
import type { Store } from "../store";
import { formatText, lintText } from "./checks";
import {
	createFor,
	listFiles,
	listFolder,
	moveFor,
	originalOf,
	readFileFor,
	removeFor,
	searchFiles,
	watchFiles,
	writeFileFor,
} from "./files";
import { fromVsCode, GameMap } from "./game-map";
import { pathsIn, readOutput, sourceIn } from "./game-paths";
import { LanguageServer } from "./language-server";
import { commitsOf, threadsOf } from "./line-history";
import { abouts, EditorTools, robloxTypes } from "./tools";

/** What a connection to a language server is about. */
export type LanguageLink = {
	projectId: string;
	tool: EditorTool;
	server?: LanguageServer;
	/** What the editor said before the program ran. */
	early: string[];
	isClosed?: boolean;
	/** It no longer has to hear about the map of the game. */
	stop?: () => void;
};

/** What the editor needs from the rest of the app. */
export type EditorHost = {
	/** Throws when there's no such Project. */
	folderOf: (projectId: string) => string;
	edits: Channel<AgentEdit>;
	threadNamed: (
		id: string,
	) => { title: string; provider: Provider } | undefined;
	studioOutput: (
		projectId: string,
	) => Promise<{ name: string; isPlaying: boolean; text: string } | null>;
	openScript: (projectId: string, path: string, line: number) => Promise<void>;
};

const LOOK = 1500;
/** Older maps of the game are made again before something is looked up in them. */
const FRESH = 60_000;

/** The code editor's server side. */
export class CodeEditor implements Editor {
	readonly #tools: EditorTools;
	readonly #types: string;
	readonly #maps: string;
	#settings: EditorSettings | undefined;
	readonly #games = new Map<
		string,
		Promise<{ map: GameMap; listeners: Set<() => void>; madeAt: number }>
	>();

	constructor(
		private readonly store: Store,
		dataFolder: string,
		private readonly host: EditorHost,
	) {
		this.#tools = new EditorTools(join(dataFolder, "editor-tools"));
		this.#types = join(dataFolder, "editor-tools", "roblox-types");
		this.#maps = join(dataFolder, "editor-tools", "maps");
	}

	folderOf(id: string) {
		return this.host.folderOf(id);
	}

	/** Where the scripts of a Project sit in the game. Everything that needs it shares one. */
	#game(id: string) {
		const known = this.#games.get(id);
		if (known) return known;
		const next = (async () => {
			const folder = this.folderOf(id);
			const { sourcemap } = (await fromVsCode(folder, "luau-lsp")) as {
				sourcemap?: { rojoProjectFile?: unknown };
			};
			const game = {
				listeners: new Set<() => void>(),
				madeAt: 0,
				map: new GameMap(
					folder,
					this.#maps,
					id,
					sourcemap?.rojoProjectFile,
					() => {
						game.madeAt = Date.now();
						for (const listener of game.listeners) listener();
					},
				),
			};
			await game.map.start();
			return game;
		})();
		this.#games.set(id, next);
		// Another try may work.
		next.catch(() => this.#games.delete(id));
		return next;
	}

	async #paths(id: string, isExact = false) {
		const { map, madeAt } = await this.#game(id);
		if (isExact && Date.now() - madeAt > FRESH) await map.make();
		return await pathsIn(map.file, this.folderOf(id));
	}

	async history({ id, path, text, from, to }: HistoryInput) {
		const lines = text.split("\n").slice(from - 1, to);
		const [commits, steps] = await Promise.all([
			commitsOf(this.folderOf(id), path, text, from, Math.max(from, to)),
			this.store.edits(id, path.split("/").at(-1) ?? path),
		]);
		const threads = threadsOf(steps, path, lines).flatMap(
			({ threadId, at }) => {
				const thread = this.host.threadNamed(threadId);
				return thread
					? [{ kind: "thread" as const, threadId, at, ...thread }]
					: [];
			},
		);
		return [...threads, ...commits].sort((a, b) => b.at - a.at);
	}

	async *edits(id: string, signal: AbortSignal) {
		for await (const edit of this.host.edits.listen(signal)) {
			if (edit.projectId === id) yield edit;
		}
	}

	async *output(id: string, signal: AbortSignal): AsyncGenerator<StudioOutput> {
		let before: string | undefined;
		while (!signal.aborted) {
			const found = await this.host.studioOutput(id).catch(() => null);
			const now = JSON.stringify(found);
			if (now !== before) {
				before = now;
				yield {
					studio: found && { name: found.name, isPlaying: found.isPlaying },
					lines: found ? readOutput(found.text, await this.#paths(id)) : [],
				};
			}
			await new Promise((resolve) => setTimeout(resolve, LOOK));
		}
	}

	async openInStudio(id: string, path: string, line: number) {
		const { places } = await this.#paths(id, true);
		const place = places.get(path.toLowerCase());
		if (!place) {
			throw new Error(
				"This file isn’t a script that Rojo brings into the game.",
			);
		}
		await this.host.openScript(id, place, line);
	}

	async sourceOf(id: string, text: string) {
		return sourceIn(text, await this.#paths(id, true)) ?? null;
	}

	files(id: string) {
		return listFiles(this.folderOf(id));
	}

	folder(id: string, path: string) {
		return listFolder(this.folderOf(id), path);
	}

	read(id: string, path: string) {
		return readFileFor(this.folderOf(id), path);
	}

	original(id: string, path: string) {
		return originalOf(this.folderOf(id), path);
	}

	write(id: string, path: string, text: string, version?: string) {
		return writeFileFor(this.folderOf(id), path, text, version);
	}

	create(id: string, path: string) {
		return createFor(this.folderOf(id), path);
	}

	move(id: string, from: string, to: string) {
		return moveFor(this.folderOf(id), from, to);
	}

	remove(id: string, path: string) {
		return removeFor(this.folderOf(id), path);
	}

	async search({ id, ...input }: SearchInput) {
		const { hidden } = await this.settings();
		return await searchFiles(this.folderOf(id), input, hidden);
	}

	async format(id: string, path: string, text: string) {
		const settings = await this.settings();
		return await formatText(
			this.#tools,
			settings,
			this.folderOf(id),
			path,
			text,
		);
	}

	async lint(id: string, path: string, text: string) {
		const settings = await this.settings();
		return await lintText(this.#tools, settings, this.folderOf(id), path, text);
	}

	async tools(id: string) {
		return await this.#tools.states(this.folderOf(id), await this.settings());
	}

	async install(_id: string, tool: EditorTool) {
		await this.#tools.install(tool);
		const { tools } = await this.settings();
		await this.change({ tools: { ...tools, [tool]: true } });
	}

	async settings() {
		this.#settings ??= {
			...defaultEditorSettings,
			...(await this.store.value<EditorSettings>("editor")),
		};
		return this.#settings;
	}

	async change(settings: Partial<EditorSettings>) {
		const next = { ...(await this.settings()), ...settings };
		this.#settings = next;
		await this.store.saveValue("editor", next);
		return next;
	}

	watch(id: string, signal: AbortSignal) {
		return watchFiles(this.folderOf(id), signal);
	}

	/** `/language/<project>/<tool>`, or nothing when it isn't one. */
	linkOf(path: string): LanguageLink | null {
		const [, projectId = "", tool = ""] =
			path.match(/^\/language\/([\w-]+)\/([\w-]+)$/) ?? [];
		if (!editorTools.includes(tool as EditorTool)) return null;
		try {
			this.folderOf(projectId);
		} catch {
			return null;
		}
		return { projectId, tool: tool as EditorTool, early: [] };
	}

	async connect(socket: ServerWebSocket<LanguageLink>) {
		const link = socket.data;
		const folder = this.folderOf(link.projectId);
		const found = await this.#tools.use(
			link.tool,
			folder,
			await this.settings(),
		);
		if (!found || abouts[link.tool].kind !== "server") {
			socket.close(4000, "It isn’t there");
			return;
		}
		const isLuau = link.tool === "luau-lsp";
		const [args, settings] = await Promise.all([
			this.#argsOf(link.tool),
			isLuau ? fromVsCode(folder, "luau-lsp") : {},
		]);
		const game = isLuau ? await this.#game(link.projectId) : undefined;
		if (game && Date.now() - game.madeAt > FRESH) void game.map.make();
		// It may be gone again by now.
		if (link.isClosed) return;
		link.server = new LanguageServer(
			link.tool,
			found,
			args,
			folder,
			(message) => socket.send(message),
			() => socket.close(4001, "It ended"),
			{ settings, map: game?.map },
		);
		if (game) {
			const { server } = link;
			const refresh = () => server.refresh();
			game.listeners.add(refresh);
			link.stop = () => game.listeners.delete(refresh);
		}
		for (const message of link.early.splice(0)) link.server.forward(message);
	}

	async #argsOf(tool: EditorTool) {
		if (tool === "typescript") return ["--lsp", "--stdio"];
		if (tool !== "luau-lsp") return ["--stdio"];
		const { types, docs } = await robloxTypes(this.#types);
		return [
			"lsp",
			...(types ? ["--definitions", `@roblox=${types}`] : []),
			...(docs ? ["--docs", docs] : []),
		];
	}

	readonly socket = {
		// Types of a whole game are long.
		maxPayloadLength: 64 * 1024 * 1024,
		idleTimeout: 0,
		open: (socket: ServerWebSocket<LanguageLink>) => {
			void this.connect(socket).catch(() => socket.close(4000));
		},
		message: (
			{ data }: ServerWebSocket<LanguageLink>,
			message: string | Buffer,
		) => {
			const text = String(message);
			if (data.server) data.server.forward(text);
			else data.early.push(text);
		},
		close: ({ data }: ServerWebSocket<LanguageLink>) => {
			data.isClosed = true;
			data.stop?.();
			data.server?.end();
		},
	};
}
