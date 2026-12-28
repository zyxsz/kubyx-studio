import { providers } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { EffortMark } from "@kubyx-studio/ui/components/effort-mark";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	ChoiceTile,
	RailDialog,
	type RailSection,
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Slider } from "@kubyx-studio/ui/components/slider";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import {
	codeFonts,
	fonts,
	textSizes,
	threadWidths,
} from "@kubyx-studio/ui/lib/fonts";
import {
	AssetIcon,
	CommentIcon,
	EffortIcon,
	FontIcon,
	ImageIcon,
	InfoIcon,
	PlayIcon,
	PluginIcon,
	ScheduleIcon,
	SoundIcon,
	StudioIcon,
	TerminalIcon,
	UnreadIcon,
} from "@kubyx-studio/ui/lib/icons";
import {
	type Language,
	language,
	languageNames,
} from "@kubyx-studio/ui/lib/language";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { attempt } from "@/lib/api";
import { opensWithWindows, openWithWindows } from "@/lib/desktop";
import { providerLooks } from "@/lib/models";
import { useOverview } from "@/lib/overview";
import { playSound } from "@/lib/sounds";
import { BlenderSettings } from "./blender-settings";
import { FastshSettings } from "./fastsh-settings";
import { FeedbackSettings } from "./feedback-settings";
import { ImageSettings } from "./image-settings";
import { InfoSettings } from "./info-settings";
import { McpSettings } from "./mcp-settings";
import { ModelPicker } from "./preference-pickers";
import { RobloxSettings } from "./roblox-settings";
import { ScheduleSettings } from "./schedule-settings";
import { changeSettings as change } from "./settings-parts";
import { SoundSettings } from "./sound-settings";

export type SettingsPage =
	| "look"
	| "models"
	| "threads"
	| "schedules"
	| "fastsh"
	| "3d"
	| "images"
	| "sounds"
	| "mcp"
	| "roblox"
	| "feedback"
	| "info";

const pages: RailSection<SettingsPage>[] = [
	{
		value: "look",
		label: "Look",
		about: "Fonts, sizes and how much of the window a Thread takes.",
		icon: FontIcon,
	},
	{
		value: "models",
		label: "Models",
		about: "Only these can be picked, by you and by agents that start others.",
		icon: EffortIcon,
	},
	{
		value: "threads",
		label: "Threads",
		about: "What happens around a conversation.",
		icon: UnreadIcon,
	},
	{
		value: "schedules",
		label: "Scheduled tasks",
		about: "Prompts that agents work on by themselves, at their time.",
		icon: ScheduleIcon,
	},
	{
		value: "fastsh",
		label: "fastsh",
		about:
			"Runs the commands of agents without a new shell each time, which is much faster on Windows.",
		icon: TerminalIcon,
	},
	{
		value: "3d",
		label: "Blender",
		about: "Agents use it in Projects that make their 3D models with Blender.",
		icon: AssetIcon,
	},
	{
		value: "images",
		label: "Images",
		about:
			"What makes pictures for agents: Codex or Antigravity on your plan, or Nano Banana 3 and others with a key of your own.",
		icon: ImageIcon,
	},
	{
		value: "sounds",
		label: "Sounds",
		about:
			"What makes sound effects and music for agents: Codex on your plan, or ElevenLabs with a key of your own.",
		icon: SoundIcon,
	},
	{
		value: "mcp",
		label: "MCP servers",
		about:
			"Each one takes some of an agent’s context, also when it isn’t used. Outside this app, nothing changes.",
		icon: PluginIcon,
	},
	{
		value: "roblox",
		label: "Roblox",
		about: "What Studio may take from this PC, and your key for Roblox.",
		icon: StudioIcon,
	},
	{
		value: "feedback",
		label: "Feedback",
		about:
			"What could be better about the app. It stays on this PC until you export it.",
		icon: CommentIcon,
	},
	{
		value: "info",
		label: "Info",
		about: "The app’s version, where your data is, and the introduction.",
		icon: InfoIcon,
	},
];

