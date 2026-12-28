import { z } from "zod";

// Everything the app and its local server say to each other. All Providers are translated into these shapes.

export const providers = ["claude", "codex", "gemini"] as const;
export type Provider = (typeof providers)[number];

/** Something about each Provider. */
export const perProvider = <Value>(about: (provider: Provider) => Value) =>
	Object.fromEntries(
		providers.map((provider) => [provider, about(provider)]),
	) as Record<Provider, Value>;

export const accessModes = ["ask", "auto", "full"] as const;
export type AccessMode = (typeof accessModes)[number];

export const efforts = [
	"low",
	"medium",
	"high",
	"xhigh",
	"max",
	"ultra",
] as const;
export type Effort = (typeof efforts)[number];

export type Model = {
	id: string;
	provider: Provider;
	name: string;
	/** From least to most. Empty when it has none. */
	efforts: Effort[];
	/** It can answer faster, for more usage. */
	hasFast: boolean;
};

/** The effort a model really uses: the chosen one, or the closest one it has. */
export function fitEffort(model: Model | undefined, effort: Effort): Effort {
	if (!model || model.efforts.length === 0) return effort;
	const wanted = efforts.indexOf(effort);
	const distance = (candidate: Effort) =>
		Math.abs(efforts.indexOf(candidate) - wanted);
	return model.efforts.reduce((best, candidate) =>
		distance(candidate) < distance(best) ? candidate : best,
	);
}

/**
 * Something the user can ask a Provider for by name. A `skill` is instructions an agent can load, tagged with $ anywhere
 * in a message. A `command` is only understood at the start of one, as "/goal …".
 */
export type Skill = {
	kind: "skill" | "command";
	name: string;
	/** What to write after a command, such as "<condition>". */
	hint?: string;
	about: string;
	/** `built-in` comes with the Provider, and `app` with Kubyx Studio. */
	source: "app" | "project" | "personal" | "plugin" | "built-in";
};

/** An MCP server that a Provider's agents get from the user's own setup. */
export type McpServer = {
	/** As the Provider calls it. */
	name: string;
	/** `connector` comes with the account, and `built-in` with the Provider. */
	source: "personal" | "project" | "plugin" | "connector" | "built-in";
	/** Left out while that isn't known. */
	tools?: number;
	problem?: "sign-in" | "failed";
	/** Where the user signs in to it, or changes the account: started from here, or on the Provider's own page. */
	signIn?: "app" | "web";
	/** It's Roblox Studio's own, which the app's tools take the place of. */
	isReplaced?: boolean;
	/** It's fastsh, which the app gives to agents itself. */
	isFastsh?: boolean;
	/** The app brings it along, and the user's own apps don't know it. */
	isFromApp?: boolean;
};

/** What happens while the user signs in to an MCP server in their browser. */
export type SignInEvent =
	| { type: "url"; url: string }
	| { type: "done" }
	| { type: "failed"; detail: string };

/** Codex makes pictures too, on the user's plan. */
export const CODEX_IMAGES = "codex";
/** Google's Antigravity makes them with Nano Banana, on the user's Google plan. */
export const ANTIGRAVITY_IMAGES = "antigravity";
/** Nano Banana 3 straight from Google, paid with the user's own key from AI Studio. */
export const GOOGLE_IMAGES = "google-ai-studio";
/** Nothing is paid for each picture. */
export const isOnPlan = (model: string) =>
	model === CODEX_IMAGES || model === ANTIGRAVITY_IMAGES;
/** What the app suggests from OpenRouter. */
export const RECOMMENDED_IMAGES = "google/gemini-nano-banana-3";

/** A model that makes pictures, on OpenRouter or at Google itself. */
export type ImageModel = {
	id: string;
	/** Without its maker, such as "Nano Banana 3". */
	name: string;
	maker: string;
	about: string;
	madeAt: number;
	/** For one picture of about 1K. Null when nobody says. */
	price: { usd: number; unit: "image" | "megapixel" | "token" } | null;
	/** What one picture of it cost the user on average. */
	average: number | null;
	maxReferences: number;
	/** In one request. */
	maxImages: number;
	/** Empty when it can't be chosen. */
	resolutions: string[];
	aspects: string[];
	qualities: string[];
	canBeTransparent: boolean;
};

export type ImageModels = {
	/** Codex is signed in and can make pictures. */
	hasCodex: boolean;
	/** Antigravity's command line is installed and signed in. */
	hasAntigravity: boolean;
	/** There's a key from Google AI Studio. */
	hasGoogleKey: boolean;
	/** What that key makes them with. */
	google: ImageModel;
	/** There's a key for OpenRouter. */
	hasKey: boolean;
	/** The newest first. Empty when OpenRouter didn't answer. */
	models: ImageModel[];
};

/** All in dollars, of what this app made with OpenRouter and Google's API. */
export type ImageCosts = {
	today: number;
	month: number;
	all: number;
	/** Pictures, also those on a plan. */
	pictures: number;
	/** The most expensive first. */
	models: { model: string; pictures: number; cost: number }[];
};

/** The user's key for OpenRouter, without the key itself. */
export type OpenRouterKey = {
	label: string;
	/** What may still be spent with it. Null without a limit. */
	remaining: number | null;
	limit: number | null;
	problem: string | null;
};

/** The user's key from Google AI Studio, and what the app may spend with it. In dollars. */
export type GoogleKey = {
	problem: string | null;
	/** Since the user last reset it. */
	spent: number;
	limit: number;
	/** No more pictures with it until the user resets it. */
	isUsedUp: boolean;
};
/** Until the user chooses another one. */
export const GOOGLE_LIMIT = 10;
/** It stops a bit before the limit, because what a picture costs is only known afterwards. */
export const GOOGLE_STOPS_AT = 0.9;

/** What agents do with the other Threads of a Project. */
export const threadTools = ["list", "read", "send", "start", "change"] as const;
export const scheduleTools = ["list", "set", "run", "remove"] as const;
export type ScheduleTool = (typeof scheduleTools)[number];
export type ThreadTool = (typeof threadTools)[number];

export const pictureTools = ["generate", "models", "choose", "costs"] as const;
export type PictureTool = (typeof pictureTools)[number];

/** How many pictures one message can have. */
export const MAX_IMAGES = 50;

/**
 * How messages mention things in their Markdown: `![name](attachment:id)`, `![name](skill:name)`, and `![name](design:id)`,
 * `![name](model:id)` or `![name](workflow:id)` for a Design, a 3D model or a workflow of the Project. Code is
 * `![Pets.luau:4–9](code:src/Pets.luau:4-9)`.
 */
export const ATTACHMENT = "attachment:";
export const SKILL = "skill:";
export const mentions =
	/!\[([^\]]*)\]\((attachment|skill|design|model|workflow|code):([^)]*)\)/g;

/** How a tagged Design or 3D model should be shown, such as `model:fox?variant=blue&animation=Walk&frame=12&view=side`. */
export type Shown = {
	id: string;
	variant?: string;
	/** Of a 3D model. */
	animation?: string;
	/** It stops there. */
	frame?: number;
	view?: "corner" | "front" | "side" | "back" | "top";
	/** The size of a 3D model. */
	size?: string;
	/** Of a Design. */
	device?: DesignDevice;
};
const shownViews = ["corner", "front", "side", "back", "top"] as const;

/** Reads what's behind `design:` or `model:`. What isn't known is left out. */
export function readShown(target: string): Shown {
	const at = target.indexOf("?");
	if (at < 0) return { id: target };
	const said = new URLSearchParams(target.slice(at + 1).replace(/&amp;/g, "&"));
	const word = (name: string) => said.get(name)?.slice(0, 200) || undefined;
	const frame = Number(word("frame") ?? Number.NaN);
	const view = shownViews.find((one) => one === word("view"));
	const device = word("device");
	return {
		id: target.slice(0, at),
		variant: word("variant"),
		animation: word("animation"),
		...(Number.isFinite(frame) && { frame }),
		...(view && { view }),
		size: word("size"),
		...(device &&
			Object.hasOwn(designDevices, device) && {
				device: device as DesignDevice,
			}),
	};
}

/** The other way around. */
export function toShown({ id, ...how }: Shown) {
	const said = new URLSearchParams();
	for (const [name, value] of Object.entries(how)) {
		if (value !== undefined) said.set(name, String(value));
	}
	return said.size > 0 ? `${id}?${said}` : id;
}

export type CodeRef = { path: string; from?: number; to?: number };

/** Names a file, or some lines of it, in a message. */
export function toCodeMention({ path, from, to = from }: CodeRef) {
	const name = (path.split("/").at(-1) ?? path).replace(/[[\]]/g, "");
	const lines = from ? `:${from}${to !== from ? `–${to}` : ""}` : "";
	// Brackets and spaces would end the link.
	const target = encodeURI(path).replace(
		/[()]/g,
		(sign) => `%${sign.charCodeAt(0).toString(16)}`,
	);
	return `![${name}${lines}](code:${target}${from ? `:${from}-${to}` : ""})`;
}

/** The other way around, from what's behind `code:`. */
export function readCodeMention(target: string): CodeRef {
	const [, path = target, from, to] =
		target.match(/^(.+?)(?::(\d+)-(\d+))?$/) ?? [];
	let plain = path;
	try {
		plain = decodeURI(path).replace(/%28/g, "(").replace(/%29/g, ")");
	} catch {
		// It has a percent sign of its own.
	}
	return { path: plain, ...(from && { from: Number(from), to: Number(to) }) };
}

export type Project = {
	id: string;
	name: string;
	path: string;
	openedAt: number;
};

/** One Roblox place of a Project's game: the place players start in, or a sub-place. */
export type Place = {
	id: string;
	projectId: string;
	name: string;
	/** Roblox's own numbers. A place that's only a file has none. */
	placeId: number | null;
	universeId: number | null;
	/** A local place file, relative to the Project. */
	file: string | null;
	/** The app made this file as a copy to work in, so Rojo may always change it. */
	isCopy?: boolean;
	/** The Rojo project that fills it with scripts, relative to the Project. */
	rojo: string | null;
	isStart: boolean;
	/** `project` was found in the Project's files. `user` was added by hand. */
	source: "project" | "user";
	/** A picture from Roblox. */
	icon: string | null;
};

export type PlaceVersion = {
	number: number;
	at: number;
	isPublished: boolean;
};

/** What the page of one place shows, besides the Place itself. */
export type PlaceDetails = {
	/** The newest first. `null` without a key that may read them. */
	versions: PlaceVersion[] | null;
	/** What players get right now. */
	published: PlaceVersion | null;
	isPublic: boolean | null;
	serverSize: number | null;
	/** For a place that's a file. Its size is in bytes. */
	file: { path: string; size: number; changedAt: number } | null;
	/** Copies the app made before saving, the newest first. */
	backups: { path: string; at: number }[];
};

/** One of the user's games on Roblox, to choose from. */
export type RobloxGame = {
	universeId: number;
	placeId: number;
	name: string;
	/** The group it belongs to, if it isn't the user's own. */
	group?: string;
	updatedAt?: number;
};

