import type {
	RequestTest,
	SaveSchedule,
	Schedule,
	ScheduleRequest,
	ScheduleTarget,
	ScheduleTime,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	Picker,
	type PickerOption,
	PickerOptions,
} from "@kubyx-studio/ui/components/picker";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { AddIcon, BackIcon, CloseIcon } from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useOverview, useProject } from "@/lib/overview";
import { dayName } from "@/lib/schedules";
import { formatWhen } from "@/lib/time";
import { CopyButton } from "./copy-button";
import { PreferencePickers } from "./preference-pickers";

type RequestTime = Extract<ScheduleTime, { type: "request" }>;

const NO_RULES: RequestTime = {
	type: "request",
	filters: [],
	onceKey: "",
	mergeKey: "",
	mergeSeconds: 120,
	signature: null,
};

const kinds: { value: ScheduleTime["type"]; label: string }[] = [
	{ value: "daily", label: "Time of day" },
	{ value: "every", label: "Again and again" },
	{ value: "once", label: "Once" },
	{ value: "request", label: "On a request" },
];

const targets: { value: ScheduleTarget; label: string; detail: string }[] = [
	{
		value: "new",
		label: "New Thread",
		detail: "Each run gets a Thread of its own.",
	},
	{
		value: "own",
		label: "One Thread",
		detail: "All runs go on in one Thread, and know what was before.",
	},
	{
		value: "fresh",
		label: "One Thread, fresh",
		detail:
			"All runs are in one Thread, but each begins without knowing the ones before. That takes less of your limits.",
	},
];

const units = [
	{ value: "1", label: "minutes" },
	{ value: "60", label: "hours" },
	{ value: "1440", label: "days" },
] as const;
type Unit = (typeof units)[number]["value"];

const tests: PickerOption<RequestTest>[] = [
	{ value: "is", label: "is exactly" },
	{ value: "is-not", label: "is not" },
	{ value: "one-of", label: "is one of", detail: "Several, with commas" },
	{ value: "starts-with", label: "starts with" },
	{ value: "exists", label: "is there" },
];

/** What a date field takes, in the time of this PC. */
const toField = (at: number) => {
	const date = new Date(at);
	return new Date(at - date.getTimezoneOffset() * 60_000)
		.toISOString()
		.slice(0, 16);
};

function EveryField({
	minutes,
	onChange,
}: {
	minutes: number;
	onChange: (minutes: number) => void;
}) {
	const [unit, setUnit] = React.useState<Unit>(
		minutes % 1440 === 0 ? "1440" : minutes % 60 === 0 ? "60" : "1",
	);
	const [count, setCount] = React.useState(String(minutes / Number(unit)));
	const change = (nextCount: string, nextUnit: Unit) => {
		setCount(nextCount);
		setUnit(nextUnit);
		const next = Number(nextCount) * Number(nextUnit);
		if (Number.isInteger(next) && next >= 1) onChange(next);
	};
	return (
		<div className="flex items-center gap-2">
			<Input
				aria-label="How often"
				inputMode="numeric"
				value={count}
				aria-invalid={!(Number(count) >= 1) || undefined}
				onChange={({ target }) =>
					change(target.value.replace(/\D/g, "").slice(0, 5), unit)
				}
				className="w-16 text-right tabular-nums"
			/>
			<Picker
				label={units.find(({ value }) => value === unit)?.label ?? ""}
				align="end"
			>
				<PickerOptions
					title="Unit"
					options={units}
					value={unit}
					onValueChange={(next) => change(count, next)}
				/>
			</Picker>
		</div>
	);
}

function Days({
	days,
	onChange,
}: {
	/** None means all. */
	days: number[];
	onChange: (days: number[]) => void;
}) {
	const chosen = days.length === 0 ? [0, 1, 2, 3, 4, 5, 6] : days;
	return (
		<fieldset className="flex gap-1.5">
			<legend className="sr-only">Days</legend>
			{[1, 2, 3, 4, 5, 6, 0].map((day) => {
				const isOn = chosen.includes(day);
				return (
					<button
						key={day}
						type="button"
						aria-pressed={isOn}
						aria-label={dayName(day, "long")}
						onClick={() => {
							const next = isOn
								? chosen.filter((one) => one !== day)
								: [...chosen, day];
							// One has to be left.
							if (next.length > 0) onChange(next.length === 7 ? [] : next);
						}}
						className={cn(
							"text-2sm h-8 flex-1 cursor-pointer rounded-lg transition-colors duration-100",
							isOn
								? "bg-foreground/14 text-foreground"
								: "bg-foreground/4 text-soft hover:bg-hover",
							focusRing,
						)}
					>
						{dayName(day)}
					</button>
				);
			})}
		</fieldset>
	);
}

