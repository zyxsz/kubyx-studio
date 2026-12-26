import {
	hoverTooltips,
	jumpToDefinition,
	jumpToDefinitionKeymap,
	LSPClient,
	LSPPlugin,
	renameKeymap,
	serverCompletion,
	serverDiagnostics,
	signatureHelp,
	Workspace,
	type WorkspaceFile,
} from "@codemirror/lsp-client";
import type { Extension, Text } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import type { EditorTool } from "@kubyx-studio/api/editor";
import { ENV } from "../env";
import { codeIn, luauSupport } from "./languages";

// Language servers are heavy, so one only runs while it's needed: from the moment a file of its language is in front of
// the user until they stop, switch to something else, or close the editor. Then it ends, and the next key wakes it.

export type ServerState = "asleep" | "starting" | "ready" | "missing";

/** Switching to another file and back shouldn't start it again. */
const LINGER = 45_000;
const LOOK = 10_000;

/** "file:///c%3A/a" and "file:///C:/a" are the same file. */
const plain = (uri: string) => {
	const text = decodeURIComponent(uri);
	return text.replace(
		/^file:\/\/\/([a-z]):/i,
		(_, drive: string) => `file:///${drive.toUpperCase()}:`,
	);
};
export const toUri = (full: string) =>
	`file:///${full
		.replaceAll("\\", "/")
		.split("/")
		.map(encodeURIComponent)
		.join("/")
		.replace(/^([A-Za-z])%3A/, "$1:")}`;