export type StudioState =
	/** Its turn hasn't come yet, or the computer needs memory first. */
	| "waiting"
	| "starting"
	| "ready"
	| "playing"
	| "asleep"
	/** It crashed or froze. The next agent that needs it opens it again. */
	| "crashed";

/** One Roblox Studio on this computer. */
export type StudioWindow = {
	id: string;
	name: string;
	projectId: string | null;
	/** The app opened it, so it may also hide it, put it to sleep and close it. */
	isManaged: boolean;
	state: StudioState;
	since: number;
	isShown: boolean;
	/** An agent changed something in it that isn't saved. */
	isUnsaved: boolean;
	/** The user had it open, so there may be changes only they know about. */
	wasShown: boolean;
	/** Studio waits for an answer, and nothing in its window can be clicked until then. */
	isAsking: boolean;
	/** The Thread that works in it, and the ones that wait for it. */
	threadId: string | null;
	waiting: string[];
	/** In MB. */
	memory: number;
	/** Of one processor core, where 1 is all of it. */
	processor: number;
	/** What it waits for, or what went wrong. */
	note: string | null;
	/** Whether scripts from the Project's files come in. `null` for a place without a Rojo project. */
	rojo: {
		/** `off`: nobody asked for it, such as for a place that's only a file, or the user stopped Rojo. */
		state: "off" | "connecting" | "connected" | "failed";
		problem: string | null;
	} | null;
};

/** A Rojo that brings scripts from a Project's files into Studio. Each Rojo project has its own, on its own port. */
export type RojoServer = {
	/** The full path of its project file. */
	id: string;
	projectId: string;
	/** The places it's for. */
	name: string;
	/** The project file as the Project sees it. */
	file: string;
	state: "running" | "starting" | "stopped" | "failed";
	port: number | null;
	/** The app started it. One the user runs is used too, but never stopped. */
	isOurs: boolean;
	problem: string | null;
	/** The names of the Studios that are connected. */
	studios: string[];
};

/** A program the app works with, and whether a newer one is out. `null` is not known. */
export type Version = {
	installed: string | null;
	latest: string | null;
	isOutdated: boolean;
};

export type Versions = {
	studio: Version;
	isStudioUpdating: boolean;
	/** The part of Rojo inside Studio. */
	rojoPlugin: Version;
	/** The Rojo each Project asks for. */
	rojo: (Version & { projectId: string })[];
};

/** What an update says while it runs. `end` comes last. */
export type UpdateEvent =
	| { type: "text"; text: string }
	| { type: "end"; isDone: boolean; seconds: number };

/** A program that runs the commands of agents without a new shell each time. */
export type FastshStatus = {
	/** Where it is. `null` while it isn't installed. */
	path: string | null;
	installed: string | null;
	/** `null` when GitHub didn't say. */
	latest: string | null;
	isOutdated: boolean;
	/** A package manager put it there, and has to update it. */
	isManaged: boolean;
	/** Whether agents of each Provider use it inside the app. */
	isOn: Record<Provider, boolean>;
	/** Whether the user also set it up in the Provider's own settings, for outside the app. */
	isConfigured: Record<Provider, boolean>;
	/** Whether the Provider itself is there and signed in. */
	hasProvider: Record<Provider, boolean>;
};

/** Everything about Roblox Studio that changes by itself. */
export type StudiosState = {
	isInstalled: boolean;
	/** Whether Studio is signed in to Roblox, or null when it's not known. */
	isSignedIn: boolean | null;
	/** In GB. */
	freeMemory: number;
	studios: StudioWindow[];
	rojo: RojoServer[];
	/** `null` until they were looked up. */
	versions: Versions | null;
};

/** The user's own key for Roblox's web services. The key itself never leaves the server. */
export type RobloxKey = {
	userId: number | null;
	/** What it's allowed to do, such as "asset:write". */
	scopes: string[];
	/** Why it can't be used right now. */
	problem: string | null;
};

/** `done` is a Thread that finished and hasn't been opened since. */
export type ThreadStatus =
	"working" | "needs-you" | "waiting" | "done" | "idle";

export type Attachment = { id: string; name: string };

/** What a message is about: a message of the agent, or the part of it that was selected. */
export type Reply = { id: string; text: string };

/** A playtest that an agent runs right now. */
export type PlaytestRun = {
	threadId: string;
	about: string;
	startedAt: number;
	/** What happens around the steps, such as “Starting the game”. Empty while it plays. */
	doing: string;
	steps: {
		text: string;
		state: "waiting" | "running" | "done" | "failed";
		startedAt: number | null;
		seconds: number | null;
		/** At most this long. */
		limit: number | null;
	}[];
};

/** A playtest of an agent that's over. Pictures are places in the step's own list. */
export type PlayedPlaytest = {
	steps: {
		text: string;
		/** `waiting` never got its turn. */
		state: "done" | "failed" | "waiting";
		seconds: number | null;
		/** What it gave back, or why it failed. */
		said?: string;
		pictures?: number[];
	}[];
	/** Why it never got into the game. */
	problem?: string;
	/** Pictures of that. */
	pictures?: number[];
	took?: string;
	/** What the game wrote into Studio's output. */
	output?: string;
};

/** A playtest that goes with a message, and which of its comments. */
export type PlaytestRef = { id: string; title: string; comments: string[] };

/** A Design that goes with a message, and which of the comments on it. */
export type DesignRef = { id: string; title: string; comments: string[] };

/** A plan or an issue that goes with a message. */
export type WorkRef = { type: "plan" | "issue"; id: string; title: string };

export type Message = {
	text: string;
	images: Attachment[];
	replyTo?: Reply;
	playtest?: PlaytestRef;
	work?: WorkRef[];
	designs?: DesignRef[];
};

export const issueStatuses = [
	/** Nobody looked at it closely yet. */
	"needs-triage",
	/** The user has to decide or explain something. */
	"needs-info",
	/** Its spec has all an agent needs. */
	"ready-for-agent",
	/** Only the user can do or judge it. */
	"ready-for-human",
	"in-progress",
	"done",
	"wontfix",
] as const;
export type IssueStatus = (typeof issueStatuses)[number];

export const issuePriorities = [
	"urgent",
	"high",
	"medium",
	"low",
	"none",
] as const;
export type IssuePriority = (typeof issuePriorities)[number];

export const planKinds = ["feature", "work"] as const;
/** `feature`: something the game gets. `work`: a piece of work, such as "Overnight fixes". */
export type PlanKind = (typeof planKinds)[number];

/** Issues that belong together, and what every agent has to know about them. */
export type Plan = {
	id: string;
	projectId: string;
	title: string;
	kind: PlanKind;
	/** The goal, how to go about it, and what it depends on. Markdown. */
	brief: string;
	/** The Thread of the agent that runs it, if the user started one. */
	threadId?: string | null;
	/** Where the user put it on the canvas. */
	canvas?: { x: number; y: number } | null;
	createdAt: number;
	updatedAt: number;
};

/** Stands for the Thread when another person did it, on another PC. */
export const SOMEONE = "someone";

/** One thing that happened to an issue. */
export type IssueEvent = {
	id: string;
	at: number;
	/** The Thread of the agent that did it, or `null` for the user. */
	threadId: string | null;
	what:
		| "created"
		| "status"
		| "priority"
		| "plan"
		| "title"
		| "spec"
		| "blocked"
		| "thread"
		| "note";
	from?: string;
	to?: string;
	/** What they wrote about it. Markdown. */
	text?: string;
};

/** A comment from a playtest that an issue comes from. It stays when the playtest is deleted. */
export type IssueSource = {
	playtestId: string;
	commentId: string;
	second: number;
	text: string;
	image: Attachment | null;
};

/** One piece of work. */
export type Issue = {
	id: string;
	projectId: string;
	/** Counted in each Project: #12. */
	number: number;
	planId: string | null;
	title: string;
	/** Markdown. */
	spec: string;
	status: IssueStatus;
	priority: IssuePriority;
	/** Its place in the plan. Agents work from the first to the last. */
	order: number;
	/** Where the user put it on the canvas, from the corner of its plan. */
	canvas?: { x: number; y: number } | null;
	/** Issues that have to be closed first. */
	blockedBy: string[];
	/** The Thread that works on it, or did last. */
	threadId: string | null;
	sources: IssueSource[];
	history: IssueEvent[];
	createdAt: number;
	updatedAt: number;
	closedAt: number | null;
};

export type IssueSummary = Omit<Issue, "spec" | "history" | "sources"> & {
	/** The playtest comments it comes from. */
	commentIds: string[];
};

/** Everything that has to be done in a Project, in order. */
export type Work = { plans: Plan[]; issues: IssueSummary[] };

/** Something the user wrote down while playing. */
export type PlaytestComment = {
	id: string;
	at: number;
	/** Since they joined. */
	second: number;
	placeName: string;
	/** Can be empty when the picture says it. */
	text: string;
	/** The part of the screen it's about. */
	image: Attachment | null;
};

/** One time the user played their own game on Roblox. */
export type Playtest = {
	id: string;
	projectId: string;
	title: string;
	/** The user chose the title. */
	isNamed: boolean;
	placeId: number;
	universeId: number | null;
	placeName: string;
	/** The servers they were on. Sub-places are stops too. */
	stops: { name: string; placeId: number; serverId: string; at: number }[];
	/** The published version they played. `null` without a Roblox key. */
	version: number | null;
	/** What the Project's files were like then. */
	branch: string | null;
	commit: string | null;
	clientVersion: string;
	serverVersion: string | null;
	startedAt: number;
	/** `null` while they play. */
	endedAt: number | null;
	/** The last time the game was seen running. */
	seenAt: number;
	comments: PlaytestComment[];
	/** What the game's scripts wrote on the user's client. */
	output: {
		second: number;
		level: "info" | "warning" | "error";
		text: string;
		times: number;
	}[];
};

export type PlaytestSummary = Omit<Playtest, "comments" | "output"> & {
	comments: number;
	pictures: number;
	/** Warnings and errors. */
	problems: number;
};

/**
 * Who began a Thread. `delegate` is a Delegate: another agent handed it a task. `subagent` is a Provider's own helper,
 * which can only be read.
 */
export type ThreadOrigin = "user" | "delegate" | "subagent";

/** Who works in a Thread: Kubyx, the app's own game maker, or the Provider's agent as it is. */
export const agentKinds = ["kubyx", "plain"] as const;
export type AgentKind = (typeof agentKinds)[number];

/**
 * `planning`: works out how. `waiting`: can't go on by itself, for the user, Studio or another agent.
 */
export const trailStates = [
	"todo",
	"planning",
	"working",
	"waiting",
	"done",
] as const;
export type TrailState = (typeof trailStates)[number];

export type TrailStep = {
	/** What will be there afterwards, in a few words. */
	title: string;
	state: TrailState;
	/** What it waits for, or what came out of it. */
	note: string;
	startedAt: number | null;
	endedAt: number | null;
};

