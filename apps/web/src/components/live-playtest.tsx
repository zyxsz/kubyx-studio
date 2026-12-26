import type {
	Attachment,
	PlayedPlaytest,
	PlaytestRun,
} from "@kubyx-studio/api/contract";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ImageView } from "@kubyx-studio/ui/components/image-view";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { Shine } from "@kubyx-studio/ui/components/shine";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import {
	AlertIcon,
	ArrowRightIcon,
	CheckIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attachmentUrl } from "@/lib/api";
import { Output } from "./step-output";

/** How far a playtest is, asked for only while it runs. */
export function usePlaytestRun(about: string, isOn: boolean) {
	const [run, setRun] = React.useState<PlaytestRun>();
	React.useEffect(() => {
		if (!isOn) {
			setRun(undefined);
			return;
		}
		let isCurrent = true;
		let timer: ReturnType<typeof setTimeout>;
		const ask = async () => {
			const runs = await api.playtest.runs.query().catch(() => []);
			if (!isCurrent) return;
			setRun(runs.find((one) => one.about === about));
			timer = setTimeout(ask, 600);
		};
		void ask();
		return () => {
			isCurrent = false;
			clearTimeout(timer);
		};
	}, [about, isOn]);
	return run;
}

/** In a few words, for the row itself. */
export function playtestNow({ doing, steps }: PlaytestRun) {
	if (doing) return doing;
	const index = steps.findIndex(({ state }) => state === "running");
	return index < 0 ? undefined : `Step ${index + 1} of ${steps.length}`;
}

function Time({
	startedAt,
	limit,
}: {
	startedAt: number;
	limit: number | null;
}) {
	const elapsed = useElapsed(startedAt, true);
	return (
		<>
			{formatDuration(elapsed)}
			{limit !== null && limit > 1 && ` of ${formatDuration(limit)}`}
		</>
	);
}

type State = PlaytestRun["steps"][number]["state"];

/** One step of a playtest. While it runs and afterwards it looks the same, so nothing moves when the game stops. */
function PlayStep({
	text,
	state,
	time,
	children,
}: {
	text: string;
	state: State;
	time?: React.ReactNode;
	/** What came out of it. */
	children?: React.ReactNode;
}) {
	return (
		<li>
			<div
				className={cn(
					"text-soft flex min-h-6.5 items-center gap-2.5",
					state === "running" && "text-foreground",
					state === "done" && "text-muted-foreground",
					state === "failed" && "text-destructive",
				)}
			>
				<span className="grid size-4 shrink-0 place-items-center">
					{state === "running" ? (
						<PixelIcon name="working" />
					) : state === "waiting" ? (
						<span className="bg-foreground/20 size-1 rounded-full" />
					) : (
						<Icon
							icon={state === "done" ? CheckIcon : AlertIcon}
							size={14}
							className={state === "done" ? "text-success" : undefined}
						/>
					)}
				</span>
				<span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{text}</span>
				<span className="text-faint shrink-0 tabular-nums">{time}</span>
			</div>
			{children && (
				<div className="flex flex-col gap-1.5 pt-0.5 pb-2 pl-6.5">
					{children}
				</div>
			)}
		</li>
	);
}

const card = "bg-card flex flex-col gap-0.5 rounded-lg px-3.5 py-2.5 text-xs";

/** Every step of a playtest, with the one that runs right now. */
export function LivePlaytest({ run: { doing, steps } }: { run: PlaytestRun }) {
	return (
		<div className={card}>
			{doing && <Shine className="block pb-1">{doing}</Shine>}
			<ol className="flex flex-col">
				{steps.map(({ text, state, startedAt, seconds, limit }, index) => (
					<PlayStep
						// biome-ignore lint/suspicious/noArrayIndexKey: the steps never change places.
						key={index}
						text={text}
						state={state}
						time={
							state === "running" && startedAt !== null ? (
								<Time startedAt={startedAt} limit={limit} />
							) : (
								seconds !== null && seconds > 0 && formatDuration(seconds)
							)
						}
					/>
				))}
			</ol>
		</div>
	);
}

function Shots({ images }: { images: Attachment[] }) {
	if (images.length === 0) return null;
	return (
		<div className="flex flex-wrap gap-1.5">
			{images.map(({ id, name }) => (
				<ImageView
					key={id}
					src={attachmentUrl(id)}
					name={name}
					className="h-36 w-auto"
				/>
			))}
		</div>
	);
}

function Said({ children, isBad }: { children: string; isBad: boolean }) {
	return (
		<pre
			className={cn(
				"text-foreground/80 max-h-40 overflow-auto rounded-md bg-black/20 px-2.5 py-1.5 font-mono text-xs/(--code-line) [overflow-wrap:anywhere] whitespace-pre-wrap select-text",
				isBad && "text-destructive",
			)}
		>
			{children}
		</pre>
	);
}

/** A playtest that's over: the same steps with what each one gave back, and its pictures where they were taken. */
export function PlaytestResult({
	played: { steps, problem, pictures, took, output },
	images,
}: {
	played: PlayedPlaytest;
	images: Attachment[];
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const shots = (numbers: number[] = []) =>
		numbers.flatMap((number) => images[number] ?? []);
	return (
		<div className={card}>
			<ol className="flex flex-col">
				{problem && (
					<PlayStep text="Get into the game" state="failed">
						<Said isBad>{problem}</Said>
						<Shots images={shots(pictures)} />
					</PlayStep>
				)}
				{steps.map(({ text, state, seconds, said, pictures: own }, index) => (
					<PlayStep
						// biome-ignore lint/suspicious/noArrayIndexKey: the steps never change places.
						key={index}
						text={text}
						state={state}
						time={seconds !== null && seconds > 0 && formatDuration(seconds)}
					>
						{(said || own?.length) && (
							<>
								{said && <Said isBad={state === "failed"}>{said}</Said>}
								<Shots images={shots(own)} />
							</>
						)}
					</PlayStep>
				))}
			</ol>
			{(took || output) && (
				<div className="border-foreground/7 mt-1.5 flex items-center gap-3 border-t pt-1.5">
					<span className="text-faint min-w-0 flex-1 truncate tabular-nums">
						{took}
					</span>
					{output && (
						<button
							type="button"
							aria-expanded={isOpen}
							onClick={() => setIsOpen(!isOpen)}
							className={cn(
								"text-soft hover:text-foreground flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md transition-colors duration-100",
								focusRing,
							)}
						>
							What the game said
							<Icon
								icon={ArrowRightIcon}
								size={12}
								className={cn(
									"ease-swift transition-[rotate] duration-200",
									isOpen && "rotate-90",
								)}
							/>
						</button>
					)}
				</div>
			)}
			{output && isOpen && (
				<Output className="mt-1 rounded-md bg-black/20">{output}</Output>
			)}
		</div>
	);
}
