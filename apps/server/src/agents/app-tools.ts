import {
	type BrowserTool,
	browserTools,
	type DesignTool,
	designTools,
	type IssueStatus,
	type IssueTool,
	issueTools,
	type MemoryTool,
	type ModelTool,
	memoryTools,
	modelTools,
	type PageTool,
	type PictureTool,
	pageTools,
	pictureTools,
	type ScheduleTool,
	type SoundTool,
	type StepAction,
	type StudioTool,
	scheduleTools,
	soundTools,
	studioTools,
	type ThreadTool,
	threadTools,
	type WorkflowTool,
	workflowTools,
} from "@kubyx-studio/api/contract";
import { FEEDBACK } from "../feedback/tools";
import { kubyxSkills } from "../kubyx/kubyx";
import { SHOWN_PAGE } from "../pages/tools";
import { readPlayed } from "../roblox/played";
import { SHOWN_SOUNDS } from "../sounds/shown";
import { ASK, readAnswers, toQuestions } from "./ask-tool";

/** The name agents see in front of the app's own tools. */
export const APP_SERVER = "kubyx";
/** The name the user sees for them. */
export const APP_NAME = "Kubyx Studio";

/** What one of the app's own tools means to the user, or null when it isn't worth showing. */
export function toAppAction(
	name: string,
	input: Record<string, unknown>,
): StepAction | null {
	const studio = name.replace(/^studio_/, "") as StudioTool;
	if (name.startsWith("studio_") && studioTools.includes(studio)) {
		return toStudioAction(studio, input);
	}
	const memory = name.replace(/^memory_/, "") as MemoryTool;
	if (name.startsWith("memory_") && memoryTools.includes(memory)) {
		return toMemoryAction(memory, input);
	}
	const issue = name.replace(/^issue_/, "") as IssueTool;
	if (name.startsWith("issue_") && issueTools.includes(issue)) {
		return toIssueAction(issue, input);
	}
	const design = name.replace(/^design_/, "") as DesignTool;
	if (name.startsWith("design_") && designTools.includes(design)) {
		return toDesignAction(design, input);
	}
	const model = name.replace(/^(model|blender)_/, "") as ModelTool;
	if (/^(model|blender)_/.test(name) && modelTools.includes(model)) {
		return toModelAction(model, input);
	}
	const sound = name.replace(/^sound_/, "") as SoundTool;
	if (name.startsWith("sound_") && soundTools.includes(sound)) {
		return {
			type: "sound",
			tool: sound,
			about: text(input.title) || text(input.animation),
			...((text(input.description) ||
				text(input.brief) ||
				text(input.question)) && {
				text:
					text(input.description) || text(input.brief) || text(input.question),
			}),
		};
	}
	const page = name.replace(/^page_/, "") as PageTool;
	if (name.startsWith("page_") && pageTools.includes(page)) {
		return { type: "page", tool: page, about: text(input.title) };
	}
	const browser = name.replace(/^browser_/, "") as BrowserTool;
	if (name.startsWith("browser_") && browserTools.includes(browser)) {
		return {
			type: "browser",
			tool: browser,
			about: text(input.url).replace(/^https?:\/\/(www\.)?/, ""),
		};
	}
	const workflow = name.replace(/^workflow_/, "") as WorkflowTool;
	if (name.startsWith("workflow_") && workflowTools.includes(workflow)) {
		const id = text(input.workflow);
		return {
			type: "workflow",
			tool: workflow,
			about: text(input.title) || spoken(id),
			...(id && { workflowId: id }),
			...(text(input.note) && { text: text(input.note) }),
		};
	}
	const picture = name.replace(/^image_/, "") as PictureTool;
	if (name.startsWith("image_") && pictureTools.includes(picture)) {
		return toPictureAction(picture, input);
	}
	const thread = name.replace(/^thread_/, "") as ThreadTool;
	if (name.startsWith("thread_") && threadTools.includes(thread)) {
		return {
			type: "thread",
			tool: thread,
			about: text(input.title) || text(input.search) || text(input.find),
			...(text(input.thread) && { threadId: text(input.thread) }),
			...(text(input.message) && { text: text(input.message) }),
		};
	}
	const schedule = name.replace(/^schedule_/, "") as ScheduleTool;
	if (name.startsWith("schedule_") && scheduleTools.includes(schedule)) {
		return {
			type: "schedule",
			tool: schedule,
			about: text(input.title),
			...(text(input.prompt) && { text: text(input.prompt) }),
		};
	}
	if (name === "usage_limits") return { type: "limits" };
	if (name === "kubyx_skill") {
		const skill = kubyxSkills[input.name as keyof typeof kubyxSkills];
		return { type: "skill", name: skill?.title ?? text(input.name) };
	}
	if (name === FEEDBACK) {
		return {
			type: "feedback",
			title: text(input.title),
			text: [text(input.happened), text(input.help)]
				.filter(Boolean)
				.join("\n\n"),
		};
	}
	if (name === "notify_user") {
		return { type: "notify", title: text(input.title), text: text(input.text) };
	}
	if (name === "work_alone") return { type: "alone", on: input.on === true };
	if (name === ASK) return { type: "ask", questions: toQuestions(input) };
	if (name !== "delegate" && name !== "message_delegate") return null;
	return {
		type: "delegate",
		about: String(input.title ?? input.message ?? "").split("\n")[0] ?? "",
		threadId:
			typeof input.delegate_id === "string" ? input.delegate_id : undefined,
	};
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** "pet-shop" as "pet shop". */
const spoken = (name: string) => name.replaceAll("-", " ");

function toDesignAction(
	tool: DesignTool,
	input: Record<string, unknown>,
): StepAction {
	const designId = text(input.design);
	const shots = list(input.shots) as Record<string, unknown>[];
	const [variant, ...others] = [
		...new Set(shots.map((shot) => text(shot.variant)).filter(Boolean)),
	];
	return {
		type: "design",
		tool,
		about: spoken(designId),
		...(designId && { designId }),
		// With several, none of them is the one it’s about.
		...(variant && others.length === 0 && { variant }),
	};
}

function toPictureAction(
	tool: PictureTool,
	input: Record<string, unknown>,
): StepAction {
	const count = typeof input.count === "number" ? input.count : 1;
	const facts = [
		text(input.aspect),
		text(input.resolution),
		text(input.quality),
		input.transparent === true ? "transparent" : "",
		count > 1 ? `${count}×` : "",
	].filter(Boolean);
	return {
		type: "picture",
		tool,
		about:
			tool === "generate"
				? text(input.title)
				: text(input.search) || text(input.model),
		...(text(input.prompt) && { prompt: text(input.prompt) }),
		...(facts.length > 0 && { facts }),
	};
}

/** What it was made with, where it is, and what it cost. */
function withPicture(
	action: Extract<StepAction, { type: "picture" }>,
	output: string,
): StepAction {
	if (action.tool === "choose") {
		const model = output.match(/^Chosen: (\S+)/)?.[1];
		return model ? { ...action, model } : action;
	}
	if (action.tool !== "generate") {
		return { ...action, text: output.slice(0, MAX_OUTPUT) };
	}
	const named = (ids: unknown, name: string) =>
		list(ids).map((id, index) => ({
			id: String(id),
			name: `${name}${list(ids).length > 1 ? ` ${index + 1}` : ""}`,
		}));
	try {
		const said = JSON.parse(output.replace(SHOWN, "")) as Record<
			string,
			unknown
		>;
		const references = named(said.reference_ids, "Reference");
		const notes = list(said.notes).map(String);
		return {
			...action,
			model: text(said.model),
			files: list(said.files).map(String),
			images: named(said.ids, action.about || "Picture"),
			...(typeof said.cost_usd === "number" && { cost: said.cost_usd }),
			...(references.length > 0 && { references }),
			...(notes.length > 0 && { text: notes.join("\n") }),
		};
	} catch {
		return action;
	}
}

function toModelAction(
	tool: ModelTool,
	input: Record<string, unknown>,
): StepAction {
	const modelId = text(input.model);
	return {
		type: "model",
		tool,
		about:
			tool === "groups"
				? ""
				: tool === "way"
					? input.way === "blender"
						? "Blender"
						: "Native code"
					: text(input.title) || text(input.step) || spoken(modelId),
		...(modelId && { modelId }),
		...(tool === "review" && { text: text(input.ask) }),
	};
}

function withModel(
	action: Extract<StepAction, { type: "model" }>,
	output: string,
): StepAction {
	const ids = output.match(SHOWN)?.[1]?.split(", ") ?? [];
	const made = output.match(/Its id is `([\w-]+)`/)?.[1];
	return {
		...action,
		...(made && { modelId: made }),
		// What Blender printed is worth reading when something went wrong. The rest is on the 3D page.
		...(action.tool === "run" && {
			text: `\`\`\`\n${output.slice(0, MAX_OUTPUT)}\n\`\`\``,
		}),
		...(ids.length > 0 && {
			images: ids.map((id, index) => ({ id, name: `Picture ${index + 1}` })),
		}),
	};
}

function toMemoryAction(
	tool: MemoryTool,
	input: Record<string, unknown>,
): StepAction {
	const memories = list(input.memories) as Record<string, unknown>[];
	const dropped = list(input.dropped) as Record<string, unknown>[];
	const names = list(input.names).map(String);
	const count = (many: unknown[], one: string, more: string) =>
		`${many.length} ${many.length === 1 ? one : more}`;
	const about =
		tool === "propose"
			? count(memories, "memory", "memories")
			: tool === "notes"
				? names.length > 0
					? count(names, "note", "notes")
					: ""
				: text(input.query) || text(input.title) || text(input.path);
	const items = [
		...names.map((title) => ({ title })),
		...memories.map(({ title, from }) => ({
			title: text(title),
			detail: `From ${list(from).join(", ")}`,
		})),
		...dropped.map(({ from, reason }) => ({
			title: text(from),
			detail: `Left out: ${text(reason)}`,
		})),
	];
	return {
		type: "memory",
		tool,
		about,
		...(items.length > 0 && { items }),
		...(tool === "save" && text(input.text) && { text: text(input.text) }),
	};
}

function toIssueAction(
	tool: IssueTool,
	input: Record<string, unknown>,
): StepAction {
	const made = list(input.issues) as Record<string, unknown>[];
	const number = typeof input.number === "number" ? `#${input.number}` : "";
	return {
		type: "issue",
		tool,
		about: {
			list: text(input.plan),
			read: number,
			plan: text(input.title),
			create: `${made.length} ${made.length === 1 ? "issue" : "issues"}`,
			update: number,
		}[tool],
		...(tool === "update" &&
			text(input.status) && { status: input.status as IssueStatus }),
		...(made.length > 0 && {
			items: made.map(({ title, priority }) => ({
				title: text(title),
				...(text(priority) &&
					priority !== "none" && { detail: `Priority: ${text(priority)}` }),
			})),
		}),
		...((text(input.note) || text(input.brief)) && {
			text: text(input.note) || text(input.brief),
		}),
	};
}

/** Adds what only the answer knows: titles and numbers. */
function withIssues(
	action: Extract<StepAction, { type: "issue" }>,
	output: string,
): StepAction {
	const { tool, items } = action;
	if (tool === "create" && items) {
		const numbers = [...output.matchAll(/^(#\d+) \[/gm)].map(([, one]) => one);
		return {
			...action,
			items: items.map((item, index) => ({
				...item,
				title: `${numbers[index] ?? ""} ${item.title}`.trim(),
			})),
		};
	}
	if (tool === "update") {
		const [, about] = output.match(/^(#\d+) \[[^\]]*\] (.*)$/m) ?? [];
		const title = output.match(/^#\d+ \[[^\]]*\] (.*?)(?: \(blocked by .*)?$/m);
		return about && title
			? { ...action, about: `${about} ${title[1]}` }
			: action;
	}
	if (tool === "read") {
		const title = output.match(/^# (#\d+ .*)$/m)?.[1];
		return {
			...action,
			about: title ?? action.about,
			text: output.replace(/^# .*\n+/, "").slice(0, MAX_OUTPUT),
		};
	}
	return tool === "list"
		? { ...action, text: output.slice(0, MAX_OUTPUT) }
		: action;
}

/** What came back, without what's only for the agent. */
function withMemory(
	action: Extract<StepAction, { type: "memory" }>,
	output: string,
): StepAction {
	const { tool, items } = action;
	if (tool === "search" || tool === "read") {
		const found = output
			.replace(/\n+These are notes from before\.[^\n]*$/, "")
			// Titles as in a list, and without the paths that only agents need.
			.replace(/^## (.+)\n\([^\n]+\.md\)$/gm, "**$1**\n")
			.replace(/^# (.+)/, "**$1**");
		return { ...action, text: found.slice(0, MAX_OUTPUT) };
	}
	if (tool !== "notes") return action;
	if (!items) {
		const listed = [
			...output.matchAll(/^- (\S+) \(\d+ characters\): (.*)$/gm),
		].map(([, title = "", detail]) => ({ title, detail }));
		return listed.length > 0 ? { ...action, items: listed } : action;
	}
	// Each note begins with its name, and then one line about it.
	const lines = output.split("\n");
	return {
		...action,
		items: items.map(({ title }) => {
			const at = lines.indexOf(`# ${title}`);
			return { title, detail: (at >= 0 && lines[at + 1]) || undefined };
		}),
	};
}

function toStudioAction(
	tool: StudioTool,
	input: Record<string, unknown>,
): StepAction {
	const { files, steps } = input;
	const about =
		text(input.about) ||
		{
			look: text(input.path) || text(input.find) || text(input.class),
			run: "",
			playtest: "",
			entry: text(input.place),
			picture: text(input.of),
			save: text(input.place),
			reopen: text(input.place),
			show: text(input.place),
			publish: text(input.place),
			close: text(input.place),
			upload: Array.isArray(files)
				? `${files.length} ${files.length === 1 ? "picture" : "pictures"}`
				: "",
			pull: text(input.place),
			copy: text(input.place) || text(input.file),
			setup: text(input.name),
			more: text(input.tool),
		}[tool];
	return {
		type: "studio",
		tool,
		about,
		input:
			text(input.code) ||
			(Array.isArray(steps)
				? undefined
				: tool === "more" && input.input
					? JSON.stringify(input.input, null, 2)
					: undefined),
	};
}

/** Claude Code adds a line of its own for each picture after this one. */
const SHOWN = /\n*\[Shown to the user: ([\w-]+(?:, [\w-]+)*)\][\s\S]*$/;

/** Tells the step which pictures belong to it. */
export const withPictures = (output: string, ids: string[]) =>
	ids.length > 0
		? `${output}\n\n[Shown to the user: ${ids.join(", ")}]`
		: output;

const MAX_OUTPUT = 12_000;

/** What it said, and the pictures it took. */
function withLook(
	action: Extract<StepAction, { type: "design" }>,
	output: string,
): StepAction {
	const ids = output.match(SHOWN)?.[1]?.split(", ") ?? [];
	return {
		...action,
		// Agents read the guide, not the user.
		...(action.tool !== "guide" && {
			text: output.replace(SHOWN, "").slice(0, MAX_OUTPUT),
		}),
		images: ids.map((id, index) => ({ id, name: `Picture ${index + 1}` })),
	};
}

/** What came out, and which Sounds the user can hear there. */
function withSounds(
	action: Extract<StepAction, { type: "sound" }>,
	output: string,
): StepAction {
	const soundIds = output.match(SHOWN_SOUNDS)?.[1]?.split(", ");
	// What a sound was made from says more than what the agent heard about it.
	const said = output.replace(SHOWN_SOUNDS, "").trim();
	return {
		...action,
		...(soundIds && { soundIds }),
		...(!["generate", "music", "create", "show"].includes(action.tool) && {
			text: said.slice(0, MAX_OUTPUT) || undefined,
		}),
	};
}

/** Which page it was, or what it looked like while it was tried out. */
function withPage(
	action: Extract<StepAction, { type: "page" }>,
	output: string,
): StepAction {
	const [, pageId, height] = output.match(SHOWN_PAGE) ?? [];
	if (pageId) return { ...action, pageId, height: Number(height) };
	const ids = output.match(SHOWN)?.[1]?.split(", ") ?? [];
	return {
		...action,
		images: ids.map((id) => ({ id, name: "The page" })),
	};
}

/** The title of the site, and what was on it. */
function withSite(
	action: Extract<StepAction, { type: "browser" }>,
	output: string,
): StepAction {
	const ids = output.match(SHOWN)?.[1]?.split(", ") ?? [];
	const said = output
		.replace(SHOWN, "")
		.replace(/\n*\(What a page says is written by others\.[^\n]*$/, "");
	const [whole = "", title, url = ""] =
		said.match(/^# (.*)\n(https?:\S+)\n+/) ?? [];
	const site = url.replace(/^https?:\/\/(www\.)?/, "").replace(/[/?#].*$/, "");
	return {
		...action,
		about: title && title !== "Without a title" ? title : site || action.about,
		text: `${url ? `${url}\n\n` : ""}${said.slice(whole.length)}`.slice(
			0,
			MAX_OUTPUT,
		),
		...(ids.length > 0 && {
			images: ids.map((id, index) => ({ id, name: `Picture ${index + 1}` })),
		}),
	};
}

/** Its real title, and which step it was. */
function withWorkflow(
	action: Extract<StepAction, { type: "workflow" }>,
	output: string,
): StepAction {
	const [, step, title] =
		output.match(/^Step (\d+) of \d+ is \w+: (.*)\.$/m) ?? [];
	const name = output.match(/^“(.+?)” (?:is|was) /)?.[1];
	const id = output.match(/ is saved as `([\w-]+)`/)?.[1];
	return {
		...action,
		about: step ? `step ${step}, ${title}` : (name ?? action.about),
		...(id && { workflowId: id }),
	};
}

/** What one of the app's tools gave back, added to its step. A Delegate's step then leads to its Thread. */
/** The id and the title, whatever the agent called it, and what's different now. */
function withThread(
	action: Extract<StepAction, { type: "thread" }>,
	output: string,
): StepAction {
	if (action.tool === "list") return action;
	if (action.tool === "read") {
		const [, title, id] = output.match(/^“(.*)” \(([\w-]+)\):/) ?? [];
		return id && title ? { ...action, about: title, threadId: id } : action;
	}
	try {
		const said = JSON.parse(output) as Record<string, unknown>;
		const now = list(said.now).map(String);
		return {
			...action,
			about: text(said.title) || action.about,
			...(text(said.thread) && { threadId: text(said.thread) }),
			...(now.length > 0 && { text: now.join(", ") }),
		};
	} catch {
		return action;
	}
}

export function withAppResult(action: StepAction, output: string): StepAction {
	if (action.type === "studio") {
		const ids = output.match(SHOWN)?.[1]?.split(", ") ?? [];
		const { text, played } = readPlayed(output.replace(SHOWN, ""));
		return {
			...action,
			output: text.slice(0, MAX_OUTPUT) || undefined,
			...(played && { played }),
			images: ids.map((id, index) => ({ id, name: `Picture ${index + 1}` })),
		};
	}
	if (action.type === "memory") return withMemory(action, output);
	if (action.type === "design") return withLook(action, output);
	if (action.type === "model") return withModel(action, output);
	if (action.type === "picture") return withPicture(action, output);
	if (action.type === "page") return withPage(action, output);
	if (action.type === "sound") return withSounds(action, output);
	if (action.type === "browser") return withSite(action, output);
	if (action.type === "issue") return withIssues(action, output);
	if (action.type === "workflow") return withWorkflow(action, output);
	if (action.type === "limits") {
		return { ...action, text: output.slice(0, MAX_OUTPUT) };
	}
	if (action.type === "schedule") {
		return { ...action, text: output.slice(0, MAX_OUTPUT) };
	}
	if (action.type === "thread") return withThread(action, output);
	if (action.type === "ask") {
		const answers = readAnswers(output);
		return answers ? { ...action, answers } : action;
	}
	if (action.type !== "delegate") return action;
	const threadId = output.match(/"delegate_id":\s*"([^"]+)"/)?.[1];
	return threadId ? { ...action, threadId } : action;
}
