import {
	type CommentStatus,
	commentStatuses,
	type DesignComment,
	designDevices,
} from "@kubyx-studio/api/contract";
import type { Control, Value } from "@kubyx-studio/design/engine";
import { spotOf } from "@kubyx-studio/design/parts";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { Picker, PickerOptions } from "@kubyx-studio/ui/components/picker";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Slider } from "@kubyx-studio/ui/components/slider";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { Tip } from "@kubyx-studio/ui/components/tip";
import { DeleteIcon, EditIcon } from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { type DesignSession, isInSituation } from "@/lib/design-session";
import { useThreadSummary } from "@/lib/overview";

export type PanelTab = "state" | "comments" | "element" | "log";

/** What the Design is set to, what the user wrote about it, and what's in it. */
export function DesignPanel({
	session,
	tab,
	onTabChange,
	className,
}: {
	session: DesignSession;
	tab: PanelTab;
	onTabChange: (tab: PanelTab) => void;
	className?: string;
}) {
	const open = session.comments.filter(
		({ status }) => status !== "done",
	).length;
	const tabs: { id: PanelTab; label: string }[] = [
		{ id: "state", label: "State" },
		{ id: "comments", label: open > 0 ? `Comments ${open}` : "Comments" },
		{ id: "element", label: "Element" },
		{ id: "log", label: "Log" },
	];
	return (
		<aside
			aria-label="About this Design"
			className={cn("flex min-h-0 flex-col", className)}
		>
			<div className="shrink-0 px-3 pt-3 pb-2">
				<SegmentedControl
					aria-label="What to see"
					value={tab}
					onValueChange={onTabChange}
					className="w-full"
				>
					{tabs.map(({ id, label }) => (
						<SegmentedControlItem
							key={id}
							value={id}
							className="flex-auto whitespace-nowrap tabular-nums"
						>
							{label}
						</SegmentedControlItem>
					))}
				</SegmentedControl>
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-3 pt-2 pb-6">
				{tab === "state" && <StateTab session={session} />}
				{tab === "comments" && <CommentsTab session={session} />}
				{tab === "element" && <ElementTab session={session} />}
				{tab === "log" && <LogTab session={session} />}
			</div>
		</aside>
	);
}

function Group({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-1.5">
			<h3 className="text-soft px-1 text-xs">{title}</h3>
			{children}
		</section>
	);
}

const Nothing = ({ children }: { children: React.ReactNode }) => (
	<p className="text-muted-foreground px-1 pt-1 text-sm text-pretty">
		{children}
	</p>
);

/** Choices as pills. The one that's on is lit. */
function Pill({
	isOn,
	...props
}: React.ComponentProps<typeof Button> & { isOn?: boolean }) {
	return (
		<Button
			variant={isOn ? "secondary" : "outline"}
			aria-pressed={isOn}
			className={isOn ? undefined : "text-muted-foreground font-normal"}
			{...props}
		/>
	);
}

function StateTab({ session }: { session: DesignSession }) {
	const { info, here, state, defaults, part } = session;
	if (!info) return null;
	const { parts } = info;
	const { presets, actions, controls } = here;
	const hasOwn = controls.some((control) => control.part === part);
	// With a part chosen, only what belongs to it is worth turning.
	const shown = controls.filter(
		(control) => !part || !hasOwn || control.part === part,
	);
	const groups = Map.groupBy(shown, (control) => control.part ?? "");
	const isChanged = !isInSituation(state, defaults, {});
	return (
		<>
			{presets.length > 0 && (
				<Group title="Situations">
					<div className="flex flex-wrap gap-1.5">
						{presets.map(({ name, set }) => (
							<Pill
								key={name}
								isOn={isInSituation(state, defaults, set)}
								onClick={() => session.setSituation(set)}
							>
								{name}
							</Pill>
						))}
					</div>
				</Group>
			)}
			{actions.length > 0 && (
				<Group title="Make it happen">
					<div className="flex flex-wrap gap-1.5">
						{actions.map(({ name }) => (
							<Pill key={name} onClick={() => session.act(name)}>
								{name}
							</Pill>
						))}
					</div>
				</Group>
			)}
			{parts.length > 0 && (
				<Group title="Work on one part">
					<div className="flex flex-col">
						{[null, ...parts.map(({ name }) => name)].map((name) => (
							<button
								key={name ?? ""}
								type="button"
								aria-pressed={part === name}
								onPointerEnter={() =>
									name && session.setHovered({ name, ids: session.idsOf(name) })
								}
								onPointerLeave={() => session.setHovered(null)}
								onClick={() => session.setPart(name)}
								className={cn(
									"text-muted-foreground hover:bg-hover hover:text-foreground aria-pressed:bg-selected aria-pressed:text-foreground text-2sm flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-left transition-colors duration-100",
									focusRing,
								)}
							>
								{name ?? "Everything"}
							</button>
						))}
					</div>
					{part && (
						<Field label="Hide the rest">
							{(id) => (
								<Switch
									id={id}
									checked={session.isAlone}
									onCheckedChange={session.setIsAlone}
								/>
							)}
						</Field>
					)}
				</Group>
			)}
			{[...groups].map(([name, list]) => (
				<Group key={name} title={name || "Settings"}>
					{list.map((control) => (
						<ControlField
							key={control.id}
							control={control}
							value={state[control.id] ?? control.default}
							onChange={(value) => session.change({ [control.id]: value })}
						/>
					))}
				</Group>
			))}
			{controls.length + presets.length === 0 && (
				<Nothing>
					{session.page ? "This page" : "This Design"} has nothing to set yet.
					Ask an agent for the situations you want to see.
				</Nothing>
			)}
			{isChanged && (
				<Button
					variant="ghost"
					className="self-start"
					onClick={() => session.setSituation({})}
				>
					Reset
				</Button>
			)}
		</>
	);
}