/** The way through what an agent does right now, as it laid it out itself. */
export type Trail = { title: string; steps: TrailStep[]; changedAt: number };

/** What the user wants to be true in the end. Claude checks it each time it wants to stop, and goes on until it is. */
export type Goal = {
	text: string;
	setAt: number;
	/** How many times it was checked and wasn’t reached. */
	checks: number;
	/** What the last check said is missing. */
	reason: string | null;
};

export type Thread = {
	id: string;
	projectId: string;
	/** The Thread whose agent started this one. */
	parentId: string | null;
	origin: ThreadOrigin;
	/** The Thread it's a copy of. That one may be gone by now. */
	forkedFrom: string | null;
	agent: AgentKind;
	/** A Delegate that leads a part of a big plan, with Delegates of its own. */
	leads: boolean;
	/** The user is away, so nothing in it waits for them. Only the first Thread has it, and it counts for all below. */
	alone: boolean;
	/** The last thing its agent wanted the user to notice. */
	alert: { id: string; title: string; text: string } | null;
	title: string;
	provider: Provider;
	model: string;
	effort: Effort;
	fast: boolean;
	accessMode: AccessMode;
	branch: string | null;
	status: ThreadStatus;
	/** When this status began. */
	statusSince: number;
	/** Why it waits. */
	reason: "limit" | "delegates" | "studio" | "jobs" | null;
	/** When a Thread that hit a usage limit continues. */
	resumeAt: number | null;
	settledAt: number | null;
	queued: Message | null;
	/** What a sub-agent does and said. Other Threads don't have it. */
	activity: Activity | null;
	trail: Trail | null;
	goal: Goal | null;
	tokens: number;
	tokenLimit: number;
	/** Until when the Provider still has the conversation ready, if it says so. After that, all of it is read again. */
	cacheUntil: number | null;
	createdAt: number;
};

export const studioTools = [
	"look",
	"run",
	"playtest",
	"entry",
	"picture",
	"save",
	"reopen",
	"publish",
	"close",
	"show",
	"upload",
	"pull",
	"copy",
	"setup",
	"more",
] as const;
export type StudioTool = (typeof studioTools)[number];

export const designTools = [
	"list",
	"guide",
	"kit",
	"look",
	"pictures",
	"comments",
] as const;
export type DesignTool = (typeof designTools)[number];

export const pageTools = ["check", "show"] as const;
export type PageTool = (typeof pageTools)[number];

export const browserTools = ["open", "look", "act", "run"] as const;
export type BrowserTool = (typeof browserTools)[number];

/** Something an agent does with the browser beside its Thread. Only the app's window can do it. */
export type BrowserCall = { id: string; threadId: string } & (
	| { do: "open"; url: string }
	/** Opens a Design or a 3D model beside the Thread. */
	| { do: "show"; kind: "design" | "model"; shown: Shown }
	/** One command of the browser's own remote control. */
	| { do: "send"; method: string; params: Record<string, unknown> }
);

/** Something a design can be set to while it runs. */
export type DesignValue = string | number | boolean;

/** The screens a Design is shown on, in Roblox’s own pixels. `inset` is the height of Roblox’s bar at the top. */
export const designDevices = {
	pc: { name: "PC", w: 1920, h: 1080, inset: 58, touch: false },
	laptop: { name: "Laptop", w: 1366, h: 768, inset: 58, touch: false },
	tablet: { name: "Tablet", w: 1180, h: 820, inset: 58, touch: true },
	phone: { name: "Phone", w: 844, h: 390, inset: 58, touch: true },
} as const;
export type DesignDevice = keyof typeof designDevices;

/** One way a Design could look. */
export type DesignVariant = { id: string; title: string; about: string };

export type DesignSummary = {
	/** The name of its folder, such as "pet-shop". */
	id: string;
	title: string;
	about: string;
	/** None for a Design that only has one look. */
	variants: DesignVariant[];
	/** The variant the user decided on. */
	chosen: string | null;
	/** All that aren't done. */
	openComments: number;
	/** The Threads that worked on it, showed it or were told about it, the last one first. */
	threads: string[];
	/** Changes whenever the Design would look different, also through the game’s own files. */
	stamp: string;
	updatedAt: number;
};

export const commentStatuses = [
	"todo",
	/** An agent is on it. */
	"working",
	/** An agent can't go on without the user. Its note says why. */
	"waiting",
	"done",
] as const;
export type CommentStatus = (typeof commentStatuses)[number];

export type DesignComment = {
	id: string;
	at: number;
	text: string;
	variant: string | null;
	device: DesignDevice;
	/** Where it was put on the screen. */
	x: number;
	y: number;
	/** The page it was on, if the Design has pages. */
	page?: { id: string; name: string };
	/** The Situation it was in, if everything was set as that says. */
	situation?: string;
	/** What it was put on, and where the Project’s files make that. */
	element: {
		name: string;
		class: string;
		path: string;
		text?: string;
		file?: string;
		line?: number;
		/** Where it is on the screen, and how large. */
		box?: { x: number; y: number; w: number; h: number };
		inside: string[];
	} | null;
	/** What the Design was set to. */
	state: Record<string, DesignValue>;
	status: CommentStatus;
	/** The Thread it was sent to, or whose agent works on it. The user's own changes make it unsent again. */
	threadId?: string;
	/** What an agent did about it, or waits for. */
	note?: string;
};

/** It's to do, and no agent knows about it yet. */
export const isUnsent = ({
	status,
	threadId,
}: Pick<DesignComment, "status" | "threadId">) =>
	status === "todo" && !threadId;

/** What every interface of a Project has in common. */
export type DesignKit = {
	name: string;
	colors: { name: string; value: string; use: string }[];
	fonts: { family: string; weight: string; use: string }[];
	/** Ready parts, from the game or only from the kit. */
	pieces: { name: string; path: string; use: string }[];
	/** Pictures of Designs the user decided on. */
	screens: { id: string; title: string }[];
	/** The rules, as Markdown. */
	rules: string;
	/** Why the kit’s file can’t be read. */
	problem: string | null;
};

export type Designs = {
	designs: DesignSummary[];
	kit: DesignKit | null;
	/** Where the server offers what Designs are made of. Ends with a slash. */
	files: string;
	/** Other Projects whose kit could be taken over. */
	kits: { projectId: string; name: string }[];
};

/** A `map` can be walked through, an `object` stands still, and an `entity` lives: a player, an NPC or a pet. */
export const modelKinds = ["map", "object", "entity"] as const;
export type ModelKind = (typeof modelKinds)[number];

/** How agents make 3D models. */
export const modelWays = ["blender", "code"] as const;
export type ModelWay = (typeof modelWays)[number];

/** What the app found of Blender on this PC. */
export type BlenderStatus = {
	path: string | null;
	version: string | null;
	/** From before the versions the app works with. */
	isTooOld: boolean;
	/** The user pointed at it. */
	isChosen: boolean;
	/** What lets agents work inside of Blender. */
	mcp: {
		/** Names of the ones the user gave each Provider. */
		names: Record<Provider, string[]>;
		/** Where rust-blender-mcp is. */
		path: string | null;
		installed: string | null;
		/** `null` when GitHub didn’t say. */
		latest: string | null;
		isOutdated: boolean;
		/** Agents get it from the app, because the user has none. */
		isFromApp: Record<Provider, boolean>;
	};
};

export const modelTools = [
	"way",
	"publish",
	"list",
	"start",
	"progress",
	"show",
	"look",
	"review",
	"comments",
	"groups",
	"paces",
	"run",
] as const;
export type ModelTool = (typeof modelTools)[number];

export type ModelPoint = [number, number, number];

/** One way an animation is used in the game, such as a slow and a fast run made from the same movement. */
export type ModelPace = {
	title: string;
	/** How fast the character moves, in studs a second. */
	speed: number;
	/** How fast the animation plays. 1 is normal. */
	rate: number;
	/** The size it’s for, by title. Without one, it’s for every size. */
	size: string | null;
};

/** How large the game shows a character, such as a pet that grew. */
export type ModelSize = {
	title: string;
	/** Times the size it was made in. */
	scale: number;
};

/** One animation of a 3D model. */
export type ModelClip = {
	/** As in Blender. */
	name: string;
	title: string;
	about: string;
	/** It goes on without an end, such as a walk. */
	loops: boolean;
	seconds: number;
	fps: number;
	/** The number of its first frame, as in Blender. */
	start: number;
	/** How fast the character moves while it plays normally, in studs a second, or null when nobody said it. */
	speed: number | null;
	/** What the agent wants the user to judge. */
	paces: ModelPace[];
	/** The user said it’s good, and it didn’t change since. */
	isApproved: boolean;
};

export type ModelFacts = {
	triangles: number;
	parts: number;
	materials: number;
	bones: number;
	/** Pieces that belong to effects. */
	effects: number;
	bytes: number;
	/** Across, deep and up, in studs. */
	size: ModelPoint | null;
};

/** One way a 3D model could look. */
export type ModelVariant = {
	id: string;
	title: string;
	about: string;
	clips: ModelClip[];
	facts: ModelFacts;
	/** What Roblox can’t do with it, for the agent to repair. */
	problems: string[];
	isApproved: boolean;
	/** `null` when its file doesn’t say. */
	way: ModelWay | null;
	madeAt: number;
	/** Changes with its file. */
	stamp: string;
};

/** The agent wants to know what the user thinks. */
export type ModelReview = {
	id: string;
	at: number;
	threadId: string;
	/** What to look at, in its words. */
	ask: string;
	variant: string | null;
	/** The animations it’s about. None means the model itself. */
	clips: string[];
	/** Frames of one animation, as in Blender. */
	focus: { clip: string; from: number; to: number } | null;
};

/** 3D models that belong together. Groups can lie in each other. */
export type ModelGroup = {
	id: string;
	title: string;
	about: string;
	/** The group it lies in. */
	parent: string | null;
	updatedAt: number;
	/** Changes with its own picture. Without one, it shows what’s in it. */
	picture: string | null;
};

export const soundKinds = ["effect", "ambience", "music"] as const;
export type SoundKind = (typeof soundKinds)[number];
/** Codex' own Sound tool, on the user's plan, or ElevenLabs with their key. */
export const soundMakers = ["codex", "elevenlabs"] as const;
export type SoundMaker = (typeof soundMakers)[number];

/** What was measured in a recording. */
export type SoundFacts = {
	seconds: number;
	/** When one begins to hear something. */
	start: number;
	/** When its strongest hit lands. */
	hit: number;
	/** The loudest it gets, from 0 to 1. */
	peak: number;
	/** How loud its loudest part feels, in dB. */
	level: number;
	/** Its shape in a few bars, from 0 to 100. */
	bars: number[];
};

