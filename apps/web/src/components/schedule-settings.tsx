import type { SaveSchedule, Schedule } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import { Switch } from "@kubyx-studio/ui/components/switch";
import {
	AddIcon,
	DeleteIcon,
	EditIcon,
	MoreIcon,
	OpenOutsideIcon,
	PlayIcon,
	ScheduleIcon,
} from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useOverview, useProject } from "@/lib/overview";
import { describeWhen, formatNext, troubleOf } from "@/lib/schedules";
import { ScheduleEditor } from "./schedule-editor";
import { changeSettings } from "./settings-parts";

type Example = {
	title: string;
	detail: string;
	prompt: string;
	when: SaveSchedule["when"];
};
const examples: Example[] = [
	{
		title: "Nightly bug hunt",
		detail: "Every day at 02:00",
		prompt:
			"Playtest the main loop of the game and look for errors in the output. Write an issue for each problem you find, with how to see it. Don’t change anything.",
		when: { type: "daily", time: "02:00", days: [] },
	},
	{
		title: "What’s next today",
		detail: "Weekdays at 09:00",
		prompt:
			"Say in a few lines what changed in the game since yesterday, what isn’t finished, and what would be worth doing today.",
		when: { type: "daily", time: "09:00", days: [1, 2, 3, 4, 5] },
	},
	{
		title: "Keep the scripts clean",
		detail: "Every 6 hours",
		prompt:
			"Check the scripts for errors and warnings, and fix the ones where the fix is clearly safe. List the others.",
		when: { type: "every", minutes: 360 },
	},
];

function ScheduleRow({
	schedule,
	onEdit,
	onClose,
}: {
	schedule: Schedule;
	onEdit: () => void;
	/** The settings step aside for a Thread. */
	onClose: () => void;
}) {
	const { id, title, when, isOn, nextAt, last, lastThreadId } = schedule;
	const navigate = useNavigate();
	const { threads } = useOverview();
	const [isDeleting, setIsDeleting] = React.useState(false);
	const trouble = troubleOf(schedule);
	const lastThread = threads.find((one) => one.id === lastThreadId);
	const needsUser = lastThread?.status === "needs-you" && last === "running";
	const state = !isOn
		? when.type === "once"
			? "Over"
			: "Paused"
		: needsUser
			? "Needs you"
			: last === "running"
				? "Runs now"
				: last === "waiting"
					? "Waits for its Thread"
					: nextAt
						? `Next ${formatNext(nextAt)}`
						: when.type === "request"
							? "Listens"
							: "";
	const open = () => {
		if (!lastThread) return;
		onClose();
		void navigate({
			to: "/threads/$threadId",
			params: { threadId: lastThread.id },
		});
	};
	return (
		<div className="hover:bg-hover flex items-center gap-3 pr-4 transition-colors duration-100">
			<button
				type="button"
				onClick={onEdit}
				className="focus-visible:outline-ring min-w-0 flex-1 cursor-pointer py-3 pl-4 text-left -outline-offset-2 focus-visible:outline-2"
			>
				<span className="flex min-w-0 items-baseline gap-3">
					<span
						className={cn("min-w-0 truncate", !isOn && "text-muted-foreground")}
					>
						{title}
					</span>
					<span
						className={cn(
							"ml-auto shrink-0 text-xs tabular-nums",
							needsUser
								? "text-warning"
								: last === "running" && isOn
									? "text-lavender"
									: "text-soft",
						)}
					>
						{state}
					</span>
				</span>
				<span className="text-soft text-2sm block truncate">
					{describeWhen(when)}
				</span>
				{trouble && (
					<span
						className={cn(
							"block text-xs text-pretty",
							trouble.isBad ? "text-warning" : "text-soft",
						)}
					>
						{trouble.detail
							? `${tr(trouble.text)}: ${tr(trouble.detail)}`
							: trouble.text}
					</span>
				)}
			</button>
			<Switch
				aria-label={`Turn on “${title}”`}
				checked={isOn}
				onCheckedChange={(next) =>
					void attempt(api.schedule.switch.mutate({ id, isOn: next }))
				}
			/>
			<DropdownMenu modal={false}>
				<DropdownMenuTrigger
					render={
						<Button
							variant="ghost"
							size="icon"
							aria-label={`More about “${title}”`}
						/>
					}
				>
					<Icon icon={MoreIcon} size={15} />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem
						onClick={() => void attempt(api.schedule.run.mutate({ id }))}
					>
						<Icon icon={PlayIcon} />
						Run now
					</DropdownMenuItem>
					{lastThread && (
						<DropdownMenuItem onClick={open}>
							<Icon icon={OpenOutsideIcon} />
							Open its last Thread
						</DropdownMenuItem>
					)}
					<DropdownMenuItem onClick={onEdit}>
						<Icon icon={EditIcon} />
						Edit
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						onClick={() => setIsDeleting(true)}
					>
						<Icon icon={DeleteIcon} />
						Delete
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			{isDeleting && (
				<Dialog
					open
					onOpenChange={(isOpen) => !isOpen && setIsDeleting(false)}
					title={`Delete “${title}”?`}
					description="It doesn’t run anymore. Threads it started stay."
				>
					<DialogFooter>
						<Button variant="ghost" onClick={() => setIsDeleting(false)}>
							Cancel
						</Button>
						<Button
							variant="destructive"
							onClick={() => void attempt(api.schedule.delete.mutate({ id }))}
						>
							Delete
						</Button>
					</DialogFooter>
				</Dialog>
			)}
		</div>
	);
}