/** The fonts that come with the app as they look, and any other one that's installed, by its name. */
function FontChoice({
	title,
	sample,
	choices,
	value,
	onChange,
}: {
	title: string;
	/** What shows the most of it. */
	sample: string;
	choices: { value: string; label: string }[];
	value: string;
	onChange: (font: string) => void;
}) {
	const isKnown = choices.some((choice) => choice.value === value);
	const [name, setName] = React.useState(isKnown ? "" : value);
	const use = () => {
		const next = name.trim();
		if (next && next !== value) onChange(next);
	};
	return (
		<SettingRow
			title={title}
			below={
				<>
					<div
						role="radiogroup"
						aria-label={title}
						className="grid grid-cols-3 gap-x-3 gap-y-3.5"
					>
						{choices.map((choice) => (
							<ChoiceTile
								key={choice.value}
								label={choice.label}
								isChosen={choice.value === value}
								onClick={() => onChange(choice.value)}
							>
								<span
									style={{ fontFamily: `"${choice.value}"` }}
									className="text-xl whitespace-nowrap"
								>
									{sample}
								</span>
							</ChoiceTile>
						))}
					</div>
					<form
						className="flex items-center gap-2"
						onSubmit={(event) => {
							event.preventDefault();
							use();
						}}
					>
						<Input
							aria-label={`${title}: another one on this PC`}
							placeholder="Or the name of another one on this PC"
							value={name}
							maxLength={100}
							onChange={({ target }) => setName(target.value)}
							className={cn(!isKnown && "inset-ring-lavender/60")}
						/>
						<Button
							type="submit"
							variant="secondary"
							className="h-8"
							disabled={!name.trim() || name.trim() === value}
						>
							Use it
						</Button>
					</form>
				</>
			}
		/>
	);
}

/** A window with a conversation in it, as wide as it would be. */
function WidthPicture({ share }: { share: number }) {
	return (
		<span className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3">
			<span
				className="flex flex-col gap-1.5 transition-[width]"
				style={{ width: `${share * 100}%` }}
			>
				<span className="bg-foreground/28 h-1.5 w-2/5 self-end rounded-full" />
				<span className="bg-foreground/14 h-1.5 w-full rounded-full" />
				<span className="bg-foreground/14 h-1.5 w-4/5 rounded-full" />
				<span className="bg-foreground/8 inset-ring-foreground/14 h-3.5 w-full rounded-[5px] inset-ring" />
			</span>
		</span>
	);
}
const shares = { comfortable: 0.5, wide: 0.74, full: 1 };

function LookSettings() {
	const { settings } = useOverview();
	const { textSize } = settings;
	const [first = 13, last = 18] = [textSizes.at(0), textSizes.at(-1)];
	// While it's dragged, only the number follows. Otherwise the slider would grow under the pointer.
	const [held, setHeld] = React.useState<number | null>(null);
	return (
		<>
			<SettingGroup title="Language">
				<SettingRow
					title="Language of the app"
					detail="Agents use it too, unless you write to them in another one. The app opens again for it."
				>
					<SegmentedControl
						aria-label="Language of the app"
						value={settings.language ?? language()}
						onValueChange={(next: Language) => change({ language: next })}
					>
						{(Object.keys(languageNames) as Language[]).map((one) => (
							<SegmentedControlItem key={one} value={one}>
								{languageNames[one]}
							</SegmentedControlItem>
						))}
					</SegmentedControl>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="Reading">
				<SettingRow
					title="Text size"
					detail="Everything in the app grows with it."
				>
					<div className="flex w-64 items-center gap-3">
						<span aria-hidden="true" className="text-soft text-xs">
							A
						</span>
						<Slider
							aria-label="Text size"
							min={first}
							max={last}
							step={1}
							value={held ?? textSize}
							onValueChange={setHeld}
							onValueCommitted={(size) => {
								setHeld(null);
								change({ textSize: size });
							}}
						/>
						<span aria-hidden="true" className="text-lg leading-none">
							A
						</span>
						<span className="text-muted-foreground w-12 text-right whitespace-nowrap tabular-nums">
							{held ?? textSize} px
						</span>
					</div>
				</SettingRow>
				<SettingRow
					title="Width of Threads"
					below={
						<div
							role="radiogroup"
							aria-label="Width of Threads"
							className="grid grid-cols-3 gap-3"
						>
							{threadWidths.map(({ value, label }) => (
								<ChoiceTile
									key={value}
									label={label}
									isChosen={settings.threadWidth === value}
									onClick={() => change({ threadWidth: value })}
								>
									<WidthPicture share={shares[value]} />
								</ChoiceTile>
							))}
						</div>
					}
				/>
			</SettingGroup>
			<SettingGroup title="Fonts">
				<FontChoice
					title="Interface"
					sample="Aa Gg 123"
					choices={fonts}
					value={settings.font}
					onChange={(font) => change({ font })}
				/>
				<FontChoice
					title="Code"
					sample="fn(x) => 0"
					choices={codeFonts}
					value={settings.codeFont}
					onChange={(codeFont) => change({ codeFont })}
				/>
			</SettingGroup>
			<SettingGroup title="Motion">
				<SettingRow
					title={
						<span className="flex items-center gap-2.5">
							Animate effort icons
							<span className="flex gap-1.5">
								{(["low", "high", "max"] as const).map((effort) => (
									<EffortMark
										key={effort}
										effort={effort}
										alive={settings.effortMotion}
										labelled
									/>
								))}
							</span>
						</span>
					}
					detail="When it’s off, they never move."
				>
					<Switch
						aria-label="Animate effort icons"
						checked={settings.effortMotion}
						onCheckedChange={(effortMotion) => change({ effortMotion })}
					/>
				</SettingRow>
			</SettingGroup>
		</>
	);
}

