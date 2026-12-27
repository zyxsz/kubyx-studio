import type {
	Feedback,
	FeedbackKind,
	FeedbackReport,
	FeedbackTool,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { LoadingLine } from "@kubyx-studio/ui/components/loading";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { Tip } from "@kubyx-studio/ui/components/tip";
import {
	ArrowDownIcon,
	DeleteIcon,
	SaveIcon,
} from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { showInFolder } from "@/lib/desktop";
import { useOverview } from "@/lib/overview";
import { formatWhen } from "@/lib/time";
import { changeSettings } from "./settings-parts";

const count = (many: number, one: string) =>
	`${many.toLocaleString(locale())} ${one}${many === 1 ? "" : "s"}`;

const kinds: { id: FeedbackKind; label: string; hint: string }[] = [
	{
		id: "problem",
		label: "Problem",
		hint: "What you did, what happened, and what you expected",
	},
	{ id: "idea", label: "Idea", hint: "What you’d like to do, and why" },
];

/** What isn't written down yet survives closing the settings. */
let unsaved: { kind: FeedbackKind; text: string } = {
	kind: "problem",
	text: "",
};

/** What could be better about the app: from agents, from the user, and from counting. It's kept here until it's exported. */
export function FeedbackSettings() {
	const { settings } = useOverview();
	const [found, setFound] = React.useState<Feedback>();
	const [isExporting, setIsExporting] = React.useState(false);
	const [isClearing, setIsClearing] = React.useState(false);
	const load = React.useCallback(
		() =>
			attempt(api.feedback.list.query()).then((next) => next && setFound(next)),
		[],
	);
	React.useEffect(() => void load(), [load]);
	if (!found) return <LoadingLine>Looking for feedback</LoadingLine>;
	const { reports, tools, passedOn } = found;
	const isEmpty = reports.length + tools.length === 0;

	const exportAll = async () => {
		setIsExporting(true);
		const file = await attempt(api.feedback.export.mutate());
		setIsExporting(false);
		if (!file) return;
		await load();
		showInFolder(file.path);
		notify({
			kind: "success",
			title: "The feedback is in one file",
			description: `${file.path.split(/[\\/]/).at(-1)}, in your ${file.path.split(/[\\/]/).at(-2)} folder.`,
		});
	};
	const remove = async (id?: string) => {
		await attempt(api.feedback.remove.mutate({ id }));
		await load();
	};

	return (
		<>
			<SettingGroup>
				<SettingRow
					title="Automatic feedback"
					detail="Agents write down what made their work with the app harder, and the app counts which of its tools go wrong. They leave out names, paths and your game."
				>
					<Switch
						aria-label="Automatic feedback"
						checked={settings.autoFeedback}
						onCheckedChange={(autoFeedback) => changeSettings({ autoFeedback })}
					/>
				</SettingRow>
				<SettingRow
					title="Pass it on"
					detail={
						passedOn
							? `Nothing is sent by itself. This puts everything below into one file and starts a new list. The last file was made ${formatWhen(passedOn.at)}.`
							: "Nothing is sent by itself. This puts everything below into one file, which you can send to whoever makes the app, and starts a new list."
					}
				>
					<Button
						loading={isExporting}
						disabled={isEmpty}
						onClick={() => void exportAll()}
					>
						<Icon icon={SaveIcon} size={14} />
						Export feedback
					</Button>
				</SettingRow>
			</SettingGroup>
			<Write onSaved={() => void load()} />
			<SettingGroup
				title={
					<>
						Written down
						{reports.length > 0 && (
							<span className="text-soft text-xs font-normal tabular-nums">
								{reports.length}
							</span>
						)}
					</>
				}
				aside={
					!isEmpty && (
						<Button variant="ghost" onClick={() => setIsClearing(true)}>
							Delete all
						</Button>
					)
				}
			>
				{reports.length === 0 ? (
					<p className="text-muted-foreground px-4 py-3.5 text-pretty">
						Nothing yet. Read through what comes in here before you pass it on.
					</p>
				) : (
					reports.map((report) => (
						<Report
							key={report.id}
							report={report}
							onDelete={() => void remove(report.id)}
						/>
					))
				)}
			</SettingGroup>
			{tools.length > 0 && (
				<SettingGroup
					title="Tools that went wrong"
					detail={`Counted by the app since ${formatWhen(found.since)}.`}
				>
					{tools.map((tool) => (
						<ToolCount key={`${tool.tool} ${tool.version}`} tool={tool} />
					))}
				</SettingGroup>
			)}
			<Dialog
				open={isClearing}
				onOpenChange={setIsClearing}
				title="Delete all feedback?"
				description="What’s written down and what was counted is deleted from this PC. Files you exported stay."
			>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setIsClearing(false)}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						onClick={() => {
							setIsClearing(false);
							void remove();
						}}
					>
						Delete all
					</Button>
				</DialogFooter>
			</Dialog>
		</>
	);
}