/** Where requests arrive. Only there once something waits for them. */
function RequestDoor() {
	const { settings, requests } = useOverview();
	const { requestPort, requestAddress } = settings;
	return (
		<SettingGroup title="Requests">
			<SettingRow
				title="Port"
				detail={
					tr(requests.problem ?? undefined) ??
					(requests.isOpen
						? "Requests arrive here, from this PC. Nothing else of the app can be reached through it."
						: "It opens when a scheduled task waits for requests.")
				}
			>
				<Input
					key={requestPort}
					aria-label="Port"
					inputMode="numeric"
					defaultValue={requestPort}
					onBlur={({ currentTarget }) => {
						const next = Number(currentTarget.value);
						if (Number.isInteger(next) && next >= 1024 && next <= 65_535) {
							if (next !== requestPort) changeSettings({ requestPort: next });
						} else currentTarget.value = String(requestPort);
					}}
					onKeyDown={({ key, currentTarget }) =>
						key === "Enter" && currentTarget.blur()
					}
					className="w-20 text-right tabular-nums"
				/>
			</SettingRow>
			<SettingRow
				title="Address on the internet"
				detail="GitHub and others only reach your PC through a tunnel, such as cloudflared, that leads to this port. Paste its address, and the addresses to copy begin with it."
				below={
					<Input
						key={requestAddress}
						aria-label="Address on the internet"
						placeholder="https://…"
						spellCheck={false}
						defaultValue={requestAddress}
						onBlur={({ currentTarget }) => {
							const next = currentTarget.value.trim();
							if (next !== requestAddress) {
								changeSettings({ requestAddress: next });
							}
						}}
						onKeyDown={({ key, currentTarget }) =>
							key === "Enter" && currentTarget.blur()
						}
					/>
				}
			/>
		</SettingGroup>
	);
}

/** Everything agents do by themselves, by Project. */
export function ScheduleSettings({ onClose }: { onClose: () => void }) {
	const { schedules, projects } = useOverview();
	const current = useProject();
	const [editing, setEditing] = React.useState<
		{ schedule?: Schedule; example?: Example } | undefined
	>();
	if (editing) {
		const { schedule, example } = editing;
		return (
			<ScheduleEditor
				key={schedule?.id}
				// It goes on while this is open, and its address may change.
				schedule={
					schedule &&
					(schedules.find(({ id }) => id === schedule.id) ?? schedule)
				}
				start={example}
				onDone={() => setEditing(undefined)}
			/>
		);
	}
	const add = current && (
		<Button variant="secondary" onClick={() => setEditing({})}>
			<Icon icon={AddIcon} size={14} />
			New
		</Button>
	);
	return (
		<>
			{schedules.length === 0 ? (
				<>
					<SettingGroup>
						<SettingRow
							title="Nothing is scheduled yet"
							detail="An agent works on your prompt at its time, as long as the app is open and the PC is awake. You can also just ask an agent for it."
						>
							{add}
						</SettingRow>
					</SettingGroup>
					{current && (
						<SettingGroup title="Start from an example">
							{examples.map((example) => (
								<button
									key={example.title}
									type="button"
									onClick={() => setEditing({ example })}
									className={cn(
										"hover:bg-hover flex cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors duration-100",
										focusRing,
										"-outline-offset-2",
									)}
								>
									<Icon
										icon={ScheduleIcon}
										size={16}
										className="text-muted-foreground mt-0.5 shrink-0"
									/>
									<span className="min-w-0 flex-1">
										<span className="flex items-baseline justify-between gap-3">
											{example.title}
											<span className="text-soft text-xs">
												{example.detail}
											</span>
										</span>
										<span className="text-soft text-2sm block text-pretty">
											{example.prompt}
										</span>
									</span>
								</button>
							))}
						</SettingGroup>
					)}
				</>
			) : (
				projects
					.filter(({ id }) => schedules.some((one) => one.projectId === id))
					.map(({ id, name }, index) => (
						<SettingGroup key={id} title={name} aside={index === 0 && add}>
							{schedules
								.filter(({ projectId }) => projectId === id)
								.map((schedule) => (
									<ScheduleRow
										key={schedule.id}
										schedule={schedule}
										onEdit={() => setEditing({ schedule })}
										onClose={onClose}
									/>
								))}
						</SettingGroup>
					))
			)}
			{schedules.some(({ when }) => when.type === "request") && <RequestDoor />}
		</>
	);
}