/** Which models can be chosen, by the user and by agents that start Delegates. */
function ModelSettings() {
	const { models, settings } = useOverview();
	const { hiddenModels } = settings;
	const active = models.filter(({ id }) => !hiddenModels.includes(id));
	return providers.map((provider) => {
		const own = models.filter((model) => model.provider === provider);
		if (own.length === 0) return null;
		const { name, icon } = providerLooks[provider];
		const off = own.filter(({ id }) => hiddenModels.includes(id));
		return (
			<SettingGroup
				key={provider}
				title={
					<>
						<Icon icon={icon} size={16} />
						{name}
						<span className="text-soft text-xs font-normal tabular-nums">
							{own.length - off.length} of {own.length}
						</span>
					</>
				}
				aside={
					off.length > 0 && (
						<Button
							variant="ghost"
							onClick={() =>
								change({
									hiddenModels: hiddenModels.filter(
										(id) => !off.some((model) => model.id === id),
									),
								})
							}
						>
							Turn all on
						</Button>
					)
				}
			>
				{own.map(({ id, name: model, hasFast }) => {
					const isActive = !hiddenModels.includes(id);
					return (
						<label
							key={id}
							htmlFor={`model-${id}`}
							className="hover:bg-hover flex h-12 cursor-pointer items-center gap-2.5 px-4 transition-colors duration-100"
						>
							<span className={isActive ? undefined : "text-soft"}>
								{model}
							</span>
							{hasFast && (
								<span className="text-soft text-xs">can be fast</span>
							)}
							<Switch
								id={`model-${id}`}
								className="ml-auto"
								checked={isActive}
								// Something has to answer.
								disabled={isActive && active.length === 1}
								onCheckedChange={(isOn) =>
									change({
										hiddenModels: isOn
											? hiddenModels.filter((other) => other !== id)
											: [...hiddenModels, id],
									})
								}
							/>
						</label>
					);
				})}
			</SettingGroup>
		);
	});
}

const settleChoices = [
	{ value: "1", label: "1 day" },
	{ value: "2", label: "2 days" },
	{ value: "3", label: "3 days" },
	{ value: "7", label: "1 week" },
	{ value: "30", label: "1 month" },
	{ value: "never", label: "Never" },
];

