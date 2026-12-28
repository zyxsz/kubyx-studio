import {
	ANTIGRAVITY_IMAGES,
	type Attachment,
	CODEX_IMAGES,
	type IssueStatus,
	type StepAction,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	CodeBlock,
	CodeDiff,
	LiveCode,
} from "@kubyx-studio/ui/components/code-block";
import type { IconShape } from "@kubyx-studio/ui/components/icon";
import { TagChip } from "@kubyx-studio/ui/components/image-chip";
import { ImageView } from "@kubyx-studio/ui/components/image-view";
import { issueStatusLooks } from "@kubyx-studio/ui/components/issue";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	DiffStat,
	Step,
	type StepStatus,
	StepThumbnail,
} from "@kubyx-studio/ui/components/step";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@kubyx-studio/ui/components/tooltip";
import {
	AloneIcon,
	AssetIcon,
	BrowserIcon,
	CodeIcon,
	CommentIcon,
	DelegateIcon,
	DesignIcon,
	EffortIcon,
	FolderIcon,
	ImageIcon,
	IssueIcon,
	KitIcon,
	MemoryIcon,
	NotifyIcon,
	PageIcon,
	PlaytestIcon,
	QuestionIcon,
	SaveIcon,
	ScheduleIcon,
	SearchIcon,
	SkillIcon,
	SoundIcon,
	StudioIcon,
	TerminalIcon,
	ToolIcon,
	UploadIcon,
	WebIcon,
	WorkflowIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { attachmentUrl } from "@/lib/api";
import { batchOf, labelFrom, labelOf } from "@/lib/command";
import type { StepItem, StepRow } from "@/lib/conversation";
import { imageModelName, toDollars } from "@/lib/image-models";
import { fileProps } from "@/lib/open-file";
import { useQuietThread } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { CommandBatch, CommandResult, commandIcons } from "./command-batch";
import {
	LivePlaytest,
	PlaytestResult,
	playtestNow,
	usePlaytestRun,
} from "./live-playtest";
import { DelegateStep } from "./report-step";
import { Output, Pictures } from "./step-output";

const plural = (count: number, one: string, many: string) =>
	`${count} ${count === 1 ? one : many}`;

/** "run_code" as "run code". */
export const readable = (name: string) => name.replaceAll("_", " ");

export const fileName = (path: string) => path.split("/").at(-1) ?? path;

type Look = {
	icon: IconShape;
	/** While it runs, once it's done, and what it tried when it didn't work. */
	verb: [running: string, done: string, tried: string];
	target: React.ReactNode;
};

type StudioStep = Extract<StepAction, { type: "studio" }>;

function studioLook({ tool, about }: StudioStep): Look {
	switch (tool) {
		case "look":
			return {
				icon: SearchIcon,
				verb: ["Looking at", "Looked at", "look at"],
				target: about || "the game",
			};
		case "run":
			return {
				icon: StudioIcon,
				verb: ["Running in Studio", "Ran in Studio", "run in Studio"],
				target: about,
			};
		case "playtest":
			return {
				icon: PlaytestIcon,
				verb: ["Playtesting", "Playtested", "finish the playtest of"],
				target: about || "the game",
			};
		case "entry":
			return {
				icon: PlaytestIcon,
				verb: [
					"Learning the way into",
					"Learned the way into",
					"learn the way into",
				],
				target: about || "the game",
			};
		case "picture":
			return {
				icon: ImageIcon,
				verb: ["Taking a picture of", "Took a picture of", "take a picture of"],
				target: about || "the game",
			};
		case "save":
			return {
				icon: SaveIcon,
				verb: ["Saving", "Saved", "save"],
				target: about || "the place",
			};
		case "reopen":
			return {
				icon: StudioIcon,
				verb: ["Opening again:", "Opened again:", "open again:"],
				target: about || "the place",
			};
		case "close":
			return {
				icon: StudioIcon,
				verb: ["Closing", "Closed", "close"],
				target: about || "the place",
			};
		case "publish":
			return {
				icon: WebIcon,
				verb: ["Publishing", "Published", "publish"],
				target: about || "the game",
			};
		case "show":
			return {
				icon: StudioIcon,
				verb: ["Showing you", "Showed you", "show you"],
				target: about || "Studio",
			};
		case "pull":
			return {
				icon: FolderIcon,
				verb: ["Copying into files:", "Copied into files:", "copy into files:"],
				target: about || "the game",
			};
		case "copy":
			return {
				icon: StudioIcon,
				verb: ["Making a copy of", "Made a copy of", "make a copy of"],
				target: about || "the place",
			};
		case "setup":
			return {
				icon: FolderIcon,
				verb: ["Setting up", "Set up", "set up"],
				target: about || "the Project",
			};
		case "upload":
			return {
				icon: UploadIcon,
				verb: ["Uploading", "Uploaded", "upload"],
				target: about,
			};
		case "more":
			return {
				icon: ToolIcon,
				verb: ["Using", "Used", "use"],
				target: about ? `${readable(about)} from Studio` : "Studio’s tools",
			};
	}
}

function browserLook({
	tool,
	about,
}: Extract<StepAction, { type: "browser" }>): Look {
	const icon = BrowserIcon;
	const target = about || "the page";
	switch (tool) {
		case "open":
			return { icon, verb: ["Opening", "Opened", "open"], target };
		case "look":
			return {
				icon,
				verb: ["Looking at", "Looked at", "look at"],
				target,
			};
		case "act":
			return { icon, verb: ["Using", "Used", "use"], target };
		case "run":
			return {
				icon,
				verb: ["Running code on", "Ran code on", "run code on"],
				target,
			};
	}
}

function memoryLook({
	tool,
	about,
}: Extract<StepAction, { type: "memory" }>): Look {
	const icon = MemoryIcon;
	switch (tool) {
		case "search":
			return {
				icon,
				verb: ["Remembering", "Remembered", "remember"],
				target: about,
			};
		case "read":
			return {
				icon,
				verb: ["Remembering", "Remembered", "remember"],
				target: readable(
					about.replace(/^.*\/|\.md$/g, "").replaceAll("-", " "),
				),
			};
		case "save":
			return {
				icon,
				verb: ["Saving to memory", "Saved to memory", "save to memory"],
				target: about,
			};
		case "notes":
			return {
				icon,
				verb: ["Reading", "Read", "read"],
				target: about || "the list of Claude’s notes",
			};
		case "propose":
			return {
				icon,
				verb: ["Suggesting", "Suggested", "suggest"],
				target: about,
			};
	}
}

function workflowLook({
	tool,
	about,
}: Extract<StepAction, { type: "workflow" }>): Look {
	const icon = WorkflowIcon;
	switch (tool) {
		case "list":
			return {
				icon,
				verb: ["Looking at", "Looked at", "look at"],
				target: about ? `the workflow ${about}` : "the workflows",
			};
		case "save":
			return {
				icon,
				verb: [
					"Writing the workflow",
					"Wrote the workflow",
					"write the workflow",
				],
				target: about,
			};
		case "start":
			return {
				icon,
				verb: [
					"Starting the workflow",
					"Started the workflow",
					"start the workflow",
				],
				target: about,
			};
		case "step":
			return {
				icon,
				verb: ["Finishing a step", "Finished", "finish the step"],
				target: about,
			};
	}
}

type DesignStep = Extract<StepAction, { type: "design" }>;

function designLook({ tool, about }: DesignStep): Look {
	const icon = tool === "kit" ? KitIcon : DesignIcon;
	switch (tool) {
		case "list":
			return {
				icon,
				verb: ["Looking at", "Looked at", "look at"],
				target: "the Designs",
			};
		case "guide":
			return {
				icon,
				verb: ["Reading", "Read", "read"],
				target: "how Designs are written",
			};
		case "kit":
			return {
				icon,
				verb: ["Reading", "Read", "read"],
				target: "the design kit",
			};
		case "pictures":
			return {
				icon: ImageIcon,
				verb: ["Measuring", "Measured", "measure"],
				target: "the game’s pictures",
			};
		case "look":
			return {
				icon,
				verb: ["Trying out", "Tried out", "try out"],
				target: about,
			};
		case "comments":
			return {
				icon: CommentIcon,
				verb: [
					"Reading your comments on",
					"Read your comments on",
					"read your comments on",
				],
				target: about,
			};
	}
}

type PictureStep = Extract<StepAction, { type: "picture" }>;

function pictureLook({ tool, about, model, prompt }: PictureStep): Look {
	const icon = ImageIcon;
	switch (tool) {
		case "generate":
			return {
				icon,
				verb: ["Making a picture of", "Made a picture of", "make a picture of"],
				target: about || prompt?.split("\n")[0] || "something new",
			};
		case "models":
			return {
				icon,
				verb: ["Looking at", "Looked at", "look at"],
				target: "what can make pictures",
			};
		case "choose":
			return {
				icon,
				verb: [
					"Choosing what makes pictures:",
					"Pictures are made with",
					"choose what makes pictures",
				],
				target: model ? imageModelName(model) : about,
			};
		case "costs":
			return {
				icon,
				verb: ["Adding up", "Added up", "add up"],
				target: "what pictures cost",
			};
	}
}

/** The pictures, what they were made from and with, and what they cost. */
function PictureBody({ action }: { action: PictureStep }) {
	const { images = [], references = [], files = [], prompt, text } = action;
	const { model, cost, facts = [] } = action;
	const about = [
		model && imageModelName(model),
		...facts,
		typeof cost === "number" && toDollars(cost),
		model === CODEX_IMAGES && "On your Codex plan",
		model === ANTIGRAVITY_IMAGES && "On your Google plan",
	].filter(Boolean);
	return (
		<div className="flex flex-col gap-1.5">
			{images.length > 0 && <Pictures images={images} />}
			<div className="bg-card flex flex-col gap-2.5 rounded-lg px-3.5 py-2.5 text-xs">
				{about.length > 0 && (
					<p className="text-soft tabular-nums">{about.join(" · ")}</p>
				)}
				{prompt && (
					<p className="text-foreground/85 max-h-48 overflow-y-auto [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
						{prompt}
					</p>
				)}
				{references.length > 0 && (
					<div className="flex flex-col gap-1.5">
						<span className="text-soft">Made from</span>
						<Previews images={references} />
					</div>
				)}
				{files.length > 0 && (
					<Names
						names={files.map((path) => ({
							name: fileName(path.replaceAll("\\", "/")),
							detail: path,
							isPath: true,
						}))}
					/>
				)}
				{text && (
					<p className="text-muted-foreground [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
						{text}
					</p>
				)}
			</div>
		</div>
	);
}

type ThreadStep = Extract<StepAction, { type: "thread" }>;

/** What another Thread is called now. The agent may only have said its id. */
function ThreadName({ action: { threadId, about } }: { action: ThreadStep }) {
	const thread = useQuietThread(threadId ?? null);
	return thread?.title ?? (about || "another Thread");
}

function threadLook(action: ThreadStep): Look {
	const icon = CommentIcon;
	const target = <ThreadName action={action} />;
	switch (action.tool) {
		case "list":
			return {
				icon,
				verb: ["Looking at", "Looked at", "look at"],
				target: action.about ? `Threads with “${action.about}”` : "the Threads",
			};
		case "read":
			return { icon, verb: ["Reading", "Read", "read"], target };
		case "send":
			return { icon, verb: ["Writing to", "Wrote to", "write to"], target };
		case "start":
			return {
				icon,
				verb: ["Starting the Thread", "Started the Thread", "start the Thread"],
				target,
			};
		case "change":
			return { icon, verb: ["Changing", "Changed", "change"], target };
	}
}

/** What was sent or changed, and the way to that Thread. */
function ThreadBody({ action: { text, threadId } }: { action: ThreadStep }) {
	const navigate = useNavigate();
	const isThere = useQuietThread(threadId ?? null) !== undefined;
	return (
		<div className="flex flex-col items-start gap-1.5">
			{text && (
				<div className="bg-card max-h-72 w-full overflow-y-auto rounded-lg px-3.5 py-2.5 select-text">
					<Markdown className="text-muted-foreground text-2sm">{text}</Markdown>
				</div>
			)}
			{isThere && threadId && (
				<Button
					variant="secondary"
					size="sm"
					onClick={() =>
						void navigate({ to: "/threads/$threadId", params: { threadId } })
					}
				>
					Open the Thread
				</Button>
			)}
		</div>
	);
}

type ModelStep = Extract<StepAction, { type: "model" }>;

function modelLook({ tool, about }: ModelStep): Look {
	const icon = AssetIcon;
	switch (tool) {
		case "list":
			return {
				icon,
				verb: ["Looking at", "Looked at", "look at"],
				target: "the 3D models",
			};
		case "way":
			return {
				icon,
				verb: ["Changing to", "3D models are made with", "change to"],
				target: about,
			};
		case "publish":
			return {
				icon,
				verb: [
					"Putting into the game",
					"Put into the game",
					"put into the game",
				],
				target: about,
			};
		case "start":
			return { icon, verb: ["Starting", "Started", "start"], target: about };
		case "progress":
			return {
				icon,
				verb: ["Telling you about", "Now", "tell you about"],
				target: about,
			};
		case "show":
			return {
				icon,
				verb: ["Showing", "Showed", "show"],
				target: about,
			};
		case "look":
			return {
				icon: ImageIcon,
				verb: ["Looking at", "Looked at", "look at"],
				target: about,
			};
		case "review":
			return {
				icon: QuestionIcon,
				verb: [
					"Asking you to look at",
					"Asked you to look at",
					"ask you about",
				],
				target: about,
			};
		case "paces":
			return {
				icon,
				verb: ["Setting the paces of", "Set the paces of", "set the paces of"],
				target: about,
			};
		case "groups":
			return {
				icon,
				verb: ["Sorting", "Sorted", "sort"],
				target: "the 3D models",
			};
		case "answer":
			return {
				icon: CommentIcon,
				verb: ["You looked at", "You looked at", "look at"],
				target: about,
			};
		case "comments":
			return {
				icon: CommentIcon,
				verb: [
					"Reading your comments on",
					"Read your comments on",
					"read your comments on",
				],
				target: about,
			};
		case "run":
			return {
				icon: TerminalIcon,
				verb: ["Running in Blender", "Ran in Blender", "run in Blender"],
				target: about,
			};
	}
}

function soundLook({
	tool,
	about,
}: Extract<StepAction, { type: "sound" }>): Look {
	const icon = SoundIcon;
	const target = about || "the sounds";
	const looks: Record<typeof tool, Look["verb"]> = {
		create: ["Handing to Astra", "Handed to Astra", "hand to Astra"],
		generate: ["Making the sound", "Made the sound", "make the sound"],
		music: ["Making the music", "Made the music", "make the music"],
		review: ["Listening to", "Listened to", "listen to"],
		sync: ["Placing sounds on", "Placed sounds on", "place sounds on"],
		show: ["Showing you", "Showed you", "show you"],
		list: ["Looking at", "Looked at", "look at"],
		publish: [
			"Putting into the game",
			"Put into the game",
			"put into the game",
		],
		answer: ["You listened to", "You listened to", "listen to"],
	};
	return { icon, verb: looks[tool], target };
}

function issueLook({
	tool,
	about,
	status,
}: Extract<StepAction, { type: "issue" }>): Look {
	const icon = IssueIcon;
	switch (tool) {
		case "list":
			return {
				icon,
				verb: ["Reading", "Read", "read"],
				target: about ? `the plan “${about}”` : "the issues",
			};
		case "read":
			return { icon, verb: ["Reading", "Read", "read"], target: about };
		case "plan":
			return {
				icon,
				verb: ["Planning", "Planned", "plan"],
				target: about,
			};
		case "create":
			return {
				icon,
				verb: ["Creating", "Created", "create"],
				target: about,
			};
		case "update": {
			const looks: Partial<Record<IssueStatus, Look["verb"]>> = {
				"in-progress": ["Starting", "Started", "start"],
				done: ["Finishing", "Finished", "finish"],
				wontfix: ["Closing", "Closed", "close"],
				"needs-info": ["Asking about", "Asked about", "ask about"],
				"ready-for-human": ["Handing you", "Handed you", "hand you"],
			};
			return {
				icon: status ? issueStatusLooks[status].icon : icon,
				verb: (status && looks[status]) ?? ["Updating", "Updated", "update"],
				target: about,
			};
		}
	}
}

/** What a command is for, if it says so or it's clear. Otherwise the command itself. */
function commandLook({
	command,
	commands,
	about,
	output,
}: Extract<StepAction, { type: "command" }>): Look {
	const all =
		commands ?? batchOf(command, commands, output)?.map((part) => part.command);
	const label = about ? labelFrom(about) : labelOf(...(all ?? [command]));
	if (label) {
		const { kind, verb, target, path, lines } = label;
		return {
			icon: commandIcons[kind],
			verb,
			target: path ? <span {...fileProps(path, lines)}>{target}</span> : target,
		};
	}
	return {
		icon: TerminalIcon,
		verb: ["Running", "Ran", "run"],
		target: all ? (
			plural(all.length, "command", "commands")
		) : (
			<code>{command.split("\n")[0]}</code>
		),
	};
}

export function lookOf(action: StepAction): Look {
	switch (action.type) {
		case "issue":
			return issueLook(action);
		case "memory":
			return memoryLook(action);
		case "studio":
			return studioLook(action);
		case "design":
			return designLook(action);
		case "model":
			return modelLook(action);
		case "sound":
			return soundLook(action);
		case "page":
			return {
				icon: PageIcon,
				verb:
					action.tool === "check"
						? ["Drawing", "Drew", "draw"]
						: ["Showing you", "Showed you", "show you"],
				target: action.about || "a page",
			};
		case "browser":
			return browserLook(action);
		case "images":
			return {
				icon: ImageIcon,
				verb: ["Looking at", "Looked at", "look at"],
				target:
					action.files.length === 1 ? (
						<code>{fileName(action.files[0] ?? "")}</code>
					) : (
						plural(action.files.length, "picture", "pictures")
					),
			};
		case "workflow":
			return workflowLook(action);
		case "explore": {
			const { files, searches } = action;
			return {
				icon: SearchIcon,
				verb: ["Exploring", "Explored", "explore"],
				target: [
					files.length > 0 && plural(files.length, "file", "files"),
					searches.length > 0 && plural(searches.length, "search", "searches"),
				]
					.filter(Boolean)
					.join(", "),
			};
		}
		case "edit":
			return {
				icon: CodeIcon,
				verb: action.isDeleted
					? ["Deleting", "Deleted", "delete"]
					: action.isNew
						? ["Creating", "Created", "create"]
						: ["Editing", "Edited", "edit"],
				target: (
					<code {...fileProps(action.path)}>{fileName(action.path)}</code>
				),
			};
		case "command":
			return commandLook(action);
		case "web":
			return /^https?:/.test(action.query)
				? {
						icon: WebIcon,
						verb: ["Reading", "Read", "read"],
						target: action.query.replace(/^https?:\/\/(www\.)?/, ""),
					}
				: {
						icon: WebIcon,
						verb: [
							"Searching the web for",
							"Searched the web for",
							"search for",
						],
						target: action.query,
					};
		case "delegate":
			return {
				icon: DelegateIcon,
				verb: ["Delegating", "Delegated", "delegate"],
				target: action.about,
			};
		case "thread":
			return threadLook(action);
		case "schedule":
			return {
				icon: ScheduleIcon,
				verb: {
					list: ["Looking at", "Looked at", "look at"],
					set: ["Scheduling", "Scheduled", "schedule"],
					run: ["Starting", "Started", "start"],
					remove: ["Deleting", "Deleted", "delete"],
				}[action.tool] as Look["verb"],
				target:
					action.about ||
					(action.tool === "list" ? "the scheduled tasks" : "a scheduled task"),
			};
		case "limits":
			return {
				icon: EffortIcon,
				verb: ["Looking at", "Looked at", "look at"],
				target: "the usage limits",
			};
		case "skill":
			return {
				icon: SkillIcon,
				verb: ["Using the skill", "Used the skill", "use the skill"],
				target: action.name,
			};
		case "feedback":
			return {
				icon: CommentIcon,
				verb: [
					"Writing feedback about the app",
					"Wrote feedback about the app",
					"write feedback about the app",
				],
				target: action.title,
			};
		case "notify":
			return {
				icon: NotifyIcon,
				verb: ["Telling you", "Told you", "tell you"],
				target: action.title,
			};
		case "alone":
			return {
				icon: AloneIcon,
				verb: action.on
					? ["Going on", "Goes on", "go on"]
					: ["Coming back", "Works", "work"],
				target: action.on ? "without you" : "with you again",
			};
		case "picture":
			return pictureLook(action);
		case "ask": {
			const [first] = action.questions;
			return {
				icon: QuestionIcon,
				verb: action.isForAgent
					? ["Asking the main agent", "Asked the main agent", "ask"]
					: ["Asking you", "Asked you", "ask you"],
				target:
					action.questions.length > 1
						? `${action.questions.length} questions`
						: first?.question,
			};
		}
		case "tool":
			return {
				icon: ToolIcon,
				verb: ["Using", "Used", "use"],
				target: action.server
					? action.server === "claude-in-chrome"
						? `your Chrome (${readable(action.name).replace(/ mcp$/, "")})`
						: `${readable(action.name)} from ${readable(action.server)}`
					: readable(action.name),
			};
	}
}

/** Small pictures with their names. A click shows one as large as the window. */
function Previews({ images }: { images: Attachment[] }) {
	return (
		<div className="flex flex-wrap gap-2">
			{images.map(({ id, name }) => (
				<figure key={id} className="flex w-min min-w-20 flex-col gap-1">
					<ImageView
						src={attachmentUrl(id)}
						name={name}
						className="h-24 w-auto max-w-56 bg-[#1a191d] object-cover"
					/>
					<figcaption
						title={name}
						className="text-soft truncate px-0.5 text-xs"
					>
						{name}
					</figcaption>
				</figure>
			))}
		</div>
	);
}

/** What came out of a step, and the way to the workflow. */
function WorkflowBody({
	action: { text, workflowId },
}: {
	action: Extract<StepAction, { type: "workflow" }>;
}) {
	return (
		<div className="flex flex-col items-start gap-1.5">
			{text && (
				<p className="bg-card rounded-lg px-3.5 py-2.5 text-xs text-pretty select-text">
					{text}
				</p>
			)}
			{workflowId && (
				<TagChip tag={{ kind: "workflow", id: workflowId }} canOpen>
					Open the workflow
				</TagChip>
			)}
		</div>
	);
}

/** What a tool in Studio showed: its pictures first, then the code and what came back. */
function StudioBody({ action }: { action: StudioStep }) {
	const { images = [], input, output, tool } = action;
	return (
		<div className="flex flex-col gap-1.5">
			{images.length > 0 && <Pictures images={images} />}
			{input && (
				<CodeBlock
					wrap
					name={tool === "more" ? "json" : "luau"}
					code={input}
					className="max-h-60 overflow-y-auto"
				/>
			)}
			{output && <Output>{output}</Output>}
		</div>
	);
}

/** Pictures of a Design, and a way to open it beside the conversation. */
function DesignBody({ action }: { action: DesignStep }) {
	const { images = [], text, designId } = action;
	const { openDesign } = usePanelActions();
	return (
		<div className="flex flex-col items-start gap-1.5">
			{images.length > 0 && <Pictures images={images} />}
			{designId && (
				<Button
					variant="secondary"
					size="sm"
					onClick={() => openDesign(designId, action.variant)}
				>
					Open it here
				</Button>
			)}
			{text && images.length === 0 && (
				<div className="bg-card max-h-72 w-full overflow-y-auto rounded-lg px-3.5 py-2.5 select-text">
					<Markdown className="text-muted-foreground text-2sm">{text}</Markdown>
				</div>
			)}
		</div>
	);
}

/** Pictures of a 3D model, what was said about it, and the way to its page. */
function ModelBody({ action }: { action: ModelStep }) {
	const { images = [], text, modelId } = action;
	const { openModel } = usePanelActions();
	return (
		<div className="flex flex-col items-start gap-1.5">
			{images.length > 0 && <Pictures images={images} />}
			{text && (
				<div className="bg-card max-h-72 w-full overflow-y-auto rounded-lg px-3.5 py-2.5 select-text">
					<Markdown className="text-muted-foreground text-2sm">{text}</Markdown>
				</div>
			)}
			{modelId && (
				<Button
					variant="secondary"
					size="sm"
					onClick={() => openModel({ id: modelId })}
				>
					Open it here
				</Button>
			)}
		</div>
	);
}

/** Short names side by side. The rest shows up when the mouse is on one. */
function Names({
	names,
}: {
	names: { name: React.ReactNode; detail?: string; isPath?: boolean }[];
}) {
	return (
		<ul className="flex flex-wrap gap-x-4 gap-y-1 py-1 text-xs">
			{names.map(({ name, detail, isPath }, index) => (
				<li key={index} className="flex max-w-full min-w-0">
					<Tooltip>
						<TooltipTrigger
							render={
								<button
									type="button"
									{...(isPath &&
										detail && { "data-file": detail, "data-click": "" })}
									className={cn(
										"text-muted-foreground hover:text-foreground truncate rounded-[4px] transition-colors duration-100",
										isPath ? "cursor-pointer font-mono" : "cursor-default",
										focusRing,
									)}
								/>
							}
						>
							{name}
						</TooltipTrigger>
						{detail && (
							<TooltipContent
								className={cn(
									"max-w-110 flex-col items-start gap-0.5 [overflow-wrap:anywhere]",
									isPath && "font-mono",
								)}
							>
								{detail}
								{isPath && (
									<span className="text-soft block font-sans">
										Click to open it
									</span>
								)}
							</TooltipContent>
						)}
					</Tooltip>
				</li>
			))}
		</ul>
	);
}

/** The notes an agent read, what it suggested, or what it remembered. */
function MemoryBody({
	tool,
	items,
	text,
}: Pick<Extract<StepAction, { type: "memory" }>, "items" | "text"> & {
	tool: string;
}) {
	if (tool === "notes" && items) {
		return (
			<Names
				names={items.map(({ title, detail }) => ({
					name: title.replaceAll("-", " "),
					detail,
				}))}
			/>
		);
	}
	return (
		<div className="bg-card max-h-72 overflow-y-auto rounded-lg px-3.5 py-2.5 select-text">
			{items && (
				<ul className="flex flex-col gap-2 text-xs">
					{items.map(({ title, detail }, index) => (
						<li key={index} className="text-pretty">
							<span className="text-foreground/85">{title}</span>
							{detail && (
								<span className="text-soft block [overflow-wrap:anywhere]">
									{detail}
								</span>
							)}
						</li>
					))}
				</ul>
			)}
			{text && (
				<Markdown className="text-muted-foreground text-2sm">{text}</Markdown>
			)}
		</div>
	);
}

function bodyOf({ action, error }: StepItem): React.ReactNode {
	if ((action.type === "memory" || action.type === "issue") && !error) {
		const { items, text } = action;
		return (items?.length || text) && <MemoryBody {...action} />;
	}
	if (action.type === "images" && !error) {
		return action.images?.length ? (
			<Previews images={action.images} />
		) : (
			action.files.length > 1 && (
				<Names
					names={action.files.map((path) => ({
						name: fileName(path),
						detail: path,
						isPath: true,
					}))}
				/>
			)
		);
	}
	if (action.type === "workflow" && !error) {
		return (
			(action.text || action.workflowId) && <WorkflowBody action={action} />
		);
	}
	if (action.type === "thread" && !error) {
		return (action.text || action.threadId) && <ThreadBody action={action} />;
	}
	if (action.type === "schedule" && !error) {
		return action.text && <Output>{action.text}</Output>;
	}
	if (action.type === "limits" && !error) {
		return action.text && <Output>{action.text}</Output>;
	}
	if (action.type === "feedback" && action.text) {
		return (
			<p className="bg-card rounded-lg px-3.5 py-2.5 text-xs text-pretty whitespace-pre-wrap select-text">
				{action.text}
			</p>
		);
	}
	if (action.type === "notify") {
		return (
			<p className="bg-card rounded-lg px-3.5 py-2.5 text-xs text-pretty select-text">
				{action.text}
			</p>
		);
	}
	if (action.type === "picture" && !error) {
		const { images, prompt, text } = action;
		return (
			(images?.length || prompt || text) && <PictureBody action={action} />
		);
	}
	if (action.type === "ask" && action.isForAgent) {
		return (
			<div className="bg-card flex flex-col gap-2.5 rounded-lg px-3.5 py-2.5 text-xs select-text">
				{action.questions.map(({ question, options }) => (
					<div key={question} className="text-pretty">
						<p className="text-foreground/85">{question}</p>
						{options.map(({ label }) => (
							<p key={label} className="text-soft">
								{label}
							</p>
						))}
					</div>
				))}
			</div>
		);
	}
	if (action.type === "ask" && action.answers) {
		return (
			<div className="bg-card flex flex-col gap-2.5 rounded-lg px-3.5 py-2.5 text-xs select-text">
				{action.questions.map(({ question }, index) => (
					<p key={question} className="text-pretty">
						<span className="text-soft block">{question}</span>
						<span className="text-foreground/85 [overflow-wrap:anywhere]">
							{action.answers?.[index]}
						</span>
					</p>
				))}
			</div>
		);
	}
	if (action.type === "model" && !error) {
		const { images, text, modelId } = action;
		return (images?.length || text || modelId) && <ModelBody action={action} />;
	}
	if (action.type === "design" && !error) {
		const { images, text } = action;
		return (images?.length || text) && <DesignBody action={action} />;
	}
	if (action.type === "sound" && !error) {
		return action.text && <Output>{action.text}</Output>;
	}
	if (action.type === "page" && !error) {
		return action.images?.length ? <Pictures images={action.images} /> : null;
	}
	if (action.type === "browser" && !error) {
		const { images = [], text } = action;
		return (
			(images.length > 0 || text) && (
				<div className="flex flex-col gap-1.5">
					{images.length > 0 && <Pictures images={images} />}
					{text && <Output>{text}</Output>}
				</div>
			)
		);
	}
	if (action.type === "studio" && action.played) {
		return (
			<PlaytestResult played={action.played} images={action.images ?? []} />
		);
	}
	if (action.type === "studio") {
		const { images, input, output } = action;
		return (
			(images?.length || input || output) && <StudioBody action={action} />
		);
	}
	if (action.type === "explore") {
		const names = [
			...action.files.map((path) => ({
				name: fileName(path),
				detail: path,
				isPath: true,
			})),
			...action.searches.map((search) => ({
				name: `“${search}”`,
				detail: `Searched for ${search}`,
			})),
		];
		return names.length > 0 && <Names names={names} />;
	}
	if (action.type === "edit") {
		if (action.live) {
			return (
				<LiveCode
					name={action.path}
					code={action.live.code}
					firstLine={action.live.firstLine}
				/>
			);
		}
		if (error) return <Output>{error}</Output>;
		return action.patch && <CodeDiff name={action.path} patch={action.patch} />;
	}
	if (action.type === "command") {
		const parts = batchOf(action.command, action.commands, action.output);
		if (parts) return <CommandBatch parts={parts} />;
		return (
			<CommandResult
				command={action.command}
				output={action.output}
				isClear={Boolean(action.about) || labelOf(action.command) !== null}
			/>
		);
	}
	return error && <Output>{error}</Output>;
}

const statuses: Record<StepItem["status"], StepStatus> = {
	running: "running",
	"needs-you": "needs-you",
	done: "done",
	failed: "failed",
	skipped: "done",
	stopped: "done",
};

/** One thing an agent did, in the app's words. */
export const StepView = React.memo(function StepView({
	row,
}: {
	row: StepRow;
}) {
	const { step } = row;
	const { action } = step;
	const own = <ActionStep step={step} />;
	if (action.type === "studio" && action.tool === "playtest") {
		return <PlaytestStep step={step} />;
	}
	return action.type === "delegate" && action.threadId ? (
		<DelegateStep row={row} threadId={action.threadId} fallback={own} />
	) : (
		own
	);
});

/** A playtest that shows what it does while it runs. */
function PlaytestStep({ step }: { step: StepItem }) {
	const { action, status } = step;
	const run = usePlaytestRun(
		action.type === "studio" ? action.about : "",
		status === "running",
	);
	return (
		<ActionStep
			step={step}
			now={run && playtestNow(run)}
			live={run && <LivePlaytest run={run} />}
		/>
	);
}

const ActionStep = React.memo(function ActionStep({
	step,
	now,
	live,
}: {
	step: StepItem;
	/** What it does right now, beside its name. */
	now?: string;
	live?: React.ReactNode;
}) {
	const { action, status, at, endedAt, isQueued } = step;
	const { icon, verb, target } = lookOf(action);
	const [running, done, tried] = verb;
	const isWriting =
		status === "running" && action.type === "edit" && Boolean(action.live);
	const lastImage =
		action.type === "studio" ||
		action.type === "design" ||
		action.type === "model" ||
		action.type === "page" ||
		action.type === "picture" ||
		action.type === "browser"
			? action.images?.at(-1)
			: undefined;
	const over = {
		failed: `Couldn’t ${tried}`,
		skipped: `Didn’t ${tried}`,
		stopped: `Stopped ${running.toLowerCase()}`,
	}[status as string];
	return (
		<Step
			icon={icon}
			status={isQueued && status === "running" ? "waiting" : statuses[status]}
			verb={[running, over ?? done]}
			startedAt={isQueued ? undefined : at}
			// Anything quicker isn't worth reading.
			seconds={
				action.type !== "ask" && endedAt && endedAt - at >= 1000
					? Math.round((endedAt - at) / 1000)
					: undefined
			}
			aside={
				isQueued && status === "running" ? (
					<span className="text-soft text-xs">Its turn is next</span>
				) : now ? (
					<span className="text-soft text-xs tabular-nums">{now}</span>
				) : lastImage ? (
					<StepThumbnail>
						<img src={attachmentUrl(lastImage.id)} alt="" />
					</StepThumbnail>
				) : (
					action.type === "edit" &&
					action.added + action.removed > 0 && (
						<DiffStat added={action.added} removed={action.removed} />
					)
				)
			}
			// Pictures the agent looked at are there to be seen, and so is what the user answered. One it made shows small in the row.
			defaultOpen={action.type === "images" || action.type === "ask"}
			open={isWriting ? true : undefined}
			body={live || bodyOf(step) || undefined}
		>
			{target}
		</Step>
	);
});
