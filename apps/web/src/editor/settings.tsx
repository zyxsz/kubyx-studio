import type {
	EditorTool,
	EditorToolState,
	EditorSettings as Settings,
} from "@kubyx-studio/api/editor";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { CloseIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { Setting } from "@/components/settings-parts";
import { api, attempt } from "@/lib/api";
import { type EditorSession, useSession } from "./session";

type Switches = {
	[Key in keyof Settings]: Settings[Key] extends boolean ? Key : never;
}[keyof Settings];

function Group({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-4">
			<h3 className="text-soft text-xs font-medium">{title}</h3>
			{children}
		</section>
	);
}

const from = {
	project: "From this Project",
	pc: "Found on this PC",
	app: "Added by the app",
};
const kinds = {
	server: "Language server",
	formatter: "Formatter",
	linter: "Finds mistakes",
};

function ToolRow({
	tool,
	isOn,
	isLoading,
	onSwitch,
	onAdd,
}: {
	tool: EditorToolState;
	isOn: boolean;
	isLoading: boolean;
	onSwitch: (isOn: boolean) => void;
	onAdd: () => void;
}) {
	const { name, about, cost, kind, version } = tool;
	return (
		<div className="flex items-center gap-4 px-4 py-3">
			<div className="min-w-0 flex-1">
				<p className="flex items-baseline gap-2 font-medium">
					{name}
					{version && (
						<span className="text-soft text-xs font-normal tabular-nums">
							{version}
						</span>
					)}
				</p>
				<p className="text-muted-foreground text-2sm text-pretty">{about}</p>
				<p className="text-soft pt-0.5 text-xs">
					{kinds[kind]}
					{tool.from && ` · ${from[tool.from]}`}
					{` · ${cost}`}
				</p>
			</div>
			{tool.from ? (
				<Switch aria-label={name} checked={isOn} onCheckedChange={onSwitch} />
			) : (
				<Button variant="secondary" loading={isLoading} onClick={onAdd}>
					Add
				</Button>
			)}
		</div>
	);
}

/** Folders and files that aren't shown, each with a way back. */
function Hidden({
	names,
	onChange,
}: {
	names: string[];
	onChange: (names: string[]) => void;
}) {
	const [text, setText] = React.useState("");
	const add = () => {
		const next = text
			.split(",")
			.map((one) => one.trim())
			.filter((one) => one && !names.includes(one));
		if (next.length > 0) onChange([...names, ...next]);
		setText("");
	};
	return (
		<div className="flex flex-col gap-2.5">
			<Setting
				title="Hidden folders and files"
				detail="Not in the tree, and not found when you search or open a file. A name counts everywhere, a path such as docs/old only there."
			/>
			<div className="flex flex-wrap items-center gap-1.5">
				{names.map((name) => (
					<span
						key={name}
						className="bg-foreground/6 text-2sm flex h-7 items-center gap-1 rounded-lg pr-1 pl-2.5"
					>
						{name}
						<button
							type="button"
							aria-label={`Show ${name} again`}
							title="Show it again"
							onClick={() => onChange(names.filter((one) => one !== name))}
							className={cn(
								"text-soft hover:text-foreground hover:bg-selected grid size-5 cursor-pointer place-items-center rounded-md transition-colors duration-100",
								focusRing,
							)}
						>
							<Icon icon={CloseIcon} size={12} />
						</button>
					</span>
				))}
				<Input
					aria-label="Hide a folder or a file"
					placeholder="Hide another, such as docs/old"
					value={text}
					onChange={({ target }) => setText(target.value)}
					onKeyDown={({ key }) => key === "Enter" && add()}
					onBlur={add}
					className="text-2sm h-7 w-56"
				/>
			</div>
		</div>
	);
}

/** Everything about the editor, right inside of it. */
export function EditorSettingsView({ session }: { session: EditorSession }) {
	const { projectId: id } = session;
	const { settings } = useSession(session);
	const change = (next: Partial<Settings>) => void session.change(next);
	const [tools, setTools] = React.useState<EditorToolState[]>([]);
	const [adding, setAdding] = React.useState<EditorTool | null>(null);
	const look = React.useCallback(async () => {
		const found = await attempt(api.editor.tools.query({ id }));
		if (found) setTools(found);
	}, [id]);
	React.useEffect(() => {
		void look();
	}, [look]);

	const toggle = (key: Switches, title: string, detail?: string) => (
		<Setting title={title} detail={detail}>
			<Switch
				aria-label={title}
				checked={settings[key]}
				onCheckedChange={(isOn) => change({ [key]: isOn })}
			/>
		</Setting>
	);
	const choose = <Value extends string>(
		title: string,
		value: Value,
		choices: [Value, string][],
		onChange: (value: Value) => void,
		detail?: string,
	) => (
		<Setting title={title} detail={detail}>
			<SegmentedControl<Value>
				aria-label={title}
				value={value}
				onValueChange={onChange}
			>
				{choices.map(([choice, label]) => (
					<SegmentedControlItem
						key={choice}
						value={choice}
						className="h-7 min-w-9 px-3 whitespace-nowrap tabular-nums"
					>
						{label}
					</SegmentedControlItem>
				))}
			</SegmentedControl>
		</Setting>
	);

	return (
		<div className="h-full overflow-y-auto">
			<div className="mx-auto flex max-w-160 flex-col gap-9 px-8 py-9 text-sm">
				<Group title="Languages">
					<div className="divide-divider bg-foreground/3 inset-ring-divider flex flex-col divide-y rounded-2xl inset-ring">
						{tools.map((tool) => (
							<ToolRow
								key={tool.id}
								tool={tool}
								isOn={settings.tools[tool.id] !== false}
								isLoading={adding === tool.id}
								onSwitch={(isOn) =>
									change({ tools: { ...settings.tools, [tool.id]: isOn } })
								}
								onAdd={async () => {
									setAdding(tool.id);
									await attempt(
										api.editor.install.mutate({ id, tool: tool.id }),
									);
									setAdding(null);
									await look();
									session.wake();
								}}
							/>
						))}
					</div>
					{choose(
						"Language servers sleep after",
						String(settings.sleepAfter),
						[
							["1", "1 min"],
							["5", "5 min"],
							["15", "15 min"],
							["60", "1 hour"],
						],
						(value) => change({ sleepAfter: Number(value) }),
						"They only run while you’re in a file of their language, and wake up with the next key. Asleep, they take nothing.",
					)}
					{toggle(
						"typeHints",
						"Types in the code",
						"What something is, such as “: number”, wherever the code doesn’t say it. Only while the language server is awake.",
					)}
				</Group>
				<Group title="Saving">
					{choose(
						"Save by itself",
						settings.autoSave,
						[
							["off", "Never"],
							["leave", "When I leave"],
							["pause", "When I pause"],
						],
						(autoSave) => change({ autoSave }),
						"What isn’t saved is kept either way, also when the app closes.",
					)}
					{toggle(
						"formatOnSave",
						"Format when saving",
						"Only with Ctrl+S, never while it saves by itself.",
					)}
					{toggle("lint", "Look for mistakes while typing")}
				</Group>
				<Group title="Text">
					{choose(
						"Text size",
						String(settings.fontSize),
						["11", "12", "13", "14", "15", "16"].map((size) => [size, size]),
						(value) => change({ fontSize: Number(value) }),
					)}
					{choose(
						"Tab width",
						String(settings.tabSize),
						["2", "4", "8"].map((size) => [size, size]),
						(value) => change({ tabSize: Number(value) }),
						"Files that already have an indentation keep theirs.",
					)}
					{toggle("wrap", "Break long lines", "Also with Alt+Z.")}
					{toggle("lineNumbers", "Line numbers")}
					{toggle("guides", "Lines that show the indentation")}
					{toggle("whitespace", "Show spaces and tabs")}
					{toggle("closeBrackets", "Close brackets and quotes")}
				</Group>
				<Group title="Markdown">
					{choose(
						"Width of the preview",
						settings.previewWidth,
						[
							["comfortable", "Comfortable"],
							["wide", "Wide"],
							["full", "Full"],
						],
						(previewWidth) => change({ previewWidth }),
					)}
				</Group>
				<Group title="Files">
					{toggle(
						"showIgnored",
						"Show files that Git ignores",
						"Such as node_modules. Their folders load when you open them.",
					)}
					<Hidden
						names={settings.hidden}
						onChange={(hidden) => change({ hidden })}
					/>
					{choose(
						"Folders with only one folder in them",
						settings.flatFolders ? "flat" : "separate",
						[
							["flat", "In one row"],
							["separate", "Each its own"],
						],
						(value) => change({ flatFolders: value === "flat" }),
						"Such as assets / images / social.",
					)}
					{toggle(
						"stickyFolders",
						"Keep folders in view",
						"The folders you’re in stay at the top while you scroll. From the next time the editor opens.",
					)}
					{toggle("coloredIcons", "Colored file icons")}
				</Group>
			</div>
		</div>
	);
}