const outcomes: Record<ScheduleRequest["outcome"], string> = {
	run: "Started a run",
	merged: "Joined one that waited",
	repeated: "Came before",
	filtered: "Didn’t fit the rules",
	off: "Was turned off",
	unsigned: "Wrong signature",
	"too-many": "Too many waited",
	failed: "Failed",
};

/** What came in lately, so a rule that never fits can be found. */
function LastRequests({ id }: { id: string }) {
	const { schedules } = useOverview();
	const [requests, setRequests] = React.useState<ScheduleRequest[]>([]);
	const [open, setOpen] = React.useState<string>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: every request changes this list.
	React.useEffect(() => {
		void attempt(api.schedule.requests.query({ id })).then(
			(next) => next && setRequests(next),
		);
	}, [id, schedules]);
	if (requests.length === 0) return null;
	return (
		<SettingGroup title="Last requests">
			{requests.map((one) => (
				<div key={one.id}>
					<button
						type="button"
						aria-expanded={open === one.id}
						onClick={() => setOpen(open === one.id ? undefined : one.id)}
						className={cn(
							"hover:bg-hover flex w-full cursor-pointer items-baseline gap-3 px-4 py-2.5 text-left transition-colors duration-100",
							focusRing,
							"-outline-offset-2",
						)}
					>
						<span className="min-w-0 truncate">{outcomes[one.outcome]}</span>
						{one.why && (
							<span className="text-soft text-2sm min-w-0 truncate">
								{tr(one.why)}
							</span>
						)}
						<span className="text-soft ml-auto shrink-0 text-xs tabular-nums">
							{formatWhen(one.at)}
						</span>
					</button>
					{open === one.id && (
						<div className="flex flex-col gap-2 px-4 pb-3.5">
							{one.missing.length > 0 && (
								<p className="text-warning text-xs">
									{`Nothing was there for ${one.missing.join(", ")}.`}
								</p>
							)}
							<pre className="bg-card text-muted-foreground max-h-64 overflow-auto rounded-lg px-3 py-2 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap select-text">
								{[
									`${one.method} ${one.query && `?${one.query}`}`.trim(),
									...Object.entries(one.headers).map(
										([name, value]) => `${name}: ${value}`,
									),
									"",
									one.body,
									one.isCut && "…",
								]
									.filter((line) => line !== false)
									.join("\n")}
							</pre>
						</div>
					)}
				</div>
			))}
		</SettingGroup>
	);
}