/** One way a Sound could be. */
export type SoundVariant = SoundFacts & {
	id: string;
	title: string;
	about: string;
	/** `file`: an agent had it already. */
	by: SoundMaker | "file";
	prompt: string;
	loops: boolean;
	madeAt: number;
	/** The name of its file. */
	file: string;
	/** Changes with its file. */
	stamp: string;
	/** The agent thinks it's the best one. */
	isPick: boolean;
	/** Its id on Roblox, once it's in the game. */
	asset: string | null;
};

/** Something one hears in the game. */
export type Sound = {
	/** The name of its folder, such as "hammer-hit". */
	id: string;
	title: string;
	about: string;
	kind: SoundKind;
	updatedAt: number;
	threadId: string | null;
	variants: SoundVariant[];
	/** The variant the user decided on. */
	chosen: string | null;
	/** An agent waits for the user to choose. Sounds that were shown together have the same `id`. */
	ask: { id: string; threadId: string } | null;
};

/** Where a Sound plays in an animation of a 3D model. */
export type SoundCue = {
	id: string;
	/** The Sound's id. The variant is the chosen one, or else the first. */
	sound: string;
	/** The animation, as in Blender. */
	clip: string;
	/**
	 * When its hit lands, in seconds of the animation. Ambience and music begin there instead. So another variant, with its hit
	 * somewhere else, still fits.
	 */
	at: number;
	/** From 0 to 2. */
	volume: number;
	/** How fast it plays, which also changes its pitch. */
	rate: number;
};

/** How long a recording plays until the moment that has to fit, in seconds. */
export const soundLead = (
	{ rate }: Pick<SoundCue, "rate">,
	{ hit, start }: Pick<SoundVariant, "hit" | "start">,
	kind: SoundKind,
) => (kind === "effect" ? hit : start) / rate;

/** When a recording has to begin, in seconds of an animation that plays at this speed. Below zero, its beginning is left out. */
export const soundBegins = (at: number, lead: number, speed = 1) =>
	at - lead * speed;

/** How loud everything is meant to be, in dB. A phone is quiet, and the music is under it. */
const EVEN = { effect: -18, ambience: -30, music: -26 };

/** Recordings come out very differently loud. This makes them alike, in the app and in the game. */
export const soundGain = (
	{ level, peak }: Pick<SoundVariant, "level" | "peak">,
	kind: SoundKind,
) =>
	peak < 0.01
		? 1
		: Math.min(
				3,
				0.98 / peak,
				Math.max(0.05, 10 ** ((EVEN[kind] - level) / 20)),
			);

/** The variant that counts: the one the user chose, or else the agent's favorite. */
export const soundHeard = <One extends { id: string; isPick: boolean }>({
	variants,
	chosen,
}: {
	variants: One[];
	chosen: string | null;
}): One | undefined =>
	variants.find(({ id }) => id === chosen) ??
	variants.find(({ isPick }) => isPick) ??
	variants[0];

/** An agent makes or listens to sounds in the background. */
export type SoundJob = {
	id: string;
	projectId: string;
	threadId: string;
	title: string;
	doing: string;
	startedAt: number;
};

export type Sounds = {
	sounds: Sound[];
	jobs: SoundJob[];
	/** Where the server offers their files. Ends with a slash. */
	files: string;
};

/** The user's account on ElevenLabs, without the key itself. */
export type ElevenLabsKey = {
	email: string | null;
	name: string | null;
	/** Such as "creator". */
	plan: string | null;
	/** Credits. `null` when the key may not read them. */
	used: number | null;
	limit: number | null;
	/** When the credits start over. */
	renewsAt: number | null;
	/** The plan was cancelled, and the credits are gone after this. */
	endsAt: number | null;
	/** Why it doesn't work. */
	problem: string | null;
	/** It works, but may not read the account. */
	isLimited: boolean;
};

export type ModelSummary = {
	/** The name of its folder, such as "corgi". */
	id: string;
	title: string;
	about: string;
	kind: ModelKind;
	/** The group it’s in. */
	group: string | null;
	updatedAt: number;
	/** `working` until the first variant is there, or while another round is made. */
	status: "working" | "exporting" | "ready";
	/** The agent behind it is really at it right now. */
	isWorking: boolean;
	/** What it did so far, with the newest last. */
	steps: { at: number; text: string }[];
	/** From 0 to 1, as far as the agent can tell. */
	share: number;
	threadId: string | null;
	variants: ModelVariant[];
	/** None when the game only has one. */
	sizes: ModelSize[];
	/** The variant the user decided on. */
	chosen: string | null;
	review: ModelReview | null;
	/** The Sounds of its animations. */
	cues: SoundCue[];
	openComments: number;
	/** Scripts and other files somebody put into its folder. They’re deleted with it. */
	ownFiles: string[];
	/** A rough version the agent showed on the way. Changes with it. */
	draft: string | null;
	/** Its small picture. Changes with it, and there's none until it's drawn. */
	thumb: string | null;
	/** While variants are exported. */
	exporting: {
		/** From 0 to 1, for all of them together. */
		share: number;
		/** What Blender does. */
		doing: string;
		at: number;
		of: number;
	} | null;
};

export type ModelComment = {
	id: string;
	at: number;
	text: string;
	variant: string;
	/** The animation, and the frame as in Blender. */
	clip: string | null;
	frame: number | null;
	/** How fast the floor and the animation went. Without a title, the user set it. */
	pace: { title: string | null; speed: number; rate: number } | null;
	/** The size it was shown in, by title. */
	size: string | null;
	point: ModelPoint | null;
	/** What it was put on, as it’s called in Blender. */
	part: string | null;
	bone: string | null;
	camera: {
		position: ModelPoint;
		target: ModelPoint;
		/** From top to bottom, in degrees. */
		fov?: number;
		/** Width by height of the view. */
		aspect?: number;
	};
	/** Whether it has a picture. */
	picture: boolean;
	isSent: boolean;
	isDone: boolean;
	/** What an agent did about it. */
	note?: string;
};

type Tint = [r: number, g: number, b: number];
/** The light of a Roblox game, in the numbers of its Lighting. */
export type GameLight = {
	/** The hour of the day. */
	clock: number;
	latitude: number;
	brightness: number;
	ambient: Tint;
	outdoor: Tint;
	/** What the sun is tinted with. */
	shift: Tint;
	diffuse: number;
	specular: number;
	exposure: number;
	/** In studs. */
	fog: { start: number; end: number; color: Tint } | null;
	saturation: number;
	contrast: number;
	bloom: number;
	/** From the Project, and not what every new place has. */
	isOwn: boolean;
};

export type Models = {
	/** How new ones are made, or `null` until the user chose. */
	way: ModelWay | null;
	models: ModelSummary[];
	/** By name. */
	groups: ModelGroup[];
	/** How the user sorted what lies in a group, or outside of all with "": "group:eggs", "model:corgi". */
	order: Record<string, string[]>;
	/** The ids of the models the user likes most. */
	favorites: string[];
	/** The game’s own light, if the Project’s files say it. */
	light: GameLight | null;
	/** Where the server offers their files. Ends with a slash. */
	files: string;
};

/** What Blender takes from this PC, with all its programs together. */
export type BlenderUsage = {
	programs: number;
	/** Of the whole processor, from 0 to 1. */
	cpu: number;
	/** In MB. */
	memory: number;
	/** From 0 to 1, or null when Windows doesn’t say. */
	gpu: number | null;
};

/** Something an agent runs in Blender through the app, such as an export for the game. */
export type BlenderJob = {
	id: string;
	title: string;
	/** The 3D model it’s for. */
	modelId: string | null;
	threadId: string;
	startedAt: number;
	/** From 0 to 1, or null while the script doesn’t say. */
	share: number | null;
	doing: string;
};

export type BlenderWork = { jobs: BlenderJob[]; usage: BlenderUsage | null };

/** What a tool call did, whichever agent made it. */
export type StepAction =
	/** Reading and searching. Calls in a row share one step. */
	| { type: "explore"; files: string[]; searches: string[] }
	/** Pictures it looked at. Each that could be kept is in `images`, under the name of its file. */
	| { type: "images"; files: string[]; images?: Attachment[] }
	/** Something with the Project’s workflows. */
	| {
			type: "workflow";
			tool: WorkflowTool;
			about: string;
			workflowId?: string;
			/** What came out of a step. */
			text?: string;
	  }
	| {
			type: "edit";
			path: string;
			isNew: boolean;
			isDeleted?: boolean;
			added: number;
			removed: number;
			/** The change, once it's made. */
			patch?: string;
			/** The newest lines, while they're being written. */
			live?: { code: string; firstLine: number };
	  }
	| {
			type: "command";
			command: string;
			/** Each one, when several ran in one call. */
			commands?: string[];
			about?: string;
			output?: string;
	  }
	| { type: "web"; query: string }
	/** Work given to another agent, which has a Thread of its own. */
	| { type: "delegate"; about: string; threadId?: string }
	/** Something with another Thread of the Project. */
	| {
			type: "thread";
			tool: ThreadTool;
			/** Its title, or what was searched for. */
			about: string;
			threadId?: string;
			/** What was sent, or what changed. */
			text?: string;
	  }
	/** Something with what runs by itself. */
	| {
			type: "schedule";
			tool: ScheduleTool;
			about: string;
			text?: string;
	  }
	/** Looked how much of the plans is used. */
	| { type: "limits"; text?: string }
	| { type: "skill"; name: string }
	| {
			/** Something in Roblox Studio. */
			type: "studio";
			tool: StudioTool;
			about: string;
			/** The Luau, or what a playtest did. */
			input?: string;
			output?: string;
			images?: Attachment[];
			/** What a playtest did, step by step. */
			played?: PlayedPlaytest;
	  }
	/** Something with the memory that all agents share. */
	| {
			type: "memory";
			tool: MemoryTool;
			about: string;
			/** The notes it read, or what it suggested. */
			items?: { title: string; detail?: string }[];
			/** What it found, read or saved, as Markdown. */
			text?: string;
	  }
	/** Something with the Project's plans and issues. */
	| {
			type: "issue";
			tool: IssueTool;
			/** Its number and title, or a plan. */
			about: string;
			status?: IssueStatus;
			items?: { title: string; detail?: string }[];
			text?: string;
	  }
	/** Something with the Project’s Designs. */
	| {
			type: "design";
			tool: DesignTool;
			about: string;
			/** The Design it’s about. */
			designId?: string;
			variant?: string;
			text?: string;
			images?: Attachment[];
	  }
	/** Something with the Project’s 3D models. `answer` is what the user said about one. */
	| {
			type: "model";
			tool: ModelTool | "answer";
			about: string;
			/** The model it’s about. */
			modelId?: string;
			text?: string;
			images?: Attachment[];
	  }
	/** Made pictures, or something around that. */
	| {
			type: "picture";
			tool: PictureTool;
			/** What's on it, in a few words. Codex' own tool doesn't say. */
			about: string;
			prompt?: string;
			/** `codex`, or an id of OpenRouter. */
			model?: string;
			/** Such as "16:9" and "2K". */
			facts?: string[];
			/** What it was given to go by. */
			references?: Attachment[];
			images?: Attachment[];
			/** Where they were saved. */
			files?: string[];
			/** Files it was given, until they're kept as `references`. */
			from?: string[];
			/** In dollars. Left out when it's part of a plan, or nobody said. */
			cost?: number;
			text?: string;
	  }
	/** Something with the Project’s Sounds. `answer` is what the user said about some. */
	| {
			type: "sound";
			tool: SoundTool | "answer";
			about: string;
			/** The Sounds that were made or shown. */
			soundIds?: string[];
			text?: string;
	  }
	/** Told the makers of the app what could be better about it. */
	| { type: "feedback"; title: string; text: string }
	/** A page of HTML that the agent made. Once it's shown, it stands in the conversation itself. */
	| {
			type: "page";
			tool: PageTool;
			/** Its title. */
			about: string;
			pageId?: string;
			/** In pixels, at the width of a conversation. */
			height?: number;
			text?: string;
			images?: Attachment[];
	  }
	/** Something in the browser beside the Thread. */
	| {
			type: "browser";
			tool: BrowserTool;
			/** The page or the site. */
			about: string;
			text?: string;
			images?: Attachment[];
	  }
	/** Told the user something, outside of the conversation too. */
	| { type: "notify"; title: string; text: string }
	/** Works without the user from here on, or with them again. */
	| { type: "alone"; on: boolean }
	/** Something only the user can decide. */
	| {
			type: "ask";
			questions: Question[];
			/** One for each question, once the user answered. */
			answers?: string[];
			/** A Delegate asked the agent it works for, and not the user. */
			isForAgent?: boolean;
	  }
	| { type: "tool"; name: string; server?: string };

