import type { ComposerOption } from "@kubyx-studio/ui/lib/composer-options";
import {
	AccessIcon,
	ClaudeIcon,
	CodexIcon,
	FolderIcon,
	NewThreadIcon,
	PersonalIcon,
	PluginIcon,
	ShortenIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useState } from "react";
import sketch from "#.storybook/demo/art/sketch.svg";
import skyPc from "#.storybook/demo/art/sky-pc.svg";
import { AccessModePicker, ModelPicker } from "#.storybook/demo/pickers";
import { PlayButtonSample } from "#.storybook/demo/welcome-screen";
import preview from "#.storybook/preview";
import {
	Composer,
	ComposerAttach,
	ComposerChip,
	ComposerContextBar,
	ComposerDock,
	ComposerHint,
	type ComposerImage,
	ComposerImages,
	ComposerInput,
	ComposerSend,
	ComposerStop,
	ComposerToolbar,
	QueuedMessage,
} from "./composer";
import { PixelLight } from "./pixel-light";

const skills: ComposerOption[] = [
	[
		"craft",
		"Use when asked to design, create, mock up or redesign one or more pages, screens, flows or UI elements, or when the person runs /craft.",
		"personal",
	],
	[
		"analyze-logs",
		"Analyze application logs. Use when debugging errors, investigating slow requests, or understanding what happened.",
		"project",
	],
	[
		"luau-style",
		"How this game's scripts are written: names, folders and types.",
		"project",
	],
	[
		"superpowers:brainstorming",
		"Explores what you want before anything is built.",
		"plugin",
	],
	["hono", "Use when building Hono web applications.", "personal"],
	[
		"turborepo",
		"Configure and troubleshoot Turborepo repositories.",
		"personal",
	],
	[
		"save-player-data",
		"Saves and loads player data safely with DataStores.",
		"project",
	],
	[
		"web-design-guidelines",
		"Review UI code for Web Interface Guidelines compliance.",
		"personal",
	],
].map(([label = "", detail, source]) => ({
	id: `skill-${label}`,
	label,
	detail,
	source: {
		project: { icon: FolderIcon, label: "Project" },
		personal: { icon: PersonalIcon, label: "Personal" },
		plugin: { icon: PluginIcon, label: "Plugin" },
	}[source as "project"],
}));

const commands: ComposerOption[] = [
	{
		id: "model",
		label: "model",
		detail: "Choose who answers in this Thread",
		icon: ClaudeIcon,
		options: [
			{
				id: "opus",
				label: "Opus 5.6",
				icon: ClaudeIcon,
				isCurrent: true,
				onSelect: () => {},
			},
			{
				id: "sonnet",
				label: "Sonnet 5.6",
				icon: ClaudeIcon,
				onSelect: () => {},
			},
			{
				id: "astra",
				label: "GPT-6.3 Astra",
				icon: CodexIcon,
				onSelect: () => {},
			},
		],
	},
	{
		id: "access",
		label: "access",
		detail: "How much the agent may do without asking",
		icon: AccessIcon,
		options: [],
	},
	{
		id: "shorten",
		label: "shorten",
		detail: "Summarize older messages to make room",
		icon: ShortenIcon,
		onSelect: () => {},
	},
	{
		id: "new",
		label: "new",
		detail: "Start a new Thread",
		icon: NewThreadIcon,
		onSelect: () => {},
	},
];

