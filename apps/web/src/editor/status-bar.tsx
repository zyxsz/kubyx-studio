import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import {
	AlertIcon,
	AsleepIcon,
	BranchIcon,
	CheckIcon,
	HistoryIcon,
	StudioIcon,
	TerminalIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { api, attempt } from "@/lib/api";
import { type EditorSession, useSession } from "./session";

const serverLooks = {
	asleep: "asleep",
	starting: "starting",
	ready: "ready",
	missing: "not there",
};

export function StatusBar({
	session,
	isHistoryOpen,
	onHistory,
	onSettings,
}: {
	session: EditorSession;
	isHistoryOpen: boolean;
	onHistory: () => void;
	onSettings: () => void;
}) {
	const { active, docs, status, settings, isOutputOpen } = useSession(session);
	const doc = active ? docs.get(active) : undefined;
	const item = cn(
		"hover:bg-hover hover:text-foreground flex h-5.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 whitespace-nowrap transition-colors duration-100",
		focusRing,
	);
	const pressed = "aria-pressed:bg-selected aria-pressed:text-foreground";
	const output = (
		<button
			type="button"
			aria-pressed={isOutputOpen}
			className={cn(item, pressed)}
			title="What Studio says (Ctrl J)"
			onClick={() => session.setOutputOpen(!isOutputOpen)}
		>
			<Icon icon={TerminalIcon} size={13} />
			Output
		</button>
	);
	const bar =
		"text-soft flex h-7.5 shrink-0 items-center gap-1 bg-[#131216] px-2 text-xs tabular-nums";
	if (doc?.file.kind !== "text") {
		return <footer className={bar}>{output}</footer>;
	}
	const { language, problems, comparesTo, isSaving, isDirty, path } = doc;
	const all = [...problems.server, ...problems.lint];
	const errors = all.filter(({ severity }) => severity === "error").length;
	const warnings = all.filter(({ severity }) => severity === "warning").length;
	const next = () => {
		const at = session.view?.state.selection.main.head ?? 0;
		const sorted = all.toSorted((a, b) => a.from - b.from);
		const found = sorted.find(({ from }) => from > at) ?? sorted[0];
		if (found) session.select_(found.from, found.to);
	};
	const { tool } = language;
	const isOn = tool && settings.tools[tool] !== false;
	const server = session.servers.state(tool);
	return (
		<footer className={bar}>
			<button
				type="button"
				className={item}
				onClick={next}
				title={all.length > 0 ? "Go to the next one" : "Nothing was found"}
			>
				{errors > 0 ? (
					<Icon icon={AlertIcon} size={13} className="text-destructive" />
				) : warnings > 0 ? (
					<Icon icon={AlertIcon} size={13} className="text-warning" />
				) : (
					<Icon icon={CheckIcon} size={13} />
				)}
				{errors + warnings === 0
					? "No problems"
					: [
							errors > 0 && `${errors} ${errors === 1 ? "error" : "errors"}`,
							warnings > 0 &&
								`${warnings} ${warnings === 1 ? "warning" : "warnings"}`,
						]
							.filter(Boolean)
							.join(", ")}
			</button>
			{errors + warnings > 0 && (
				<button
					type="button"
					className={item}
					title="Puts what’s wrong in this file into a message"
					onClick={() => session.fixAll()}
				>
					Fix with an agent
				</button>
			)}
			{output}
			<button
				type="button"
				aria-pressed={comparesTo === "commit"}
				className={cn(item, pressed)}
				title="Marks what’s different from the last commit"
				onClick={() =>
					void session.compare(path, comparesTo === "commit" ? null : "commit")
				}
			>
				<Icon icon={BranchIcon} size={13} />
				Changes
			</button>
			<span className="truncate px-1.5">
				{isSaving ? "Saving" : isDirty ? "Not saved" : ""}
			</span>
			<span className="ml-auto px-1.5 whitespace-nowrap">
				Line {status.line}, column {status.column}
				{status.selected > 0 && ` (${status.selected} selected)`}
			</span>
			<button
				type="button"
				aria-pressed={isHistoryOpen}
				className={cn(item, pressed)}
				title="Who wrote this line (Ctrl Shift H)"
				onClick={onHistory}
			>
				<Icon icon={HistoryIcon} size={13} />
				History
			</button>
			{language.id === "luau" && (
				<button
					type="button"
					className={item}
					title="Shows this line in the open Studio"
					onClick={() =>
						void attempt(
							api.editor.openInStudio.mutate({
								id: session.projectId,
								path,
								line: status.line,
							}),
						)
					}
				>
					<Icon icon={StudioIcon} size={13} />
					Open in Studio
				</button>
			)}
			<button
				type="button"
				className={item}
				title="Format it (Shift Alt F)"
				onClick={() => void session.format(path)}
			>
				Format
			</button>
			<button
				type="button"
				className={item}
				title={
					tool
						? "The language server only runs while you’re in the file. Click for the settings."
						: "Click for the settings"
				}
				onClick={onSettings}
			>
				{isOn && server === "starting" && <PixelIcon name="working" />}
				{isOn && server === "ready" && (
					<span className="bg-success size-1.5 rounded-[2px]" />
				)}
				{isOn && server === "asleep" && <Icon icon={AsleepIcon} size={12} />}
				{language.name}
				{isOn && server !== "ready" && (
					<span className="text-faint">{serverLooks[server]}</span>
				)}
			</button>
		</footer>
	);
}