/** The user's own words. */
function Write({ onSaved }: { onSaved: () => void }) {
	const [draft, setDraft] = React.useState(unsaved);
	const [isSaving, setIsSaving] = React.useState(false);
	const change = (next: Partial<typeof draft>) => {
		unsaved = { ...draft, ...next };
		setDraft(unsaved);
	};
	const { kind, text } = draft;
	const save = async () => {
		if (!text.trim()) return;
		setIsSaving(true);
		const isSaved = await attempt(
			api.feedback.write.mutate({ kind, text }).then(() => true),
		);
		setIsSaving(false);
		if (!isSaved) return;
		change({ text: "" });
		onSaved();
	};
	return (
		<SettingGroup title="Send feedback">
			<form
				className="flex flex-col gap-3 p-4"
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<Textarea
					aria-label="Your feedback"
					placeholder={kinds.find(({ id }) => id === kind)?.hint}
					value={text}
					maxLength={10_000}
					onChange={({ target }) => change({ text: target.value })}
					onKeyDown={(event) => {
						if (event.key !== "Enter" || !event.ctrlKey) return;
						event.preventDefault();
						event.currentTarget.form?.requestSubmit();
					}}
					className="max-h-60 min-h-20"
				/>
				<div className="flex items-center gap-3">
					<SegmentedControl
						aria-label="What it is"
						value={kind}
						onValueChange={(next) => change({ kind: next })}
					>
						{kinds.map(({ id, label }) => (
							<SegmentedControlItem key={id} value={id} className="px-3">
								{label}
							</SegmentedControlItem>
						))}
					</SegmentedControl>
					<span className="text-soft min-w-0 flex-1 text-right text-xs text-pretty">
						It goes along with the next export.
					</span>
					<Button
						type="submit"
						variant="secondary"
						loading={isSaving}
						disabled={!text.trim()}
					>
						Add it
					</Button>
				</div>
			</form>
		</SettingGroup>
	);
}

/** One line that opens to say more. */
function Folding({
	title,
	facts,
	aside,
	children,
}: {
	title: string;
	facts: string;
	aside?: React.ReactNode;
	/** Without it, there's nothing to open. */
	children?: React.ReactNode;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	return (
		<div className="group/feedback relative">
			<button
				type="button"
				aria-expanded={isOpen}
				disabled={!children}
				onClick={() => setIsOpen(!isOpen)}
				className={cn(
					"enabled:hover:bg-hover flex w-full items-center gap-3 py-3 pr-13 pl-4 text-left -outline-offset-2 transition-colors duration-100 enabled:cursor-pointer",
					focusRing,
				)}
			>
				<Icon
					icon={ArrowDownIcon}
					size={14}
					className={cn(
						"text-soft ease-swift shrink-0 transition-[rotate] duration-200",
						!isOpen && "-rotate-90",
						!children && "invisible",
					)}
				/>
				<span className="flex min-w-0 flex-1 flex-col gap-0.5">
					<span
						className={cn("[overflow-wrap:anywhere]", !isOpen && "truncate")}
					>
						{title}
					</span>
					<span className="text-soft truncate text-xs">{facts}</span>
				</span>
			</button>
			{aside && <span className="absolute top-3.5 right-3">{aside}</span>}
			{isOpen && (
				<div className="text-muted-foreground text-2sm flex flex-col gap-2.5 pr-13 pb-4 pl-11 [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
					{children}
				</div>
			)}
		</div>
	);
}

function Part({ title, children }: { title: string; children: string }) {
	return (
		<p>
			<span className="text-soft block text-xs">{title}</span>
			{children}
		</p>
	);
}

function Report({
	report,
	onDelete,
}: {
	report: FeedbackReport;
	onDelete: () => void;
}) {
	const { title, text, help, error, tool, from, kind, count: times } = report;
	const facts = [
		from === "user" ? "You" : "An agent",
		kind === "idea" ? "Idea" : "Problem",
		tool,
		times > 1 && `${times} times`,
		formatWhen(report.lastAt),
	].filter(Boolean);
	const isAll = title === text && !help && !error;
	return (
		<Folding
			title={title}
			facts={facts.join(", ")}
			aside={
				<Tip label="Delete it">
					<Button
						variant="ghost"
						size="icon"
						aria-label={`Delete “${title}”`}
						onClick={onDelete}
						className="opacity-0 group-focus-within/feedback:opacity-100 group-hover/feedback:opacity-100"
					>
						<Icon icon={DeleteIcon} size={14} />
					</Button>
				</Tip>
			}
		>
			{!isAll && (
				<>
					{from === "user" ? (
						<p>{text}</p>
					) : (
						<Part title="What happened">{text}</Part>
					)}
					{help && <Part title="What would help">{help}</Part>}
					{error && <Part title="What the tool said last">{error}</Part>}
				</>
			)}
		</Folding>
	);
}

function ToolCount({ tool }: { tool: FeedbackTool }) {
	const { calls, misused, failed, errors, version } = tool;
	const facts = [
		misused > 0 && `Used wrongly ${count(misused, "time")}`,
		failed > 0 && `failed ${count(failed, "time")}`,
	]
		.filter(Boolean)
		.join(", ");
	return (
		<Folding
			title={tool.tool}
			facts={`${facts.charAt(0).toUpperCase()}${facts.slice(1)}, of ${count(calls, "call")}, in version ${version}`}
		>
			{errors.length > 0 && (
				<ul className="flex flex-col gap-2 text-xs">
					{errors.map(({ text, count: times }) => (
						<li key={text} className="flex gap-3">
							<span className="text-soft w-9 shrink-0 text-right tabular-nums">
								{times}×
							</span>
							<span className="min-w-0">{text}</span>
						</li>
					))}
				</ul>
			)}
		</Folding>
	);
}