/** What an agent wants to know, with answers to choose from. The user can also write their own. */
export type Question = {
	question: string;
	options: { label: string; detail?: string }[];
	/** More than one can be true. */
	isMulti?: boolean;
};

export const workflowTools = ["list", "save", "start", "step"] as const;
export type WorkflowTool = (typeof workflowTools)[number];

/** Work that comes up again and again, written down as steps for any agent. */
export type Workflow = {
	/** The name of its file, such as "pet-pace". */
	id: string;
	title: string;
	about: string;
	categories: string[];
	/** `text` is Markdown, and says how it’s done. */
	steps: { title: string; text: string }[];
	createdAt: number;
	updatedAt: number;
};

export type WorkflowRunStep = {
	title: string;
	state: "waiting" | "running" | "done" | "skipped";
	/** What came out of it, or why it was skipped. */
	note: string;
	startedAt: number | null;
	endedAt: number | null;
};

/** A Thread that goes through a workflow, or went through it. */
export type WorkflowRun = {
	id: string;
	workflowId: string;
	projectId: string;
	threadId: string;
	title: string;
	state: "running" | "done" | "stopped";
	startedAt: number;
	endedAt: number | null;
	steps: WorkflowRunStep[];
};

/** The newest runs come first. */
export type Workflows = { workflows: Workflow[]; runs: WorkflowRun[] };

export const issueTools = ["list", "read", "plan", "create", "update"] as const;
export type IssueTool = (typeof issueTools)[number];

export const soundTools = [
	"create",
	"generate",
	"music",
	"review",
	"sync",
	"show",
	"list",
	"publish",
] as const;
export type SoundTool = (typeof soundTools)[number];

export const memoryTools = [
	"search",
	"read",
	"save",
	"notes",
	"propose",
] as const;
export type MemoryTool = (typeof memoryTools)[number];

export type Activity = {
	/** How many things it did so far. */
	steps: number;
	/** What it does right now. */
	doing: StepAction | null;
	/** The beginning of the last thing it said, as Markdown. */
	said: string;
};

export type StepStatus =
	| "running"
	| "needs-you"
	| "done"
	| "failed"
	/** The user didn't allow it. */
	| "skipped"
	/** The user stopped the agent, or the app closed. */
	| "stopped";

export type Item =
	| {
			id: string;
			kind: "user";
			at: number;
			text: string;
			images: Attachment[];
			steered: boolean;
			/** Another agent wrote it, not the user. */
			fromAgent?: boolean;
			/** The Thread of that agent, when it isn't the one that started this. */
			fromThread?: string;
			/** It came by itself, at its time. */
			fromSchedule?: string;
			replyTo?: Reply;
			playtest?: PlaytestRef;
			work?: WorkRef[];
			designs?: DesignRef[];
			/** The agent hasn't read it yet, so it can still be taken back. */
			isUnread?: boolean;
	  }
	| {
			id: string;
			kind: "agent";
			at: number;
			text: string;
			streaming: boolean;
	  }
	| {
			id: string;
			kind: "step";
			at: number;
			status: StepStatus;
			endedAt?: number;
			/** Another tool has to finish first. */
			isQueued?: boolean;
			action: StepAction;
			/** What went wrong. */
			error?: string;
	  }
	| {
			id: string;
			kind: "outcome";
			at: number;
			seconds: number;
			files: { path: string; added: number; removed: number }[];
	  }
	| {
			id: string;
			kind: "notice";
			at: number;
			notice:
				| "stopped"
				| "interrupted"
				/** The app closed while the agent worked, and it went on by itself afterwards. */
				| "resumed"
				| "failed"
				| "signed-out"
				/** Older messages are being summarized. */
				| "shortening"
				/** Older messages were summarized to make room. */
				| "shortened"
				/** The user gave it a goal, and `detail` is what it is. */
				| "goal-set"
				/** `detail` says why it counts as reached. */
				| "goal-reached"
				| "goal-cleared";
			detail?: string;
	  }
	| {
			/** A sub-agent reported back to the agent that started it. */
			id: string;
			kind: "report";
			at: number;
			threadId: string;
			title: string;
			result: "done" | "failed" | "stopped";
			/** What it said, as Markdown. */
			text?: string;
	  };

export type StepItem = Extract<Item, { kind: "step" }>;

/** What fills an agent's context right now. */
export type ContextUsage = {
	used: number;
	limit: number;
	/** The biggest first. */
	parts: { name: string; tokens: number }[];
	/** The agent summarizes older messages by itself when this many are used. */
	shortensAt: number | null;
	/** Tools that only take room once the agent looks them up. */
	onDemand: number;
	/** Counted from the length of the texts, because the Provider doesn't say. */
	isEstimate: boolean;
};

/** Tools from one place, such as an MCP server. */
export type ToolGroup = {
	name: string;
	/** Why its tools aren't there. */
	problem?: string;
	tools: {
		name: string;
		about?: string;
		/** What it takes, as a JSON schema. */
		input?: string;
		/** The agent only knows its name until it looks it up. */
		isOnDemand?: boolean;
	}[];
};

/** Everything that happened, the way the Provider keeps it. */
export type HistoryEntry =
	| { type: "user"; at: number; text: string; isFromApp: boolean }
	| { type: "agent"; at: number; text: string }
	/** Providers rarely give the words. */
	| { type: "thinking"; at: number; text: string; seconds?: number }
	| {
			type: "call";
			at: number;
			endedAt?: number;
			id: string;
			name: string;
			server?: string;
			input: string;
			output?: string;
			isFailed: boolean;
	  }
	| { type: "note"; at: number; title: string; text?: string };

export type HistoryTurn = {
	id: string;
	startedAt: number;
	endedAt: number;
	model?: string;
	/** Tokens. `read` came from the cache, which costs much less. */
	usage?: { requests: number; input: number; read: number; output: number };
	entries: HistoryEntry[];
};

/** Everything there is to know about a Thread. */
export type ThreadDetails = {
	folder: string;
	/** The Provider's own id for the conversation. */
	sessionId: string | null;
	/** What the agent was told before the first message. */
	instructions: { name: string; text: string }[];
	turns: HistoryTurn[];
	/** Only what the app shows is known, not everything the agent saw. */
	isPartial: boolean;
};

/** What going back to before a message would undo. */
export type RewindPlan = {
	/** Files that agents changed since then. One that changed again in another way can't be undone. */
	files: { path: string; canUndo: boolean }[];
	/** Commands ran, or something changed in Studio. That stays. */
	hasMore: boolean;
	/** Sub-agents that started since then. */
	agents: number;
};

/** The agent waits until the user answers. */
export type Approval = {
	id: string;
	request:
		| { type: "command"; command: string }
		| {
				type: "edit";
				path: string;
				isOutside: boolean;
				patch?: string;
				/** How many more files it changes. */
				others?: number;
		  }
		| { type: "web"; url: string }
		| { type: "tool"; name: string; server?: string; input: string }
		| { type: "question"; questions: Question[] }
		/** The user chooses what makes the pictures of this Thread. Answered like a question, with the model first. */
		| {
				type: "image-model";
				title: string;
				prompt: string;
				references: Attachment[];
				count: number;
				/** Such as "16:9" and "2K". */
				facts: string[];
		  }
		/** The user looks at a 3D model, and answers there. */
		| {
				type: "review";
				modelId: string;
				title: string;
				ask: string;
				clips: string[];
		  };
	reason?: string;
	canAlwaysAllow: boolean;
};

/** The id of the limit that only pictures have. */
export const PICTURE_LIMIT = "pictures";

/** One of a plan's limits. All of them count at the same time. */
export type UsageWindow = {
	/** Stays the same whenever it's read again. */
	id: string;
	kind: "session" | "weekly" | "monthly";
	/** Only this model counts here. */
	model?: string;
	/** From 0 to 1. */
	used: number;
	resetsAt: number | null;
	/** How long it lasts from one reset to the next. */
	minutes: number;
};

/** Resets the Provider gave away, to use whenever a limit is in the way. */
export type BankedResets = {
	count: number;
	kinds: {
		/** What it refills. `model` is the limit that only one model has. */
		clears: "session" | "weekly" | "all" | "model";
		count: number;
		/** When the first of them is gone. */
		expiresAt: number | null;
	}[];
};

export type Usage = {
	/** From 0 to 1, of the limit that matters most right now. */
	used: number;
	resetsAt: number | null;
	/** The shortest first, and those of one model last. */
	windows: UsageWindow[];
	/** Such as "Pro". */
	plan: string | null;
	/** Null when nobody could say. */
	resets: BankedResets | null;
	readAt: number;
};

/** What's known about the resets OpenAI gives everyone. It only says so on X, and codex-resets.com keeps track. */
export type CodexNews = {
	/** Announced, but nobody saw it happen yet. */
	next: {
		kind: "regular" | "banked";
		at: number | null;
		url: string | null;
	} | null;
	/** Nothing is announced, but there are signs. A guess of that site. */
	watch: {
		isStrong: boolean;
		/** From 0 to 100. */
		chance: number | null;
		url: string | null;
	} | null;
	last: { kind: "regular" | "banked"; at: number; url: string | null } | null;
	averageDays: number | null;
	readAt: number;
};

/** What isn't committed in a Project's folder, and how it stands to the other side. */
export type GitFacts = {
	branch: string;
	hasRemote: boolean;
	ahead: number;
	behind: number;
	files: number;
	added: number;
	removed: number;
};