function RequestRules({
	when,
	schedule,
	secret,
	onSecret,
	onChange,
}: {
	when: RequestTime;
	schedule: Schedule | undefined;
	secret: string;
	onSecret: (secret: string) => void;
	onChange: (change: Partial<RequestTime>) => void;
}) {
	const { filters, signature, onceKey, mergeKey, mergeSeconds } = when;
	const request = schedule?.request;
	const setFilter = (
		index: number,
		change: Partial<RequestTime["filters"][number]>,
	) =>
		onChange({
			filters: filters.map((one, at) =>
				at === index ? { ...one, ...change } : one,
			),
		});
	const sign = signature ?? {
		header: "x-hub-signature-256",
		encoding: "hex" as const,
		prefix: "sha256=",
	};
	return (
		<>
			<SettingRow
				title="Address"
				detail={
					request
						? "Whoever knows it can start a run. Make a new one if it got into the wrong hands."
						: "It’s here once you saved this."
				}
				below={
					request && (
						<div className="flex items-center gap-1">
							<code className="bg-foreground/5 min-w-0 flex-1 truncate rounded-lg px-3 py-2 font-mono text-xs select-text">
								{request.url}
							</code>
							<CopyButton value={request.url} label="address" />
							{schedule && (
								<Button
									variant="ghost"
									onClick={() =>
										void attempt(
											api.schedule.renewAddress.mutate({ id: schedule.id }),
										)
									}
								>
									New address
								</Button>
							)}
						</div>
					)
				}
			/>
			<SettingRow
				title="Rules"
				detail="A request only starts a run when all of them fit."
				below={
					filters.length > 0 && (
						<div className="flex flex-col gap-2">
							{filters.map(({ path, test, value }, index) => (
								<div key={index} className="flex items-center gap-1.5">
									<Input
										aria-label="What of the request"
										placeholder="body.action"
										spellCheck={false}
										value={path}
										onChange={({ target }) =>
											setFilter(index, { path: target.value })
										}
										className="font-mono text-xs"
									/>
									<Picker
										label={tests.find((one) => one.value === test)?.label ?? ""}
										align="end"
									>
										<PickerOptions
											title="Test"
											options={tests}
											value={test}
											onValueChange={(next) => setFilter(index, { test: next })}
										/>
									</Picker>
									<Input
										aria-label="Value"
										spellCheck={false}
										disabled={test === "exists"}
										value={test === "exists" ? "" : value}
										onChange={({ target }) =>
											setFilter(index, { value: target.value })
										}
										className="font-mono text-xs"
									/>
									<Button
										variant="ghost"
										size="icon"
										aria-label="Remove this rule"
										onClick={() =>
											onChange({
												filters: filters.filter((_, at) => at !== index),
											})
										}
									>
										<Icon icon={CloseIcon} size={13} />
									</Button>
								</div>
							))}
						</div>
					)
				}
			>
				<Button
					variant="ghost"
					disabled={filters.length >= 16}
					onClick={() =>
						onChange({
							filters: [...filters, { path: "", test: "is", value: "" }],
						})
					}
				>
					<Icon icon={AddIcon} size={13} />
					Add a rule
				</Button>
			</SettingRow>
			<SettingRow
				title="Only once for the same"
				detail="Some senders send things twice. Requests with the same text here run only once in a week."
			>
				<Input
					aria-label="Only once for the same"
					placeholder="{{body.id}}"
					spellCheck={false}
					value={onceKey}
					onChange={({ target }) => onChange({ onceKey: target.value })}
					className="w-60 font-mono text-xs"
				/>
			</SettingRow>
			<SettingRow
				title="Gather several"
				detail="Requests with the same text here become one run with the newest, after this many seconds."
			>
				<div className="flex gap-1.5">
					<Input
						aria-label="Gather several"
						placeholder="{{body.branch}}"
						spellCheck={false}
						value={mergeKey}
						onChange={({ target }) => onChange({ mergeKey: target.value })}
						className="w-42 font-mono text-xs"
					/>
					<Input
						key={mergeSeconds}
						aria-label="Seconds"
						inputMode="numeric"
						disabled={!mergeKey}
						defaultValue={mergeSeconds}
						onBlur={({ currentTarget }) => {
							const next = Math.round(Number(currentTarget.value));
							if (next >= 10 && next <= 3600) onChange({ mergeSeconds: next });
							else currentTarget.value = String(mergeSeconds);
						}}
						className="w-16 text-right tabular-nums"
					/>
				</div>
			</SettingRow>
			<SettingRow
				title="Signed requests only"
				detail="The sender signs with a secret you both know (HMAC-SHA256), as GitHub does."
				below={
					signature && (
						<div className="grid grid-cols-2 gap-2">
							<Input
								type="password"
								autoComplete="off"
								aria-label="Secret"
								placeholder={
									request?.hasSecret ? "Secret, stays as it is" : "Secret"
								}
								value={secret}
								onChange={({ target }) => onSecret(target.value)}
							/>
							<Input
								aria-label="Header with the signature"
								spellCheck={false}
								value={sign.header}
								onChange={({ target }) =>
									onChange({ signature: { ...sign, header: target.value } })
								}
								className="font-mono text-xs"
							/>
							<Input
								aria-label="What’s in front of the signature"
								placeholder="Nothing in front of it"
								spellCheck={false}
								value={sign.prefix}
								onChange={({ target }) =>
									onChange({ signature: { ...sign, prefix: target.value } })
								}
								className="font-mono text-xs"
							/>
							<SegmentedControl
								aria-label="How it’s written"
								value={sign.encoding}
								onValueChange={(encoding: "hex" | "base64") =>
									onChange({ signature: { ...sign, encoding } })
								}
								className="*:flex-1"
							>
								<SegmentedControlItem value="hex">hex</SegmentedControlItem>
								<SegmentedControlItem value="base64">
									base64
								</SegmentedControlItem>
							</SegmentedControl>
						</div>
					)
				}
			>
				<Switch
					aria-label="Signed requests only"
					checked={signature !== null}
					onCheckedChange={(isOn) =>
						onChange({ signature: isOn ? sign : null })
					}
				/>
			</SettingRow>
		</>
	);
}

