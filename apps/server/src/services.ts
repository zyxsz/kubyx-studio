import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createDb, prepareDb } from "@kubyx-studio/db";
import { databaseUrl, dataFolder } from "@kubyx-studio/db/folder";
import { installed } from "@kubyx-studio/db/installed";
import { useToolAddress } from "./agents/app-mcp";
import {
	ClaudeSession,
	claudeServers,
	claudeSignIn,
	claudeSkills,
	claudeUsage,
	discoverClaude,
} from "./agents/claude";
import {
	claudeHistory,
	claudeTools,
	forkClaude,
} from "./agents/claude-history";
import { codex } from "./agents/codex";
import { openGemini } from "./agents/gemini";
import { useJobAddress } from "./agents/jobs";
import { Attachments } from "./attachments";
import { DesignRoom } from "./designs/room";
import { CodeEditor } from "./editor/editor";
import "./env.server";
import { Fastsh } from "./fastsh";
import { Antigravity } from "./images/antigravity";
import { AiMemory } from "./memory/engine";
import { Memory } from "./memory/memory";
import { BlenderMcp } from "./models/blender-mcp";
import { ModelRoom } from "./models/room";
import { PageRoom } from "./pages/room";
import { robloxLogs } from "./playtests/log";
import { Roblox } from "./roblox/roblox";
import { studioSystem } from "./roblox/system";
import { keepAwake } from "./roblox/windows";
import { SoundRoom } from "./sounds/room";
import { Store } from "./store";
import { KubyxStudio } from "./studio";

/** Another one lets a second copy run beside the app, for testing. */
export const PORT = installed?.port ?? Number(process.env.KUBYX_PORT ?? 3000);

await mkdir(dataFolder, { recursive: true });
const db = createDb({ DATABASE_URL: databaseUrl() });
await prepareDb(db);

export const attachments = new Attachments(join(dataFolder, "attachments"));

/** Its files are also offered to the app's window, in `index.ts`. */
export let designs: DesignRoom | undefined;
export let models: ModelRoom | undefined;
export let sounds: SoundRoom | undefined;

/** What agents show in a conversation. The window loads it from here. */
export const pages = new PageRoom({
	dataFolder,
	address: `http://127.0.0.1:${PORT}`,
});

useJobAddress(`http://127.0.0.1:${PORT}`);
useToolAddress(`http://127.0.0.1:${PORT}`);
/** Google's command line: agents, pictures, and the limits both share. */
const antigravity = new Antigravity();
const store = new Store(db);
export const studio: KubyxStudio = await KubyxStudio.open(
	store,
	attachments,
	{
		claude: {
			open: (options) => new ClaudeSession(options),
			discover: discoverClaude,
			usage: claudeUsage,
			skills: claudeSkills,
			servers: claudeServers,
			signIn: claudeSignIn,
			history: (_folder, sessionId) => claudeHistory(sessionId),
			tools: (_folder, sessionId) => claudeTools(sessionId),
			fork: forkClaude,
		},
		codex,
		gemini: openGemini(antigravity),
	},
	homedir(),
	(changed) =>
		Roblox.open({
			store,
			dataFolder,
			address: `http://127.0.0.1:${PORT}`,
			system: studioSystem,
			changed,
		}),
	new Memory(store, new AiMemory(join(dataFolder, "memory"))),
	robloxLogs(),
	keepAwake,
	(host) => {
		designs = new DesignRoom({
			...host,
			dataFolder,
			address: `http://127.0.0.1:${PORT}`,
		});
		return designs;
	},
	(host) => {
		models = new ModelRoom({
			...host,
			dataFolder,
			address: `http://127.0.0.1:${PORT}`,
		});
		return models;
	},
	new Fastsh(),
	pages,
	new BlenderMcp(),
	antigravity,
	async (host) => {
		sounds = await SoundRoom.open(
			{ ...host, dataFolder, address: `http://127.0.0.1:${PORT}` },
			store,
			codex,
		);
		return sounds;
	},
);

export const editor = new CodeEditor(store, dataFolder, {
	folderOf: (id) => studio.folderOf(id),
	edits: studio.edits,
	threadNamed: (id) => studio.threadNamed(id),
	studioOutput: (id) => studio.studioOutput(id),
	openScript: (id, path, line) => studio.openScript(id, path, line),
});