/** How busy this PC is. Sizes are in GB. */
export type MachineFacts = {
	/** From 0 to 1. */
	cpu: number;
	memory: { used: number; all: number };
	disk: { used: number; all: number } | null;
};

export const threadWidths = ["comfortable", "wide", "full"] as const;

/** What the app is, and where it runs. */
/** What's in the folder where someone worked on their game until now. */
export type OldFolder = {
	path: string;
	files: number;
	scripts: number;
	/** Place files. */
	places: number;
	/** CLAUDE.md, AGENTS.md and the like, as full paths. */
	instructions: string[];
	skills: number;
	/** MCP servers it's set up with. */
	servers: string[];
	/** What Claude wrote down about it. */
	notes: number;
	notesFolder: string | null;
	/** Conversations with Claude. */
	talks: number;
	talkFolder: string | null;
	/** Files agents only made for a while, outside of the folder. */
	scratch: { path: string; files: number }[];
	hasGit: boolean;
	hasRojo: boolean;
	/** The app worked in it before. */
	isKubyx: boolean;
};

export type AboutApp = {
	version: string;
	/** Everything it keeps for the user. */
	dataFolder: string;
	/** In bytes. */
	dataSize: number;
	windows: string;
	/** What runs the agents. */
	bun: string;
};

/** What the app itself can be read in. */
export const languages = ["en", "pt-BR"] as const;
export type Language = (typeof languages)[number];

/** Pages that explain themselves the first time somebody opens them. */
export const tours = [
	"issues",
	"designs",
	"3d",
	"workflows",
	"places",
	"playtests",
	"studios",
	"memory",
] as const;
export type TourName = (typeof tours)[number];

export type Settings = {
	/** `null` until the user chose one. Then it's the one of the PC, if the app has it. */
	language: Language | null;
	/** The welcome is over. */
	isWelcomed: boolean;
	/** The tours the user has seen, or didn't want. */
	seenTours: TourName[];
	/** After how many days a Done Thread settles by itself. `null` turns it off. */
	autoSettleDays: number | null;
	/** What a new Thread starts with. */
	agent: AgentKind;
	model: string;
	effort: Effort;
	fast: boolean;
	accessMode: AccessMode;
	/** Font names, as Windows knows them. */
	font: string;
	codeFont: string;
	/** The size of normal text, in pixels. */
	textSize: number;
	/** How much of the window a conversation takes. */
	threadWidth: (typeof threadWidths)[number];
	/** Whether the pictures of an effort may move. */
	effortMotion: boolean;
	/** MCP servers that agents in the app don't get. In the Provider's own apps, they stay as they are. */
	disabledServers: Record<Provider, string[]>;
	/** Where Blender is, when the user pointed at one. Empty means the app looks for it. */
	blender: string;
	/** Whether agents get fastsh. Until the user chooses, those get it that also have it outside the app. */
	fastsh: Partial<Record<Provider, boolean>>;
	/** Models that can't be chosen, by the user or by an agent. New ones are always there at first. */
	hiddenModels: string[];
	/** How many Studios may be awake at once, if there's enough memory. */
	maxStudios: number;
	/** Studios that nobody uses are frozen until they're needed. */
	studiosSleep: boolean;
	/** Places that are only a file on this PC don't show up on the Places and Studios pages. */
	hidePlaceFiles: boolean;
	/** Writes the names of Threads, and suggestions where the Provider has none of its own. */
	textModel: string;
	textEffort: Effort;
	textFast: boolean;
	/** What the user wants for the names of Threads. */
	titleInstructions: string;
	/** Whether the empty message box shows what the user may want to say next. */
	suggestPrompts: boolean;
	/** Agents that were working when the app closed go on when it opens again. */
	continueWork: boolean;
	/** Closing the window leaves the app running, with its icon beside the clock. */
	background: boolean;
	/** Windows shows a notification when an agent asks something. */
	notifiesAsks: boolean;
	/** And when a Thread is over. */
	notifiesDone: boolean;
	/** A sound when a Thread is over, whether or not the user is in the app. */
	doneSound: boolean;
	/** And when an agent asks something. */
	askSound: boolean;
	/** Agents write down what could be better about the app, and it counts what goes wrong with its tools. */
	autoFeedback: boolean;
	/** Agents may make pictures with the app's own tool. */
	images: boolean;
	/** What makes them in every Thread. Empty means that each Thread asks once. */
	imageModel: string;
	/** Agents may make sounds and music. */
	sounds: boolean;
	/** What makes effects and ambience, and what makes music. */
	soundMaker: SoundMaker;
	musicMaker: SoundMaker;
	/** Kubyx puts some emojis into what it says to the user. */
	emojis: boolean;
	/** The PC doesn't fall asleep while an agent works, or waits a few hours for a limit. */
	keepAwake: boolean;
	/** Where requests for schedules arrive on this PC. */
	requestPort: number;
	/** How the same port is reached from the internet, when the user has a tunnel. Empty means only from this PC. */
	requestAddress: string;
};

/** `problem`: something is wrong or misleading. `idea`: something is missing, or could be much easier. */
export const feedbackKinds = ["problem", "idea"] as const;
export type FeedbackKind = (typeof feedbackKinds)[number];

/** What someone said about the app itself. */
export type FeedbackReport = {
	id: string;
	from: "agent" | "user";
	at: number;
	/** The same thing can come again. */
	lastAt: number;
	count: number;
	/** The app's version when it came last. */
	version: string;
	kind: FeedbackKind;
	/** The app's tool it's about. */
	tool?: string;
	title: string;
	/** What happened. From a person, it's everything they wrote. */
	text: string;
	/** What would have prevented it. */
	help?: string;
	/** What the tool said last. */
	error?: string;
	provider?: Provider;
	model?: string;
};

/** What happened to the calls of one tool in one version of the app. */
export type FeedbackTool = {
	tool: string;
	version: string;
	calls: number;
	/** The input was refused. */
	misused: number;
	/** The tool gave up. */
	failed: number;
	/** The tool worked, and what it tried didn’t. */
	unsuccessful: number;
	/** The most frequent first, without anything personal. */
	errors: { text: string; count: number }[];
};

export type Feedback = {
	since: number;
	reports: FeedbackReport[];
	/** The ones with trouble, the worst first. */
	tools: FeedbackTool[];
	/** The last file the user made. What's in it isn't here anymore. */
	passedOn: { at: number; reports: number; path: string } | null;
};

export const defaultSettings: Settings = {
	language: null,
	isWelcomed: false,
	seenTours: [],
	autoSettleDays: 2,
	agent: "kubyx",
	disabledServers: perProvider(() => []),
	blender: "",
	fastsh: {},
	model: "opus",
	effort: "high",
	fast: false,
	accessMode: "auto",
	font: "Geist Variable",
	codeFont: "Geist Mono Variable",
	textSize: 15,
	threadWidth: "comfortable",
	effortMotion: true,
	hiddenModels: [],
	maxStudios: 3,
	studiosSleep: true,
	hidePlaceFiles: false,
	textModel: "gpt-6-luna",
	textEffort: "low",
	textFast: true,
	titleInstructions: "",
	suggestPrompts: true,
	continueWork: true,
	background: true,
	notifiesAsks: true,
	notifiesDone: true,
	doneSound: true,
	askSound: true,
	autoFeedback: true,
	images: true,
	imageModel: "",
	sounds: true,
	soundMaker: "codex",
	musicMaker: "codex",
	emojis: false,
	keepAwake: true,
	requestPort: 4517,
	requestAddress: "",
};

/** Everything outside a Thread's own conversation. Sent whole whenever it changes. */
export const memoryKinds = ["rule", "fact", "plan"] as const;
/** `rule`: how the user always wants it. `fact`: good to know. `plan`: decided for later. */
export type MemoryKind = (typeof memoryKinds)[number];

/** One thing agents remember about a Project. Its text is loaded when it's opened. */
export type MemoryPage = {
	path: string;
	title: string;
	kind: MemoryKind;
	updatedAt: number;
};

/** Two memories that are about the same thing. */
export type MemoryLink = {
	/** Their paths. */
	a: string;
	b: string;
	/** From 0 to 1. */
	strength: number;
	/** What both of them talk about. */
	words: string[];
	/** One names the other. */
	isNamed: boolean;
};

export type MemoryState = {
	/** The engine is on this computer. */
	isOn: boolean;
	/** How much of it was downloaded, from 0 to 1, while that happens. */
	install: number | null;
	problem: string | null;
	pages: MemoryPage[];
	/** What Claude wrote down for itself. `fresh` ones are new or changed since the last time. */
	notes: { total: number; fresh: number };
	/** An agent goes through the notes, or the user has to look at its suggestions. */
	sync: {
		threadId: string;
		total: number;
		covered: number;
		kept: number;
		dropped: number;
	} | null;
};

/** What an agent made out of Claude's notes. */
export type MemoryDraft = {
	memories: {
		id: string;
		/** The memory it replaces. */
		page: string | null;
		title: string;
		kind: MemoryKind;
		text: string;
		/** The notes it comes from. */
		from: string[];
	}[];
	dropped: { from: string; reason: string }[];
};

/** A command that goes on in the background, also after its agent ended its turn. */
export type Job = {
	id: string;
	title: string;
	command?: string;
	startedAt: number;
	/** From 0 to 1, if it says how far it is. */
	share?: number | null;
};

/** When something runs by itself. */
export type ScheduleTime =
	| { type: "every"; minutes: number }
	/** `time` is "HH:MM" on this PC. `days`: 0 is Sunday, and none means every day. */
	| { type: "daily"; time: string; days: number[] }
	| { type: "once"; at: number }
	/** A request from another program starts it. */
	| ({ type: "request" } & RequestRules);

export const requestTests = [
	"is",
	"is-not",
	"one-of",
	"starts-with",
	"exists",
] as const;
export type RequestTest = (typeof requestTests)[number];

/** What a request has to be like. */
export type RequestRules = {
	/** Every one has to fit. `path` is such as "body.action" or "headers.x-event". */
	filters: { path: string; test: RequestTest; value: string }[];
	/** Requests with the same text here run only once, such as "{{body.id}}". Empty turns it off. */
	onceKey: string;
	/** Requests with the same text here within a while become one run, with the newest. */
	mergeKey: string;
	mergeSeconds: number;
	/** The sender signs each request with a secret that both know. */
	signature: {
		header: string;
		encoding: "hex" | "base64";
		/** What's in front of it, such as "sha256=". */
		prefix: string;
	} | null;
};

/** `new`: each run has a new Thread. `own`: all have one together, and know what was before. `fresh`: the same, but without knowing it. */
export const scheduleTargets = ["new", "own", "fresh"] as const;
export type ScheduleTarget = (typeof scheduleTargets)[number];