function ThreadSettings() {
	const { settings } = useOverview();
	const days = String(settings.autoSettleDays ?? "never");
	return (
		<>
			<SettingGroup title="When the work is done">
				<SettingRow
					title="Settle finished Threads"
					detail="They move out of the way by themselves after this long. A message brings one back."
					below={
						<SegmentedControl<string>
							aria-label="Settle finished Threads after"
							value={days}
							onValueChange={(value) =>
								change({
									autoSettleDays: value === "never" ? null : Number(value),
								})
							}
							className="w-full *:flex-1"
						>
							{settleChoices.map(({ value, label }) => (
								<SegmentedControlItem
									key={value}
									value={value}
									className="h-7.5 whitespace-nowrap"
								>
									{label}
								</SegmentedControlItem>
							))}
						</SegmentedControl>
					}
				/>
				<SettingRow
					title="Keep running in the background"
					detail="When you close the window, agents go on and the app stays beside the clock. Right-click its icon there to quit."
				>
					<Switch
						aria-label="Keep running in the background"
						checked={settings.background}
						onCheckedChange={(background) => change({ background })}
					/>
				</SettingRow>
				<OpenWithWindows />
				<SettingRow
					title="Keep the PC awake"
					detail="It doesn’t fall asleep while an agent works, or waits for a limit that resets in the next 6 hours. The screen may still turn off."
				>
					<Switch
						aria-label="Keep the PC awake"
						checked={settings.keepAwake}
						onCheckedChange={(keepAwake) => change({ keepAwake })}
					/>
				</SettingRow>
				<SettingRow
					title="Continue after quitting"
					detail="Agents that were working when the app ended go on when you open it again."
				>
					<Switch
						aria-label="Continue after quitting"
						checked={settings.continueWork}
						onCheckedChange={(continueWork) => change({ continueWork })}
					/>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="Notifications and sounds">
				<SettingRow
					title="When an agent needs you"
					detail="It has a question, or wants to do something that needs your OK."
				>
					<Switch
						aria-label="Notify when an agent needs you"
						checked={settings.notifiesAsks}
						onCheckedChange={(notifiesAsks) => change({ notifiesAsks })}
					/>
				</SettingRow>
				<SettingRow
					title="When a Thread finishes"
					detail="Only once its sub-agents are done too, and while you’re not in the app."
				>
					<Switch
						aria-label="Notify when a Thread finishes"
						checked={settings.notifiesDone}
						onCheckedChange={(notifiesDone) => change({ notifiesDone })}
					/>
				</SettingRow>
				<SettingRow
					title="Sound when an agent needs you"
					detail="For a question or an OK, also while you’re in the app."
				>
					<div className="flex items-center gap-2">
						<Button variant="ghost" onClick={() => playSound("ask")}>
							<Icon icon={PlayIcon} size={14} />
							Listen
						</Button>
						<Switch
							aria-label="Sound when an agent needs you"
							checked={settings.askSound}
							onCheckedChange={(askSound) => change({ askSound })}
						/>
					</div>
				</SettingRow>
				<SettingRow
					title="Sound when a Thread finishes"
					detail="Once all of its work is done, also while you’re in the app."
				>
					<div className="flex items-center gap-2">
						<Button variant="ghost" onClick={() => playSound("done")}>
							<Icon icon={PlayIcon} size={14} />
							Listen
						</Button>
						<Switch
							aria-label="Sound when a Thread finishes"
							checked={settings.doneSound}
							onCheckedChange={(doneSound) => change({ doneSound })}
						/>
					</div>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="How Kubyx writes">
				<SettingRow
					title="Emojis in messages"
					detail="Kubyx decides where they fit, so answers are more colorful. Never in your game or its code."
				>
					<Switch
						aria-label="Emojis in messages"
						checked={settings.emojis}
						onCheckedChange={(emojis) => change({ emojis })}
					/>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="Short texts">
				<SettingRow
					title="Suggest the next message"
					detail="It stands in the empty message box, and Tab writes it. Each one uses a little of your plan."
				>
					<Switch
						aria-label="Suggest the next message"
						checked={settings.suggestPrompts}
						onCheckedChange={(suggestPrompts) => change({ suggestPrompts })}
					/>
				</SettingRow>
				<SettingRow
					title="Who writes them"
					detail="Names Threads, and writes suggestions for Codex and Gemini. Claude suggests by itself."
				>
					<ModelPicker
						value={{
							model: settings.textModel,
							effort: settings.textEffort,
							fast: settings.textFast,
						}}
						onChange={({ model, effort, fast }) =>
							change({
								...(model !== undefined && { textModel: model }),
								...(effort !== undefined && { textEffort: effort }),
								...(fast !== undefined && { textFast: fast }),
							})
						}
						side="bottom"
						align="end"
						className="-mr-2.5"
					/>
				</SettingRow>
				<SettingRow
					title="Names of Threads"
					detail="What you want for them, besides being short."
					below={
						<Textarea
							aria-label="Instructions for the names of Threads"
							placeholder="Always in English, and lead with the feature"
							className="max-h-32 min-h-16 overflow-y-auto"
							maxLength={2000}
							defaultValue={settings.titleInstructions}
							onBlur={({ target }) =>
								target.value.trim() !== settings.titleInstructions &&
								change({ titleInstructions: target.value })
							}
						/>
					}
				/>
			</SettingGroup>
		</>
	);
}

export function SettingsDialog({
	open,
	onOpenChange,
	page,
	onPageChange: setPage,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	page: SettingsPage;
	onPageChange: (page: SettingsPage) => void;
}) {
	return (
		<RailDialog
			open={open}
			onOpenChange={onOpenChange}
			title="Settings"
			sections={pages}
			value={page}
			onValueChange={setPage}
		>
			{page === "look" && <LookSettings />}
			{page === "models" && <ModelSettings />}
			{page === "threads" && <ThreadSettings />}
			{page === "schedules" && (
				<ScheduleSettings onClose={() => onOpenChange(false)} />
			)}
			{page === "fastsh" && <FastshSettings />}
			{page === "3d" && <BlenderSettings />}
			{page === "images" && <ImageSettings />}
			{page === "sounds" && <SoundSettings />}
			{page === "mcp" && <McpSettings />}
			{page === "roblox" && <RobloxSettings />}
			{page === "feedback" && <FeedbackSettings />}
			{page === "info" && <InfoSettings />}
		</RailDialog>
	);
}

/** Windows knows it, because the user can also switch it off in the Task Manager. */
function OpenWithWindows() {
	const [isOn, setIsOn] = React.useState<boolean | null>(null);
	React.useEffect(() => {
		void opensWithWindows().then(setIsOn, () => {});
	}, []);
	if (isOn === null) return null;
	const change = async (next: boolean) => {
		setIsOn(next);
		await attempt(openWithWindows(next));
		setIsOn(await opensWithWindows().catch(() => null));
	};
	return (
		<SettingRow
			title="Open with Windows"
			detail="The app starts when you sign in to your PC, without its window. It waits beside the clock."
		>
			<Switch
				aria-label="Open with Windows"
				checked={isOn}
				onCheckedChange={(next) => void change(next)}
			/>
		</SettingRow>
	);
}