/** One line: what it is, and what it's set to. */
function Field({
	label,
	children,
	below,
}: {
	label: string;
	children: (id: string) => React.ReactNode;
	below?: React.ReactNode;
}) {
	const id = React.useId();
	return (
		<div className="flex flex-col px-1">
			<div className="flex min-h-8 items-center justify-between gap-3">
				<label htmlFor={id} className="text-2sm min-w-0 truncate">
					{label}
				</label>
				{children(id)}
			</div>
			{below}
		</div>
	);
}

function ControlField({
	control,
	value,
	onChange,
}: {
	control: Control;
	value: Value;
	onChange: (value: Value) => void;
}) {
	const { label, type, min = 0, max, step = 1, options = [] } = control;
	if (type === "switch") {
		return (
			<Field label={label}>
				{(id) => (
					<Switch id={id} checked={value === true} onCheckedChange={onChange} />
				)}
			</Field>
		);
	}
	if (type === "choice") {
		const choices = options.map((option) => {
			const [own, name] = Array.isArray(option)
				? option
				: [option, String(option)];
			return { own, value: String(own), label: name };
		});
		return (
			<Field label={label}>
				{() => (
					<Picker
						align="end"
						side="bottom"
						className="-mr-2.5 max-w-44"
						label={
							choices.find(({ own }) => own === value)?.label ?? String(value)
						}
					>
						<PickerOptions
							title={label}
							options={choices}
							value={String(value)}
							onValueChange={(next) => {
								const found = choices.find((choice) => choice.value === next);
								if (found) onChange(found.own);
							}}
						/>
					</Picker>
				)}
			</Field>
		);
	}
	if (type === "number" && max !== undefined) {
		return (
			<Field
				label={label}
				below={
					<Slider
						aria-label={label}
						min={min}
						max={max}
						step={step}
						value={Number(value)}
						onValueChange={(next) => onChange(next)}
					/>
				}
			>
				{() => (
					<span className="text-muted-foreground text-xs tabular-nums">
						{Number(value).toLocaleString(locale())}
					</span>
				)}
			</Field>
		);
	}
	return (
		<Field label={label}>
			{(id) => (
				<Input
					id={id}
					type={type === "number" ? "number" : "text"}
					value={String(value)}
					onChange={({ target }) =>
						onChange(type === "number" ? Number(target.value) : target.value)
					}
					className="w-36 shrink-0"
				/>
			)}
		</Field>
	);
}

/** "Shop.luau, line 12". */
const placeIn = (file: string | undefined, line: number | undefined) =>
	file &&
	`${file.split("/").slice(-2).join("/")}${line ? `, line ${line}` : ""}`;

const statuses: Record<
	CommentStatus,
	{ label: string; mark: React.ReactNode }
> = {
	todo: { label: "To do", mark: <PixelIcon name="todo" /> },
	working: { label: "Working", mark: <PixelIcon name="working" /> },
	waiting: { label: "Waiting for you", mark: <PixelIcon name="needs-you" /> },
	done: { label: "Done", mark: <PixelIcon name="done" /> },
};