/** Something agents do by themselves, later or again and again. */
export type Schedule = {
	id: string;
	projectId: string;
	title: string;
	prompt: string;
	isOn: boolean;
	when: ScheduleTime;
	target: ScheduleTarget;
	/** Where `own` and `fresh` run. Null until the first run starts it. */
	threadId: string | null;
	/** While that Thread works: wait until it's done, or tell it right away. */
	whenBusy: "wait" | "steer";
	/** What a Thread it starts gets. */
	agent: AgentKind;
	model: string;
	effort: Effort;
	fast: boolean;
	accessMode: AccessMode;
	/** A command that decides before each run at a time. Only when it ends with 0, the run starts. Empty means none. */
	check: string;
	/** The agent that made it, or null for the user. */
	madeBy: { threadId: string; title: string } | null;
	createdAt: number;
	/** Null when it's off, over, or waits for requests. */
	nextAt: number | null;
	lastAt: number | null;
	last: "never" | "waiting" | "running" | "done" | "failed";
	lastError: string | null;
	/** Why the last time was left out: the app was closed, the check said no, or the run before still went on. */
	skipped: {
		at: number;
		why: "late" | "check" | "busy";
		detail?: string;
	} | null;
	lastThreadId: string | null;
	runs: number;
	/** For requests: where they go, and whether a secret is set. */
	request: { url: string; hasSecret: boolean } | null;
};

export const requestOutcomes = [
	"run",
	"merged",
	"repeated",
	"filtered",
	"off",
	"unsigned",
	"too-many",
	"failed",
] as const;
/** One request that came in. Headers and query have nothing that looks like a password. */
export type ScheduleRequest = {
	id: string;
	at: number;
	method: string;
	query: string;
	headers: Record<string, string>;
	body: string;
	isCut: boolean;
	outcome: (typeof requestOutcomes)[number];
	why?: string;
	/** Placeholders the request had nothing for. */
	missing: string[];
	prompt?: string;
};

export type Overview = {
	schedules: Schedule[];
	/** Where requests arrive on this PC. `problem`: why they can't. */
	requests: { isOpen: boolean; problem: string | null };
	jobs: (Job & { threadId: string })[];
	projects: Project[];
	threads: Thread[];
	models: Model[];
	usage: Partial<Record<Provider, Usage>>;
	codexNews: CodexNews | null;
	/** Pictures the user chose for their Projects, by the Project's id. */
	projectPictures: Record<string, string>;
	settings: Settings;
	/** Whether each Provider can be used. Missing while it's being checked. */
	signedIn: Partial<Record<Provider, boolean>>;
	places: Place[];
	robloxKey: RobloxKey | null;
	openRouter: OpenRouterKey | null;
	/** The user's key from Google AI Studio, without the key itself. */
	googleKey: GoogleKey | null;
	elevenLabs: ElevenLabsKey | null;
	/** The newest first. The one without an end is being played right now. */
	playtests: PlaytestSummary[];
	/** Goes up whenever a plan or an issue changes. */
	workRevision: number;
	/** Goes up whenever a Design or a kit changed. */
	designRevision: number;
	/** Goes up whenever a 3D model changed. */
	modelRevision: number;
	/** Goes up whenever a Sound changed. */
	soundRevision: number;
	/** Goes up whenever a workflow or a run of one changed. */
	workflowRevision: number;
};

/** The first event has everything. The rest only have what changed. */
export type ThreadEvent =
	| {
			type: "all";
			items: Item[];
			approval: Approval | null;
			suggestion: string | null;
	  }
	/** `isLast`: it was further up, and moved to the end. */
	| { type: "item"; item: Item; isLast?: boolean }
	| { type: "remove"; ids: string[] }
	| { type: "approval"; approval: Approval | null }
	/** What the user may want to say next. */
	| { type: "suggestion"; text: string | null };

const id = z.uuid();
const upload = z.object({
	id,
	name: z.string().max(200),
	type: z.enum(["image/png", "image/jpeg", "image/gif", "image/webp"]),
	/** Base64. */
	data: z.string().max(14_000_000),
});
const pictureRef = z.object({
	/** Of one the app keeps. */
	id: id.optional(),
	/** One that only the window has. */
	picture: upload.optional(),
});
export type PictureRef = z.infer<typeof pictureRef>;
const designId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/);

const message = {
	text: z.string().max(200_000),
	images: z.array(upload).max(MAX_IMAGES),
	replyTo: z.object({ id, text: z.string().max(4000) }).optional(),
	playtest: z
		.object({
			id,
			title: z.string().max(200),
			comments: z.array(id).max(200),
		})
		.optional(),
	work: z
		.array(
			z.object({
				type: z.enum(["plan", "issue"]),
				id,
				title: z.string().max(200),
			}),
		)
		.max(20)
		.optional(),
	designs: z
		.array(
			z.object({
				id: designId,
				title: z.string().max(200),
				comments: z.array(id).max(200),
			}),
		)
		.max(20)
		.optional(),
};
const preferences = {
	model: z.string().max(100),
	effort: z.enum(efforts),
	fast: z.boolean(),
	accessMode: z.enum(accessModes),
};
const point = z.object({ x: z.number(), y: z.number() });
/** Text with at least one placeholder for something in a request. */
const requestKey = z
	.string()
	.trim()
	.max(500)
	.regex(/^$|\{\{\s*(body|headers|query)[^{}]*\}\}/);
export const scheduleTime = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("every"),
		minutes: z.number().int().min(1).max(527_040),
	}),
	z.object({
		type: z.literal("daily"),
		time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
		days: z.array(z.number().int().min(0).max(6)).max(7),
	}),
	z.object({ type: z.literal("once"), at: z.number().int() }),
	z.object({
		type: z.literal("request"),
		filters: z
			.array(
				z.object({
					path: z
						.string()
						.trim()
						.max(300)
						.regex(/^(body|headers|query)(\.[^.\s][^.]*)*$/),
					test: z.enum(requestTests),
					value: z.string().max(1000),
				}),
			)
			.max(16),
		onceKey: requestKey,
		mergeKey: requestKey,
		mergeSeconds: z.number().int().min(10).max(3600),
		signature: z
			.object({
				header: z.string().trim().min(1).max(100),
				encoding: z.enum(["hex", "base64"]),
				prefix: z.string().max(50),
			})
			.nullable(),
	}),
]);
const font = z.string().trim().min(1).max(100);

const designState = z.record(
	z.string().max(100),
	z.union([z.string().max(2000), z.number(), z.boolean()]),
);

const modelId = designId;
const modelPoint = z.tuple([z.number(), z.number(), z.number()]);
const verdict = z.enum(["good", "changes"]);

const serverNames = z.array(z.string().min(1).max(200)).max(300);