/** One scheduled task: what, when and where. Nothing counts before it's saved. */
export function ScheduleEditor({
	schedule,
	start,
	onDone,
}: {
	/** Missing for a new one. */
	schedule: Schedule | undefined;
	/** What a new one begins with. */
	start?: Pick<SaveSchedule, "title" | "prompt" | "when">;
	onDone: () => void;
}) {
	const { settings, projects, threads } = useOverview();
	const current = useProject();
	const [draft, setDraft] = React.useState<SaveSchedule>(() => {
		if (schedule) {
			const {
				id,
				projectId,
				title,
				prompt,
				isOn,
				when,
				target,
				threadId,
				whenBusy,
				agent,
				model,
				effort,
				fast,
				accessMode,
				check,
			} = schedule;
			return {
				id,
				projectId,
				title,
				prompt,
				isOn,
				when,
				target,
				threadId,
				whenBusy,
				agent,
				model,
				effort,
				fast,
				accessMode,
				check,
			};
		}
		const { agent, model, effort, fast, accessMode } = settings;
		return {
			projectId: current?.id ?? "",
			title: "",
			prompt: "",
			isOn: true,
			when: { type: "daily", time: "09:00", days: [] },
			target: "new",
			threadId: null,
			whenBusy: "wait",
			agent,
			model,
			effort,
			fast,
			accessMode,
			check: "",
			...start,
		};
	});
	const [secret, setSecret] = React.useState("");
	const [isSaving, setIsSaving] = React.useState(false);
	const change = (next: Partial<SaveSchedule>) =>
		setDraft((before) => ({ ...before, ...next }));
	const { title, prompt, when, target, threadId, whenBusy } = draft;
	/** Another kind of time and back again brings the first one back. */
	const known = React.useRef<Partial<Record<string, ScheduleTime>>>({});
	const setKind = (kind: ScheduleTime["type"]) => {
		known.current[when.type] = when;
		const fresh: Record<string, ScheduleTime> = {
			daily: { type: "daily", time: "09:00", days: [] },
			every: { type: "every", minutes: 60 },
			once: { type: "once", at: Date.now() + 3_600_000 },
			request: NO_RULES,
		};
		const next = known.current[kind] ?? fresh[kind];
		if (next) change({ when: next });
	};
	const own = threads
		.filter(
			(one) =>
				one.projectId === draft.projectId &&
				one.parentId === null &&
				(one.settledAt === null || one.id === threadId),
		)
		.slice(0, 30);
	const thread = own.find(({ id }) => id === threadId);
	const isReady = title.trim() !== "" && prompt.trim() !== "";
	const save = async () => {
		setIsSaving(true);
		const isSaved = await attempt(
			api.schedule.save
				.mutate({
					...draft,
					// One that's over is meant to come again when its time changes.
					isOn:
						draft.isOn ||
						(when.type === "once" &&
							schedule?.when.type === "once" &&
							when.at !== schedule.when.at),
					...(secret && { secret }),
				})
				.then(() => true),
		);
		setIsSaving(false);
		if (isSaved) onDone();
	};
	return (
		<>
			{/* Always there, because the page is longer than the window. */}
			<div className="bg-dialog sticky top-0 z-10 -mb-3 flex shrink-0 items-center gap-2 pb-3">
				<Button variant="ghost" onClick={onDone}>
					<Icon icon={BackIcon} size={14} />
					All of them
				</Button>
				<Button
					className="ml-auto"
					disabled={!isReady}
					loading={isSaving}
					onClick={() => void save()}
				>
					Save
				</Button>
			</div>
			<SettingGroup title="What">
				<SettingRow title="Name">
					<Input
						aria-label="Name"
						autoFocus={!schedule && !start}
						value={title}
						maxLength={80}
						onChange={({ target }) => change({ title: target.value })}
						className="w-80"
					/>
				</SettingRow>
				{!schedule && projects.length > 1 && (
					<SettingRow title="Project">
						<Picker
							label={
								projects.find(({ id }) => id === draft.projectId)?.name ?? ""
							}
							align="end"
						>
							<PickerOptions
								title="Project"
								options={projects.map(({ id, name }) => ({
									value: id,
									label: name,
								}))}
								value={draft.projectId}
								onValueChange={(projectId) =>
									change({ projectId, threadId: null })
								}
							/>
						</Picker>
					</SettingRow>
				)}
				<SettingRow
					title="Prompt"
					detail={
						when.type === "request"
							? "{{body.path}}, {{headers.name}}, {{query.name}}, {{body}} and {{request}} become what the request says."
							: undefined
					}
					below={
						<Textarea
							aria-label="Prompt"
							placeholder="What should the agent do each time?"
							value={prompt}
							onChange={({ target }) => change({ prompt: target.value })}
							className="max-h-72 min-h-28"
						/>
					}
				/>
			</SettingGroup>
			<SettingGroup title="When">
				<div className="px-4 py-3.5">
					<SegmentedControl
						aria-label="When"
						value={when.type}
						onValueChange={setKind}
						className="w-full *:flex-1"
					>
						{kinds.map(({ value, label }) => (
							<SegmentedControlItem key={value} value={value}>
								{label}
							</SegmentedControlItem>
						))}
					</SegmentedControl>
				</div>
				{when.type === "every" && (
					<SettingRow
						title="Every"
						detail="A run is left out while the one before still goes on."
					>
						<EveryField
							minutes={when.minutes}
							onChange={(minutes) =>
								change({ when: { type: "every", minutes } })
							}
						/>
					</SettingRow>
				)}
				{when.type === "daily" && (
					<SettingRow
						title="At"
						detail="It’s left out when the app isn’t open then, or the PC sleeps."
						below={
							<Days
								days={when.days}
								onChange={(days) => change({ when: { ...when, days } })}
							/>
						}
					>
						<Input
							type="time"
							aria-label="Time"
							value={when.time}
							onChange={({ target }) =>
								target.value &&
								change({ when: { ...when, time: target.value } })
							}
							className="w-28 tabular-nums"
						/>
					</SettingRow>
				)}
				{when.type === "once" && (
					<SettingRow
						title="At"
						detail="If the app isn’t open then, it runs as soon as it is. Afterwards it goes from the list."
					>
						<Input
							type="datetime-local"
							aria-label="Date and time"
							value={toField(when.at)}
							onChange={({ target }) => {
								const at = new Date(target.value).getTime();
								if (!Number.isNaN(at)) change({ when: { type: "once", at } });
							}}
							className="w-52 tabular-nums"
						/>
					</SettingRow>
				)}
				{when.type === "request" && (
					<RequestRules
						when={when}
						schedule={schedule}
						secret={secret}
						onSecret={setSecret}
						onChange={(next) => change({ when: { ...when, ...next } })}
					/>
				)}
			</SettingGroup>
			<SettingGroup title="Where">
				<SettingRow
					title={
						<SegmentedControl
							aria-label="Where"
							value={target}
							onValueChange={(next: ScheduleTarget) => change({ target: next })}
						>
							{targets.map(({ value, label }) => (
								<SegmentedControlItem key={value} value={value}>
									{label}
								</SegmentedControlItem>
							))}
						</SegmentedControl>
					}
					detail={
						<span className="block pt-1.5">
							{targets.find(({ value }) => value === target)?.detail}
						</span>
					}
				/>
				{target !== "new" && (
					<SettingRow title="Thread">
						<Picker
							label={thread?.title ?? "The first run starts one"}
							align="end"
							className="max-w-80"
						>
							<PickerOptions
								title="Thread"
								options={[
									{ value: "", label: "The first run starts one" },
									...own.map(({ id, title }) => ({ value: id, label: title })),
								]}
								value={threadId ?? ""}
								onValueChange={(next) => change({ threadId: next || null })}
							/>
						</Picker>
					</SettingRow>
				)}
				{target === "own" && (
					<SettingRow
						title="While its agent works"
						detail={
							whenBusy === "wait"
								? "The run begins when the agent is done with its turn."
								: "The agent reads it in the middle of its work."
						}
					>
						<SegmentedControl
							aria-label="While its agent works"
							value={whenBusy}
							onValueChange={(next: "wait" | "steer") =>
								change({ whenBusy: next })
							}
						>
							<SegmentedControlItem value="wait">Wait</SegmentedControlItem>
							<SegmentedControlItem value="steer">
								Tell it right away
							</SegmentedControlItem>
						</SegmentedControl>
					</SettingRow>
				)}
				{!threadId || target === "new" ? (
					<SettingRow
						title="New Threads get"
						detail={
							draft.accessMode === "ask"
								? "With Ask, a run stops at the first change until you’re there."
								: undefined
						}
					>
						<div className="flex">
							<PreferencePickers value={draft} onChange={change} />
						</div>
					</SettingRow>
				) : null}
			</SettingGroup>
			{when.type !== "request" && (
				<SettingGroup title="Check first">
					<SettingRow
						title="Command"
						detail="It runs in the Project’s folder before each run, without an agent. Only when it ends without an error, the run starts. So nothing is used up when there’s nothing to do."
						below={
							<Input
								aria-label="Command"
								placeholder="git fetch && git diff --quiet HEAD origin/main && exit 1 || exit 0"
								spellCheck={false}
								value={draft.check}
								onChange={({ target }) => change({ check: target.value })}
								className="font-mono text-xs"
							/>
						}
					/>
				</SettingGroup>
			)}
			{schedule && when.type === "request" && <LastRequests id={schedule.id} />}
		</>
	);
}