function Example({
	working = false,
	text = "",
	chip = false,
	waiting,
	attached = [],
	loading = false,
}: {
	working?: boolean;
	text?: string;
	chip?: boolean;
	waiting?: string;
	attached?: ComposerImage[];
	/** Skills are still being looked for. */
	loading?: boolean;
}) {
	const [value, setValue] = useState(text);
	const [images, setImages] = useState(attached);
	const [hasChip, setHasChip] = useState(chip);
	const [queued, setQueued] = useState(waiting);
	const [last, setLast] = useState("");
	return (
		<div className="bg-background relative flex h-120 w-180 flex-col justify-end overflow-hidden rounded-2xl p-4">
			<PixelLight active={working} sources={[{ type: "horizon" }]} />
			<p className="text-soft relative mb-auto text-xs">
				{last || "Type and press Enter"}
			</p>
			<ComposerDock
				className="@container relative"
				above={
					queued && (
						<QueuedMessage
							onSendNow={() => {
								setLast(`Sent: ${queued}`);
								setQueued(undefined);
							}}
							onEdit={() => {
								setValue(queued);
								setQueued(undefined);
							}}
							onRemove={() => setQueued(undefined)}
						>
							{queued}
						</QueuedMessage>
					)
				}
			>
				<Composer
					value={value}
					onValueChange={setValue}
					images={images}
					onImagesChange={setImages}
					commands={commands}
					skills={skills}
					isLoadingSkills={loading}
					working={working}
					onSubmit={(message, mode) => {
						if (mode === "queue") setQueued(message);
						setLast(`${mode}: ${message}`);
						setValue("");
						setImages([]);
						setHasChip(false);
					}}
				>
					<ComposerImages />
					<ComposerContextBar>
						{hasChip && (
							<ComposerChip
								media={<PlayButtonSample />}
								detail="Welcome screen"
								onRemove={() => setHasChip(false)}
							>
								Play button
							</ComposerChip>
						)}
					</ComposerContextBar>
					<ComposerInput
						placeholder={working ? "Ask for a change" : "What should we build?"}
					/>
					<ComposerToolbar>
						<ComposerAttach />
						<ModelPicker />
						<AccessModePicker />
						<ComposerHint />
						{working && <ComposerStop />}
						<ComposerSend />
					</ComposerToolbar>
				</Composer>
			</ComposerDock>
		</div>
	);
}

const meta = preview.meta({
	title: "Thread/Composer",
	component: Example,
	argTypes: { working: { control: "boolean" }, attached: { control: false } },
});

export const Empty = meta.story();
export const WhileTheAgentWorks = meta.story({ args: { working: true } });
export const WithASelection = meta.story({
	args: {
		working: true,
		chip: true,
		text: "Make this bounce a little when someone hovers it",
	},
});
export const WithAQueuedMessage = meta.story({
	args: { working: true, waiting: "Then playtest it with 8 players" },
});
/** Paste, drop or pick more images. Removing one also removes its mention from the text. */
export const RichText = meta.story({
	args: {
		attached: [
			{ id: "one", name: "sketch.png", url: sketch },
			{ id: "two", name: "sky.png", url: skyPc },
		],
		text: [
			"Rebuild the lobby like ![sketch.png](attachment:one):",
			"",
			"- Move the **shop** next to the fountain",
			"- Add benches along the path",
			"  - Two on each side",
			"- Use the light from ![sky.png](attachment:two)",
		].join("\n"),
	},
});
/** Type / at the start of a line. "/model " goes on to the models. */
export const Commands = meta.story({ args: { text: "/" } });
/** Type $ anywhere to tag a skill. */
export const Skills = meta.story({
	args: { text: "Make the shop prettier with ![craft](skill:craft) and $" },
});
export const LookingForSkills = meta.story({
	args: { text: "$", loading: true },
});
/** Pasted images get names of their own. Deleting one from the text removes it, and Ctrl+Z brings it back. */
export const ManyImages = meta.story({
	args: {
		attached: Array.from({ length: 12 }, (_, index) => ({
			id: `many-${index}`,
			name: `Image ${index + 1}`,
			url: index % 2 ? sketch : skyPc,
		})),
		text: "Use the roof of ![Image 3](attachment:many-2) on ![Image 7](attachment:many-6).",
	},
});
export const Headings = meta.story({
	args: {
		text: "# Lobby\n\n## Safe zone\n\n### Size\n\n48 studs across, around the fountain.",
	},
});
export const WithCode = meta.story({
	args: {
		text: 'Why does this never run?\n\n```luau\nlocal pad = workspace.Lobby:FindFirstChild("Pad")\nif pad then\n\tpad.Transparency = 0.5 -- half see-through\nend\n```',
	},
});