export const inputs = {
	picture: pictureRef,
	savePicture: pictureRef.extend({ name: z.string().max(200) }),
	browserAnswer: z.object({
		id,
		/** What came back, as JSON. */
		result: z.string().optional(),
		error: z.string().max(2000).optional(),
	}),
	id: z.object({ id }),
	openProject: z.object({ path: z.string().min(1).max(1000) }),
	/** Without an image, it has the picture of its game again. */
	projectPicture: z.object({ id: z.uuid(), image: upload.nullable() }),
	createProject: z.object({
		name: z.string().trim().min(1).max(60),
		/** Where its folder goes. Left out, it's next to the other games. */
		folder: z.string().min(1).max(1000).optional(),
	}),
	startThread: z.object({
		projectId: id,
		text: message.text,
		images: message.images,
		playtest: message.playtest,
		work: message.work,
		designs: message.designs,
		/** The one chosen last, if it's left out. */
		agent: z.enum(agentKinds).optional(),
		/** What was chosen counts for this Thread, and not for the next new one. */
		isOnce: z.boolean().optional(),
		...preferences,
	}),
	send: z.object({
		id,
		...message,
		mode: z.enum(["send", "steer", "queue"]),
		/** Summarize older messages before the agent reads this one. */
		shorten: z.boolean().optional(),
	}),
	savePlan: z.object({
		projectId: id,
		/** Left out for a new one. */
		id: id.optional(),
		title: z.string().trim().min(1).max(120).optional(),
		kind: z.enum(planKinds).optional(),
		brief: z.string().max(20_000).optional(),
		threadId: id.nullable().optional(),
		canvas: point.nullable().optional(),
	}),
	createIssue: z.object({
		projectId: id,
		planId: id.nullable(),
		title: z.string().trim().min(1).max(140),
		spec: z.string().max(30_000),
		priority: z.enum(issuePriorities),
	}),
	changeIssue: z.object({
		id,
		title: z.string().trim().min(1).max(140).optional(),
		spec: z.string().max(30_000).optional(),
		planId: id.nullable().optional(),
		status: z.enum(issueStatuses).optional(),
		priority: z.enum(issuePriorities).optional(),
		canvas: point.nullable().optional(),
		blockedBy: z.array(id).max(100).optional(),
		threadId: id.nullable().optional(),
		note: z.string().trim().min(1).max(8000).optional(),
		/** Moves it before this one, or to the end with `null`. */
		before: id.nullable().optional(),
	}),
	addComment: z.object({
		id,
		at: z.number().int().positive(),
		text: z.string().trim().max(10_000),
		image: upload.optional(),
	}),
	comment: z.object({ id, commentId: id }),
	editComment: z.object({
		id,
		commentId: id,
		text: z.string().trim().max(10_000),
	}),
	/** One message of a Thread. */
	item: z.object({ id, itemId: id }),
	rewind: z.object({ id, itemId: id, undoFiles: z.boolean() }),
	unqueue: z.object({ id, send: z.boolean() }),
	answer: z.object({
		id,
		approvalId: z.string(),
		answer: z.enum(["allow", "always", "deny"]),
	}),
	job: z.object({ id, jobId: z.string().max(200) }),
	saveSchedule: z.object({
		/** Left out for a new one. */
		id: id.optional(),
		projectId: id,
		title: z.string().trim().min(1).max(80),
		prompt: z.string().trim().min(1).max(50_000),
		isOn: z.boolean(),
		when: scheduleTime,
		target: z.enum(scheduleTargets),
		threadId: id.nullable(),
		whenBusy: z.enum(["wait", "steer"]),
		agent: z.enum(agentKinds),
		...preferences,
		check: z.string().trim().max(4000),
		/** Left out, it stays as it is. */
		secret: z.string().trim().max(1000).optional(),
	}),
	switchSchedule: z.object({ id, isOn: z.boolean() }),
	alone: z.object({ id, on: z.boolean() }),
	/** Answers the agent's questions, one text for each. */
	reply: z.object({
		id,
		approvalId: z.string(),
		answers: z.array(z.string().trim().min(1).max(10_000)).min(1).max(4),
	}),
	settle: z.object({ id, settled: z.boolean() }),
	rename: z.object({ id, title: z.string().trim().min(1).max(200) }),
	configure: z
		.object({ id, ...preferences })
		.partial()
		.required({ id: true }),
	skills: z.object({ projectId: id, provider: z.enum(providers) }),
	signIn: z.object({
		projectId: id,
		provider: z.enum(providers),
		name: z.string().min(1).max(200),
	}),
	imageKey: z.object({ key: z.string().trim().max(500) }),
	googleLimit: z.object({ limit: z.number().min(1).max(10_000) }),
	addPlaces: z.object({
		projectId: id,
		/** All places of this game. */
		universeId: z.number().int().positive().optional(),
		/** Or a place file. */
		file: z.string().min(1).max(1000).optional(),
	}),
	place: z.object({ id: z.string().min(1).max(200) }),
	leave: z.object({ save: z.boolean() }),
	syncMemory: z.object({
		id,
		/** Whether the agent works and writes the way Opus 5.6 does best. */
		bestPractices: z.boolean(),
	}),
	memoryPage: z.object({ id, path: z.string().min(1).max(300) }),
	memorySearch: z.object({ id, query: z.string().min(1).max(500) }),
	saveMemory: z.object({
		id,
		path: z.string().min(1).max(300).optional(),
		title: z.string().trim().min(1).max(140),
		kind: z.enum(memoryKinds),
		text: z.string().trim().min(1).max(50_000),
	}),
	rewriteMemory: z.object({
		id,
		title: z.string().max(140),
		kind: z.enum(memoryKinds),
		text: z.string().max(50_000),
		wish: z.string().trim().min(1).max(4000),
	}),
	acceptMemories: z.object({
		id,
		without: z.array(z.string().max(300)).max(2000),
		restored: z.array(z.string().max(300)).max(2000),
	}),
	rojo: z.object({
		id: z.string().min(1).max(1000),
		action: z.enum(["start", "stop", "restart"]),
	}),
	studio: z.object({
		id,
		action: z.enum([
			"show",
			"hide",
			"sleep",
			"wake",
			"close",
			"restart",
			"sync",
			"save",
		]),
	}),
	design: z.object({ id, design: designId }),
	chooseVariant: z.object({
		id,
		design: designId,
		variant: designId.nullable(),
	}),
	commentDesign: z.object({
		id,
		design: designId,
		text: z.string().trim().min(1).max(10_000),
		variant: designId.nullable(),
		device: z.enum(
			Object.keys(designDevices) as [DesignDevice, ...DesignDevice[]],
		),
		x: z.number(),
		y: z.number(),
		page: z
			.object({ id: z.string().max(100), name: z.string().max(200) })
			.optional(),
		situation: z.string().max(200).optional(),
		element: z
			.object({
				name: z.string().max(200),
				class: z.string().max(100),
				path: z.string().max(1000),
				text: z.string().max(1000).optional(),
				file: z.string().max(1000).optional(),
				line: z.number().optional(),
				box: z
					.object({
						x: z.number(),
						y: z.number(),
						w: z.number(),
						h: z.number(),
					})
					.optional(),
				inside: z.array(z.string().max(300)).max(8),
			})
			.nullable(),
		state: designState,
	}),
	changeDesignComment: z.object({
		id,
		design: designId,
		commentId: id,
		text: z.string().trim().min(1).max(10_000).optional(),
		status: z.enum(commentStatuses).optional(),
	}),
	designComment: z.object({ id, design: designId, commentId: id }),
	importKit: z.object({ id, from: id }),
	saveRules: z.object({ id, rules: z.string().trim().max(50_000) }),
	model: z.object({ id, model: modelId }),
	sound: z.object({ id, sound: modelId }),
	chooseSound: z.object({ id, sound: modelId, variant: modelId.nullable() }),
	answerSounds: z.object({
		id,
		/** Of the question, not of a Sound. */
		ask: z.string().max(100),
		text: z.string().trim().max(5000),
	}),
	changeCue: z.object({
		id,
		model: modelId,
		cue: z.string().max(100),
		/** `null` takes it away. */
		change: z
			.object({
				at: z.number().min(-60).max(3600),
				volume: z.number().min(0).max(2),
				rate: z.number().min(0.25).max(4),
			})
			.partial()
			.nullable(),
	}),
	chooseModel: z.object({ id, model: modelId, variant: modelId.nullable() }),
	commentModel: z.object({
		id,
		model: modelId,
		text: z.string().trim().max(10_000),
		variant: modelId,
		clip: z.string().max(300).nullable(),
		frame: z.number().nullable(),
		pace: z
			.object({
				title: z.string().max(80).nullable(),
				speed: z.number(),
				rate: z.number(),
			})
			.nullable()
			.default(null),
		size: z.string().max(80).nullable().default(null),
		point: modelPoint.nullable(),
		part: z.string().max(300).nullable(),
		bone: z.string().max(300).nullable(),
		camera: z.object({
			position: modelPoint,
			target: modelPoint,
			fov: z.number().min(1).max(170).optional(),
			aspect: z.number().min(0.05).max(20).optional(),
		}),
		/** WebP, as Base64. */
		picture: z.string().max(4_000_000).optional(),
	}),
	changeModelComment: z.object({
		id,
		model: modelId,
		commentId: id,
		text: z.string().trim().max(10_000).optional(),
		isDone: z.boolean().optional(),
	}),
	modelComment: z.object({ id, model: modelId, commentId: id }),
	/** What the user thinks. It goes to the agent together with the comments that weren’t sent yet. */
	answerReview: z.object({
		id,
		/** The Thread that gets it. Left out, the one that made the model. */
		to: id.optional(),
		model: modelId,
		variant: modelId.nullable(),
		/** Of the model itself. */
		verdict: verdict.optional(),
		/** Of single animations. */
		clips: z.record(z.string().max(300), verdict),
		text: z.string().trim().max(10_000),
	}),
	/** A new group, or a change of one. What’s left out stays as it is. */
	saveModelGroup: z.object({
		id,
		group: modelId.optional(),
		title: z.string().trim().min(1).max(80).optional(),
		about: z.string().trim().max(600).optional(),
		parent: modelId.nullable().optional(),
		/** WebP, as Base64. `null` takes it away. */
		picture: z.string().max(3_000_000).nullable().optional(),
	}),
	modelGroup: z.object({ id, group: modelId }),
	/** A new workflow, or a change of one. What’s left out stays as it is. */
	saveWorkflow: z.object({
		id,
		workflow: modelId.optional(),
		title: z.string().trim().min(1).max(80).optional(),
		about: z.string().trim().max(400).optional(),
		categories: z.array(z.string().trim().min(1).max(30)).max(5).optional(),
		steps: z
			.array(
				z.object({
					title: z.string().trim().min(1).max(80),
					text: z.string().trim().max(6000),
				}),
			)
			.min(1)
			.max(30)
			.optional(),
	}),
	workflow: z.object({ id, workflow: modelId }),
	moveModels: z.object({
		id,
		models: z.array(modelId).max(500),
		groups: z.array(modelId).max(200),
		/** `null` is outside of every group. */
		to: modelId.nullable(),
	}),
	sortModels: z.object({
		id,
		/** `null` is outside of every group. */
		group: modelId.nullable(),
		order: z.array(z.string().regex(/^(model|group):[a-z0-9-]+$/)).max(700),
	}),
	favoriteModel: z.object({ id, model: modelId, isOn: z.boolean() }),
	modelWay: z.object({
		id,
		way: z.enum(modelWays),
		/** An agent looks at how models were made until now, and writes that down. */
		learn: z.boolean().default(false),
	}),
	runUpdate: z.object({ id, what: z.enum(["rojo", "rojo-plugin"]) }),
	useFastsh: z.object({ provider: z.enum(providers), isOn: z.boolean() }),
	robloxKey: z.object({ key: z.string().trim().max(5000) }),
	feedback: z.object({
		kind: z.enum(feedbackKinds),
		text: z.string().trim().min(1).max(10_000),
	}),
	/** Without an id, everything goes. */
	removeFeedback: z.object({ id: id.optional() }),
	settings: z
		.object({
			language: z.enum(languages).nullable(),
			isWelcomed: z.boolean(),
			seenTours: z.array(z.enum(tours)).max(tours.length),
			maxStudios: z.number().int().min(1).max(6),
			studiosSleep: z.boolean(),
			hidePlaceFiles: z.boolean(),
			textModel: preferences.model,
			textEffort: preferences.effort,
			textFast: preferences.fast,
			titleInstructions: z.string().trim().max(2000),
			suggestPrompts: z.boolean(),
			continueWork: z.boolean(),
			background: z.boolean(),
			notifiesAsks: z.boolean(),
			notifiesDone: z.boolean(),
			doneSound: z.boolean(),
			askSound: z.boolean(),
			autoFeedback: z.boolean(),
			images: z.boolean(),
			emojis: z.boolean(),
			keepAwake: z.boolean(),
			requestPort: z.number().int().min(1024).max(65_535),
			requestAddress: z
				.string()
				.trim()
				.max(500)
				.regex(/^(https?:\/\/[^\s?#]+)?$/)
				.transform((url) => url.replace(/\/+$/, "")),
			imageModel: z.string().trim().max(200),
			sounds: z.boolean(),
			soundMaker: z.enum(soundMakers),
			musicMaker: z.enum(soundMakers),
			blender: z.string().trim().max(1000),
			font,
			codeFont: font,
			textSize: z.number().min(11).max(24),
			threadWidth: z.enum(threadWidths),
			effortMotion: z.boolean(),
			hiddenModels: z.array(z.string().max(100)).max(200),
			autoSettleDays: z.number().int().min(1).max(365).nullable(),
			agent: z.enum(agentKinds),
			disabledServers: z.object(perProvider(() => serverNames)),
			...preferences,
		})
		.partial(),
};

export type SavePlan = z.infer<typeof inputs.savePlan>;
export type CreateIssue = z.infer<typeof inputs.createIssue>;
export type ChangeIssue = z.infer<typeof inputs.changeIssue>;
export type StudioAction = z.infer<typeof inputs.studio>["action"];
export type CommentDesign = z.infer<typeof inputs.commentDesign>;
export type ChangeDesignComment = z.infer<typeof inputs.changeDesignComment>;
export type CommentModel = z.infer<typeof inputs.commentModel>;
export type ChangeModelComment = z.infer<typeof inputs.changeModelComment>;
export type SaveModelGroup = z.infer<typeof inputs.saveModelGroup>;
export type MoveModels = z.infer<typeof inputs.moveModels>;
export type SortModels = z.infer<typeof inputs.sortModels>;
export type FavoriteModel = z.infer<typeof inputs.favoriteModel>;
export type SaveWorkflow = z.infer<typeof inputs.saveWorkflow>;
export type AnswerReview = z.infer<typeof inputs.answerReview>;
export type RojoAction = z.infer<typeof inputs.rojo>["action"];
export type Upload = z.infer<typeof upload>;
export type StartThread = z.infer<typeof inputs.startThread>;
export type SaveSchedule = z.infer<typeof inputs.saveSchedule>;
export type Send = z.infer<typeof inputs.send>;
export type Answer = z.infer<typeof inputs.answer>["answer"];
export type Preferences = {
	model: string;
	effort: Effort;
	fast: boolean;
	accessMode: AccessMode;
};