/** Where a comment stands. Agents change it while they work, and the user can too. */
function StatusMenu({
	status,
	onChange,
}: {
	status: CommentStatus;
	onChange: (status: CommentStatus) => void;
}) {
	const { label, mark } = statuses[status];
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`Status: ${label}`}
						title={label}
						className="-mt-0.5 -ml-1"
					/>
				}
			>
				{mark}
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				<DropdownMenuRadioGroup
					value={status}
					onValueChange={(next) => onChange(next as CommentStatus)}
				>
					{commentStatuses.map((id) => (
						<DropdownMenuRadioItem
							key={id}
							value={id}
							closeOnClick
							media={statuses[id].mark}
						>
							{statuses[id].label}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** The words of a comment, while the user changes them. */
function EditComment({
	text: before,
	onSave,
	onClose,
}: {
	text: string;
	onSave: (text: string) => void;
	onClose: () => void;
}) {
	const [text, setText] = React.useState(before);
	return (
		<form
			className="flex flex-col gap-2 pb-1"
			onSubmit={(event) => {
				event.preventDefault();
				if (!text.trim()) return;
				if (text.trim() !== before) onSave(text.trim());
				onClose();
			}}
		>
			<Textarea
				autoFocus
				aria-label="Comment"
				value={text}
				maxLength={10_000}
				onFocus={({ target }) =>
					target.setSelectionRange(text.length, text.length)
				}
				onChange={({ target }) => setText(target.value)}
				onKeyDown={(event) => {
					if (event.key === "Escape") onClose();
					if (event.key !== "Enter" || event.shiftKey) return;
					event.preventDefault();
					event.currentTarget.form?.requestSubmit();
				}}
			/>
			<div className="flex justify-end gap-1.5">
				<Button variant="ghost" onClick={onClose}>
					Cancel
				</Button>
				<Button type="submit" disabled={!text.trim()}>
					Save
				</Button>
			</div>
		</form>
	);
}

function Comment({
	comment,
	session,
}: {
	comment: DesignComment;
	session: DesignSession;
}) {
	const { id, text, element, state, status, note, device, variant } = comment;
	const [isEditing, setIsEditing] = React.useState(false);
	const thread = useThreadSummary(comment.threadId ?? "");
	const at = { id: session.projectId ?? "", design: session.id, commentId: id };
	const change = (what: { text?: string; status?: CommentStatus }) =>
		void attempt(api.design.changeComment.mutate({ ...at, ...what }));
	const isDone = status === "done";
	const page =
		comment.page?.name ??
		session.pages.find((one) => one.id === state.page)?.name;
	const where = [
		page,
		comment.situation,
		session.design.variants.find((one) => one.id === variant)?.title,
		designDevices[device].name,
	].filter(Boolean);
	return (
		<li className="group/comment flex gap-2 py-2.5 first:pt-0">
			<StatusMenu
				status={status}
				onChange={(next) => next !== status && change({ status: next })}
			/>
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				{isEditing ? (
					<EditComment
						text={text}
						onSave={(next) => change({ text: next })}
						onClose={() => setIsEditing(false)}
					/>
				) : (
					<p
						className={cn(
							"text-2sm [overflow-wrap:anywhere] whitespace-pre-wrap select-text",
							isDone && "text-soft",
						)}
					>
						{text}
					</p>
				)}
				<p
					className="text-soft truncate text-xs"
					title={placeIn(element?.file, element?.line)}
				>
					{element
						? `On ${element.name}${element.text ? ` “${element.text}”` : ""}`
						: "On the whole Design"}
				</p>
				<p className="text-soft truncate text-xs">{where.join(", ")}</p>
				{(status !== "todo" || thread) && !isDone && (
					<p className="text-muted-foreground truncate text-xs">
						{status === "todo" ? "Sent" : statuses[status].label}
						{thread && `, in “${thread.title}”`}
					</p>
				)}
				{note && (
					<p className="text-muted-foreground text-xs text-pretty select-text">
						{note}
					</p>
				)}
				{!isEditing && (
					<div className="-ml-2.5 flex items-center">
						<Button
							variant="ghost"
							size="sm"
							title="Set everything the way it was when you wrote this"
							onClick={() => {
								if (variant) session.setVariant(variant);
								session.setDevice(device);
								session.change(state, true);
							}}
						>
							Show it
						</Button>
						{[
							{
								label: "Edit the comment",
								icon: EditIcon,
								run: () => setIsEditing(true),
							},
							{
								label: "Delete the comment",
								icon: DeleteIcon,
								run: () => void attempt(api.design.removeComment.mutate(at)),
							},
						].map(({ label, icon, run }) => (
							<Tip key={label} label={label}>
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={label}
									className="opacity-0 group-focus-within/comment:opacity-100 group-hover/comment:opacity-100"
									onClick={run}
								>
									<Icon icon={icon} size={13} />
								</Button>
							</Tip>
						))}
					</div>
				)}
			</div>
		</li>
	);
}

function CommentsTab({ session }: { session: DesignSession }) {
	const { comments } = session;
	if (comments.length === 0) {
		return (
			<Nothing>
				Hold Shift and click anything in the Design to say what should change.
				An agent sees exactly what you meant, and in which situation.
			</Nothing>
		);
	}
	const done = comments.filter(({ status }) => status === "done");
	const open = comments.filter(({ status }) => status !== "done");
	return (
		<>
			{open.length > 0 && (
				<ul className="divide-divider flex flex-col divide-y px-1">
					{open.map((comment) => (
						<Comment key={comment.id} comment={comment} session={session} />
					))}
				</ul>
			)}
			{done.length > 0 && (
				<Group title={`Done ${done.length}`}>
					<ul className="divide-divider flex flex-col divide-y px-1">
						{done.map((comment) => (
							<Comment key={comment.id} comment={comment} session={session} />
						))}
					</ul>
				</Group>
			)}
		</>
	);
}

function Facts({ facts }: { facts: [string, string][] }) {
	return (
		<dl className="flex flex-col gap-1 px-1 font-mono text-xs select-text">
			{facts.map(([name, value]) => (
				<div key={name} className="flex gap-3">
					<dt className="text-soft w-28 shrink-0 truncate" title={name}>
						{name}
					</dt>
					<dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
				</div>
			))}
		</dl>
	);
}

function ElementTab({ session }: { session: DesignSession }) {
	const { selected, folder } = session;
	const about = selected?.info;
	if (!about) {
		return (
			<Nothing>
				Hold Ctrl and click anything in the Design to see what it is and which
				file makes it.
			</Nothing>
		);
	}
	const { file, line, name } = spotOf(about, folder);
	const round = Math.round;
	return (
		<>
			<div className="flex flex-col gap-0.5 px-1">
				<h3 className="text-sm font-medium">{name}</h3>
				{file && (
					<p className="text-muted-foreground text-xs [overflow-wrap:anywhere] select-text">
						{file}
						{line ? `, line ${line}` : ""}
					</p>
				)}
			</div>
			<Facts
				facts={[
					["Kind", about.class],
					["Size", `${round(about.w)} × ${round(about.h)}`],
					["Place", `${round(about.x)}, ${round(about.y)}`],
				]}
			/>
			{about.chain.length > 0 && (
				<Group title="Inside">
					<ul className="flex flex-col gap-1 px-1 text-xs">
						{about.chain.slice(0, 10).map((one, index) => (
							<li
								key={`${one.name}${index}`}
								className="flex justify-between gap-3"
							>
								<span className="truncate">{one.name}</span>
								<span className="text-soft truncate">
									{placeIn(one.file, one.line)}
								</span>
							</li>
						))}
					</ul>
				</Group>
			)}
			<Group title="Properties">
				<Facts
					facts={Object.entries(about.props).toSorted(([a], [b]) =>
						a.localeCompare(b),
					)}
				/>
			</Group>
			{Object.entries(about.parts).map(([kind, props]) => (
				<Group key={kind} title={kind}>
					<Facts facts={Object.entries(props)} />
				</Group>
			))}
		</>
	);
}

function LogTab({
	session: { log, notes, stepping },
}: {
	session: DesignSession;
}) {
	return (
		<>
			{stepping.length > 0 && (
				<Group title="Moves in small jumps">
					<p className="text-muted-foreground px-1 pb-1 text-xs text-pretty">
						Roblox draws these on whole pixels while they move. Agents see this
						list too, and know how to make them glide.
					</p>
					<ul className="flex flex-col gap-1 px-1 text-xs">
						{stepping.map((one) => (
							<li key={one} className="[overflow-wrap:anywhere] select-text">
								{one}
							</li>
						))}
					</ul>
				</Group>
			)}
			{log.length === 0 ? (
				<Nothing>
					Clicks, sounds, and what the game would send to its server show up
					here.
				</Nothing>
			) : (
				<ul className="flex flex-col gap-2 px-1 text-xs">
					{log.map(({ id, kind, name, args, times }) => (
						<li key={id} className="flex gap-3">
							<span className="text-soft w-14 shrink-0">{kind}</span>
							<span className="min-w-0 [overflow-wrap:anywhere] select-text">
								{name}
								{times > 1 && (
									<span className="text-soft tabular-nums"> {times} times</span>
								)}
								{args && args !== "[]" && (
									<code className="text-muted-foreground block">
										{args.slice(0, 300)}
									</code>
								)}
							</span>
						</li>
					))}
				</ul>
			)}
			{notes.length > 0 && (
				<Group title="Not real here">
					<ul className="text-muted-foreground flex flex-col gap-1 px-1 text-xs">
						{notes.map((note, index) => (
							<li
								key={`${note}${index}`}
								className="[overflow-wrap:anywhere] select-text"
							>
								{note}
							</li>
						))}
					</ul>
				</Group>
			)}
		</>
	);
}