export const fromUri = (uri: string) => plain(uri).replace(/^file:\/\/\//, "");

type Found = {
	range: {
		start: { line: number; character: number };
		end: { line: number; character: number };
	};
	severity?: number;
	message: string;
	code?: string | number;
	source?: string;
};
export type ServerProblem = {
	from: number;
	to: number;
	severity: "error" | "warning" | "info";
	message: string;
	code?: string;
	source: string;
};

class OpenFile implements WorkspaceFile {
	constructor(
		readonly uri: string,
		readonly languageId: string,
		public version: number,
		public doc: Text,
		readonly view: EditorView,
	) {}
	getView() {
		return this.view;
	}
}

/** The one file that's in front, and the way to others. */
class ProjectWorkspace extends Workspace {
	files: OpenFile[] = [];
	#versions = new Map<string, number>();

	constructor(
		client: LSPClient,
		private readonly show: (full: string) => Promise<EditorView | null>,
	) {
		super(client);
	}

	#next(uri: string) {
		const version = (this.#versions.get(uri) ?? -1) + 1;
		this.#versions.set(uri, version);
		return version;
	}

	getFile(uri: string) {
		const wanted = plain(uri);
		return this.files.find((file) => plain(file.uri) === wanted) ?? null;
	}

	syncFiles() {
		return this.files.flatMap((file) => {
			const plugin = LSPPlugin.get(file.view);
			if (!plugin || plugin.unsyncedChanges.empty) return [];
			const changes = plugin.unsyncedChanges;
			const prevDoc = file.doc;
			file.doc = file.view.state.doc;
			file.version = this.#next(file.uri);
			plugin.clear();
			return [{ file, prevDoc, changes }];
		});
	}

	openFile(uri: string, languageId: string, view: EditorView) {
		const file = new OpenFile(
			uri,
			languageId,
			this.#next(uri),
			view.state.doc,
			view,
		);
		this.files = [...this.files.filter((one) => one.uri !== uri), file];
		this.client.didOpen(file);
	}

	closeFile(uri: string) {
		if (!this.files.some((file) => file.uri === uri)) return;
		this.files = this.files.filter((file) => file.uri !== uri);
		this.client.didClose(uri);
	}

	displayFile(uri: string) {
		return this.show(fromUri(uri));
	}
}

type Link = {
	tool: EditorTool;
	client: LSPClient;
	socket: WebSocket | null;
	state: ServerState;
	usedAt: number;
};

type Host = {
	projectId: string;
	/** Puts another file in front, such as where something is defined. */
	show: (full: string) => Promise<EditorView | null>;
	/** What it found in the file that's in front. */
	onProblems: (full: string, problems: ServerProblem[]) => void;
	/** It woke up or fell asleep, so the editor has to be set up again. */
	onChange: () => void;
	sleepAfter: () => number;
};

const severities = ["error", "error", "warning", "info", "info"] as const;

export class LanguageServers {
	readonly #links = new Map<EditorTool, Link>();
	#wanted: EditorTool | null = null;
	#timer: ReturnType<typeof setInterval> | undefined;

	constructor(private readonly host: Host) {}

	state(tool: EditorTool | undefined): ServerState {
		return (tool && this.#links.get(tool)?.state) ?? "asleep";
	}

	/** The language of the file in front, or null when nobody looks at one. */
	want(tool: EditorTool | null) {
		this.#wanted = tool;
		if (tool) this.touch();
	}

	/** Somebody types, or moves in the file. */
	touch() {
		const tool = this.#wanted;
		if (!tool) return;
		const link = this.#links.get(tool) ?? this.#make(tool);
		link.usedAt = Date.now();
		if (link.state === "asleep") this.#wake(link);
	}

	/** Only while it's awake. */
	extensionFor(tool: EditorTool, full: string, language: string): Extension {
		const link = this.#links.get(tool);
		if (!link || (link.state !== "ready" && link.state !== "starting")) {
			return [];
		}
		return link.client.plugin(toUri(full), language);
	}

	#make(tool: EditorTool): Link {
		const client: LSPClient = new LSPClient({
			// The first answer comes once it knows all of Roblox's types.
			timeout: 20_000,
			workspace: (own) => new ProjectWorkspace(own, this.host.show),
			highlightLanguage: (name) =>
				/^luau?$/i.test(name)
					? (luauSupport()?.language ?? null)
					: (codeIn(name)?.support?.language ?? null),
			sanitizeHTML: (html) => {
				const page = new DOMParser().parseFromString(html, "text/html");
				for (const bad of page.querySelectorAll(
					"script, style, iframe, object, embed, link, img, form",
				)) {
					bad.remove();
				}
				for (const element of page.querySelectorAll("*")) {
					for (const { name, value } of [...element.attributes]) {
						if (/^on/i.test(name) || /^\s*javascript:/i.test(value)) {
							element.removeAttribute(name);
						}
					}
				}
				return page.body.innerHTML;
			},
			notificationHandlers: {
				// Other checks look at the same file, so all problems are put together in one place.
				"textDocument/publishDiagnostics": (own, params) => {
					const { uri, diagnostics } = params as {
						uri: string;
						diagnostics: Found[];
					};
					const file = own.workspace.getFile(uri);
					const view = file?.getView();
					const plugin = view && LSPPlugin.get(view);
					if (!plugin) return true;
					const at = (place: Found["range"]["start"]) =>
						plugin.unsyncedChanges.mapPos(
							plugin.fromPosition(place, plugin.syncedDoc),
						);
					this.host.onProblems(
						fromUri(uri),
						diagnostics.map(
							({ range, severity = 1, message, code, source }) => ({
								from: at(range.start),
								to: at(range.end),
								severity: severities[severity] ?? "info",
								message,
								...(code !== undefined && { code: String(code) }),
								source: source ?? "",
							}),
						),
					);
					return true;
				},
				// It says a lot about itself.
				"window/logMessage": () => true,
				"window/showMessage": () => true,
			},
			extensions: [
				serverCompletion(),
				hoverTooltips({ hoverTime: 350 }),
				signatureHelp(),
				serverDiagnostics(),
				keymap.of([...jumpToDefinitionKeymap, ...renameKeymap]),
				EditorView.domEventHandlers({
					mousedown: (event, view) => {
						if (!event.ctrlKey || event.button !== 0) return false;
						const pos = view.posAtCoords({
							x: event.clientX,
							y: event.clientY,
						});
						if (pos === null) return false;
						event.preventDefault();
						view.dispatch({ selection: { anchor: pos } });
						return jumpToDefinition(view);
					},
				}),
			],
		});
		const link: Link = {
			tool,
			client,
			socket: null,
			state: "asleep",
			usedAt: 0,
		};
		this.#links.set(tool, link);
		return link;
	}

	#wake(link: Link) {
		link.state = "starting";
		const address = ENV.VITE_SERVER_URL.replace(/\/$/, "").replace(
			/^http/,
			"ws",
		);
		const socket = new WebSocket(
			`${address}/language/${this.host.projectId}/${link.tool}`,
		);
		link.socket = socket;
		const handlers = new Set<(message: string) => void>();
		socket.addEventListener("message", ({ data }) => {
			for (const handler of handlers) handler(String(data));
		});
		socket.addEventListener("open", () => {
			if (link.socket !== socket) return;
			link.client.connect({
				send: (message) => {
					if (socket.readyState === WebSocket.OPEN) socket.send(message);
				},
				subscribe: (handler) => handlers.add(handler),
				unsubscribe: (handler) => handlers.delete(handler),
			});
			this.host.onChange();
			link.client.initializing.then(
				() => {
					if (link.socket !== socket) return;
					link.state = "ready";
					this.host.onChange();
				},
				() => {},
			);
		});
		socket.addEventListener("close", ({ code }) => {
			if (link.socket !== socket) return;
			this.#rest(link);
			// It isn't installed, or it can't run. Trying again with each key wouldn't help.
			if (code >= 4000) link.state = "missing";
			this.host.onChange();
		});
		this.#timer ??= setInterval(() => this.#look(), LOOK);
		this.host.onChange();
	}

	#rest(link: Link) {
		const { socket } = link;
		link.socket = null;
		link.state = "asleep";
		// Before the client lets go, no editor may still use it.
		this.host.onChange();
		if (link.client.connected) link.client.disconnect();
		socket?.close();
	}

	#look() {
		const now = Date.now();
		let isAny = false;
		for (const link of this.#links.values()) {
			if (!link.socket) continue;
			const idle = now - link.usedAt;
			const most =
				link.tool === this.#wanted ? this.host.sleepAfter() * 60_000 : LINGER;
			if (idle > most) this.#rest(link);
			else isAny = true;
		}
		if (isAny) return;
		clearInterval(this.#timer);
		this.#timer = undefined;
	}

	/** After something was installed or switched on. */
	retry() {
		for (const link of this.#links.values()) {
			if (link.state === "missing") link.state = "asleep";
		}
		this.touch();
	}

	/** The editor closes, or one of them is switched off. */
	stop(only?: EditorTool) {
		if (!only) this.#wanted = null;
		for (const link of this.#links.values()) {
			if (link.socket && (!only || link.tool === only)) this.#rest(link);
		}
	}
}
