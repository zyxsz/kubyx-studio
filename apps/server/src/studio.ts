import { spawn } from "node:child_process";
import { mkdir, readdir, stat } from "node:fs/promises";
import { homedir, version as osVersion, release, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { Studio } from "@kubyx-studio/api/context";
import type { AboutApp, SignInEvent } from "@kubyx-studio/api/contract";
import {
	type Activity,
	type Answer,
	type AnswerReview,
	type Approval,
	ATTACHMENT,
	type Attachment,
	type ChangeDesignComment,
	type ChangeIssue,
	type ChangeModelComment,
	CODEX_IMAGES,
	type CommentDesign,
	type CommentModel,
	type ContextUsage,
	type CreateIssue,
	type DesignRef,
	type FastshStatus,
	type FavoriteModel,
	type FeedbackKind,
	fitEffort,
	type Item,
	type Job,
	type MemoryKind,
	type Message,
	type Model,
	type ModelWay,
	type MoveModels,
	type Overview,
	PICTURE_LIMIT,
	type PictureRef,
	type Place,
	type PlaceDetails,
	type PlaceVersion,
	type Playtest,
	type PlaytestComment,
	type Preferences,
	type Project,
	type Provider,
	perProvider,
	providers,
	type Question,
	type Reply,
	type RewindPlan,
	type RojoAction,
	type SaveModelGroup,
	type SavePlan,
	type SaveSchedule,
	type SaveWorkflow,
	type Schedule,
	type Send,
	type Settings,
	type Skill,
	type SortModels,
	type StartThread,
	type StepAction,
	type StepItem,
	type StudioAction,
	type StudiosState,
	type Thread,
	type ThreadDetails,
	type ThreadEvent,
	type ToolGroup,
	type Upload,
	type WorkRef,
} from "@kubyx-studio/api/contract";
import type { AgentEdit } from "@kubyx-studio/api/editor";
import { dataFolder } from "@kubyx-studio/db/folder";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { version as VERSION } from "../../web/src-tauri/tauri.conf.json";
import type {
	AgentEvent,
	AgentMessage,
	AgentProvider,
	AgentSession,
	AgentTool,
	SubagentEvent,
	TurnEnd,
} from "./agents/agent";
import { defineTool, languageReminder } from "./agents/agent";
import { APP_NAME, withPictures } from "./agents/app-tools";
import { askTool } from "./agents/ask-tool";
import { readCodexNews } from "./agents/codex-resets";
import { goalTool } from "./agents/goal-tool";
import { type Cut, estimateContext, fromItems, toJson } from "./agents/history";
import { isOtherLanguage } from "./agents/language";
import { toParts, toPlainText } from "./agents/message";
import { cleanSuggestion, suggestNext, writeTitle } from "./agents/short-texts";
import { studioServers } from "./agents/studio-servers";
import { toStopped } from "./agents/transcript";
import { mergeUsage, type UsageNews } from "./agents/usage";
import type { Attachments } from "./attachments";
import { lookAtFolder } from "./bring/old-folder";
import { type BesideHost, besideTool } from "./browser/beside";
import { BrowserLink } from "./browser/link";
import { ThreadPage } from "./browser/page";
import { browserTools } from "./browser/tools";
import { Channel, onlyLatest, throttle } from "./channel";
import {
	clock,
	type DelegateHost,
	delegateTools,
	toDelegateQuestion,
	toReport,
} from "./delegates";
import type { DesignRoom } from "./designs/room";
import { describeDesignComment, designTools } from "./designs/tools";
import { DesignUse } from "./designs/use";
import { gitFacts, machineFacts } from "./facts";
import type { Fastsh } from "./fastsh";
import { exportFolder, FeedbackBox } from "./feedback/feedback";
import { counted, feedbackTool } from "./feedback/tools";
import { readBranch, readCommit } from "./files";
import type { Antigravity } from "./images/antigravity";
import { Images, toCosts } from "./images/images";
import { type ImageToolHost, imageTools } from "./images/tools";
import { Issues } from "./issues/issues";
import {
	describeIssue,
	describePlan,
	type IssueHost,
	issueTools,
} from "./issues/tools";
import {
	type AttentionHost,
	AWAY,
	appSkills,
	attentionTools,
	describeUsage,
	type KubyxRole,
	kubyxPrompt,
	sharedSkillTool,
	skillTool,
	withAppSkills,
} from "./kubyx/kubyx";
import type { Memory } from "./memory/memory";
import { rewrite, type Text } from "./memory/rewrite";
import { aboutBlender, useBlender } from "./models/blender";
import { BLENDER_MCP, type BlenderMcp } from "./models/blender-mcp";
import { assemble, CLEAN } from "./models/publish";
import type { ModelRoom } from "./models/room";
import {
	describeComment,
	type ModelHost,
	modelTools,
	readPictures,
} from "./models/tools";
import { saveWay, wayMemory, wayOf, wayOfFile } from "./models/way";
import type { PageRoom } from "./pages/room";
import { pageTools } from "./pages/tools";
import { pathOf, saveIn } from "./pictures";
import { Playtests } from "./playtests/playtests";
import { userPlaytestTool } from "./playtests/tools";
import type { Roblox } from "./roblox/roblox";
import type { UpdateKind } from "./roblox/updates";
import {
	type Checked,
	Schedules,
	type SchedulesHost,
} from "./schedules/schedules";
import { type ScheduleHost, scheduleTools } from "./schedules/tools";
import { endTree } from "./shared/end-tree";
import { FOLDER, ProjectFolders } from "./shared/folders";
import { issueSection, memorySection, robloxSection } from "./shared/sections";
import type { SoundRoom } from "./sounds/room";
import { playedBy, type SoundHost, soundTools } from "./sounds/tools";
import { newId, type SavedThread, type Store } from "./store";
import { type ThreadsHost, threadTools } from "./threads/tools";
import {
	follow,
	isOver,
	MISSED_AFTER,
	missed,
	remind,
	STALE_AFTER,
	type TrailInput,
	trailTool,
} from "./trail/trail";
import { firstChange, planUndo, undo } from "./undo";
import { workflowTools } from "./workflows/tools";
import { Workflows } from "./workflows/workflows";

const MINUTE = 60_000;
/** The engine is 120 MB. On a slow connection it goes on in the background, and the next Thread has it. */
const MEMORY_PATIENCE = MINUTE;
const DAY = 24 * 60 * MINUTE;
/** An agent that's done stays ready this long, so the next message starts right away. */
const KEEP_READY = 10 * MINUTE;
/** A conversation that nobody reads and no agent works in leaves the memory after this long. It's all in the database. */
const KEEP_LOADED = 5 * MINUTE;
/** Limits don't always reset on the second. */
const AFTER_RESET = 20_000;
/** A Provider wakes its agent up when a subagent finishes. After this long without that, the turn is over. */
const WAKE_UP = 15_000;
const SKILLS_FRESH = MINUTE;

/** What a Thread holds while someone looks at it or an agent works in it. */
type Live = {
	items: Item[];
	/** Where each item is in the database. */
	positions: Map<string, number>;
	/** The note that says older messages are being summarized. */
	shorteningId?: string;
	approval: Approval | null;
	channel: Channel<ThreadEvent>;
	session?: AgentSession;
	closing?: ReturnType<typeof setTimeout>;
	turnStartedAt: number;
	/** How long the app was closed during this turn. */
	away: number;
	/** Reports that came while the usage limit was reached. */
	reports: string[];
	/** What the user wrote to this Delegate since its last report. */
	fromUser: string[];
	/** What this Delegate asked the agent it works for, until that one writes to it. */
	openQuestions: Question[];
	/** Questions of the app's own tools. They're shown one after another. */
	asking: {
		approval: Approval;
		resolve: (answer: Answer | string[]) => void;
		/** The agent doesn't wait for it, so its turn may be over already. */
		isLater?: boolean;
	}[];
	/** Its turn is over, and only the user's answer starts another one. */
	isAnswerDue?: boolean;
	/** Tools the user always allows in this Thread. */
	allowed: Set<string>;
	/** What the user may want to say next. */
	suggestion: string | null;
	/** When something was last said in it, or read. */
	usedAt: number;
};

type Result = "done" | "failed" | "stopped";

/** Its turn is over, but something still works for it and wakes it up. */
const isPaused = ({ reason }: SavedThread) =>
	reason === "delegates" || reason === "studio" || reason === "jobs";

const NOT_ALLOWED =
	"The user didn't allow this. Don't try it another way. If they sent a message, follow it. Otherwise continue without it, or explain what you need.";

const SKIPPED =
	"The user didn't choose an answer. If they sent a message, follow it. Otherwise don't ask again: decide yourself if it's safe to, or leave it out, and say so.";

/** Threads that were cut off for an update. */
const PAUSED = "pausedThreads";

/** What an agent hears when the app closed in the middle of its turn. */
const CONTINUE = `Kubyx Studio closed while you were working, and just opened again. Continue where you left off.
A command or another action you had started may have finished, or may never have run. Before you repeat one that changes something, check whether it already took effect. If you can't tell, say so instead of repeating it.
Roblox Studio was closed too, so check what's in the place before you build on it. Playtests, helpers and commands in the background are gone too: start again what you still need. So so is a question the user hadn't answered: ask it again. Delegates continue by themselves and still report to you.`;

const noRoblox = () => refuse("Roblox isn’t available here.");

const isBusy = ({ status }: SavedThread) =>
	status === "working" || status === "needs-you";

/** How long agents get to stop before their Project is removed. */
const STOPS_WITHIN = 4000;
/** How long a command in the background gets to end. */
const JOB_STOPS_WITHIN = 10_000;
/** How long an agent gets to go on after its last command in the background is over. */
const HEARS_WITHIN = 6000;

const missing = (what: string) =>
	new TRPCError({
		code: "NOT_FOUND",
		message: `This ${what} no longer exists.`,
	});

const refuse = (message: string) =>
	new TRPCError({ code: "BAD_REQUEST", message });

/** The first line of a message, short enough for the sidebar. */
export function toTitle(text: string) {
	const line =
		toPlainText(text)
			.split("\n")
			.map((part) =>
				part
					// "studio\_run" is how the message box writes "studio_run".
					.replace(/\\([_*`~[\]()#>-])|^[#>\-*\s]+|[*`_]/g, "$1")
					.trim(),
			)
			.find(Boolean) ?? "New Thread";
	if (line.length <= 60) return line;
	return `${line.slice(0, 60).replace(/\s+\S*$/, "")}…`;
}

/** A message that grows is sent again with each word. Whoever didn't read the last one yet only needs the new one. */
export function joinEvents(waiting: ThreadEvent[], event: ThreadEvent) {
	if (event.type === "item" && !event.isLast) {
		for (let at = waiting.length - 1; at >= 0; at--) {
			const before = waiting[at];
			// Whether it's still there, or where, was decided after everything before this.
			if (before?.type !== "item" || before.isLast) break;
			if (before.item.id !== event.item.id) continue;
			waiting[at] = event;
			return;
		}
	}
	waiting.push(event);
}

const newLive = (saved: { data: Item; position: number }[]): Live => ({
	items: saved.map(({ data }) => data),
	positions: new Map(saved.map(({ data, position }) => [data.id, position])),
	approval: null,
	channel: new Channel<ThreadEvent>(joinEvents),
	usedAt: Date.now(),
	turnStartedAt: Date.now(),
	away: 0,
	reports: [],
	fromUser: [],
	openQuestions: [],
	asking: [],
	allowed: new Set(),
	suggestion: null,
});

type UserItem = Extract<Item, { kind: "user" }>;

const toMessage = ({
	text,
	images,
	replyTo,
	playtest,
	work,
	designs,
}: Message): Message => ({
	text,
	images,
	...(replyTo && { replyTo }),
	...(playtest && { playtest }),
	...(work?.length && { work }),
	...(designs?.length && { designs }),
});

/** Several messages that weren't read become one. */
const joined = (messages: Message[]): Message => ({
	text: messages
		.map(({ text }) => text)
		.filter(Boolean)
		.join("\n\n"),
	images: messages.flatMap(({ images }) => images),
	replyTo: messages.find(({ replyTo }) => replyTo)?.replyTo,
	playtest: messages.find(({ playtest }) => playtest)?.playtest,
	work: messages.flatMap(({ work }) => work ?? []),
	designs: messages.flatMap(({ designs }) => designs ?? []),
});

/** Tells the agent which of its messages the user means. A command only works at the start of a message. */
function withReply(parts: AgentMessage["parts"], replyTo: Reply | undefined) {
	if (!replyTo) return parts;
	const quote = {
		type: "text" as const,
		text: `(I'm replying to this message of yours.)\n${replyTo.text.replace(/^/gm, "> ")}\n\n`,
	};
	const [first] = parts;
	return first?.type === "text" && first.text.startsWith("/")
		? [...parts, quote]
		: [quote, ...parts];
}

/** So an agent never takes the words of another one for the user's. */
const fromThread = (title: string, id: string) =>
	`[From another agent, not the user, at ${clock()}: the one of the Thread “${title}” (${id}). You can answer with thread_send. It can't allow anything the user hasn't.]`;

/** So an agent knows that nobody just wrote this, and may not be there. */
const fromSchedule = ({
	title,
	isUsers,
	isRequest,
}: {
	title: string;
	isUsers: boolean;
	isRequest: boolean;
}) =>
	`[Scheduled task “${title}”, started by Kubyx Studio at ${clock()} because ${isRequest ? "a request came in" : "it's time"}. ${isUsers ? "The user set it up" : "An agent set it up for the user"}, who may not be here now.]`;

/** A command decides within this time whether a scheduled task runs. */
const CHECKS_WITHIN = MINUTE;
/** The PC stays awake for a limit that's reset by then. It would be days for one of a week. */
const AWAKE_FOR_LIMIT = 6 * 60 * MINUTE;

const contextKey = (id: string) => `context:${id}`;

/** Studio tools that only look. */
const looking = new Set(["look", "picture", "pull"]);

const lastWordsOf = ({ items }: Live) => {
	const last = items.findLast((item) => item.kind === "agent");
	return last?.kind === "agent" ? last.text : "";
};

const PREVIEW = 700;
const MAX_REPORT = 20_000;

/** What a sub-agent's card shows. Code and output stay in its conversation. */
export function toActivity({ items }: Pick<Live, "items">): Activity {
	const steps = items.filter((item) => item.kind === "step");
	const doing = steps.findLast(
		({ status }) => status === "running" || status === "needs-you",
	)?.action;
	const said = items.findLast((item) => item.kind === "agent");
	return {
		steps: steps.length,
		doing: !doing
			? null
			: doing.type === "edit"
				? { ...doing, patch: undefined, live: undefined }
				: doing.type === "command"
					? { ...doing, output: undefined }
					: doing,
		said: said?.text.slice(0, PREVIEW) ?? "",
	};
}

/** The last sign of life. */
const lastActive = ({ statusSince }: SavedThread, { items }: Live) =>
	Math.max(
		statusSince,
		...items
			.slice(-20)
			.map((item) => (item.kind === "step" && item.endedAt) || item.at),
	);

const toCut = ({ id, at }: Item): Cut => ({ id, at });

/** The next free position. Items are only ever added at the end. */
const endOf = ({ items, positions }: Live) =>
	1 +
	items.reduce(
		(last, { id }) => Math.max(last, positions.get(id) ?? 0),
		items.length === 0 ? -1 : 0,
	);

/** The page an agent showed is kept like a picture. */
const pageIn = (item: Item) =>
	item.kind === "step" && item.action.type === "page"
		? (item.action.pageId ?? [])
		: [];

const picturesIn = (items: Item[]) => [
	...items.flatMap(pageIn),
	...items.flatMap((item) =>
		(item.kind === "user"
			? item.images
			: item.kind === "step" &&
					(item.action.type === "studio" ||
						item.action.type === "design" ||
						item.action.type === "model" ||
						item.action.type === "page" ||
						item.action.type === "browser" ||
						item.action.type === "images")
				? (item.action.images ?? [])
				: item.kind === "step" && item.action.type === "picture"
					? [...(item.action.images ?? []), ...(item.action.references ?? [])]
					: []
		).map((image) => image.id),
	),
];

/** What went wrong is written for the user here, so it's shown as it is. */
const plainly = <Value>(work: Promise<Value>) =>
	work.catch((error) => {
		throw refuse(error instanceof Error ? error.message : String(error));
	});

/** Whether a command ends with 0. */
const check = (command: string, folder: string) =>
	new Promise<Checked>((resolve) => {
		const child = spawn("cmd.exe", ["/d", "/s", "/c", `"${command}"`], {
			cwd: folder,
			windowsHide: true,
			windowsVerbatimArguments: true,
			stdio: "ignore",
		});
		const timer = setTimeout(() => {
			if (child.pid) endTree(child.pid);
			resolve({ isOk: false, problem: "It took longer than a minute." });
		}, CHECKS_WITHIN);
		child.on("error", ({ message }) => {
			clearTimeout(timer);
			resolve({ isOk: false, problem: message });
		});
		child.on("exit", (code) => {
			clearTimeout(timer);
			resolve({ isOk: code === 0 });
		});
	});

/** All Projects and Threads, and the agents working in them. */
export class KubyxStudio implements Studio {
	readonly #threads = new Map<string, SavedThread>();
	readonly #live = new Map<string, Promise<Live>>();
	/** Conversations that left the memory, with the little that isn't in the database. */
	readonly #resting = new Map<string, Live>();
	/** How many things each agent did since it last said where it is. */
	readonly #sinceTrail = new Map<string, number>();
	/** Subagents of agents that are running, by their parent and the Provider's own id. */
	readonly #subagents = new Map<string, { id: string; live: Live }>();
	readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** Threads that settle as soon as their agent is done. */
	readonly #settling = new Set<string>();
	readonly #skills = new Map<string, { at: number; found: Promise<Skill[]> }>();
	readonly #overview = new Channel<Overview>(onlyLatest);
	/** What agents write, for an editor that follows them. */
	readonly edits = new Channel<AgentEdit>();
	readonly #changed = throttle(() => this.#overview.send(this.#state()), 40);
	#projects: Overview["projects"] = [];
	/** Out of sight until their folder is opened again. Their Threads, issues, places and playtests are kept. */
	#removed: Overview["projects"] = [];
	#pictures: Overview["projectPictures"] = {};
	#models: Overview["models"] = [];
	#usage: Overview["usage"] = {};
	#codexNews: Overview["codexNews"] = null;
	/** Agents that want to hear when another Thread is done, by that Thread. */
	readonly #watchers = new Map<string, Set<string>>();
	#isAwake = false;
	#signedIn: Overview["signedIn"] = {};
	#images!: Images;
	#settings!: Settings;
	#roblox: Roblox | undefined;
	#playtests!: Playtests;
	#workflows!: Workflows;
	#schedules!: Schedules;
	/** Pictures an agent looked at, by their step and file. */
	readonly #looked = new Map<string, Promise<Attachment | null>>();
	#issues!: Issues;
	#folders!: ProjectFolders;
	#feedback!: FeedbackBox;
	#room: DesignRoom | undefined;
	readonly #designUse = new Map<string, Promise<DesignUse>>();
	#modelRoom: ModelRoom | undefined;
	#soundRoom: SoundRoom | undefined;
	readonly #browser = new BrowserLink();
	/** Commands that agents run in the background, by their Thread and by who runs them. */
	readonly #jobs = new Map<
		string,
		Partial<Record<"provider" | "shell", Job[]>>
	>();

	private constructor(
		private readonly store: Store,
		private readonly attachments: Attachments,
		private readonly agents: Record<Provider, AgentProvider>,
		private readonly memory?: Memory,
		private readonly keepAwake?: (on: boolean) => void,
		private readonly fastsh?: Fastsh,
		private readonly pages?: PageRoom,
		private readonly blenderMcp?: BlenderMcp,
	) {}

	static async open(
		store: Store,
		attachments: Attachments,
		agents: Record<Provider, AgentProvider>,
		home: string,
		openRoblox?: (changed: () => void) => Promise<Roblox>,
		memory?: Memory,
		/** Where Roblox keeps its logs, to notice when the user plays. */
		robloxLogs?: string,
		/** Keeps the PC from falling asleep. */
		keepAwake?: (on: boolean) => void,
		openRoom?: (host: {
			changed: () => void;
			projects: () => Project[];
			places: () => Place[];
		}) => DesignRoom,
		openModels?: (host: {
			changed: () => void;
			projects: () => Project[];
			isWorking: (threadId: string) => boolean;
		}) => ModelRoom,
		fastsh?: Fastsh,
		pages?: PageRoom,
		blenderMcp?: BlenderMcp,
		antigravity?: Antigravity,
		openSounds?: (host: {
			changed: () => void;
			projects: () => Project[];
		}) => Promise<SoundRoom>,
	) {
		const studio = new KubyxStudio(
			store,
			attachments,
			agents,
			memory,
			keepAwake,
			fastsh,
			pages,
			blenderMcp,
		);
		studio.#settings = await store.settings();
		useBlender(studio.#settings.blender);
		const { shown, removed } = await store.projects();
		studio.#projects = shown;
		studio.#removed = removed;
		studio.#pictures = (await store.value("projectPictures")) ?? {};
		studio.#feedback = await FeedbackBox.open(store, VERSION, () => [
			...[...studio.#projects, ...studio.#removed].map(({ name }) => name),
			...(studio.#roblox?.places ?? []).map(({ name }) => name),
		]);
		studio.#roblox = await openRoblox?.(() => studio.#changed.request());
		studio.#roblox?.setLimits(studio.#settings);
		studio.#room = openRoom?.({
			changed: () => studio.#changed.request(),
			projects: () => studio.#projects,
			places: () => studio.#places(),
		});
		studio.#modelRoom = openModels?.({
			changed: () => studio.#changed.request(),
			projects: () => studio.#projects,
			isWorking: (threadId) => {
				const thread = studio.#threads.get(threadId);
				return (
					thread !== undefined &&
					(isBusy(thread) || thread.status === "waiting")
				);
			},
		});
		studio.#soundRoom = await openSounds?.({
			changed: () => studio.#changed.request(),
			projects: () => studio.#projects,
		});
		studio.#images = await Images.open(
			store,
			agents.codex,
			() => studio.#changed.request(),
			antigravity,
		);
		studio.#workflows = await Workflows.open(store, () =>
			studio.#changed.request(),
		);
		studio.#issues = await Issues.open(store, (projectId) => {
			studio.#changed.request();
			studio.#folders?.request(projectId);
		});
		const roblox = studio.#roblox;
		studio.#folders = new ProjectFolders(store, [
			issueSection(studio.#issues, attachments),
			...(memory ? [memorySection(memory)] : []),
			...(roblox ? [robloxSection(roblox)] : []),
		]);
		if (memory) memory.onWritten = ({ id }) => studio.#folders.request(id);
		if (roblox) roblox.onShared = (id) => studio.#folders.request(id);
		studio.#playtests = await Playtests.open(
			store,
			attachments,
			{
				changed: () => studio.#changed.request(),
				places: () => studio.#places(),
				about: (place) => studio.#aboutPlaytest(place),
				title: (projectId, text) => studio.#titleFor(projectId, text),
				commented: (playtest, comment) =>
					void studio.#passOnPlaytest(playtest, comment),
				ended: (playtest) => void studio.#passOnPlaytest(playtest),
			},
			robloxLogs,
		);
		const [latest] = studio.#projects.toSorted(
			(a, b) => b.openedAt - a.openedAt,
		);
		if (latest) {
			void studio.#folders
				.open(latest)
				.then(() => studio.#lookForPlaces(latest));
			// So the first Thread doesn't wait for it.
			void memory?.ready(latest).catch(() => {});
		}
		studio.#models = (await store.value<Overview["models"]>("models")) ?? [];
		const usage = (await store.value<Overview["usage"]>("usage")) ?? {};
		for (const provider of providers) {
			const last = usage[provider];
			// A limit that was reset since then says nothing anymore. An earlier version only kept one of them.
			if (last?.windows && (last.resetsAt ?? 0) > Date.now()) {
				studio.#usage[provider] = last;
			}
		}
		if (antigravity) {
			// Google doesn't say it again after a restart.
			antigravity.picturesAt =
				usage.gemini?.windows?.find(({ id }) => id === PICTURE_LIMIT)
					?.resetsAt ?? null;
			antigravity.refused = () =>
				void antigravity
					.limits()
					.then((news) => news && studio.#setUsage("gemini", news));
		}
		for (const thread of await store.threads()) {
			studio.#threads.set(thread.id, thread);
		}
		studio.#schedules = await Schedules.open(store, studio.#scheduleHost());
		await studio.#goOn(
			[...studio.#threads.values()].filter(
				(thread) =>
					!studio.#isRemoved(thread) && (isBusy(thread) || isPaused(thread)),
			),
		);
		for (const thread of [...studio.#threads.values()]) {
			if (studio.#isRemoved(thread)) continue;
			// From before sub-agents had it.
			if (thread.parentId && !thread.activity) {
				studio.#track(thread.id, await studio.#open(thread.id));
			}
			if (thread.reason === "limit" && thread.resumeAt) {
				studio.#resumeLater(thread.id, thread.resumeAt);
			}
		}
		studio.#schedules.start();
		studio.#stayAwake();
		studio.#settleOld();
		setInterval(() => {
			studio.#settleOld();
			// A limit that was too far away may be close by now.
			studio.#stayAwake();
		}, 10 * MINUTE).unref();
		for (const provider of providers) void studio.#discover(provider, home);
		setInterval(() => void studio.#askCodexNews(), 15 * MINUTE).unref();
		setInterval(() => void studio.restUnused(), MINUTE).unref();
		return studio;
	}

	/** Closes every agent, so none keeps running without the app. */
	async close() {
		this.#schedules.close();
		await this.#folders.close();
		await this.#feedback.flush();
		for (const live of this.#live.values()) (await live).session?.close();
		for (const agent of Object.values(this.agents)) agent.close?.();
		this.#playtests.close();
		this.#roblox?.close();
		this.memory?.close();
		await Promise.all([
			this.#room?.close(),
			this.#modelRoom?.close(),
			this.#soundRoom?.close(),
			this.pages?.close(),
		]);
	}

	watchBrowser(signal: AbortSignal) {
		return this.#browser.watch(signal);
	}

	answerBrowser(input: { id: string; result?: string; error?: string }) {
		this.#browser.answer(input);
	}

	// Watching

	async *overview(signal: AbortSignal) {
		const changes = this.#overview.listen(signal);
		// Listening starts with the first read, so nothing is missed in between.
		const first = changes.next();
		yield this.#state();
		let next = await first;
		while (!next.done) {
			yield next.value;
			next = await changes.next();
		}
	}

	async *watchThread(id: string, signal: AbortSignal) {
		const live = await this.#open(id);
		const changes = live.channel.listen(signal);
		const first = changes.next();
		const all: ThreadEvent = {
			type: "all",
			items: live.items,
			approval: live.approval,
			suggestion: live.suggestion,
		};
		yield all;
		let next = await first;
		while (!next.done) {
			yield next.value;
			next = await changes.next();
		}
	}

	#state(): Overview {
		return {
			schedules: this.#schedules.list(),
			requests: this.#schedules.door,
			jobs: this.#allJobs(),
			projects: this.#projects.toSorted((a, b) => b.openedAt - a.openedAt),
			threads: [...this.#threads.values()]
				.filter((thread) => !this.#isRemoved(thread))
				.map(({ sessionId: _, owesReport: __, ...thread }) => thread)
				.sort((a, b) => b.statusSince - a.statusSince),
			models: this.#models,
			usage: this.#usage,
			codexNews: this.#signedIn.codex ? this.#codexNews : null,
			projectPictures: this.#pictures,
			settings: this.#settings,
			signedIn: this.#signedIn,
			places: this.#places(),
			robloxKey: this.#roblox?.key ?? null,
			openRouter: this.#images.key,
			googleKey: this.#images.googleKey,
			elevenLabs: this.#soundRoom?.key ?? null,
			playtests: this.#playtests
				.list()
				.filter((playtest) => !this.#isRemoved(playtest)),
			workRevision: this.#issues.revision,
			designRevision: this.#room?.designs.revision ?? 0,
			modelRevision: this.#modelRoom?.models.revision ?? 0,
			soundRevision: this.#soundRoom?.sounds.revision ?? 0,
			workflowRevision: this.#workflows.revision,
		};
	}

	// Projects

	#isRemoved({ projectId }: { projectId: string }) {
		return this.#removed.some(({ id }) => id === projectId);
	}

	#places() {
		return (this.#roblox?.places ?? []).filter(
			(place) => !this.#isRemoved(place),
		);
	}

	projectsFolder() {
		return join(dirname(dataFolder), "projects");
	}

	/** Where a new Project would go, and whether something is there already. */
	async projectSpot({ name, folder }: { name: string; folder?: string }) {
		const plain = name
			.replace(/[\\/:*?"<>|]/g, " ")
			.replace(/\s+/g, " ")
			.replace(/[. ]+$/, "")
			.trim();
		if (!plain) throw refuse("This name can’t be a folder. Try another one.");
		// A folder that's still empty is meant itself, and any other one holds several games.
		const isMeant =
			folder !== undefined &&
			(await readdir(folder).catch(() => [""])).length === 0;
		const path = isMeant
			? resolve(folder)
			: join(folder ?? this.projectsFolder(), plain);
		const found = await readdir(path).catch(() => []);
		return { path, isTaken: found.length > 0 };
	}

	async createProject(input: { name: string; folder?: string }) {
		const { path, isTaken } = await this.projectSpot(input);
		if (isTaken) {
			throw refuse(
				"There’s already a folder with this name. Choose another name, or open that folder.",
			);
		}
		await mkdir(path, { recursive: true });
		return this.openProject(path);
	}

	/** What an earlier folder of a game has that's worth taking along. */
	lookAtFolder(path: string) {
		return plainly(lookAtFolder(path));
	}

	async aboutApp(): Promise<AboutApp> {
		const files = await readdir(dataFolder, {
			recursive: true,
			withFileTypes: true,
		}).catch(() => []);
		const sizes = await Promise.all(
			files
				.filter((file) => file.isFile())
				.map(({ parentPath, name }) =>
					stat(join(parentPath, name)).then(
						({ size }) => size,
						() => 0,
					),
				),
		);
		return {
			version: VERSION,
			dataFolder,
			dataSize: sizes.reduce((sum, size) => sum + size, 0),
			windows: `${osVersion()} (${release()})`,
			bun: Bun.version,
		};
	}

	async checkProviders() {
		await Promise.all(
			providers.map((provider) => this.#discover(provider, homedir())),
		);
	}

	async openProject(path: string) {
		const folder = resolve(path);
		const info = await stat(folder).catch(() => null);
		if (!info?.isDirectory()) throw refuse("This folder doesn’t exist.");
		const isIt = ({ path }: Project) =>
			resolve(path).toLowerCase() === folder.toLowerCase();
		const removed = this.#removed.find(isIt);
		const known = this.#projects.find(isIt) ?? removed;
		const project = {
			id: known?.id ?? newId(),
			name: known?.name ?? basename(folder),
			path: folder,
			openedAt: Date.now(),
		};
		this.#projects = [
			project,
			...this.#projects.filter(({ id }) => id !== project.id),
		];
		if (removed) this.#removed = this.#removed.filter((one) => one !== removed);
		await this.store.saveProject(project);
		if (removed) {
			await this.store.saveRemoved(this.#removed);
			this.#schedules.settingsChanged();
			this.#roblox?.showProject(project);
			this.#schedules.settingsChanged();
		}
		this.#changed.request();
		// What others found out about it comes first.
		void this.#folders.open(project).then(() => this.#lookForPlaces(project));
		// Asked once, when the Project is new here.
		const notes = known ? [] : await this.memory?.freshNotes(project);
		const files = await readdir(folder).catch(() => []);
		return {
			...project,
			isBack: removed !== undefined,
			newNotes: notes?.length ?? 0,
			asksModelWay:
				!known && this.#modelRoom !== undefined && wayOf(project) === null,
			hasFiles: files.some((name) => !name.startsWith(".")),
		};
	}

	// Roblox

	/** Only the first time. Later, the user asks for it. */
	async #lookForPlaces(project: Project) {
		if (this.#roblox?.placesIn(project.id).length) return;
		await this.#roblox?.findPlaces(project).catch(() => {});
	}

	#project(id: string) {
		const project = this.#projects.find((candidate) => candidate.id === id);
		if (!project) throw missing("Project");
		return project;
	}

	#placeOf(id: string): Place {
		const place = this.#roblox?.places.find((candidate) => candidate.id === id);
		if (!place) throw missing("place");
		return place;
	}

	async findPlaces(projectId: string) {
		await this.#roblox?.findPlaces(this.#project(projectId));
	}

	async games() {
		if (!this.#roblox) throw noRoblox();
		return plainly(this.#roblox.games());
	}

	async addPlaces({
		projectId,
		...input
	}: {
		projectId: string;
		universeId?: number;
		file?: string;
	}) {
		if (!this.#roblox) throw noRoblox();
		await plainly(this.#roblox.addPlaces(this.#project(projectId), input));
	}

	async forgetPlace(id: string) {
		this.#roblox?.forgetPlace(id);
	}

	async openPlace(id: string) {
		if (!this.#roblox) throw noRoblox();
		const project = this.#project(this.#placeOf(id).projectId);
		await plainly(this.#roblox.openPlace(project, id));
	}

	async placeDetails(id: string): Promise<PlaceDetails> {
		if (!this.#roblox) throw noRoblox();
		const project = this.#project(this.#placeOf(id).projectId);
		return plainly(this.#roblox.details(project, id));
	}

	async publishPlace(id: string): Promise<PlaceVersion | null> {
		if (!this.#roblox) throw noRoblox();
		const project = this.#project(this.#placeOf(id).projectId);
		return plainly(this.#roblox.publish(project, id));
	}

	// Plans and issues

	async work(projectId: string) {
		return this.#issues.work(this.#project(projectId).id);
	}

	issue(id: string) {
		return plainly((async () => this.#issues.get(id))());
	}

	savePlan(input: SavePlan) {
		this.#project(input.projectId);
		return plainly((async () => this.#issues.savePlan(input))());
	}

	deletePlan(id: string) {
		return plainly((async () => this.#issues.removePlan(id))());
	}

	async createIssue({ projectId, ...input }: CreateIssue) {
		this.#project(projectId);
		const [issue] = this.#issues.create(projectId, [input], null);
		return { id: issue?.id ?? "" };
	}

	async changeIssue({ id, ...change }: ChangeIssue) {
		await plainly((async () => this.#issues.update(id, change, null))());
	}

	async deleteIssue(id: string) {
		await this.#removePictures(await plainly(this.#issues.remove(id)));
	}

	#issueHost(projectId: string, threadId: string): IssueHost {
		return {
			issues: this.#issues,
			projectId,
			threadId,
			nameOf: (id) => this.#threads.get(id)?.title,
			sources: (playtestId, numbers) => {
				const { comments } = this.#playtests.get(playtestId);
				return numbers.map((number) => {
					const comment = comments[number - 1];
					if (!comment) throw new Error(`There's no comment ${number}.`);
					const { id, second, text, image } = comment;
					return { playtestId, commentId: id, second, text, image };
				});
			},
			pictures: async (sources) =>
				(
					await this.attachments.load(
						sources.flatMap(({ image }) => image ?? []),
					)
				).map(({ mediaType, data }) => ({ mediaType, data })),
			catchUp: async () =>
				(await this.#folders.catchUp(projectId)).flatMap(({ path, problem }) =>
					/^(plans|issues)\//.test(path)
						? { path: `${FOLDER}/${path}`, problem }
						: [],
				),
		};
	}

	/** What an agent reads about the plans and issues that came with a message. */
	async #workParts(
		threadId: string,
		projectId: string,
		work: WorkRef[],
	): Promise<AgentMessage["parts"]> {
		const host = this.#issueHost(projectId, threadId);
		const parts = await Promise.all(
			work.map(async ({ type, id, title }) => {
				try {
					if (type === "plan") {
						const plan = this.#issues.plan(id);
						const text = describePlan(this.#issues, projectId, plan);
						return [{ type: "text" as const, text: `\n\nThe plan:\n${text}` }];
					}
					const issue = this.#issues.get(id);
					const pictures = await host.pictures(issue.sources);
					return [
						{
							type: "text" as const,
							text: `\n\nThe issue:\n${describeIssue(host, issue)}`,
						},
						...pictures.map((picture, index) => ({
							type: "image" as const,
							name: `Picture ${index + 1}`,
							...picture,
						})),
					];
				} catch {
					const text = `\n\n(I attached the ${type} “${title}”, but it was deleted.)`;
					return [{ type: "text" as const, text }];
				}
			}),
		);
		return parts.flat();
	}

	// Designs

	#designs() {
		if (!this.#room) throw refuse("Designs aren’t available here.");
		return this.#room;
	}

	async designs(projectId: string) {
		const project = this.#project(projectId);
		const room = this.#designs();
		const use = await this.#useOf(projectId);
		const rootOf = (id: string) =>
			this.#threads.has(id) ? this.#rootOf(id).id : undefined;
		return plainly(
			room.all(project, (design) => use.threadsOf(design, rootOf)),
		);
	}

	/** Which Threads the Designs of a Project were in. It's read once, and then kept up to date. */
	#useOf(projectId: string) {
		const known = this.#designUse.get(projectId);
		if (known) return known;
		const use = new DesignUse();
		const reading = this.store.aboutDesigns(projectId).then((rows) => {
			for (const { threadId, data } of rows) use.add(threadId, data);
			return use;
		});
		this.#designUse.set(projectId, reading);
		reading.catch(() => this.#designUse.delete(projectId));
		return reading;
	}

	/** What an agent reads about the comments that came with a message. */
	async #designParts(
		threadId: string,
		refs: DesignRef[],
	): Promise<AgentMessage["parts"]> {
		if (!this.#room || refs.length === 0) return [];
		const { designs } = this.#room;
		const project = this.#project(this.#get(threadId).projectId);
		return Promise.all(
			refs.map(async ({ id, title, comments }) => {
				const all = await designs.comments(project, id).catch(() => []);
				const found = all.filter((one) => comments.includes(one.id));
				const text =
					found.length > 0
						? `The comments on the Design “${title}” (id: ${id}), whose status you keep with design_comments:\n${found.map(describeDesignComment).join("\n\n")}`
						: `(I attached comments on the Design “${title}”, but they were deleted.)`;
				return { type: "text" as const, text: `\n\n${text}` };
			}),
		);
	}

	/** Whether the comments of a message are with the agent, or back with the user. */
	async #passComments(threadId: string, message: Message, isSent: boolean) {
		if (!this.#room) return;
		const project = this.#project(this.#get(threadId).projectId);
		const { id: root } = this.#rootOf(threadId);
		for (const { id, comments } of message.designs ?? []) {
			await this.#room.designs
				.pass(project, id, comments, root, isSent)
				.catch(() => {});
		}
	}

	designComments(projectId: string, design: string) {
		const { designs } = this.#designs();
		return plainly(designs.comments(this.#project(projectId), design));
	}

	async chooseVariant(
		projectId: string,
		design: string,
		variant: string | null,
	) {
		const project = this.#project(projectId);
		await plainly(this.#designs().choose(project, design, variant));
	}

	async commentDesign(input: CommentDesign) {
		const { designs } = this.#designs();
		await plainly(designs.comment(this.#project(input.id), input));
	}

	async changeDesignComment({ id, ...change }: ChangeDesignComment) {
		const { designs } = this.#designs();
		await plainly(designs.changeComment(this.#project(id), change));
	}

	async removeDesignComment(
		projectId: string,
		design: string,
		commentId: string,
	) {
		const { designs } = this.#designs();
		await plainly(
			designs.removeComment(this.#project(projectId), design, commentId),
		);
	}

	async deleteDesign(projectId: string, design: string) {
		const { designs } = this.#designs();
		await plainly(designs.delete(this.#project(projectId), design));
	}

	async importKit(projectId: string, from: string) {
		const { designs } = this.#designs();
		await plainly(
			designs.importKit(this.#project(projectId), this.#project(from)),
		);
	}

	async saveKitRules(projectId: string, rules: string) {
		const { designs } = this.#designs();
		await plainly(designs.saveRules(this.#project(projectId), rules));
	}

	// 3D models

	#models3d() {
		if (!this.#modelRoom) throw refuse("3D models aren’t available here.");
		return this.#modelRoom;
	}

	models(projectId: string) {
		return plainly(this.#models3d().all(this.#project(projectId)));
	}

	modelComments(projectId: string, model: string) {
		const { models } = this.#models3d();
		return plainly(models.comments(this.#project(projectId), model));
	}

	async chooseModel(projectId: string, model: string, variant: string | null) {
		const { models } = this.#models3d();
		await plainly(models.choose(this.#project(projectId), model, variant));
		// The small picture shows the chosen one.
		await this.#models3d().forgetThumb(this.#project(projectId), model);
	}

	commentModel(input: CommentModel) {
		const { models } = this.#models3d();
		return plainly(models.comment(this.#project(input.id), input));
	}

	async changeModelComment({ id, ...change }: ChangeModelComment) {
		const { models } = this.#models3d();
		await plainly(models.changeComment(this.#project(id), change));
	}

	async removeModelComment(
		projectId: string,
		model: string,
		commentId: string,
	) {
		const { models } = this.#models3d();
		const project = this.#project(projectId);
		await plainly(models.removeComment(project, model, commentId));
	}

	async deleteModel(projectId: string, model: string) {
		await plainly(this.#models3d().delete(this.#project(projectId), model));
	}

	async saveModelGroup({ id, ...group }: SaveModelGroup) {
		const { groups } = this.#models3d();
		return { id: await plainly(groups.save(this.#project(id), group)) };
	}

	async deleteModelGroup(projectId: string, group: string) {
		const project = this.#project(projectId);
		await plainly(this.#models3d().deleteGroup(project, group));
	}

	async moveModels({ id, ...move }: MoveModels) {
		await plainly(this.#models3d().move(this.#project(id), move));
	}

	async sortModels({ id, group, order }: SortModels) {
		await plainly(this.#models3d().sort(this.#project(id), group, order));
	}

	async favoriteModel({ id, model, isOn }: FavoriteModel) {
		await plainly(this.#models3d().favor(this.#project(id), model, isOn));
	}

	drawModelThumb(projectId: string, model: string) {
		this.#models3d().thumbs.want(this.#project(projectId), model);
	}

	// Sounds

	#sounds() {
		if (!this.#soundRoom) throw refuse("Sounds aren’t available here.");
		return this.#soundRoom;
	}

	sounds(projectId: string) {
		return plainly(this.#sounds().all(this.#project(projectId)));
	}

	async setElevenLabsKey(key: string) {
		await plainly(this.#sounds().setKey(key));
		// Without it, only Codex is left.
		if (!key) this.changeSettings({ soundMaker: "codex", musicMaker: "codex" });
	}

	async refreshElevenLabs() {
		await this.#sounds().refreshKey();
	}

	async chooseSound(projectId: string, id: string, variant: string | null) {
		const { sounds } = this.#sounds();
		const project = this.#project(projectId);
		let ask: { id: string; threadId: string } | null = null;
		await plainly(
			sounds.change(project, id, (sound) => {
				if (variant && !sound.variants.some((one) => one.id === variant)) {
					throw new Error("This variant no longer exists.");
				}
				sound.chosen = variant;
				if (variant && sound.ask) {
					sound.ask.isAnswered = true;
					ask = sound.ask;
				}
			}),
		);
		if (ask) await this.#tellAboutSounds(project, ask, "");
	}

	/** Something the user says about Sounds an agent showed. Those they didn't choose from don't fit. */
	async answerSounds(projectId: string, askId: string, text: string) {
		const project = this.#project(projectId);
		const all = await plainly(this.#sounds().sounds.all(project));
		const ask = all.find(({ sound }) => sound.ask?.id === askId)?.sound.ask;
		if (!ask) throw refuse("The agent doesn’t wait for this anymore.");
		await this.#tellAboutSounds(project, ask, text, true);
	}

	/** The agent hears it once, when the user is done with everything it showed together. */
	async #tellAboutSounds(
		project: Project,
		{ id: askId, threadId }: { id: string; threadId: string },
		text: string,
		isDone = false,
	) {
		const { sounds } = this.#sounds();
		const shown = (await sounds.all(project)).filter(
			({ sound }) => sound.ask?.id === askId,
		);
		if (!isDone && shown.some(({ sound }) => !sound.ask?.isAnswered)) return;
		for (const { id } of shown) {
			await sounds.change(project, id, (sound) => {
				sound.ask = null;
			});
		}
		if (!this.#threads.has(threadId)) return;
		const about = shown.map(({ id, sound }) => {
			const variant = sound.ask?.isAnswered
				? sound.variants.find((one) => one.id === sound.chosen)
				: undefined;
			return {
				title: sound.title,
				forAgent: variant
					? `- “${sound.title}” (\`${id}\`): they chose “${variant.title}” (\`${variant.id}\`).`
					: `- “${sound.title}” (\`${id}\`): none of them fits yet.`,
				forUser: `**${sound.title}:** ${variant?.title ?? "none of them"}`,
			};
		});
		const live = await this.#open(threadId);
		const now = Date.now();
		this.#put(threadId, live, {
			id: newId(),
			kind: "step",
			at: now,
			endedAt: now,
			status: "done",
			action: {
				type: "sound",
				tool: "answer",
				about: about.map(({ title }) => title).join(", "),
				text: [...about.map(({ forUser }) => forUser), text]
					.filter(Boolean)
					.join("\n\n"),
			},
		});
		await this.#tell(
			threadId,
			`The user listened to the sounds.\n\n${about.map(({ forAgent }) => forAgent).join("\n")}${text && `\n\nThey wrote: ${text}`}`,
		);
	}

	async deleteSound(projectId: string, id: string) {
		const project = this.#project(projectId);
		await plainly(this.#sounds().sounds.delete(project, id));
		const { models } = this.#models3d();
		for (const { id: model, model: known } of await models.all(project)) {
			if (!known.cues.some(({ sound }) => sound === id)) continue;
			await models.change(project, model, (next) => {
				next.cues = next.cues.filter(({ sound }) => sound !== id);
			});
		}
	}

	async changeCue({
		id,
		model,
		cue,
		change,
	}: Parameters<Studio["changeCue"]>[0]) {
		const { models } = this.#models3d();
		await plainly(
			models.change(this.#project(id), model, (next) => {
				if (change === null) {
					next.cues = next.cues.filter((one) => one.id !== cue);
					return;
				}
				const found = next.cues.find((one) => one.id === cue);
				if (!found) throw new Error("This sound isn’t there anymore.");
				Object.assign(found, change);
			}),
		);
	}

	#soundHost(id: string, project: Project, room: SoundRoom): SoundHost {
		const rootId = this.#rootOf(id).id;
		return {
			room,
			models: this.#modelRoom,
			project,
			threadId: id,
			rootId,
			makers: () => ({
				effect: this.#settings.soundMaker,
				music: this.#settings.musicMaker,
			}),
			ask: (tool, input) => this.#ask(id, tool, input),
			isAlone: () => this.#rootOf(id).alone,
			present: async (soundIds, about) => {
				const live = await this.#open(rootId);
				const now = Date.now();
				this.#put(rootId, live, {
					id: newId(),
					kind: "step",
					at: now,
					endedAt: now,
					status: "done",
					action: { type: "sound", tool: "show", about, soundIds },
				});
			},
			later: (title, run) => {
				room.start(
					{ projectId: project.id, threadId: id, title },
					run,
					(text) => {
						if (text === null || !this.#threads.has(id)) return;
						void this.#tell(id, `[From Kubyx Studio, not the user] ${text}`);
					},
				);
			},
			...(this.#roblox && {
				upload: (name, file, group) =>
					(this.#roblox as Roblox).uploadSound(project.id, name, file, group),
			}),
		};
	}

	async workflows(projectId: string) {
		const project = this.#project(projectId);
		return {
			workflows: await this.#workflows.all(project),
			runs: this.#workflows.runsIn(projectId),
		};
	}

	async saveWorkflow({ id, ...change }: SaveWorkflow) {
		const project = this.#project(id);
		return { id: await plainly(this.#workflows.save(project, change)) };
	}

	async deleteWorkflow(projectId: string, workflow: string) {
		await plainly(this.#workflows.delete(this.#project(projectId), workflow));
	}

	async stopWorkflow(runId: string) {
		this.#workflows.stop(runId);
	}

	playtestRuns() {
		return this.#roblox?.playtestRuns() ?? [];
	}

	// How 3D models are made

	/** Writes it into the Project and into its memory. Agents that don't work right now hear it with their next message. */
	async #useWay(project: Project, way: ModelWay) {
		if (way === "blender") {
			const { path, isTooOld, version } = await aboutBlender();
			if (!path) {
				throw new Error(
					"Blender isn’t on this PC. Get it for free from blender.org, and try again.",
				);
			}
			if (isTooOld) {
				throw new Error(
					`Blender ${version} is too old. Version 4.2 or newer is needed.`,
				);
			}
		}
		saveWay(project, way);
		await this.memory
			?.keep(project, wayMemory(way))
			.catch((error) => console.warn(`The memory about 3D models: ${error}`));
		this.#modelRoom?.models.tell();
		void this.#restartIdle();
	}

	async chooseModelWay(projectId: string, way: ModelWay, learn: boolean) {
		this.#models3d();
		const project = this.#project(projectId);
		await plainly(this.#useWay(project, way));
		if (!learn) return { threadId: null };
		const { agent, model, effort, fast, accessMode } = this.#settings;
		const { id } = await this.startThread({
			projectId,
			text: `![bring-3d](skill:bring-3d) New 3D models in this Project are made with ${way === "blender" ? "Blender" : "native code"} from now on. Find out how models were made here until now, and write down how agents go on with it in the app.`,
			images: [],
			agent,
			model,
			effort,
			fast,
			accessMode,
		});
		await this.rename(id, "How 3D models are made here");
		return { threadId: id };
	}

	blenderStatus() {
		if (!this.blenderMcp) throw refuse("Blender isn’t available here.");
		return plainly(this.blenderMcp.status());
	}

	async *installBlenderMcp(signal: AbortSignal) {
		if (!this.blenderMcp) throw refuse("Blender isn’t available here.");
		for await (const event of this.blenderMcp.install(signal)) {
			if (event.type === "end" && event.isDone) void this.#restartIdle();
			yield event;
		}
	}

	blenderWork() {
		return this.#modelRoom?.work() ?? { jobs: [], usage: null };
	}

	/** What the user thinks of a model, with the comments its agent doesn't know yet. */
	async answerReview(input: AnswerReview) {
		const room = this.#models3d();
		const project = this.#project(input.id);
		const before = await plainly(room.models.get(project, input.model));
		const maker = [before.review?.threadId, before.threadId].find(
			(id) => id && this.#threads.has(id),
		);
		const threadId = input.to ?? maker;
		if (input.to) {
			const { projectId, origin } = this.#get(input.to);
			if (projectId !== project.id || origin === "subagent") {
				throw refuse("This Thread can’t get the comments.");
			}
		}
		if (!threadId) {
			throw refuse(
				"The Thread that made this model is gone. Start a new one for your comments.",
			);
		}
		const named = (verdict: "good" | "changes") =>
			Object.keys(input.clips).filter((name) => input.clips[name] === verdict);
		const [good, bad] = [named("good"), named("changes")];
		const fresh = before.comments.filter(
			({ isSent, isDone }) => !isSent && !isDone,
		);
		await plainly(
			room.models.change(project, input.model, (model) => {
				for (const comment of model.comments) {
					if (fresh.some(({ id }) => id === comment.id)) comment.isSent = true;
				}
				for (const variant of model.variants) {
					if (input.variant && variant.id !== input.variant) continue;
					if (input.verdict) variant.isApproved = input.verdict === "good";
					for (const clip of variant.clips) {
						if (good.includes(clip.name)) clip.approved = clip.stamp;
						else if (bad.includes(clip.name)) clip.approved = null;
					}
				}
				model.review = null;
			}),
		);
		const pictures = await readPictures(room, project, input.model, fresh);
		const verdict =
			input.verdict === "good"
				? "The model is approved."
				: input.verdict && "The model needs changes.";
		const forAgent = [
			verdict,
			good.length > 0 &&
				`Approved: ${good.join(", ")}. Leave them as they are.`,
			bad.length > 0 && `Needs changes: ${bad.join(", ")}.`,
			input.text && `They wrote: ${input.text}`,
			fresh.length > 0 &&
				`Their comments:\n\n${fresh
					.map((comment, index) => describeComment(comment, index, before))
					.join("\n\n")}${pictures.about}`,
		].filter(Boolean);
		const forUser = [
			verdict,
			good.length > 0 && `**Good:** ${good.join(", ")}`,
			bad.length > 0 && `**Needs changes:** ${bad.join(", ")}`,
			input.text,
			...fresh.map(({ text, clip, frame }) => {
				const at = frame === null ? "" : `, frame ${Math.round(frame)}`;
				return `- ${text || "A picture"}${clip ? ` (${clip}${at})` : ""}`;
			}),
		].filter(Boolean);
		// Whoever asked for the review doesn't wait for it anymore, also when somebody else gets the answer.
		const asker = before.review?.threadId;
		if (asker && asker !== threadId) await this.#stopAsking(asker, input.model);
		const live = await this.#open(threadId);
		const now = Date.now();
		this.#put(threadId, live, {
			id: newId(),
			kind: "step",
			at: now,
			endedAt: now,
			status: "done",
			action: {
				type: "model",
				tool: "answer",
				about: before.title,
				modelId: input.model,
				text: forUser.join("\n\n"),
			},
		});
		if (this.#dropReview(live, input.model)) {
			this.#setStatus(threadId, "working");
			this.#showQuestion(threadId, live);
		}
		const target = this.#get(threadId);
		if (target.origin === "delegate" && target.parentId) {
			// The agent that leads it hears how it went, and that the user wrote to it.
			this.#update(threadId, { owesReport: true });
			live.fromUser.push(
				`(about the 3D model “${before.title}”) ${forUser.join(" ")}`.slice(
					0,
					1000,
				),
			);
		}
		const about = this.#aboutMaker(threadId, maker);
		await this.#tell(
			threadId,
			`The user looked at the 3D model “${before.title}” (\`${input.model}\`).\n\n${forAgent.join("\n\n") || "They have nothing to add."}${about && `\n\n${about}`}`,
			pictures.found,
		);
		return { threadId };
	}

	/**
	 * A Thread doesn't wait for a review of this model anymore, and its agent hears nothing about that: it would only read its
	 * whole conversation again.
	 */
	async #stopAsking(threadId: string, modelId: string) {
		if (!this.#threads.has(threadId)) return;
		const live = await this.#open(threadId);
		if (!this.#dropReview(live, modelId)) return;
		if (live.asking.length > 0) this.#showQuestion(threadId, live);
		else if (live.isAnswerDue) {
			live.isAnswerDue = false;
			this.#finish(threadId, live);
		} else this.#setStatus(threadId, "working");
	}

	/** The user is done with every 3D model that waits for them. Nothing is approved, and comments stay. */
	async putReviewsAside(projectId: string) {
		const project = this.#project(projectId);
		const { models } = this.#models3d();
		const waiting = (await models.all(project)).filter(
			({ model }) => model.review !== null,
		);
		for (const { id, model } of waiting) {
			const asker = model.review?.threadId;
			await plainly(
				models.change(project, id, (one) => {
					one.review = null;
				}),
			);
			if (asker) await this.#stopAsking(asker, id);
		}
		return waiting.length;
	}

	/** Who made the model, for an agent that gets the comments instead of them. */
	#aboutMaker(threadId: string, maker: string | null | undefined) {
		if (!maker || maker === threadId) return "";
		const { title, parentId } = this.#get(maker);
		const words = `The model was made by “${title}”`;
		return parentId === threadId
			? `${words}, your Delegate with the id \`${maker}\`. Decide who works on this: the same one with message_delegate, which first reads its whole conversation again when it has been idle for a while, a new one, or you. Whoever does it finds the comments and their pictures with model_comments.`
			: `${words}, which didn't get these comments. Work on them yourself, or hand them on. They're also in model_comments, with their pictures.`;
	}

	/** Its Thread no longer waits for a review of this model. Says whether that was what it showed. */
	#dropReview(live: Live, modelId: string) {
		const index = live.asking.findIndex(
			({ approval: { request } }) =>
				request.type === "review" && request.modelId === modelId,
		);
		const [gone] = index < 0 ? [] : live.asking.splice(index, 1);
		if (!gone || live.approval?.id !== gone.approval.id) return false;
		live.approval = null;
		live.channel.send({ type: "approval", approval: null });
		return true;
	}

	#modelHost(threadId: string, project: Project): ModelHost {
		return {
			threadId,
			useWay: (way) => this.#useWay(project, way),
			...(this.#roblox && {
				publish: (input) => this.#publishModel(threadId, project, input),
			}),
			sounds: async (modelId) =>
				this.#soundRoom
					? playedBy(project, this.#soundRoom, this.#models3d(), null, modelId)
					: [],
			review: async (modelId, title, review) => {
				await this.#models3d().models.askReview(project, modelId, review);
				if (this.#rootOf(threadId).alone) {
					return "The user is away. It waits for them on the 3D page. Go on with what doesn't depend on it, and say at the end that it waits.";
				}
				const live = await this.#open(threadId);
				// A newer review of the same model takes the place of the one before.
				this.#dropReview(live, modelId);
				live.asking.push({
					isLater: true,
					approval: {
						id: newId(),
						request: {
							type: "review",
							modelId,
							title,
							ask: review.ask,
							clips: review.clips,
						},
						canAlwaysAllow: false,
					},
					// The answer comes from the 3D page. Here it can only be put aside.
					resolve: () => {},
				});
				this.#showQuestion(threadId, live);
				return "The user was asked, and looks at it in the app. End your turn now: their answer comes as a message. Don't ask again.";
			},
		};
	}

	async #publishModel(
		threadId: string,
		project: Project,
		{
			id,
			title,
			plan,
			motion,
			file,
			place,
			at,
			group,
		}: Parameters<NonNullable<ModelHost["publish"]>>[0],
	) {
		const roblox = this.#roblox;
		if (!roblox) throw noRoblox();
		const { size } = await stat(file);
		if (size > 20_000_000) {
			throw new Error(
				`Its meshes have ${Math.round(size / 1e6)} MB, and Roblox takes at most 20. Make it lighter, or repeat more of it as copies.`,
			);
		}
		const asset = await roblox.uploadModel(title, file, group);
		const { said, place: name } = await roblox.runAll(
			project,
			threadId,
			place,
			assemble({ id, title, asset, at, plan, motion }),
			CLEAN,
		);
		return { path: said.trim(), place: name, asset };
	}

	/** A script can do anything on this PC, so it's asked for like a command. */
	async #allowScript(
		id: string,
		input: Record<string, unknown>,
		server: string,
	) {
		if (this.#get(id).accessMode !== "ask") return;
		const live = await this.#open(id);
		if (live.allowed.has("blender_run")) return;
		const answer = await this.#waitForUser(id, live, {
			request: {
				type: "tool",
				name: "a script",
				server,
				input: JSON.stringify(input, null, 2).slice(0, 20_000),
			},
			canAlwaysAllow: true,
		});
		if (answer === "always") live.allowed.add("blender_run");
		if (answer === "deny") throw new Error(NOT_ALLOWED);
	}

	#modelTools(id: string, project: Project): AgentTool[] {
		if (!this.#modelRoom) return [];
		const host = this.#modelHost(id, project);
		/** Whether a tool runs a script of the agent, and where. */
		const runs = (name: string, input: Record<string, unknown>) => {
			if (name === "blender_run") return "Blender";
			const files = [
				...(Array.isArray(input.variants) ? input.variants : []),
				input.preview,
			].map((one) => String((one as { file?: unknown })?.file ?? ""));
			return files.some((file) => wayOfFile(file) === "code")
				? "3D models"
				: null;
		};
		return this.#showing(modelTools(this.#modelRoom, project, host)).map(
			(tool) => ({
				...tool,
				run: async (input) => {
					const where = runs(tool.name, input);
					if (where) await this.#allowScript(id, input, where);
					return tool.run(input);
				},
			}),
		);
	}

	// Playtests

	async #aboutPlaytest(place: Place) {
		const project = this.#project(place.projectId);
		const [details, commit] = await Promise.all([
			this.#roblox?.details(project, place.id).catch(() => null),
			readCommit(project.path).catch(() => null),
		]);
		return {
			version: details?.published?.number ?? null,
			branch: readBranch(project.path),
			commit,
		};
	}

	/** Agents that work on what the user writes while they still play, by Project. */
	readonly #followers = new Map<string, string>();

	async #passOnPlaytest(playtest: Playtest, comment?: PlaytestComment) {
		const { id, projectId, title } = playtest;
		const threadId = this.#followers.get(projectId);
		if (!threadId || !this.#threads.has(threadId)) return;
		if (!comment) {
			this.#followers.delete(projectId);
			await this.#tell(
				threadId,
				`[From Kubyx Studio, not the user] The user stopped playing. “${title}” (${id}) has ${playtest.comments.length} comments in all.`,
			);
			return;
		}
		const parts = await this.#playtests.toParts({
			id,
			title,
			comments: [comment.id],
		});
		await this.#tell(
			threadId,
			`[From Kubyx Studio] The user wrote this while playing, and goes on playing:${parts.flatMap((part) => (part.type === "text" ? part.text : [])).join("")}`,
			parts.flatMap((part) =>
				part.type === "image"
					? [{ mediaType: part.mediaType, data: part.data }]
					: [],
			),
		);
	}

	async #titleFor(projectId: string, text: string) {
		const writer = this.#writer(projectId);
		return (
			writer &&
			writeTitle(writer, {
				text,
				instructions: this.#settings.titleInstructions,
			})
		);
	}

	playtest(id: string) {
		return plainly((async () => this.#playtests.get(id))());
	}

	async addComment(input: {
		id: string;
		at: number;
		text: string;
		image?: Upload;
	}) {
		if (!input.text && !input.image) throw refuse("Write something first.");
		await plainly(this.#playtests.comment(input));
	}

	async playtestGone(id: string) {
		this.#playtests.gone(id);
	}

	async editComment(id: string, commentId: string, text: string) {
		this.#playtests.editComment(id, commentId, text);
	}

	removeComment(id: string, commentId: string) {
		return plainly(this.#playtests.removeComment(id, commentId));
	}

	async renamePlaytest(id: string, title: string) {
		this.#playtests.rename(id, title);
	}

	deletePlaytest(id: string) {
		return this.#playtests.remove(id);
	}

	async *watchStudios(signal: AbortSignal): AsyncIterable<StudiosState> {
		if (this.#roblox) yield* this.#roblox.watch(signal);
	}

	async changeStudio(id: string, action: StudioAction) {
		await plainly(this.#roblox?.change(id, action) ?? Promise.resolve());
	}

	async changeRojo(id: string, action: RojoAction) {
		if (!this.#roblox) throw noRoblox();
		await plainly(this.#roblox.changeRojo(id, action));
	}

	async leaveStudios(save: boolean) {
		if (!this.#roblox) return;
		const users = this.#roblox
			.state()
			.studios.flatMap(({ isManaged, threadId, waiting }) =>
				isManaged ? [threadId, ...waiting] : [],
			);
		const paused: SavedThread[] = [];
		for (const id of new Set(users)) {
			const thread = id && this.#threads.get(id);
			if (!thread) continue;
			// Nothing may change while places are saved. It goes on when the app opens again.
			const live = await this.#open(thread.id);
			live.session?.close();
			live.session = undefined;
			this.#roblox.stop(thread.id);
			this.#dropQuestions(thread.id, live);
			if (isBusy(thread) || isPaused(thread)) paused.push(thread);
		}
		try {
			await plainly(this.#roblox.leave(save));
		} catch (error) {
			// The app stays open, so they go on right away.
			for (const { id } of paused) {
				if (await this.#recover(this.#get(id))) void this.#continue(id);
			}
			throw error;
		}
	}

	/**
	 * Every agent stops where it is, because the app is about to be replaced. Their Threads count as working, so they go on
	 * once it's open again, whatever the settings say.
	 */
	async pauseAll() {
		const paused = [...this.#threads.values()].filter(
			(thread) =>
				thread.origin !== "subagent" && (isBusy(thread) || isPaused(thread)),
		);
		await this.store.saveValue(
			PAUSED,
			paused.map(({ id }) => id),
		);
		for (const { id } of paused) {
			const live = await this.#open(id);
			live.session?.close();
			live.session = undefined;
			this.#roblox?.stop(id);
			this.#dropQuestions(id, live);
		}
		return paused.length;
	}

	/** The app stays open after all, so they go on right away. */
	async goOn() {
		const ids = (await this.store.value<string[]>(PAUSED)) ?? [];
		await this.#goOn(
			ids.flatMap((id) => {
				const thread = this.#threads.get(id);
				return thread && (isBusy(thread) || isPaused(thread)) ? thread : [];
			}),
		);
	}

	/** Threads whose agents were cut off go on, if they can. */
	async #goOn(threads: SavedThread[]) {
		const wanted = new Set(await this.store.value<string[]>(PAUSED));
		await this.store.saveValue(PAUSED, []);
		const going: string[] = [];
		for (const thread of threads) {
			if (await this.#recover(thread, wanted.has(thread.id))) {
				going.push(thread.id);
			}
		}
		for (const id of going) {
			// It still waits for a Delegate, which goes on and wakes it up.
			const isWaiting =
				isPaused(this.#get(id)) &&
				this.#childrenOf(id).some((child) => going.includes(child.id));
			if (!isWaiting) void this.#continue(id);
		}
	}

	async updateStudio() {
		if (!this.#roblox) throw noRoblox();
		await plainly(this.#roblox.updateStudio());
	}

	/** Runs a command that brings something the app works with up to date, and passes on what it says. */
	runUpdate(projectId: string, what: UpdateKind, signal: AbortSignal) {
		if (!this.#roblox) throw noRoblox();
		return this.#roblox.runUpdate(this.#project(projectId), what, signal);
	}

	async setOpenRouterKey(key: string) {
		await plainly(this.#images.setKey(key));
	}

	async setGoogleLimit(limit: number) {
		await this.#images.setGoogleLimit(limit);
	}

	/** Only the user can do this. Agents have no tool for it. */
	async resetGoogleSpend() {
		await this.#images.resetGoogleSpend();
	}

	async setGoogleKey(key: string) {
		await plainly(this.#images.setGoogleKey(key));
	}

	imageModels() {
		return this.#images.models(this.#signedIn.codex === true);
	}

	async imageCosts() {
		// What's left on the key changes elsewhere too.
		void this.#images.refreshKey();
		return toCosts(this.#images.bills());
	}

	async *signInServer(
		{
			projectId,
			provider,
			name,
		}: { projectId: string; provider: Provider; name: string },
		signal: AbortSignal,
	): AsyncGenerator<SignInEvent> {
		const { path } = this.#project(projectId);
		const agent = this.agents[provider];
		if (!agent.signIn) throw refuse("This can’t be done from here.");
		const url = Promise.withResolvers<string>();
		const over = agent.signIn(path, name, url.resolve, signal).then(
			() => null,
			(error: Error) => error.message || "It didn’t work.",
		);
		const first = await Promise.race([url.promise, over.then(() => null)]);
		if (first) yield { type: "url", url: first };
		const problem = await over;
		if (signal.aborted) return;
		if (problem !== null) {
			yield { type: "failed", detail: problem };
			return;
		}
		// Agents that wait connect again with the new account.
		await agent.reload?.(path).catch(() => {});
		void this.#restartIdle();
		yield { type: "done" };
	}

	async setRobloxKey(key: string) {
		if (!this.#roblox) throw noRoblox();
		await plainly(this.#roblox.setKey(key));
	}

	// Memory

	#memory() {
		if (!this.memory) throw refuse("Memory isn’t available here.");
		return this.memory;
	}

	async *watchMemory(projectId: string, signal: AbortSignal) {
		yield* this.#memory().watch(this.#project(projectId), signal);
	}

	async setUpMemory() {
		await plainly(this.#memory().setUp());
		for (const { id } of this.#projects) this.#folders.request(id);
	}

	/**
	 * Makes sure an agent knows the memories before it starts. A Project that has some brings them along in its folder, so then
	 * the engine is set up without asking. An agent without its memory is still better than one that never starts.
	 */
	async #prepareMemory(project: Project) {
		const { memory } = this;
		if (!memory) return;
		const get = async () => {
			if (!memory.isOn && memory.isUsedIn(project)) await this.setUpMemory();
			await memory.ready(project);
		};
		await Promise.race([
			get().catch(() => {}),
			new Promise((resolve) => setTimeout(resolve, MEMORY_PATIENCE)),
		]);
	}

	/** Claude's best model goes through Claude's own notes, in a Thread the user can follow. */
	async syncMemory(projectId: string, bestPractices: boolean) {
		const memory = this.#memory();
		const project = this.#project(projectId);
		if (this.#signedIn.claude === false) {
			throw refuse("Claude isn’t signed in, and its notes need Claude.");
		}
		await plainly(memory.setUp());
		const notes = await plainly(memory.freshNotes(project));
		if (notes.length === 0) throw refuse("There are no new notes.");
		const claude = this.#models.filter(({ provider }) => provider === "claude");
		const model =
			claude.find(({ id }) => id === "opus") ??
			claude.find(({ id }) => id.includes("opus")) ??
			claude[0];
		const thread = this.#newThread({
			projectId,
			title: "Go through Claude’s notes",
			provider: "claude",
			accessMode: "auto",
			...this.#fit({ model: model?.id ?? "opus", effort: "high", fast: false }),
		});
		await this.store.saveThread(thread);
		await memory.beginSync(project, thread.id, notes, bestPractices);
		await this.#deliver(thread.id, {
			text: `Go through the ${notes.length} notes Claude wrote down about this Project, and suggest what every agent should remember. Start with memory_notes, which explains how.`,
			images: [],
		});
		return { threadId: thread.id };
	}

	async memoryDraft(projectId: string) {
		return this.#memory().draft(this.#project(projectId));
	}

	async acceptMemories({
		id,
		...choice
	}: {
		id: string;
		without: string[];
		restored: string[];
	}) {
		const project = this.#project(id);
		const threadId = this.#memory().syncThread(project);
		await plainly(this.#memory().accept(project, choice));
		await this.#settleOnceDone(threadId);
	}

	async discardMemories(projectId: string) {
		const project = this.#project(projectId);
		const threadId = this.#memory().syncThread(project);
		await plainly(this.#memory().discard(project));
		await this.#settleOnceDone(threadId);
	}

	/** The user already decided about its suggestions, so there's nothing left to do in this Thread. */
	async #settleOnceDone(id: string | undefined) {
		const thread = id && this.#threads.get(id);
		if (!thread || thread.settledAt) return;
		if (isBusy(thread)) this.#settling.add(thread.id);
		else await this.settle(thread.id, true);
	}

	async searchMemory(projectId: string, query: string) {
		return plainly(this.#memory().search(this.#project(projectId), query, 6));
	}

	async memoryLinks(projectId: string) {
		return plainly(this.#memory().links(this.#project(projectId)));
	}

	async readMemory(projectId: string, path: string) {
		return plainly(this.#memory().read(this.#project(projectId), path));
	}

	async saveMemory({
		id,
		...memory
	}: {
		id: string;
		path?: string;
		title: string;
		kind: MemoryKind;
		text: string;
	}) {
		await plainly(this.#memory().write(this.#project(id), memory));
	}

	async rewriteMemory(
		{ id, wish, ...text }: { id: string; wish: string } & Text,
		signal?: AbortSignal,
	) {
		const memory = this.#memory();
		const project = this.#project(id);
		// Small and quick is enough for one text.
		const quick = ["sonnet", "haiku", "luna", "hydrogen"];
		const usable = this.#models.filter(
			({ provider }) => this.#signedIn[provider] !== false,
		);
		const model =
			quick
				.map((name) => usable.find((candidate) => candidate.id.includes(name)))
				.find(Boolean) ?? usable[0];
		if (!model) throw refuse("No agent is signed in.");
		return plainly(
			rewrite(this.agents[model.provider], {
				folder: project.path,
				...this.#fit({ model: model.id, effort: "medium", fast: false }),
				tools: memory
					.toolsFor(project, "")
					.filter(({ name }) => name !== "memory_save"),
				memory: text,
				wish,
				signal,
			}),
		);
	}

	async forgetMemory(projectId: string, path: string) {
		await plainly(this.#memory().forget(this.#project(projectId), path));
	}

	uploadedFile(token: string) {
		return this.#roblox?.servedFile(token);
	}

	async setProjectPicture({ id, image }: { id: string; image: Upload | null }) {
		this.#project(id);
		const { [id]: before, ...others } = this.#pictures;
		if (image) await this.attachments.save([image]);
		this.#pictures = image ? { ...others, [id]: image.id } : others;
		await this.store.saveValue("projectPictures", this.#pictures);
		this.#changed.request();
		if (before && before !== image?.id) await this.attachments.remove([before]);
	}

	/** Takes a Project out of the app. Nothing is deleted: opening its folder again brings everything back. */
	async removeProject(id: string) {
		const project = this.#project(id);
		const own = () =>
			[...this.#threads.values()].filter(({ projectId }) => projectId === id);
		const isActive = (thread: SavedThread) =>
			isBusy(thread) || thread.status === "waiting";
		for (const thread of own()) {
			if (isActive(this.#get(thread.id))) {
				await this.stop(thread.id).catch(() => {});
			}
		}
		// What they did last is still written down.
		const since = Date.now();
		while (own().some(isActive) && Date.now() - since < STOPS_WITHIN) {
			await Bun.sleep(50);
		}
		for (const { id } of own()) {
			clearTimeout(this.#timers.get(id));
			const live = await this.#live.get(id);
			if (live) {
				clearTimeout(live.closing);
				live.session?.close();
				live.session = undefined;
			}
			if (isActive(this.#get(id))) this.#setStatus(id, "idle");
		}
		this.#projects = this.#projects.filter((one) => one.id !== id);
		this.#removed = [...this.#removed, project];
		await this.store.saveRemoved(this.#removed);
		this.#folders.forget(id);
		this.#room?.forget(id);
		this.#designUse.delete(id);
		this.#roblox?.hideProject(id);
		this.#schedules.settingsChanged();
		this.#changed.request();
	}

	/** Throws when there's no such Project. */
	folderOf(id: string) {
		return this.#project(id).path;
	}

	/** What the editor needs to know about a Thread. */
	threadNamed(id: string) {
		const thread = this.#threads.get(id);
		return thread && { title: thread.title, provider: thread.provider };
	}

	async studioOutput(projectId: string) {
		return (await this.#roblox?.output(projectId)) ?? null;
	}

	async openScript(projectId: string, path: string, line: number) {
		if (!this.#roblox) throw noRoblox();
		await plainly(this.#roblox.openScript(projectId, path, line));
	}

	/** Answers with what it already knows, and looks again for the next time. */
	async skills(projectId: string, provider: Provider): Promise<Skill[]> {
		const found = await this.#ownSkills(projectId, provider);
		const names = new Set(found.map(({ name }) => name));
		return [...appSkills.filter(({ name }) => !names.has(name)), ...found];
	}

	async #ownSkills(projectId: string, provider: Provider) {
		const project = this.#projects.find(({ id }) => id === projectId);
		if (!project) throw missing("Project");
		const key = `${provider}:${project.path}`;
		const known = this.#skills.get(key);
		if (known && Date.now() - known.at < SKILLS_FRESH) return known.found;
		const found = this.agents[provider].skills(project.path);
		if (!known) {
			this.#skills.set(key, { at: Date.now(), found });
			found.catch(() => this.#skills.delete(key));
			return found;
		}
		this.#skills.set(key, { at: Date.now(), found: known.found });
		found.then(
			() => this.#skills.set(key, { at: Date.now(), found }),
			() => {},
		);
		return known.found;
	}

	async servers(projectId: string, provider: Provider) {
		const { path } = this.#project(projectId);
		const found =
			(await plainly(
				this.agents[provider].servers?.(path) ?? Promise.resolve([]),
			)) ?? [];
		const replaced = new Set(
			studioServers(provider, path, this.#roblox !== undefined),
		);
		const names = new Set(found.map(({ name }) => name));
		const brought = Object.keys(
			this.blenderMcp?.forAgent(provider, path) ?? {},
		).filter((name) => !names.has(name));
		const fastsh = new Set(this.fastsh?.names(provider, path));
		return [
			...found.map((server) => ({
				...server,
				...(replaced.has(server.name) && { isReplaced: true }),
				...(fastsh.has(server.name) && { isFastsh: true }),
			})),
			...brought.map((name) => ({
				name,
				source: "personal" as const,
				isFromApp: true,
			})),
			// One that isn't there right now can still be turned on again.
			...this.#settings.disabledServers[provider]
				.filter((name) => !names.has(name) && !brought.includes(name))
				.map((name) => ({ name, source: "personal" as const })),
		];
	}

	// fastsh

	/** Whether agents of this Provider get it. Without a choice, it's as the user set the Provider up. */
	#hasFastsh(provider: Provider, folder?: string) {
		const { fastsh, disabledServers } = this.#settings;
		const names = this.fastsh?.names(provider, folder) ?? [];
		return (
			fastsh[provider] ??
			names.some((name) => !disabledServers[provider].includes(name))
		);
	}

	// Feedback about the app

	picturePath(picture: PictureRef) {
		return plainly(
			pathOf(this.attachments, picture, join(tmpdir(), "kubyx-studio")),
		);
	}

	async savePicture({ name, ...picture }: PictureRef & { name: string }) {
		return plainly(
			this.picturePath(picture).then((path) =>
				saveIn(exportFolder(), name, path),
			),
		);
	}

	async feedback() {
		return this.#feedback.list();
	}

	writeFeedback(kind: FeedbackKind, text: string) {
		return this.#feedback.fromUser(kind, text);
	}

	removeFeedback(id?: string) {
		return this.#feedback.remove(id);
	}

	/** Into the folder where people look for files first. */
	async exportFeedback() {
		return plainly(
			this.#feedback.export(exportFolder()).then((path) => ({ path })),
		);
	}

	async fastshStatus(): Promise<FastshStatus> {
		if (!this.fastsh) throw refuse("fastsh isn’t available here.");
		const status = await this.fastsh.status((provider) =>
			this.#hasFastsh(provider),
		);
		return {
			...status,
			hasProvider: {
				...perProvider((provider) => this.#signedIn[provider] !== false),
			},
		};
	}

	async useFastsh(provider: Provider, isOn: boolean) {
		const { fastsh, disabledServers } = this.#settings;
		const names = new Set(this.fastsh?.names(provider));
		await this.changeSettings({
			fastsh: { ...fastsh, [provider]: isOn },
			// From now on, only the choice above counts.
			disabledServers: {
				...disabledServers,
				[provider]: disabledServers[provider].filter(
					(name) => !names.has(name),
				),
			},
		});
	}

	async *installFastsh(signal: AbortSignal) {
		if (!this.fastsh) throw refuse("fastsh isn’t available here.");
		const wasThere = this.fastsh.path() !== null;
		for await (const event of this.fastsh.install(signal)) {
			if (event.type === "end" && event.isDone) {
				// Whoever installs it here wants to use it. An update changes nothing about who does.
				if (!wasThere) {
					const { fastsh } = this.#settings;
					await this.changeSettings({
						fastsh: { ...perProvider(() => true), ...fastsh },
					});
				} else void this.#restartIdle();
			}
			yield event;
		}
	}

	// Threads

	async startThread({
		projectId,
		text,
		images,
		model,
		effort,
		fast,
		accessMode,
		playtest,
		work,
		designs,
		isOnce = false,
		agent = this.#settings.agent,
	}: StartThread) {
		if (!this.#projects.some(({ id }) => id === projectId)) {
			throw missing("Project");
		}
		const thread = this.#newThread({
			projectId,
			title: text.trim()
				? toTitle(text)
				: (playtest?.title ??
					work?.[0]?.title ??
					designs?.[0]?.title ??
					toTitle(text)),
			provider: this.#model(model)?.provider ?? "claude",
			agent,
			accessMode,
			...this.#fit({ model, effort, fast }),
		});
		await this.store.saveThread(thread);
		if (!isOnce) {
			await this.changeSettings({ model, effort, fast, accessMode });
		}
		await this.#deliver(
			thread.id,
			toMessage({
				text,
				images: await this.attachments.save(images),
				playtest,
				work,
				designs,
			}),
		);
		void this.#nameByContent(thread.id, thread.title, text);
		return { id: thread.id };
	}

	/** The model for short texts, or another small one while its Provider isn't signed in. */
	#writer(projectId: string) {
		const { textModel, textEffort, textFast } = this.#settings;
		const usable = this.#models.filter(
			({ provider }) => this.#signedIn[provider] !== false,
		);
		const chosen = usable.find(({ id }) => id === textModel);
		const model =
			chosen ?? usable.find(({ id }) => /haiku|luna|hydrogen/.test(id));
		const project = this.#projects.find(({ id }) => id === projectId);
		if (!model || !project) return undefined;
		return {
			provider: this.agents[model.provider],
			folder: project.path,
			...this.#fit({
				model: model.id,
				effort: chosen ? textEffort : "low",
				fast: chosen ? textFast : false,
			}),
		};
	}

	/** Until then, a Thread is called like the beginning of its first message. */
	async #nameByContent(id: string, before: string, text: string) {
		const writer = this.#writer(this.#get(id).projectId);
		const plain = toPlainText(text).trim();
		if (!writer || !plain) return;
		const title = await writeTitle(writer, {
			text: plain,
			instructions: this.#settings.titleInstructions,
		}).catch(() => undefined);
		// The user may have named it meanwhile, or removed it.
		if (title && this.#threads.get(id)?.title === before) {
			this.#update(id, { title });
		}
	}

	async retitle(id: string) {
		const writer = this.#writer(this.#get(id).projectId);
		if (!writer) throw refuse("No agent that could name it is signed in.");
		const { items } = await this.#open(id);
		const asked = items.flatMap((item) =>
			item.kind === "user" ? toPlainText(item.text) : [],
		);
		// What it began with, and where it went.
		const text = [...new Set([...asked.slice(0, 2), ...asked.slice(-3)])];
		const title = await plainly(
			writeTitle(writer, {
				text: text.join("\n\n"),
				instructions: this.#settings.titleInstructions,
			}),
		);
		if (!title) throw refuse("No good name came to mind. Try again.");
		this.#update(id, { title });
	}

	#suggest(live: Live, text: string | null) {
		if (live.suggestion === text) return;
		live.suggestion = text;
		live.channel.send({ type: "suggestion", text });
	}

	/** For Providers that don't suggest anything themselves. */
	async #suggestNext(
		{ id, projectId, provider, origin }: SavedThread,
		live: Live,
	) {
		if (!this.#settings.suggestPrompts) return;
		if (provider === "claude" || origin !== "user") return;
		const last = (kind: "user" | "agent") => {
			const item = live.items.findLast((other) => other.kind === kind);
			return item && "text" in item ? toPlainText(String(item.text)) : "";
		};
		const [asked, answered] = [last("user"), last("agent")];
		const writer = this.#writer(projectId);
		if (!writer || !answered) return;
		const turn = live.turnStartedAt;
		const text = await suggestNext(writer, { asked, answered }).catch(
			() => null,
		);
		const thread = this.#threads.get(id);
		if (!thread || isBusy(thread) || live.turnStartedAt !== turn) return;
		this.#suggest(live, text);
	}

	#newThread(
		about: Pick<
			SavedThread,
			| "projectId"
			| "title"
			| "provider"
			| "model"
			| "effort"
			| "fast"
			| "accessMode"
		> &
			Partial<SavedThread>,
	): SavedThread {
		const now = Date.now();
		const project = this.#projects.find(({ id }) => id === about.projectId);
		const thread: SavedThread = {
			id: newId(),
			parentId: null,
			origin: "user",
			forkedFrom: null,
			agent: "plain",
			leads: false,
			alone: false,
			alert: null,
			owesReport: false,
			sessionId: null,
			branch: project ? readBranch(project.path) : null,
			status: "idle",
			statusSince: now,
			reason: null,
			resumeAt: null,
			settledAt: null,
			queued: null,
			activity: null,
			trail: null,
			goal: null,
			tokens: 0,
			tokenLimit: 200_000,
			cacheUntil: null,
			createdAt: now,
			...about,
		};
		this.#threads.set(thread.id, thread);
		return thread;
	}

	async send({
		id,
		text,
		images,
		mode,
		replyTo,
		playtest,
		work,
		designs,
		shorten,
	}: Send) {
		const thread = this.#get(id);
		if (thread.origin === "subagent") {
			throw refuse("This agent only talks to the one that started it.");
		}
		const message = toMessage({
			text,
			images: await this.attachments.save(images),
			replyTo,
			playtest,
			work,
			designs,
		});
		if (thread.owesReport) {
			(await this.#open(id)).fromUser.push(toPlainText(text).slice(0, 1000));
		}
		const mustWait = thread.reason === "limit";
		if (mustWait || (mode === "queue" && isBusy(thread))) {
			this.#update(id, { queued: message, settledAt: null });
			await this.#passComments(id, message, true);
			return;
		}
		if (!isBusy(thread)) this.#sinceTrail.set(id, 0);
		// Something new begins. What's over doesn't stay beside it.
		if (!isBusy(thread) && thread.trail && isOver(thread.trail)) {
			this.#update(id, { trail: null });
		}
		await this.#deliver(id, message, { shorten });
	}

	/** What the agent hasn't read goes back to the user. */
	async withdraw(id: string, itemId: string) {
		const live = await this.#open(id);
		const item = live.items.find((other) => other.id === itemId);
		if (item?.kind !== "user" || !item.isUnread) return null;
		if (!(await live.session?.withdraw?.(itemId))) return null;
		this.#remove(live, [itemId]);
		await this.#passComments(id, item, false);
		return toMessage(item);
	}

	async endGoal(id: string) {
		await this.#setGoal(id, null);
	}

	async #setGoal(id: string, text: string | null) {
		const live = await this.#open(id);
		const session = this.#session(id, live);
		if (!session.setGoal) throw refuse("This agent has no goals.");
		await session.setGoal(text);
	}

	async hurry(id: string, itemId: string) {
		const live = await this.#open(id);
		const item = live.items.find((other) => other.id === itemId);
		if (item?.kind !== "user" || !item.isUnread) return false;
		return (await live.session?.hurry?.(itemId)) ?? false;
	}

	/** Messages that were never read wait above the message box, so stopping loses none of them. */
	#keepUnread(id: string, live: Live, items: UserItem[]) {
		if (items.length === 0) return;
		this.#remove(
			live,
			items.map((item) => item.id),
		);
		const { queued } = this.#get(id);
		this.#update(id, {
			queued: joined([...items.map(toMessage), ...(queued ? [queued] : [])]),
		});
	}

	#unread = ({ items }: Live) =>
		items.filter(
			(item): item is UserItem => item.kind === "user" && !!item.isUnread,
		);

	/** The item where a turn ends that this message or outcome belongs to. */
	#endOf(items: Item[], itemId: string) {
		const at = items.findIndex((item) => item.id === itemId);
		if (at < 0) throw missing("message");
		const next = items.findIndex(
			(item, index) => index > at && item.kind === "user" && !item.steered,
		);
		return next < 0 ? items.length : next;
	}

	async fork(id: string, itemId: string) {
		const thread = this.#get(id);
		const project = this.#project(thread.projectId);
		const { fork } = this.agents[thread.provider];
		const live = await this.#open(id);
		const end = this.#endOf(live.items, itemId);
		const next = live.items[end];
		if (!fork || !thread.sessionId || thread.origin === "subagent") {
			throw refuse("This conversation can’t be forked.");
		}
		if (!next && (isBusy(thread) || isPaused(thread))) {
			throw refuse("Wait until the agent is done.");
		}
		const copy = await plainly(
			fork.call(
				this.agents[thread.provider],
				project.path,
				thread.sessionId,
				next ? toCut(next) : null,
			),
		);
		const { title, provider, model, effort, fast, accessMode, agent } = thread;
		const forked = this.#newThread({
			agent,
			projectId: project.id,
			forkedFrom: id,
			title,
			provider,
			model,
			effort,
			fast,
			accessMode,
			sessionId: copy.sessionId,
			tokens: copy.tokens ?? (next ? 0 : thread.tokens),
			tokenLimit: thread.tokenLimit,
		});
		await this.store.saveThread(forked);
		await this.store.saveItems(
			forked.id,
			live.items.slice(0, end).map((item) => ({ ...item, id: newId() })),
		);
		this.#changed.request();
		return { id: forked.id };
	}

	/** Everything since a message, and what sub-agents did meanwhile. */
	async #since(id: string, itemId: string) {
		const thread = this.#get(id);
		const live = await this.#open(id);
		const index = live.items.findIndex((item) => item.id === itemId);
		const item = live.items[index];
		if (item?.kind !== "user") throw missing("message");
		// Codex can only go back to where a turn began.
		if (item.steered && thread.provider === "codex") {
			throw refuse("Codex can’t go back to the middle of a turn.");
		}
		const items = live.items.slice(index);
		const all = [id];
		const others: Item[] = [];
		for (const one of all) {
			for (const child of this.#childrenOf(one)) {
				all.push(child.id);
				const { items: theirs } = await this.#open(child.id);
				others.push(...theirs.filter(({ at }) => at >= item.at));
			}
		}
		return {
			live,
			item,
			items,
			changes: [...items, ...others],
			agents: this.#childrenOf(id).filter(
				({ createdAt }) => createdAt >= item.at,
			),
		};
	}

	async rewindPlan(id: string, itemId: string): Promise<RewindPlan> {
		const project = this.#project(this.#get(id).projectId);
		const { changes, agents } = await this.#since(id, itemId);
		const files = await planUndo(project.path, changes);
		return {
			files: files.map(({ path, canUndo }) => ({ path, canUndo })),
			hasMore: changes.some(
				(item) =>
					item.kind === "step" &&
					(item.action.type === "command" ||
						(item.action.type === "studio" && !looking.has(item.action.tool))),
			),
			agents: agents.length,
		};
	}

	async rewind(id: string, itemId: string, undoFiles: boolean) {
		const thread = this.#get(id);
		const project = this.#project(thread.projectId);
		const provider = this.agents[thread.provider];
		if (thread.origin === "subagent") {
			throw refuse("This agent only talks to the one that started it.");
		}
		if (thread.status !== "idle" && thread.status !== "done") {
			// Nothing may change while files go back.
			await this.stop(id);
			await this.#untilOver(id);
		}
		const { live, item, items, changes, agents } = await this.#since(
			id,
			itemId,
		);
		const isFirst = items.length === live.items.length;
		const copy =
			isFirst || !thread.sessionId
				? { sessionId: null, tokens: 0 }
				: await plainly(
						provider.fork?.(project.path, thread.sessionId, toCut(item)) ??
							Promise.reject(new Error("This conversation can’t go back.")),
					);
		if (undoFiles) {
			await plainly(
				planUndo(project.path, changes).then((files) =>
					undo(project.path, files),
				),
			);
		}
		clearTimeout(live.closing);
		live.session?.close();
		live.session = undefined;
		for (const agent of agents) await this.deleteThread(agent.id);
		this.#remove(
			live,
			items.map((other) => other.id),
		);
		this.#suggest(live, null);
		this.#update(id, {
			sessionId: copy.sessionId,
			tokens: copy.tokens ?? 0,
			settledAt: null,
			status: "idle",
		});
		await this.store.deleteValue(contextKey(id));
		const kept = new Set(item.images.map((image) => image.id));
		await this.#removePictures(
			picturesIn(items).filter((picture) => !kept.has(picture)),
		);
		return toMessage(item);
	}

	/** Stopping takes a moment. */
	async #untilOver(id: string) {
		for (let tries = 0; tries < 100; tries += 1) {
			const { status } = this.#get(id);
			if (status === "idle" || status === "done") return;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		throw refuse("The agent didn’t stop. Try again in a moment.");
	}

	/** Forked Threads can show the same ones. */
	async #removePictures(pictures: string[]) {
		const unused = await this.store.unused(pictures);
		await this.attachments.remove(unused);
		await this.pages?.remove(unused);
	}

	/** Keeps what fills the context, so it's there after the agent closed. */
	async #measure(id: string, live: Live) {
		const context = await live.session?.context?.().catch(() => null);
		if (context && this.#threads.has(id)) {
			await this.store.saveValue(contextKey(id), context);
		}
		return context ?? null;
	}

	async context(id: string): Promise<ContextUsage | null> {
		const { tokens, tokenLimit, sessionId, provider, projectId, origin } =
			this.#get(id);
		if (tokens === 0) return null;
		const live = await this.#open(id);
		const saved = await this.store.value<ContextUsage>(contextKey(id));
		// Nothing changed since its last turn ended.
		if (saved && !isBusy(this.#get(id))) return saved;
		const known =
			(await Promise.race([
				this.#measure(id, live),
				new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
			])) ?? saved;
		if (known) return known;
		const history =
			sessionId && origin !== "subagent"
				? await this.agents[provider]
						.history?.(this.#project(projectId).path, sessionId)
						.catch(() => null)
				: null;
		return estimateContext(
			history?.turns ?? fromItems(live.items),
			tokens,
			tokenLimit,
		);
	}

	async threadDetails(id: string): Promise<ThreadDetails> {
		const thread = this.#get(id);
		const project = this.#project(thread.projectId);
		const { items } = await this.#open(id);
		const history =
			thread.sessionId && thread.origin !== "subagent"
				? await this.agents[thread.provider]
						.history?.(project.path, thread.sessionId)
						.catch(() => null)
				: null;
		return {
			folder: project.path,
			sessionId: thread.origin === "subagent" ? null : thread.sessionId,
			instructions: history?.instructions ?? [],
			turns: history?.turns ?? fromItems(items),
			isPartial: !history,
		};
	}

	async threadTools(id: string): Promise<ToolGroup[]> {
		const { sessionId, origin, provider, projectId } = this.#get(id);
		const project = this.#project(projectId);
		if (origin === "subagent") return [];
		const own = this.#toolsFor(id, project);
		const tools = sessionId
			? await plainly(
					this.agents[provider].tools?.(project.path, sessionId) ??
						Promise.resolve([]),
				)
			: [];
		if (own.length > 0 && !tools.some(({ name }) => name === APP_NAME)) {
			tools.push({
				name: APP_NAME,
				tools: own.map(({ name, description, input }) => ({
					name,
					about: description,
					input: toJson(z.toJSONSchema(z.object(input))),
				})),
			});
		}
		return tools;
	}

	async unqueue(id: string, send: boolean) {
		const { queued } = this.#get(id);
		this.#update(id, { queued: null });
		if (send && queued) await this.#deliver(id, queued);
		else if (queued) await this.#passComments(id, queued, false);
	}

	/** Stops the agent, and everything it started. */
	async stop(id: string) {
		const thread = this.#get(id);
		if (thread.alone) this.setAlone(id, false);
		for (const child of this.#childrenOf(id)) {
			if (child.origin !== "delegate") continue;
			this.#update(child.id, { owesReport: false });
			if (child.status !== "idle" && child.status !== "done") {
				await this.stop(child.id);
			}
		}
		const live = await this.#open(id);
		this.#roblox?.stop(id);
		this.#soundRoom?.stopThread(id);
		this.#dropQuestions(id, live);
		const back: UserItem[] = [];
		for (const item of this.#unread(live)) {
			const isBack = await live.session?.withdraw?.(item.id).catch(() => false);
			if (isBack) back.push(item);
		}
		this.#keepUnread(id, live, back);
		if (live.isAnswerDue) {
			live.isAnswerDue = false;
			this.#note(id, live, "stopped");
			this.#setStatus(id, "idle");
			this.#report(thread, live, "stopped");
			return;
		}
		if (thread.status !== "waiting") {
			await live.session?.stop();
			return;
		}
		clearTimeout(this.#timers.get(id));
		this.#setStatus(id, "idle");
		if (thread.reason === "limit") {
			// Nobody has to wait for it anymore.
			this.#report(thread, live, "stopped");
			return;
		}
		await live.session?.stop();
		this.#note(id, live, "stopped");
	}

	async shorten(id: string) {
		const thread = this.#get(id);
		if (thread.status !== "idle" && thread.status !== "done") {
			throw refuse("Wait until the agent is done.");
		}
		if (!thread.sessionId) throw refuse("There’s nothing to shorten yet.");
		const live = await this.#open(id);
		live.turnStartedAt = Date.now();
		this.#setStatus(id, "working");
		this.#session(id, live).shorten();
	}

	async answer(id: string, approvalId: string, answer: Answer) {
		const live = await this.#open(id);
		const asked = live.asking.find(
			({ approval }) => approval.id === approvalId,
		);
		this.#answer(id, live, approvalId, answer);
		if (asked?.isLater) await this.#tell(id, SKIPPED);
	}

	async reply(id: string, approvalId: string, answers: string[]) {
		this.#answer(id, await this.#open(id), approvalId, answers);
	}

	#answer(
		id: string,
		live: Live,
		approvalId: string,
		answer: Answer | string[],
	) {
		const index = live.asking.findIndex(
			({ approval }) => approval.id === approvalId,
		);
		const [asked] = index < 0 ? [] : live.asking.splice(index, 1);
		if (!asked) {
			if (typeof answer === "string") live.session?.answer(approvalId, answer);
			return;
		}
		live.approval = null;
		live.channel.send({ type: "approval", approval: null });
		this.#setStatus(id, "working");
		asked.resolve(answer);
		this.#showQuestion(id, live);
	}

	/** What was refused while the user is away, so each kind is only told once. */
	readonly #refused = new Map<string, Set<string>>();

	/** The user may still be near, and one click now can save a whole night. */
	#sayRefused(id: string, what: string) {
		const root = this.#rootOf(id);
		const known = this.#refused.get(root.id) ?? new Set();
		this.#refused.set(root.id, known);
		if (known.has(what)) return;
		known.add(what);
		const names: Record<string, string> = {
			studio_publish: "Publishing the game",
			open_cloud_invoke: "A change to your game or account on Roblox",
			command: "A command",
			edit: "Changing a file",
			web: "Opening a website",
		};
		this.#update(root.id, {
			alert: {
				id: newId(),
				title: "Something needs your yes",
				text: `${names[what] ?? `“${what.replace(/^studio_/, "")}”`} was refused in “${this.#get(id).title}”, because the agent works alone. Give the Thread Full Access, or say that you’re back.`,
			},
		});
	}

	/** Asks the user before one of the app's own tools does something. */
	async #ask(
		id: string,
		tool: string,
		input: string,
		server = "Roblox Studio",
	) {
		const live = await this.#open(id);
		// Players get it at once, so one yes is only for one time.
		const isEachTime = tool === "studio_publish";
		if (!isEachTime && live.allowed.has(tool)) return;
		if (this.#rootOf(id).alone) {
			this.#sayRefused(id, tool);
			throw new Error(
				"The user is away, so nobody can allow this now. Go on with everything else, and say at the end what you left out.",
			);
		}
		const answer = await this.#waitForUser(id, live, {
			request: {
				type: "tool",
				name: tool.replace(/^studio_/, ""),
				server,
				input: input.slice(0, 20_000),
			},
			canAlwaysAllow: !isEachTime,
		});
		if (answer === "always") live.allowed.add(tool);
		if (answer === "deny") throw new Error(NOT_ALLOWED);
	}

	#waitForUser(id: string, live: Live, approval: Omit<Approval, "id">) {
		return new Promise<Answer | string[]>((resolve) => {
			live.asking.push({ approval: { id: newId(), ...approval }, resolve });
			this.#showQuestion(id, live);
		});
	}

	/** What the user answered, or what the agent is told instead. */
	async #askUser(id: string, questions: Question[]) {
		if (this.#rootOf(id).alone) return AWAY;
		const answer = await this.#waitForUser(id, await this.#open(id), {
			request: { type: "question", questions },
			canAlwaysAllow: false,
		});
		return typeof answer === "string" ? SKIPPED : answer;
	}

	/** The agent asked without waiting. What the user chooses is sent to it as a message. */
	#askLater(id: string, live: Live, questions: Question[]) {
		const { origin, parentId } = this.#get(id);
		if (origin === "delegate" && parentId && this.#threads.has(parentId)) {
			this.#askLeader(id, parentId, live, questions);
			return;
		}
		if (this.#rootOf(id).alone) {
			this.#put(id, live, {
				id: newId(),
				kind: "step",
				at: Date.now(),
				status: "skipped",
				action: { type: "ask", questions },
			});
			void this.#tell(id, AWAY);
			return;
		}
		const step = {
			id: newId(),
			kind: "step",
			at: Date.now(),
		} as const;
		this.#put(id, live, {
			...step,
			status: "needs-you",
			action: { type: "ask", questions },
		});
		live.asking.push({
			isLater: true,
			approval: {
				id: newId(),
				request: { type: "question", questions },
				canAlwaysAllow: false,
			},
			resolve: (answer) => {
				const answers = typeof answer === "string" ? undefined : answer;
				this.#put(id, live, {
					...step,
					status: answers ? "done" : "skipped",
					endedAt: Date.now(),
					action: { type: "ask", questions, answers },
				});
				if (!answers) return;
				const lines = questions.map(
					({ question }, index) => `“${question}” ${answers[index] ?? ""}`,
				);
				void this.#tell(id, `The user answered:\n${lines.join("\n")}`);
			},
		});
		this.#showQuestion(id, live);
	}

	/** A Delegate never holds the user up. The agent that gave it the task answers. */
	#askLeader(id: string, parentId: string, live: Live, questions: Question[]) {
		const at = Date.now();
		this.#put(id, live, {
			id: newId(),
			kind: "step",
			at,
			endedAt: at,
			status: "done",
			action: { type: "ask", questions, isForAgent: true },
		});
		live.openQuestions.push(...questions);
		// The answer may start it again, and then it reports once more.
		this.#update(id, { owesReport: true });
		void this.#tell(parentId, toDelegateQuestion(this.#get(id), questions));
	}

	#showQuestion(id: string, live: Live) {
		const [next] = live.asking;
		if (!next || live.approval) return;
		live.approval = next.approval;
		live.channel.send({ type: "approval", approval: next.approval });
		this.#setStatus(id, "needs-you");
	}

	#dropQuestions(id: string, live: Live) {
		for (const { approval } of [...live.asking]) {
			this.#answer(id, live, approval.id, "deny");
		}
	}

	async settle(id: string, settled: boolean) {
		const thread = this.#get(id);
		if (settled && isBusy(thread)) return;
		this.#update(id, {
			settledAt: settled ? Date.now() : null,
			// Bringing one back starts its days again.
			...(!settled && { statusSince: Date.now() }),
			...(thread.status === "done" && { status: "idle" }),
		});
	}

	async seen(id: string) {
		if (this.#get(id).status === "done") this.#update(id, { status: "idle" });
	}

	async unsee(id: string) {
		if (this.#get(id).status === "idle") this.#update(id, { status: "done" });
	}

	async reloadThread(id: string) {
		const thread = this.#get(id);
		const project = this.#project(thread.projectId);
		if (isBusy(thread) || thread.status === "waiting") {
			throw refuse("Wait until the agent is done, or stop it.");
		}
		const live = await this.#open(id);
		clearTimeout(live.closing);
		live.session?.close();
		live.session = undefined;
		this.#skills.delete(`${thread.provider}:${project.path}`);
		await plainly(
			this.agents[thread.provider].reload?.(project.path) ?? Promise.resolve(),
		);
	}

	async transcript(id: string) {
		const { items } = await this.#open(id);
		const { title, provider } = this.#get(id);
		const names = { claude: "Claude", codex: "Codex", gemini: "Gemini" };
		const parts = items.flatMap((item) => {
			if (item.kind === "user") return `**You**\n\n${toPlainText(item.text)}`;
			if (item.kind === "agent")
				return `**${names[provider]}**\n\n${item.text}`;
			return [];
		});
		return [`# ${title}`, ...parts].join("\n\n");
	}

	async deleteThread(id: string) {
		const thread = this.#get(id);
		if (isBusy(thread) || thread.status === "waiting") {
			// Whatever happens, nothing may keep running without its Thread.
			await this.stop(id).catch(() => {});
		}
		const project = this.#projects.find(({ id }) => id === thread.projectId);
		if (
			project &&
			this.memory?.syncThread(project) === id &&
			!this.memory.isComplete(project, id)
		) {
			await this.memory.discard(project);
		}
		const all = [id];
		for (const one of all) {
			all.push(...this.#childrenOf(one).map((child) => child.id));
		}
		const pictures: string[] = [];
		for (const one of all) {
			await this.store.deleteValue(contextKey(one));
			await this.#images.forget(one);
			this.#workflows.forgetThread(one);
			const live = await this.#open(one);
			clearTimeout(live.closing);
			clearTimeout(this.#timers.get(one));
			live.session?.close();
			live.session = undefined;
			this.#roblox?.stop(one);
			pictures.push(...picturesIn(live.items));
		}
		for (const one of all) {
			this.#schedules.forgetThread(one);
			this.#live.delete(one);
			this.#resting.delete(one);
			this.#timers.delete(one);
			this.#settling.delete(one);
			this.#threads.delete(one);
		}
		await this.store.deleteThread(id);
		await this.#removePictures(pictures);
		this.#changed.request();
	}

	async rename(id: string, title: string) {
		this.#get(id);
		this.#update(id, { title });
	}

	async configure(id: string, preferences: Partial<Preferences>) {
		await this.#configure(id, preferences);
		// What someone else chose for a Delegate says nothing about the next Thread.
		if (this.#get(id).origin === "user") await this.changeSettings(preferences);
	}

	async #configure(id: string, preferences: Partial<Preferences>) {
		const thread = this.#get(id);
		const next = { ...thread, ...preferences };
		const provider = this.#model(next.model)?.provider;
		if (provider && provider !== thread.provider) {
			throw refuse("A Thread stays with its Provider. Start a new one.");
		}
		const { accessMode } = next;
		const { model, effort, fast } = this.#fit(next);
		this.#update(id, { model, effort, fast, accessMode });
		const live = await this.#live.get(id);
		await live?.session?.configure({ model, effort, fast, accessMode });
	}

	async changeSettings(settings: Partial<Settings>) {
		const next = { ...this.#settings, ...settings };
		const active = this.#activeModels(next);
		if (this.#models.length > 0 && active.length === 0) {
			throw refuse("Keep at least one model.");
		}
		if (next.hiddenModels.includes(next.model)) {
			const provider = this.#model(next.model)?.provider;
			const other =
				active.find((model) => model.provider === provider) ?? active[0];
			next.model = other?.id ?? next.model;
		}
		this.#settings = { ...next, ...this.#fit(next) };
		if (
			settings.disabledServers ||
			settings.fastsh ||
			settings.blender !== undefined ||
			settings.autoFeedback !== undefined ||
			settings.images !== undefined ||
			settings.emojis !== undefined
		) {
			void this.#restartIdle();
		}
		useBlender(this.#settings.blender);
		this.#roblox?.setLimits(this.#settings);
		await this.store.saveValue("settings", this.#settings);
		this.#schedules?.settingsChanged();
		this.#stayAwake();
		this.#settleOld();
		this.#changed.request();
	}

	/** Agents that aren't working start again with their next message, with what's set by then. */
	async #restartIdle() {
		for (const [id, opening] of this.#live) {
			const live = await opening;
			const thread = this.#threads.get(id);
			if (!thread || isBusy(thread) || isPaused(thread)) continue;
			live.session?.close();
			live.session = undefined;
		}
	}

	#activeModels({ hiddenModels } = this.#settings) {
		return this.#models.filter(({ id }) => !hiddenModels.includes(id));
	}

	#model(id: string): Model | undefined {
		return this.#models.find((model) => model.id === id);
	}

	/** Not every model has every effort, or Fast. */
	#fit({ model: id, effort, fast }: Omit<Preferences, "accessMode">) {
		const model = this.#model(id);
		return {
			model: id,
			effort: fitEffort(model, effort),
			fast: fast && (model?.hasFast ?? true),
		};
	}

	// Working

	/** Gives the agent a message: a new turn, or a change of course in the current one. */
	async #deliver(
		id: string,
		message: Message,
		{
			fromAgent = false,
			from,
			schedule,
			shorten = false,
		}: {
			fromAgent?: boolean;
			/** The Thread of the agent that wrote it, when that isn't the one that started this. */
			from?: { id: string; title: string };
			/** What started it by itself. */
			schedule?: { title: string; isUsers: boolean; isRequest: boolean };
			/** Older messages are summarized first. */
			shorten?: boolean;
		} = {},
	) {
		const live = await this.#open(id);
		const images = await this.attachments.load(message.images);
		const playtest = message.playtest
			? await this.#playtests.toParts(message.playtest)
			: [];
		const work = message.work
			? await this.#workParts(id, this.#get(id).projectId, message.work)
			: [];
		const designs = await this.#designParts(id, message.designs ?? []);
		await this.#passComments(id, message, true);
		await this.#prepareMemory(this.#project(this.#get(id).projectId));
		const thread = this.#get(id);
		const steered = isBusy(thread);
		if (!fromAgent) this.#roblox?.heardFromUser(id);
		const itemId = newId();
		this.#put(id, live, {
			id: itemId,
			kind: "user",
			at: Date.now(),
			...toMessage(message),
			steered,
			...(fromAgent && { fromAgent }),
			...(from && { fromThread: from.id }),
			...(schedule && { fromSchedule: schedule.title }),
			// Until the agent finishes its current step.
			...(steered && live.session?.withdraw && { isUnread: true }),
		});
		this.#suggest(live, null);
		live.openQuestions = [];
		if (!steered) {
			live.turnStartedAt = Date.now();
			live.away = 0;
			this.#setStatus(id, "working");
			this.#update(id, { settledAt: null, branch: this.#branch(thread) });
		}
		const parts = [
			...(from
				? [{ type: "text" as const, text: fromThread(from.title, from.id) }]
				: []),
			...(schedule
				? [{ type: "text" as const, text: fromSchedule(schedule) }]
				: []),
			...withReply(
				await this.#withSkills(thread, toParts(message.text, images)),
				message.replyTo,
			),
			...playtest,
			...work,
			...designs,
		];
		if (shorten && !steered && thread.sessionId) {
			this.#session(id, live).shorten({ id: itemId, parts });
		} else this.#speak(id, live, { id: itemId, parts });
	}

	/** Adds the text of the app's own skills the user tagged. */
	async #withSkills(
		{ projectId, provider }: SavedThread,
		parts: AgentMessage["parts"],
	) {
		if (!parts.some(({ type }) => type === "skill")) return parts;
		const own = await this.#ownSkills(projectId, provider).catch(() => []);
		return withAppSkills(
			parts,
			own.map(({ name }) => name),
			wayOf(this.#project(projectId)),
		);
	}

	#speak(id: string, live: Live, message: AgentMessage) {
		const session = this.#session(id, live);
		// A message instead of an answer means no.
		if (live.approval && !message.isReport) {
			this.#answer(id, live, live.approval.id, "deny");
		}
		live.isAnswerDue = false;
		session.send(message);
	}

	/** The agent of a Thread, started if it isn't running. */
	#session(id: string, live: Live): AgentSession {
		clearTimeout(live.closing);
		if (live.session) return live.session;
		const thread = this.#get(id);
		const project = this.#projects.find(
			(candidate) => candidate.id === thread.projectId,
		);
		if (!project) throw missing("Project");
		const { memory } = this;
		const isSync = memory?.isSyncing(project, id) ?? false;
		const role = this.#roleOf(thread);
		let session: AgentSession | undefined;
		session = this.agents[thread.provider].open({
			folder: project.path,
			sessionId: thread.sessionId,
			model: thread.model,
			effort: thread.effort,
			fast: thread.fast,
			accessMode: thread.accessMode,
			tokenLimit: this.#limitOf(thread),
			tools: this.#toolsFor(id, project),
			language: this.#settings.language ?? "en",
			...(this.#modelRoom && !isSync && { modelWay: wayOf(project) }),
			character: role && kubyxPrompt(role, this.#settings.emojis),
			isDelegate: thread.origin === "delegate",
			...this.#serversFor(thread.provider, project),
			memory: memory?.forAgent(project),
			hasMemory: memory && (memory.isOn || memory.isUsedIn(project)),
			goal: thread.goal,
			isHelped: () => this.#isHelped(id),
			suggests: this.#settings.suggestPrompts && thread.origin === "user",
			remind: () => this.#remind(id),
			onMisuse: (tool, error) => {
				if (this.#settings.autoFeedback) {
					this.#feedback.count(id, tool, "misused", error);
				}
			},
			onEvent: (event) => {
				// An agent that was replaced has nothing more to say.
				if (live.session === session || !session) this.#handle(id, live, event);
			},
		});
		live.session = session;
		return session;
	}

	/** Which of the user's servers an agent doesn't get, and where its fastsh is. */
	#serversFor(provider: Provider, project: Project) {
		const { path } = project;
		const isOff =
			this.#settings.disabledServers[provider].includes(BLENDER_MCP);
		// Its tools take room in an agent's context, so nobody gets them for nothing.
		const servers =
			isOff || !this.#modelRoom || wayOf(project) === "code"
				? undefined
				: this.blenderMcp?.forAgent(provider, path);
		const names = new Set(this.fastsh?.names(provider, path));
		return {
			...(servers && { servers }),
			withoutServers: this.#settings.disabledServers[provider].filter(
				(name) => !names.has(name),
			),
			...(this.fastsh && {
				fastsh: this.#hasFastsh(provider, path) ? this.fastsh.path() : null,
			}),
		};
	}

	/** How much its model holds. It only says so after a turn, so what it said in other Threads counts until then. */
	#limitOf({ model, tokenLimit }: SavedThread) {
		return Math.max(
			tokenLimit,
			...[...this.#threads.values()]
				.filter((thread) => thread.model === model)
				.map((thread) => thread.tokenLimit),
		);
	}

	/** The Thread the user started, with everything below it. */
	#rootOf(id: string): SavedThread {
		const thread = this.#get(id);
		const parent = thread.parentId && this.#threads.get(thread.parentId);
		return parent ? this.#rootOf(parent.id) : thread;
	}

	setAlone(id: string, on: boolean) {
		this.#refused.delete(this.#rootOf(id).id);
		this.#update(this.#rootOf(id).id, { alone: on });
		this.#stayAwake();
	}

	/** The PC doesn't fall asleep while a command runs in the background or agents work, as long as nobody turned that off. */
	#stayAwake() {
		const isNeeded =
			this.#jobs.size > 0 ||
			[...this.#threads.values()].some(
				(thread) =>
					(thread.alone &&
						thread.status !== "done" &&
						thread.status !== "idle") ||
					(this.#settings.keepAwake &&
						(thread.status === "working" ||
							(thread.status === "waiting" &&
								(thread.reason !== "limit" ||
									(thread.resumeAt ?? 0) < Date.now() + AWAKE_FOR_LIMIT)))),
			);
		if (isNeeded === this.#isAwake) return;
		this.#isAwake = isNeeded;
		this.keepAwake?.(isNeeded);
	}

	#attentionHost(id: string): AttentionHost {
		return {
			notify: (title, text) =>
				this.#update(id, { alert: { id: newId(), title, text } }),
			workAlone: (on) => {
				this.setAlone(id, on);
				if (!on) return "The user is here again, and answers questions.";
				const { accessMode } = this.#get(id);
				return [
					"You're on your own now. Nothing waits for the user, and the PC stays awake.",
					accessMode !== "full" &&
						`Except this: the Access Mode is “${accessMode === "ask" ? "Ask" : "Auto"}”, so whatever needs a yes is refused right away: publishing or changing the game on Roblox itself, uploads that cost Robux, and commands that aren't clearly safe. If your work needs one of these, tell the user now, before they leave, and name it: they can give this Thread Full Access, except for publishing, which always waits for them. Without it, find another way, or leave that part for them.`,
					this.#describeLimits(),
				]
					.filter(Boolean)
					.join("\n");
			},
		};
	}

	/** What a Kubyx does in its Thread. Other agents have no role. */
	#roleOf({ agent, origin, leads }: SavedThread): KubyxRole | undefined {
		if (agent !== "kubyx") return undefined;
		return origin === "user" ? "main" : leads ? "lead" : "helper";
	}

	#toolsFor(id: string, project: Project): AgentTool[] {
		const tools = this.#workTools(id, project);
		if (!this.#settings.autoFeedback) return tools;
		const { provider, model } = this.#get(id);
		return [
			...counted(tools, (...call) => this.#feedback.count(id, ...call)),
			...(this.memory?.isSyncing(project, id)
				? []
				: [
						feedbackTool(
							(report) =>
								this.#feedback.fromAgent(id, report, { provider, model })
									?.count ?? null,
							tools.map(({ name }) => name),
						),
					]),
		];
	}

	#workTools(id: string, project: Project): AgentTool[] {
		const isSync = this.memory?.isSyncing(project, id) ?? false;
		const thread = this.#get(id);
		const isUsers = thread.origin === "user" && !isSync;
		const role = this.#roleOf(thread);
		return [
			// Other Delegates don't start more of them.
			...(isUsers || thread.leads ? delegateTools(this.#delegateHost(id)) : []),
			...(isUsers
				? [
						...threadTools(this.#threadsHost(id)),
						...scheduleTools(this.#agentSchedules(id)),
					]
				: []),
			...(isSync ? [] : [this.#stopTool(id)]),
			...(isSync ? [] : [this.#limitsTool()]),
			...(isSync
				? []
				: role
					? [skillTool(role, () => wayOf(project))]
					: this.#room
						? [sharedSkillTool(() => wayOf(project))]
						: []),
			// Delegates ask the agent they work for.
			...(isUsers
				? [
						trailTool({ update: (input) => this.#follow(id, input) }),
						...attentionTools(this.#attentionHost(id)),
						goalTool({
							current: () => this.#get(id).goal,
							set: (text) => this.#setGoal(id, text),
						}),
						...this.#showing([
							userPlaytestTool(this.#playtests, {
								projectId: project.id,
								places: () => this.#roblox?.placesIn(project.id) ?? [],
								follow: (isOn) => {
									if (isOn) this.#followers.set(project.id, id);
									else this.#followers.delete(project.id);
								},
							}),
						]),
						...(this.agents[thread.provider].asksLater
							? []
							: [askTool((questions) => this.#askUser(id, questions))]),
					]
				: []),
			...(isSync ? [] : this.#robloxTools(id, project)),
			...(isSync || !this.pages
				? []
				: this.#showing([
						// A Delegate talks to another agent, which can't see pages.
						...(isUsers ? pageTools(this.pages, project.path) : []),
						...browserTools({
							page: new ThreadPage(this.#browser, id),
							accessMode: () => this.#get(id).accessMode,
							ask: (site, input) => this.#ask(id, site, input, "Browser"),
						}),
					])),
			...(isUsers ? [besideTool(this.#besideHost(id, project))] : []),
			...(isSync ? [] : issueTools(this.#issueHost(project.id, id))),
			...(isSync || !this.#room
				? []
				: this.#showing(
						designTools(
							this.#room,
							project,
							(code, seconds) => {
								if (!this.#roblox) throw new Error("Studio isn't available.");
								return this.#roblox.read(project, id, code, seconds);
							},
							this.#rootOf(id).id,
						),
					)),
			...(isSync ? [] : this.#modelTools(id, project)),
			...(isSync || !this.#settings.images
				? []
				: imageTools(this.#imageHost(id, project))),
			...(isSync || !this.#settings.sounds || !this.#soundRoom
				? []
				: soundTools(this.#soundHost(id, project, this.#soundRoom))),
			...(isSync ? [] : workflowTools(this.#workflows, project, id)),
			...(this.memory?.toolsFor(project, id) ?? []),
		];
	}

	#imageHost(id: string, project: Project): ImageToolHost {
		const root = this.#rootOf(id).id;
		return {
			images: this.#images,
			projectId: project.id,
			folder: project.path,
			threadId: root,
			isDelegate: this.#get(id).origin !== "user",
			isAlone: () => this.#rootOf(id).alone,
			models: () => this.imageModels(),
			standard: () => this.#settings.imageModel,
			setStandard: (imageModel) => this.changeSettings({ imageModel }),
			ask: async (wanted) => {
				const answer = await this.#waitForUser(id, await this.#open(id), {
					request: { type: "image-model", ...wanted },
					canAlwaysAllow: false,
				});
				if (typeof answer === "string") return null;
				const [model, always] = answer;
				return model ? { model, isStandard: always === "always" } : null;
			},
			reference: async (name) => {
				const found = await this.#findPicture([id, root], project, name);
				const file = found && (await this.attachments.find(found.id));
				const path = found && (await this.attachments.pathOf(found.id));
				return file && path
					? {
							...found,
							path,
							mediaType: file.type,
							data: file.data.toString("base64"),
						}
					: null;
			},
			keep: async (pictures) => {
				const ids = await this.attachments.keep(pictures);
				return Promise.all(
					ids.map(async (id) => ({
						id,
						path: (await this.attachments.pathOf(id)) ?? "",
					})),
				);
			},
		};
	}

	/** One the user sent, one that was made here, or a file. */
	async #findPicture(
		threads: string[],
		project: Project,
		name: string,
	): Promise<Attachment | null> {
		const wanted = name.trim().replace(ATTACHMENT, "");
		if (/^[\da-f]{8}-[\da-f-]{27}$/i.test(wanted)) {
			return (await this.attachments.pathOf(wanted))
				? { id: wanted, name: "Reference" }
				: null;
		}
		for (const id of new Set(threads)) {
			const { items } = await this.#open(id);
			const sent = items
				.flatMap((item) => (item.kind === "user" ? item.images : []))
				.findLast((image) => image.name.toLowerCase() === wanted.toLowerCase());
			if (sent) return sent;
		}
		return this.attachments.keepFile(resolve(project.path, wanted));
	}

	#besideHost(threadId: string, project: Project): BesideHost {
		return {
			check: async (kind, { id, variant, animation, size }) => {
				const found =
					kind === "model"
						? await this.#modelRoom?.models.get(project, id)
						: (await this.designs(project.id)).designs.find(
								(design) => design.id === id,
							);
				if (!found) {
					throw new Error(`There's no ${kind} “${id}”. Look at ${kind}_list.`);
				}
				const ids = found.variants.map(({ id }) => id);
				if (variant && !ids.includes(variant)) {
					throw new Error(
						`It has no variant “${variant}”. It has: ${ids.join(", ") || "none"}.`,
					);
				}
				if ("sizes" in found) {
					const clips = found.variants
						.filter(({ id }) => !variant || id === variant)
						.flatMap(({ clips }) => clips.map(({ name }) => name));
					if (animation && !clips.includes(animation)) {
						throw new Error(
							`It has no animation “${animation}”. It has: ${[...new Set(clips)].join(", ") || "none"}.`,
						);
					}
					if (size && !found.sizes.some(({ title }) => title === size)) {
						throw new Error(
							`It has no size “${size}”. It has: ${found.sizes.map(({ title }) => title).join(", ") || "only one"}.`,
						);
					}
				}
				return found.title;
			},
			show: async (kind, shown) => {
				await this.#browser.call(threadId, { do: "show", kind, shown });
			},
		};
	}

	#follow(id: string, input: TrailInput) {
		this.#sinceTrail.set(id, 0);
		const trail = follow(this.#get(id).trail, input, Date.now());
		this.#update(id, { trail });
		return trail;
	}

	/** Agents whose last line for the user was in another language than the app. */
	readonly #strayed = new Set<string>();

	#checkLanguage(id: string, { action }: StepItem) {
		if (!("about" in action) || typeof action.about !== "string") return;
		const { language } = this.#settings;
		if (action.type !== "command" || !language) return;
		if (isOtherLanguage(action.about, language)) this.#strayed.add(id);
	}

	/** An agent that did a lot since it last said where it is may have forgotten to. */
	#remind(id: string) {
		if (this.#strayed.delete(id)) {
			return languageReminder(this.#settings.language ?? "en");
		}
		const thread = this.#threads.get(id);
		const count = this.#sinceTrail.get(id) ?? 0;
		if (!thread || thread.origin !== "user") return undefined;
		const { trail } = thread;
		if (!trail) {
			// Once in a turn is enough. A workflow shows its own steps.
			if (count !== MISSED_AFTER || this.#workflows.current(id))
				return undefined;
			this.#sinceTrail.set(id, count + 1);
			return missed;
		}
		if (isOver(trail) || count < STALE_AFTER) return undefined;
		this.#sinceTrail.set(id, 0);
		return remind(trail);
	}

	/** Pictures that tools take are kept, so the user sees them too. */
	#showing(tools: AgentTool[]): AgentTool[] {
		return tools.map((tool) => ({
			...tool,
			run: async (input) => {
				const result = await tool.run(input);
				if (typeof result === "string") return result;
				const ids = await this.attachments.keep(result.pictures);
				return { ...result, text: withPictures(result.text, ids) };
			},
		}));
	}

	#robloxTools(id: string, project: Project): AgentTool[] {
		return this.#showing(
			this.#roblox?.toolsFor({
				threadId: id,
				project,
				accessMode: () => this.#get(id).accessMode,
				ask: (tool, input) => this.#ask(id, tool, input),
				tell: (text) => void this.#tell(id, text),
				titleOf: (threadId) => this.#threads.get(threadId)?.title,
			}) ?? [],
		);
	}

	#handle(id: string, live: Live, event: AgentEvent) {
		const thread = this.#threads.get(id);
		if (!thread) return;
		switch (event.type) {
			case "session":
				this.#update(id, { sessionId: event.id });
				return;
			case "start":
				if (isBusy(thread)) return;
				clearTimeout(live.closing);
				if (!isPaused(thread)) live.turnStartedAt = Date.now();
				this.#suggest(live, null);
				this.#setStatus(id, "working");
				this.#update(id, { settledAt: null });
				return;
			case "item":
				if (
					live.shorteningId &&
					event.item.kind === "notice" &&
					event.item.notice === "shortened"
				) {
					this.#put(id, live, { ...event.item, id: live.shorteningId });
					live.shorteningId = undefined;
					return;
				}
				if (event.final && event.item.kind === "step") {
					this.#checkLanguage(id, event.item);
					this.#sinceTrail.set(id, (this.#sinceTrail.get(id) ?? 0) + 1);
				}
				this.#put(id, live, this.#linked(id, event.item), event.final);
				return;
			case "shortening":
				if (live.shorteningId) return;
				live.shorteningId = newId();
				this.#put(id, live, {
					id: live.shorteningId,
					kind: "notice",
					at: Date.now(),
					notice: "shortening",
				});
				return;
			case "jobs":
				this.#setJobs(id, event.from, event.jobs);
				return;
			case "report":
				void this.#tell(id, event.text);
				return;
			case "question":
				this.#askLater(id, live, event.questions);
				return;
			case "read":
				this.#markRead(id, live, event.id);
				return;
			case "subagent":
				this.#handleSubagent(thread, live, event.id, event.event);
				return;
			case "approval":
				if (event.approval && this.#rootOf(id).alone) {
					// Nobody would answer until the morning, and the whole night would be lost.
					live.session?.answer(event.approval.id, "deny", true);
					this.#sayRefused(id, event.approval.request.type);
					return;
				}
				live.approval = event.approval;
				live.channel.send(event);
				if (event.approval) this.#setStatus(id, "needs-you");
				else {
					if (thread.status === "needs-you") this.#setStatus(id, "working");
					this.#showQuestion(id, live);
				}
				return;
			case "tokens":
				this.#update(id, {
					tokens: event.used,
					tokenLimit: event.limit,
					...(event.cacheUntil && { cacheUntil: event.cacheUntil }),
				});
				return;
			case "trail": {
				if (thread.origin !== "user" || event.steps.length === 0) return;
				const steps = event.steps
					.slice(0, 8)
					.map((step) => ({ ...step, title: step.title.slice(0, 80) }));
				this.#follow(id, { title: thread.trail?.title ?? thread.title, steps });
				return;
			}
			case "goal":
				if (event.goal || thread.goal) this.#update(id, { goal: event.goal });
				return;
			case "usage":
				this.#setUsage(thread.provider, event.usage);
				return;
			case "suggestion":
				// The user was faster, or turned it off.
				if (isBusy(thread) || !this.#settings.suggestPrompts) return;
				this.#suggest(live, cleanSuggestion(event.text));
				return;
			case "end":
				this.#endTurn(id, live, event.end);
		}
	}

	#endTurn(id: string, live: Live, end: TurnEnd) {
		const thread = this.#get(id);
		live.approval = null;
		const asked = live.asking.splice(0);
		// These still count, as the agent doesn't have to be there.
		const later = asked.filter(({ isLater }) => isLater && end.type === "done");
		for (const one of asked) if (!later.includes(one)) one.resolve("deny");
		live.asking.push(...later);
		live.channel.send({ type: "approval", approval: null });
		if (live.shorteningId) {
			this.#remove(live, [live.shorteningId]);
			live.shorteningId = undefined;
		}
		const unread = this.#unread(live);
		if (end.type !== "done") this.#keepUnread(id, live, unread);
		else for (const item of unread) this.#markRead(id, live, item.id);
		void this.#measure(id, live);
		if (end.type === "done") this.#roblox?.release(id);
		else this.#roblox?.stop(id);
		if (end.type === "failed" || end.type === "signed-out") {
			// It may not be able to go on, so the next message starts a fresh one.
			live.session?.close();
			live.session = undefined;
		} else this.#closeLater(id, live);
		this.#update(id, { branch: this.#branch(thread) });
		if (!isBusy(thread)) return;

		if (end.type === "limit") {
			const resumeAt = (end.resetsAt ?? Date.now() + 30 * MINUTE) + AFTER_RESET;
			this.#setStatus(id, "waiting", { reason: "limit", resumeAt });
			this.#resumeLater(id, resumeAt);
			return;
		}
		if (end.type === "signed-out") {
			this.#signedIn = { ...this.#signedIn, [thread.provider]: false };
		}
		if (end.type !== "done") {
			this.#note(
				id,
				live,
				end.type,
				end.type === "failed" ? end.detail.slice(0, 2000) : undefined,
			);
			this.#setStatus(id, "idle");
			this.#report(thread, live, end.type === "stopped" ? "stopped" : "failed");
			return;
		}
		if (later.length > 0) {
			live.isAnswerDue = true;
			this.#showQuestion(id, live);
			return;
		}
		if (this.#isHelped(id)) {
			this.#setStatus(id, "waiting", {
				reason: this.#roblox?.isBusyFor(id)
					? "studio"
					: this.#hasHelpers(id)
						? "delegates"
						: "jobs",
				resumeAt: null,
			});
			if (thread.queued) void this.unqueue(id, true);
			return;
		}
		this.#finish(id, live);
	}

	/** The work is really over: nothing the agent started is still running either. */
	#finish(id: string, live: Live) {
		const thread = this.#get(id);
		const outcome = this.#outcome(live, Date.now());
		if (outcome) this.#put(id, live, outcome);
		this.#setStatus(id, "done");
		// The user is told that it's over, and comes back.
		if (thread.alone) this.setAlone(id, false);
		if (thread.queued) void this.unqueue(id, true);
		else this.#report(thread, live, "done");
		// What it made is on the Memory page now.
		const project = this.#projects.find(({ id }) => id === thread.projectId);
		const isMade = project && this.memory?.isComplete(project, id);
		if (this.#settling.delete(id) || isMade) void this.settle(id, true);
		else if (!thread.queued) void this.#suggestNext(thread, live);
	}

	#closeLater(id: string, live: Live) {
		clearTimeout(live.closing);
		live.closing = setTimeout(() => {
			// Its own subagents would stop with it.
			if (this.#isHelped(id)) return this.#closeLater(id, live);
			live.session?.close();
			live.session = undefined;
		}, KEEP_READY);
		live.closing.unref?.();
	}

	/** What this turn changed. A turn that only talked has nothing to show. */
	#outcome(live: Live, at: number): Item | null {
		const steps = live.items.filter(
			(item) => item.kind === "step" && item.at >= live.turnStartedAt,
		);
		if (steps.length === 0) return null;
		const files = new Map<string, { added: number; removed: number }>();
		for (const step of steps) {
			if (step.kind !== "step" || step.status !== "done") continue;
			if (step.action.type !== "edit") continue;
			const { path, added, removed } = step.action;
			const before = files.get(path) ?? { added: 0, removed: 0 };
			files.set(path, {
				added: before.added + added,
				removed: before.removed + removed,
			});
		}
		return {
			id: newId(),
			kind: "outcome",
			at,
			seconds: Math.round((at - live.turnStartedAt - live.away) / 1000),
			files: [...files].map(([path, change]) => ({ path, ...change })),
		};
	}

	#resumeLater(id: string, at: number) {
		clearTimeout(this.#timers.get(id));
		// Longer waits don't fit in a timer, so they're checked again in between.
		const wait = Math.min(Math.max(0, at - Date.now()), DAY);
		const timer = setTimeout(() => {
			if (Date.now() < at) this.#resumeLater(id, at);
			else void this.#resume(id);
		}, wait);
		timer.unref?.();
		this.#timers.set(id, timer);
	}

	async #resume(id: string) {
		const thread = this.#threads.get(id);
		if (thread?.reason !== "limit") return;
		const { queued } = thread;
		const live = await this.#open(id);
		this.#setStatus(id, "working");
		const text = [
			"Your usage limit was reset. Continue where you left off.",
			...live.reports.splice(0),
		].join("\n\n");
		this.#speak(id, live, { parts: [{ type: "text", text }] });
		if (queued) await this.unqueue(id, true);
	}

	/** The app closed while this Thread's agent was working. Answers whether it can go on by itself. */
	async #recover(thread: SavedThread, isWanted = false): Promise<boolean> {
		const live = await this.#open(thread.id);
		const lastAt = lastActive(thread, live);
		live.away = Date.now() - lastAt;
		for (const item of live.items) {
			if (item.kind === "step" && !item.endedAt) {
				this.#put(thread.id, live, {
					...toStopped(item),
					endedAt: Math.max(item.at, lastAt),
				});
			}
			if (item.kind === "notice" && item.notice === "shortening") {
				this.#remove(live, [item.id]);
			}
		}
		const last = live.items.at(-1);
		const canContinue =
			(isWanted || this.#settings.continueWork) &&
			thread.origin !== "subagent" &&
			thread.sessionId !== null &&
			// Nobody waits for something from days ago anymore.
			live.away < DAY &&
			// It never got further than the last time.
			(isWanted || !(last?.kind === "notice" && last.notice === "resumed"));
		if (canContinue) return true;
		this.#keepUnread(thread.id, live, this.#unread(live));
		this.#note(thread.id, live, "interrupted");
		this.#setStatus(thread.id, "idle");
		if (thread.owesReport) this.#update(thread.id, { owesReport: false });
		return false;
	}

	/** The agent goes on with a turn that was cut short, and knows that it was. */
	async #continue(id: string) {
		const live = await this.#open(id);
		const start = live.items.findLast(
			(item) => item.kind === "user" && !item.steered,
		);
		live.turnStartedAt = start?.at ?? Date.now();
		const unread = this.#unread(live);
		this.#remove(
			live,
			unread.map((item) => item.id),
		);
		this.#note(id, live, "resumed");
		this.#setStatus(id, "working");
		try {
			const project = this.#project(this.#get(id).projectId);
			await this.#prepareMemory(project);
			this.#speak(id, live, {
				isReport: true,
				parts: [{ type: "text", text: CONTINUE }],
			});
			for (const item of unread) await this.#deliver(id, toMessage(item));
		} catch {
			this.#note(id, live, "interrupted");
			this.#setStatus(id, "idle");
		}
	}

	// Delegates and subagents

	#childrenOf(id: string) {
		return [...this.#threads.values()].filter(
			({ parentId }) => parentId === id,
		);
	}

	// Commands in the background

	#jobsOf(id: string) {
		return Object.values(this.#jobs.get(id) ?? {}).flat();
	}

	/** Also the scripts in Blender that agents wait for, because the user wants to see those too. */
	#allJobs(): Overview["jobs"] {
		const own = [...this.#jobs.keys()].flatMap((threadId) =>
			this.#jobsOf(threadId).map((job) => ({ ...job, threadId })),
		);
		const blender = (this.#modelRoom?.running() ?? []).map(
			({ id, title, doing, startedAt, share, threadId }) => ({
				id,
				title,
				...(doing && { command: doing }),
				startedAt,
				share,
				threadId,
			}),
		);
		const sounds = (this.#soundRoom?.jobs() ?? []).map(
			({ projectId: _, doing, ...job }) => ({ ...job, command: doing }),
		);
		return [...own, ...blender, ...sounds].sort(
			(a, b) => a.startedAt - b.startedAt,
		);
	}

	#setJobs(id: string, from: "provider" | "shell", jobs: Job[]) {
		this.#jobs.set(id, { ...this.#jobs.get(id), [from]: jobs });
		if (this.#jobsOf(id).length === 0) {
			this.#jobs.delete(id);
			// Its agent hears about the last one and goes on. When it doesn't, the work is over.
			setTimeout(() => {
				const thread = this.#threads.get(id);
				if (thread?.reason !== "jobs" || this.#isHelped(id)) return;
				void this.#open(id).then((live) => this.#finish(id, live));
			}, HEARS_WITHIN).unref();
		}
		this.#stayAwake();
		this.#changed.request();
	}

	async stopJob(id: string, jobId: string) {
		this.#get(id);
		if (this.#modelRoom?.stopRun(jobId) || this.#soundRoom?.stop(jobId)) return;
		const isThere = () => this.#jobsOf(id).some((job) => job.id === jobId);
		if (!isThere()) return;
		(await this.#open(id)).session?.stopJob?.(jobId);
		// Some agents run in another program, so only what's gone from the list has ended.
		for (const until = Date.now() + JOB_STOPS_WITHIN; isThere(); ) {
			if (Date.now() > until) {
				throw refuse(
					"It didn’t stop and may still run. End its program in the Task Manager if it has to stop now.",
				);
			}
			await Bun.sleep(50);
		}
	}

	/** Something this Thread's agent started still works, and will wake it up. */
	#isHelped(id: string) {
		return (
			this.#jobsOf(id).length > 0 ||
			this.#roblox?.isBusyFor(id) ||
			this.#soundRoom?.isBusyFor(id) ||
			this.#hasHelpers(id)
		);
	}

	#hasHelpers(id: string) {
		return this.#childrenOf(id).some(
			(child) =>
				child.owesReport || (child.origin === "subagent" && isBusy(child)),
		);
	}

	/** Gives an agent a message from the app. It continues if it was waiting. */
	async #tell(
		id: string,
		text: string,
		pictures: { mediaType: string; data: string }[] = [],
	) {
		const live = await this.#open(id);
		const thread = this.#threads.get(id);
		if (!thread) return;
		if (thread.reason === "limit") {
			live.reports.push(text);
			return;
		}
		if (!isBusy(thread)) {
			if (!isPaused(thread)) live.turnStartedAt = Date.now();
			this.#setStatus(id, "working");
			this.#update(id, { settledAt: null });
		}
		this.#speak(id, live, {
			isReport: true,
			parts: [
				{ type: "text", text },
				...pictures.map((picture, index) => ({
					type: "image" as const,
					name: `Picture ${index + 1}`,
					...picture,
				})),
			],
		});
	}

	/** Ends what an agent started in the background itself. */
	#stopTool(id: string) {
		return defineTool({
			name: "stop_background",
			rare: "stops a command that you started in the background",
			description:
				"Stops a command of yours that runs in the background, by the id you got when it went there. Without an id, it lists what runs.",
			input: { id: z.string().max(200).optional() },
			run: async ({ id: jobId }) => {
				const jobs = this.#jobsOf(id);
				const list = jobs
					.map(
						({ id, title, command, startedAt }) =>
							`- ${id}: ${title}${command && command !== title ? ` (${command.slice(0, 300)})` : ""}, since ${clock(new Date(startedAt))}`,
					)
					.join("\n");
				if (!jobId) return list || "Nothing runs in the background.";
				const job = jobs.find((one) => one.id === jobId);
				if (!job) {
					throw new Error(
						`Nothing with this id runs in the background${list ? `. This does:\n${list}` : ", so it's over already."}`,
					);
				}
				await this.stopJob(id, jobId);
				return `“${job.title}” was stopped.`;
			},
		});
	}

	// What runs by itself

	#scheduleHost(): SchedulesHost {
		return {
			changed: () => this.#changed.request(),
			settings: () => this.#settings,
			isShown: (projectId) => this.#projects.some(({ id }) => id === projectId),
			stateOf: (threadId) => {
				const thread = this.#threads.get(threadId);
				if (!thread) return "gone";
				if (thread.status === "working") return "working";
				return isBusy(thread) || thread.reason === "limit" ? "blocked" : "free";
			},
			whyStopped: async (threadId) => {
				if (!this.#threads.has(threadId)) return undefined;
				const { items } = await this.#open(threadId);
				const last = items.findLast((item) => item.kind === "notice");
				if (last?.kind !== "notice") return undefined;
				return (
					last.detail ??
					{
						stopped: "It was stopped.",
						interrupted: "The app closed while it ran.",
						"signed-out": "Its agent isn’t signed in.",
					}[last.notice as string]
				);
			},
			check: (projectId, command) =>
				check(command, this.#project(projectId).path),
			run: (schedule, text, isRequest) =>
				this.#runScheduled(schedule, text, isRequest),
		};
	}

	/** One run, in the Thread it has or in a new one. */
	async #runScheduled(schedule: Schedule, text: string, isRequest: boolean) {
		const { projectId, title, target, threadId, madeBy } = schedule;
		const how = {
			fromAgent: true,
			schedule: { title, isUsers: madeBy === null, isRequest },
		};
		const message = { text, images: [] };
		if (threadId) {
			const thread = this.#get(threadId);
			if (target === "fresh") {
				const live = await this.#open(threadId);
				live.session?.close();
				live.session = undefined;
				this.#update(threadId, { sessionId: null, tokens: 0 });
			}
			if (!isBusy(thread) && thread.trail && isOver(thread.trail)) {
				this.#update(threadId, { trail: null });
			}
			await this.#deliver(threadId, message, how);
			return threadId;
		}
		const { model, effort, fast, accessMode, agent } = schedule;
		const provider = this.#model(model)?.provider;
		if (!provider) {
			throw new Error(`The model “${model}” isn’t there anymore.`);
		}
		const thread = this.#newThread({
			projectId,
			title,
			provider,
			agent,
			accessMode,
			...this.#fit({ model, effort, fast }),
		});
		await this.store.saveThread(thread);
		await this.#deliver(thread.id, message, how);
		return thread.id;
	}

	/** What an agent may do with them. */
	#agentSchedules(id: string): ScheduleHost {
		return {
			own: () => this.#get(id),
			list: () => {
				const { projectId } = this.#get(id);
				return this.#schedules
					.list()
					.filter((one) => one.projectId === projectId);
			},
			accessOf: ({ threadId, accessMode }) =>
				(threadId && this.#threads.get(threadId)?.accessMode) || accessMode,
			models: () => this.#activeModels(),
			save: (input) =>
				this.#schedules.save(input, {
					threadId: id,
					title: this.#get(id).title,
				}),
			run: (schedule) => this.#schedules.runNow(schedule),
			remove: (schedule) => this.#schedules.remove(schedule),
		};
	}

	async saveSchedule(input: SaveSchedule) {
		this.#project(input.projectId);
		if (
			input.threadId &&
			this.#get(input.threadId).projectId !== input.projectId
		) {
			throw refuse("This Thread belongs to another Project.");
		}
		return plainly((async () => ({ id: this.#schedules.save(input).id }))());
	}

	switchSchedule(id: string, isOn: boolean) {
		return plainly((async () => this.#schedules.switch(id, isOn))());
	}

	deleteSchedule(id: string) {
		return plainly((async () => this.#schedules.remove(id))());
	}

	runSchedule(id: string) {
		return plainly(this.#schedules.runNow(id));
	}

	renewRequestAddress(id: string) {
		return plainly((async () => this.#schedules.renew(id))());
	}

	scheduleRequests(id: string) {
		return this.#schedules.requests(id);
	}

	#limitsTool() {
		return defineTool({
			name: "usage_limits",
			rare: "how much of the user's Claude, Codex and Gemini limits is used, when each starts again, banked resets, and resets OpenAI announced",
			description:
				"How much of each plan is used right now, when it starts again, how many banked resets the user has, and whether OpenAI announced fresh Codex limits for everyone. Look here before you say anything about limits, or choose a model because of them: what a plan says itself leaves out resets that come earlier.",
			input: {},
			run: async () => {
				await this.refreshUsage();
				return this.#describeLimits() || "Nothing is known about them yet.";
			},
		});
	}

	#threadsHost(id: string): ThreadsHost {
		const { projectId } = this.#get(id);
		const all = (): Thread[] =>
			[...this.#threads.values()]
				.filter((thread) => thread.projectId === projectId)
				.map(({ sessionId: _, owesReport: __, ...thread }) => thread)
				.sort((a, b) => b.statusSince - a.statusSince);
		return {
			id,
			list: all,
			items: async (other) => (await this.#open(other)).items,
			models: () =>
				this.#activeModels().filter(
					({ provider }) => this.#signedIn[provider] !== false,
				),
			send: async (other, text, isLater) => {
				const thread = this.#get(other);
				const { title } = this.#get(id);
				if (thread.reason === "limit" || (isLater && isBusy(thread))) {
					if (thread.queued) {
						throw new Error(
							"A message waits in its queue already, and there's only room for one. Send it without `later`, or try again once it's done.",
						);
					}
					this.#update(other, {
						queued: { text: `${fromThread(title, id)}\n\n${text}`, images: [] },
						settledAt: null,
					});
					return;
				}
				await this.#deliver(
					other,
					{ text, images: [] },
					{ fromAgent: true, from: { id, title } },
				);
			},
			start: async ({ message, title, model, effort }) => {
				const own = this.#get(id);
				const started = await this.startThread({
					projectId,
					text: message,
					images: [],
					model: model ?? own.model,
					effort: effort ?? own.effort,
					fast: own.fast,
					// It can never do more than the agent that started it.
					accessMode: own.accessMode,
					agent: own.agent,
					isOnce: true,
				});
				if (title) await this.rename(started.id, title);
				return started.id;
			},
			rename: (other, title) => this.rename(other, title),
			settle: (other, isSettled) => this.settle(other, isSettled),
			configure: (other, change) => this.#configure(other, change),
			stop: (other) => this.stop(other),
			watch: (other) => {
				const known = this.#watchers.get(other) ?? new Set();
				this.#watchers.set(other, known.add(id));
			},
		};
	}

	/** Agents that asked for it hear that a Thread is done, or that it waits for the user. */
	#tellWatchers(id: string, status: SavedThread["status"]) {
		const watchers = this.#watchers.get(id);
		if (!watchers || status === "working" || status === "waiting") return;
		const { title } = this.#get(id);
		const isOver = status !== "needs-you";
		if (isOver) this.#watchers.delete(id);
		void this.#open(id).then((live) => {
			for (const watcher of watchers) {
				if (!this.#threads.has(watcher)) continue;
				void this.#tell(
					watcher,
					`[From Kubyx Studio, not the user, at ${clock()}] The Thread “${title}” (${id}) ${isOver ? `is done. The last thing it said:\n\n${lastWordsOf(live)}` : "waits for an answer from the user. You hear again when it's done."}`,
				);
			}
		});
	}

	#delegateHost(parentId: string): DelegateHost {
		const own = (id: string) => {
			const child = this.#threads.get(id);
			if (child?.parentId !== parentId || child.origin !== "delegate") {
				throw new Error(`You have no Delegate with the id "${id}".`);
			}
			return child;
		};
		const { agent, origin } = this.#get(parentId);
		return {
			isOrchestrator: agent === "kubyx",
			canHaveLeads: agent === "kubyx" && origin === "user",
			usage: () => this.#describeLimits(),
			models: () =>
				this.#activeModels().filter(
					({ provider }) => this.#signedIn[provider] !== false,
				),
			start: async ({
				title,
				task,
				model,
				effort,
				fast = false,
				leads = false,
			}) => {
				const parent = this.#get(parentId);
				const child = this.#newThread({
					projectId: parent.projectId,
					parentId,
					origin: "delegate",
					agent: parent.agent,
					leads,
					owesReport: true,
					title,
					provider: model.provider,
					// It can never do more than the agent that started it.
					accessMode: parent.accessMode,
					...this.#fit({
						model: model.id,
						effort: effort ?? parent.effort,
						fast,
					}),
				});
				await this.store.saveThread(child);
				await this.#deliver(
					child.id,
					{ text: task, images: [] },
					{ fromAgent: true },
				);
				return child.id;
			},
			message: async (id, text, title) => {
				const child = own(id);
				this.#update(id, { owesReport: true, ...(title && { title }) });
				if (child.reason === "limit") {
					this.#update(id, { queued: { text, images: [] } });
				} else {
					await this.#deliver(id, { text, images: [] }, { fromAgent: true });
				}
			},
			change: async (id, change) => {
				own(id);
				await this.#configure(id, change);
				return this.#get(id);
			},
			stop: async (id) => {
				own(id);
				this.#update(id, { owesReport: false });
				await this.stop(id);
				await this.#endWait(parentId);
			},
			list: () =>
				Promise.all(
					this.#childrenOf(parentId)
						.filter(({ origin }) => origin === "delegate")
						.map(async (child) => {
							const live = await this.#open(child.id);
							return {
								...child,
								lastMessage: lastWordsOf(live),
								asks: live.openQuestions,
							};
						}),
				),
		};
	}

	/** Tells the agent that started a Delegate how it went. It continues if it was waiting. */
	#report({ id }: SavedThread, childLive: Live, result: Result) {
		const child = this.#get(id);
		if (!child.owesReport || !child.parentId) return;
		const { parentId } = child;
		this.#update(id, { owesReport: false });
		const text = toReport(
			child,
			result,
			lastWordsOf(childLive),
			childLive.fromUser.splice(0),
			childLive.openQuestions,
		);
		void this.#open(parentId).then(async (live) => {
			this.#put(parentId, live, {
				id: newId(),
				kind: "report",
				at: Date.now(),
				threadId: id,
				title: child.title,
				result,
				text: lastWordsOf(childLive).slice(0, MAX_REPORT),
			});
			await this.#tell(parentId, text);
			await this.#endWait(parentId);
		});
	}

	/** Its agent keeps a wait open while Delegates work, so a goal lets it be. After the last one there's nothing to wait for. */
	async #endWait(id: string) {
		if (!this.#threads.has(id) || this.#hasHelpers(id)) return;
		(await this.#open(id)).session?.endWait?.();
	}

	/** A Provider's own helper gets a Thread too, but only to look at. */
	#handleSubagent(
		parent: SavedThread,
		parentLive: Live,
		key: string,
		event: SubagentEvent,
	) {
		const known = this.#subagents.get(`${parent.id}:${key}`);
		if (event.type === "started") {
			if (known) {
				void this.#open(known.id).catch(() => {});
				this.#setStatus(known.id, "working");
				return;
			}
			const { id: _, parentId: __, ...rest } = parent;
			const thread = this.#newThread({
				...rest,
				parentId: parent.id,
				origin: "subagent",
				forkedFrom: null,
				agent: "plain",
				leads: false,
				alone: false,
				alert: null,
				goal: null,
				owesReport: false,
				sessionId: key,
				title: event.title,
				model: event.model ?? parent.model,
				effort: event.effort ?? parent.effort,
				fast: false,
				status: "working",
				statusSince: Date.now(),
				reason: null,
				resumeAt: null,
				settledAt: null,
				queued: null,
				tokens: 0,
				createdAt: Date.now(),
			});
			const live = newLive([]);
			this.#live.set(thread.id, Promise.resolve(live));
			this.#subagents.set(`${parent.id}:${key}`, { id: thread.id, live });
			void this.store.saveThread(thread);
			if (event.task) {
				this.#put(thread.id, live, {
					id: newId(),
					kind: "user",
					at: Date.now(),
					text: event.task,
					images: [],
					steered: false,
					fromAgent: true,
				});
			}
			this.#changed.request();
			return;
		}
		if (!known || !this.#threads.has(known.id)) return;
		if (event.type === "item") {
			this.#put(
				known.id,
				known.live,
				this.#linked(parent.id, event.item),
				event.final,
			);
			return;
		}
		if (event.result !== "done") this.#note(known.id, known.live, event.result);
		this.#setStatus(known.id, event.result === "done" ? "done" : "idle");
		// When the user stopped everything, there's nothing to report.
		if (event.result !== "stopped") {
			this.#put(parent.id, parentLive, {
				id: newId(),
				kind: "report",
				at: Date.now(),
				threadId: known.id,
				title: this.#get(known.id).title,
				result: event.result,
				text: lastWordsOf(known.live).slice(0, MAX_REPORT),
			});
		}
		if (!isPaused(parent) || this.#isHelped(parent.id)) return;
		const timer = setTimeout(() => {
			const now = this.#threads.get(parent.id);
			if (now && isPaused(now) && !this.#isHelped(parent.id)) {
				this.#finish(parent.id, parentLive);
			}
		}, WAKE_UP);
		timer.unref?.();
	}

	/** Steps that started a subagent lead to its Thread, instead of the Provider's own id. */
	#linked(parentId: string, item: Item): Item {
		if (item.kind !== "step" || item.action.type !== "delegate") return item;
		const child = this.#subagents.get(`${parentId}:${item.action.threadId}`);
		return child
			? { ...item, action: { ...item.action, threadId: child.id } }
			: item;
	}

	// Keeping track

	#get(id: string) {
		const thread = this.#threads.get(id);
		if (!thread) throw missing("Thread");
		return thread;
	}

	#open(id: string): Promise<Live> {
		this.#get(id);
		let live = this.#live.get(id);
		if (!live) {
			live = this.store.items(id).then((saved) => {
				const next = newLive(saved);
				// Whoever still holds the one from before has to see the same.
				const rested = this.#resting.get(id);
				this.#resting.delete(id);
				if (!rested) return next;
				rested.items = next.items;
				rested.positions = next.positions;
				rested.usedAt = Date.now();
				return rested;
			});
			this.#live.set(id, live);
			live.catch(() => this.#live.delete(id));
		}
		void live.then(
			(live) => {
				live.usedAt = Date.now();
			},
			() => {},
		);
		return live;
	}

	/** Long conversations hold pictures of code, output and changes. All of them together once took 18 GB. */
	async restUnused(now = Date.now()) {
		for (const [id, opening] of [...this.#live]) {
			const live = await opening.catch(() => undefined);
			const thread = this.#threads.get(id);
			if (
				!live ||
				!thread ||
				live.session ||
				live.approval ||
				live.asking.length > 0 ||
				live.channel.isHeard ||
				isBusy(thread) ||
				isPaused(thread) ||
				now - live.usedAt < KEEP_LOADED ||
				this.#live.get(id) !== opening
			) {
				continue;
			}
			this.#live.delete(id);
			live.items = [];
			live.positions = new Map();
			this.#resting.set(id, live);
		}
	}

	/** Something still wants to write into a conversation that left the memory. It comes back first. */
	#wakes(id: string, live: Live, then: (live: Live) => void) {
		live.usedAt = Date.now();
		if (this.#resting.get(id) !== live) return false;
		void this.#open(id).then(then, () => {});
		return true;
	}

	/** Takes items out of a conversation for good. */
	#remove(live: Live, ids: string[]) {
		live.usedAt = Date.now();
		const gone = new Set(ids);
		live.items = live.items.filter((item) => !gone.has(item.id));
		for (const id of ids) live.positions.delete(id);
		live.channel.send({ type: "remove", ids });
		void this.store.deleteItems(ids);
	}

	/** A message moves to where the agent got to it. */
	#markRead(id: string, live: Live, itemId: string) {
		if (this.#wakes(id, live, (live) => this.#markRead(id, live, itemId))) {
			return;
		}
		const found = live.items.find((other) => other.id === itemId);
		if (found?.kind !== "user" || !found.isUnread) return;
		const { isUnread: _, ...item } = found;
		const position = endOf(live);
		live.positions.set(itemId, position);
		live.items = [...live.items.filter((other) => other !== found), item];
		live.channel.send({ type: "item", item, isLast: true });
		void this.store.saveItem(id, position, item);
	}

	#put(id: string, live: Live, item: Item, final = true) {
		if (this.#wakes(id, live, (live) => this.#put(id, live, item, final))) {
			return;
		}
		const known = live.items.findIndex((other) => other.id === item.id);
		const position = live.positions.get(item.id) ?? endOf(live);
		live.positions.set(item.id, position);
		// A new array, so a list that's being sent doesn't change underneath.
		live.items =
			known < 0 ? [...live.items, item] : live.items.with(known, item);
		live.channel.send({ type: "item", item });
		if (item.kind === "step" && item.action.type === "edit") {
			this.#tellEdit(id, item, item.action);
		}
		if (!final) return;
		void this.store.saveItem(id, position, item);
		const thread = this.#threads.get(id);
		if (thread?.parentId) this.#track(id, live);
		void this.#designUse
			.get(thread?.projectId ?? "")
			?.then((use) => use.add(id, item) && this.#room?.designs.tell())
			.catch(() => {});
		if (item.kind === "step" && item.action.type === "images") {
			void this.#keepLooked(id, live, item);
		}
		if (item.kind === "step" && item.action.type === "picture") {
			void this.#keepMade(id, live, item);
		}
	}

	#tellEdit(
		threadId: string,
		{ status }: StepItem,
		{ path, patch, live, isDeleted }: Extract<StepAction, { type: "edit" }>,
	) {
		const projectId = this.#threads.get(threadId)?.projectId;
		if (!projectId || isDeleted) return;
		const line = (patch && firstChange(patch)) || live?.firstLine;
		this.edits.send({
			projectId,
			threadId,
			path,
			...(line && { line }),
			isDone: status === "done",
		});
	}

	/** Keeps the pictures an agent looked at, because their files may be gone or different later. */
	async #keepLooked(id: string, live: Live, item: StepItem) {
		if (item.action.type !== "images" || item.status === "running") return;
		const { files, images = [] } = item.action;
		if (images.length >= files.length) return;
		const project = this.#projects.find(
			(one) => one.id === this.#threads.get(id)?.projectId,
		);
		if (!project) return;
		const found = await Promise.all(
			files.map((file) => {
				const key = `${item.id} ${file}`;
				const known =
					this.#looked.get(key) ??
					this.attachments.keepFile(resolve(project.path, file));
				this.#looked.set(key, known);
				return known;
			}),
		);
		const kept = found.filter((one) => one !== null);
		// Another picture may have joined the same step meanwhile, and that one comes here too.
		const now = live.items.find((one) => one.id === item.id);
		if (now !== item || kept.length <= images.length) return;
		this.#put(id, live, { ...item, action: { ...item.action, images: kept } });
	}

	/** Codex' own picture tool only says where its pictures are. */
	async #keepMade(id: string, live: Live, item: StepItem) {
		const { action, status } = item;
		if (action.type !== "picture" || action.model !== CODEX_IMAGES) return;
		if (status !== "done" || action.images || !action.files?.length) return;
		const keep = async (files: string[] = []) =>
			(
				await Promise.all(files.map((file) => this.attachments.keepFile(file)))
			).filter((one) => one !== null);
		const [images, references] = await Promise.all([
			keep(action.files),
			keep(action.from),
		]);
		const now = live.items.find((one) => one.id === item.id);
		if (now !== item || images.length === 0) return;
		const { from: _, ...rest } = action;
		this.#put(id, live, {
			...item,
			action: {
				...rest,
				images,
				...(references.length > 0 && { references }),
			},
		});
	}

	/** Keeps a sub-agent's card up to date. */
	#track(id: string, live: Live) {
		const activity = toActivity(live);
		const before = this.#threads.get(id)?.activity;
		if (JSON.stringify(activity) !== JSON.stringify(before)) {
			this.#update(id, { activity });
		}
	}

	#note(
		id: string,
		live: Live,
		notice: Extract<Item, { kind: "notice" }>["notice"],
		detail?: string,
	) {
		this.#put(id, live, {
			id: newId(),
			kind: "notice",
			at: Date.now(),
			notice,
			detail,
		});
	}

	#update(id: string, change: Partial<SavedThread>) {
		const thread = this.#threads.get(id);
		if (!thread) return;
		const next = { ...thread, ...change };
		this.#threads.set(id, next);
		void this.store.saveThread(next);
		this.#changed.request();
	}

	#setStatus(
		id: string,
		status: SavedThread["status"],
		wait: Pick<SavedThread, "reason" | "resumeAt"> = {
			reason: null,
			resumeAt: null,
		},
	) {
		if (this.#threads.get(id)?.status === status && !wait.reason) return;
		this.#update(id, { status, statusSince: Date.now(), ...wait });
		this.#stayAwake();
		this.#schedules?.heard(id, status);
		this.#tellWatchers(id, status);
	}

	#branch(thread: SavedThread) {
		const project = this.#projects.find(({ id }) => id === thread.projectId);
		return project ? readBranch(project.path) : thread.branch;
	}

	#settleOld() {
		const { autoSettleDays } = this.#settings;
		if (autoSettleDays === null) return;
		const before = Date.now() - autoSettleDays * DAY;
		for (const thread of this.#threads.values()) {
			const isDone = thread.status === "done" || thread.status === "idle";
			if (isDone && !thread.settledAt && thread.statusSince < before) {
				this.#update(thread.id, { settledAt: Date.now(), status: "idle" });
			}
		}
	}

	/** Asks codex-resets.com, but only for those who use Codex. */
	async #askCodexNews() {
		if (!this.#signedIn.codex) return;
		if (Date.now() - (this.#codexNews?.readAt ?? 0) < 2 * MINUTE) return;
		try {
			this.#codexNews = await readCodexNews();
			this.#changed.request();
		} catch {
			// Then the last answer stays, and the limits are there without it.
		}
	}

	/** Everything about the limits, for an agent. */
	#describeLimits() {
		return describeUsage(
			this.#usage,
			this.#signedIn.codex ? this.#codexNews : null,
		);
	}

	gitFacts(projectId: string) {
		return gitFacts(this.#project(projectId).path);
	}

	machineFacts(projectId: string) {
		return machineFacts(this.#project(projectId).path);
	}

	/** One question at a time for each Provider. */
	readonly #askingUsage = new Map<Provider, Promise<void>>();

	async refreshUsage() {
		await Promise.all([
			this.#askCodexNews(),
			...providers.map((provider) => {
				const agent = this.agents[provider];
				if (!agent.usage || !this.#signedIn[provider]) return undefined;
				const known = this.#askingUsage.get(provider);
				if (known) return known;
				const readAt = this.#usageReadAt.get(provider) ?? 0;
				if (Date.now() - readAt < MINUTE) return undefined;
				const asking = agent
					.usage(homedir())
					.then((news) => {
						this.#usageReadAt.set(provider, Date.now());
						if (news) this.#setUsage(provider, news);
					})
					.catch(() => {})
					.finally(() => this.#askingUsage.delete(provider));
				this.#askingUsage.set(provider, asking);
				return asking;
			}),
		]);
	}

	/** When all of it was read, and not only what an agent mentioned. */
	readonly #usageReadAt = new Map<Provider, number>();

	#setUsage(provider: Provider, news: UsageNews) {
		const usage = mergeUsage(this.#usage[provider], news);
		if (!usage) return;
		this.#usage = { ...this.#usage, [provider]: usage };
		void this.store.saveValue("usage", this.#usage);
		this.#changed.request();
	}

	async #discover(provider: Provider, home: string) {
		try {
			const { signedIn, models, usage } =
				await this.agents[provider].discover(home);
			this.#signedIn = { ...this.#signedIn, [provider]: signedIn };
			if (provider === "codex") void this.#askCodexNews();
			if (usage) {
				this.#usageReadAt.set(provider, Date.now());
				this.#setUsage(provider, usage);
			}
			// Claude can't always say whether it's signed in.
			const isGone = !signedIn && provider !== "claude";
			if (models.length > 0 || isGone) {
				const all = perProvider((): Model[] => []);
				for (const model of this.#models) all[model.provider].push(model);
				// Models of a Provider that isn't there can't be chosen.
				all[provider] = isGone ? [] : models;
				this.#models = providers.flatMap((name) => all[name]);
				void this.store.saveValue("models", this.#models);
			}
		} catch {
			this.#signedIn = { ...this.#signedIn, [provider]: false };
		}
		this.#changed.request();
	}
}
