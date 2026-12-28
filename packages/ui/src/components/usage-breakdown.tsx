import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import {
	type Provider,
	ProviderIcon,
} from "@kubyx-studio/ui/components/provider-icon";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { formatLeft } from "@kubyx-studio/ui/lib/duration";
import { NotifyIcon, RestoreIcon } from "@kubyx-studio/ui/lib/icons";
import { locale } from "@kubyx-studio/ui/lib/language";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

type Limit = {
	id: string;
	kind: "session" | "weekly" | "monthly";
	/** Only this model counts here. */
	model?: string;
	/** From 0 to 1. */
	used: number;
	resetsAt: number | null;
	/** How long it lasts from one reset to the next. */
	minutes: number;
};

type Resets = {
	count: number;
	kinds: {
		clears: "session" | "weekly" | "all" | "model";
		count: number;
		expiresAt: number | null;
	}[];
};

type PlanUsage = {
	provider: Provider;
	/** Such as "Pro". */
	plan: string | null;
	windows: Limit[];
	/** Null when nobody could say. */
	resets: Resets | null;
};

/** What codex-resets.com knows about the resets OpenAI gives everyone. */
type CodexNews = {
	next: {
		kind: "regular" | "banked";
		at: number | null;
		url: string | null;
	} | null;
	watch: {
		isStrong: boolean;
		/** From 0 to 100. */
		chance: number | null;
		url: string | null;
	} | null;
	last: { kind: "regular" | "banked"; at: number; url: string | null } | null;
	averageDays: number | null;
};

const providerNames = {
	claude: "Claude",
	codex: "Codex",
	gemini: "Gemini",
} as const;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** A limit only pictures have. It's there once it's used up, because nobody can look it up before. */
const PICTURES = "Pictures";
/** What only one model has stays out, such as Fable's. Agents still hear about it. */
const isWorthShowing = ({ model }: Limit) => !model || model === PICTURES;

const nameOf = ({ kind, model }: Pick<Limit, "kind" | "model">) =>
	model === PICTURES
		? "Pictures"
		: model
			? kind === "session"
				? `${model}, 5 hours`
				: `${model}, this week`
			: kind === "session"
				? "5 hours"
				: kind === "weekly"
					? "This week"
					: "This month";

const timeOf = (at: number) =>
	new Date(at).toLocaleTimeString(locale(), {
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	});

/** "00:10" within a day, or "Thu, 19:00" after that. */
const whenOf = (at: number, now: number) =>
	at - now < DAY - 60 * MINUTE
		? timeOf(at)
		: `${new Date(at).toLocaleDateString(locale(), { weekday: "short" }).replace(".", "")}, ${timeOf(at)}`;

const dateOf = (at: number) =>
	new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short" });

/**
 * How a limit does against the clock. `even` is how much would be used by now if it were spread evenly. `endsAt` is when
 * it's used up if it goes on like this, and only there when that's before the reset.
 */
function paceOf({ used, resetsAt, minutes }: Limit, now: number) {
	if (!resetsAt) return null;
	const length = minutes * MINUTE;
	const gone = length - (resetsAt - now);
	const even = gone / length;
	if (even <= 0 || even >= 1) return null;
	// Right after a reset, one long answer would already look like far too much.
	const isClear = even > 0.05 && used > 0.1 && used < 1;
	const endsAt = now + ((1 - used) * gone) / Math.max(used, 0.001);
	return {
		even,
		endsAt:
			isClear && endsAt < resetsAt - 10 * MINUTE ? endsAt : (null as null),
	};
}

/** Now, by the minute. */
function useNow() {
	const [since] = React.useState(() => Date.now());
	return since + useElapsed(since, true, 20_000) * 1000;
}

function LimitRow({ limit, now }: { limit: Limit; now: number }) {
	const { resetsAt } = limit;
	const isOver = resetsAt !== null && resetsAt <= now;
	const used = isOver ? 0 : limit.used;
	const pace = isOver ? null : paceOf(limit, now);
	const name = nameOf(limit);
	return (
		<li className="flex flex-col gap-1.5">
			<div className="flex items-baseline justify-between gap-3">
				<span>{name}</span>
				<span
					className={cn("text-sm font-medium", used >= 0.9 && "text-warning")}
				>
					{Math.round(used * 100)}%
				</span>
			</div>
			<PixelMeter
				value={used}
				rows={6}
				mark={pace?.even}
				label={`${name}: how much is used`}
				className="w-full flex-none"
			/>
			<div className="text-soft flex items-baseline justify-between gap-3">
				<span>
					{isOver
						? "Starts with your next message"
						: resetsAt
							? `Resets ${whenOf(resetsAt, now)}, in ${formatLeft((resetsAt - now) / 1000)}`
							: "Nothing used yet"}
				</span>
				{pace?.endsAt && (
					<span
						title="If you go on like you did since the last reset"
						className={cn(
							"whitespace-nowrap",
							pace.endsAt - now < 60 * MINUTE
								? "text-warning"
								: "text-foreground/80",
						)}
					>
						{`Used up around ${whenOf(pace.endsAt, now)}`}
					</span>
				)}
			</div>
		</li>
	);
}

const refills = (clears: Resets["kinds"][number]["clears"], model?: string) =>
	clears === "session"
		? "Refills the 5 hours."
		: clears === "weekly"
			? "Refills the week."
			: clears === "model"
				? model
					? `Refills what ${model} may use this week.`
					: "Refills what one model may use this week."
				: "Refills the whole plan.";

/** Resets the Provider gave away. They only do something when the user takes one, so they're easy to forget. */
function BankedResets({
	resets,
	model,
	isShort = false,
}: {
	resets: Resets;
	model?: string;
	/** Only how many there are. */
	isShort?: boolean;
}) {
	if (resets.count === 0) {
		return isShort ? null : (
			<p className="text-soft flex items-center gap-2">
				<Icon icon={RestoreIcon} size={14} className="opacity-70" />
				No banked resets
			</p>
		);
	}
	return (
		<ul className="flex flex-col gap-2.5">
			{resets.kinds.map(({ clears, count, expiresAt }) => (
				<li key={clears} className="flex gap-2">
					<Icon
						icon={RestoreIcon}
						size={14}
						className="text-lavender mt-px shrink-0"
					/>
					<p className="text-pretty">
						<span className="block font-medium">
							{count === 1 ? "1 banked reset" : `${count} banked resets`}
						</span>
						<span className="text-muted-foreground">
							{refills(clears, model)}
							{expiresAt &&
								(count === 1
									? ` Use it by ${dateOf(expiresAt)}.`
									: ` Use the first by ${dateOf(expiresAt)}.`)}
						</span>
					</p>
				</li>
			))}
		</ul>
	);
}

/** The site asks for a link wherever its data is shown. */
function Credit() {
	return (
		<a
			href="https://codex-resets.com"
			className="text-soft hover:text-foreground underline decoration-current/30 underline-offset-2 transition-colors duration-100"
		>
			Codex Resets
		</a>
	);
}

/** The next time OpenAI gives everyone fresh limits, which its own numbers don't say. */
function CodexNewsLine({
	news: { next, watch, last, averageDays },
	isShort = false,
}: {
	news: CodexNews;
	/** Without when the last one was. */
	isShort?: boolean;
}) {
	const now = useNow();
	if (!next && !watch && (isShort || !last)) return null;
	const isDue = next?.at ? next.at <= now : false;
	const source = next?.url ?? watch?.url;
	const title = next
		? next.kind === "banked"
			? "A banked reset for everyone"
			: "Fresh limits for everyone"
		: watch
			? watch.isStrong
				? "An early reset is likely"
				: "An early reset is possible"
			: "No early reset announced";
	const detail = next
		? next.at
			? isDue
				? `Announced for ${whenOf(next.at, now)}. It may be there any moment.`
				: `Announced by ${whenOf(next.at, now)}, in ${formatLeft((next.at - now) / 1000)}.`
			: "Announced, without a time."
		: watch
			? watch.chance === null
				? "A guess from what OpenAI posts."
				: `About ${watch.chance}%, a guess from what OpenAI posts.`
			: last
				? `The last one was ${dateOf(last.at)}${averageDays ? `, and there’s one about every ${Math.round(averageDays)} days` : ""}.`
				: "";
	const isNews = Boolean(next || watch);
	return (
		<div data-slot="codex-news" className="flex gap-2">
			<Icon
				icon={NotifyIcon}
				size={14}
				className={cn(
					"mt-px shrink-0",
					isNews ? "text-lavender" : "text-soft opacity-70",
				)}
			/>
			<p className="min-w-0 text-pretty">
				<span className={cn("block", isNews ? "font-medium" : "text-soft")}>
					{source ? (
						<a href={source} className="hover:underline">
							{title}
						</a>
					) : (
						title
					)}
				</span>
				<span className="text-muted-foreground">{detail}</span>{" "}
				<span className="text-soft whitespace-nowrap">
					From <Credit />
				</span>
			</p>
		</div>
	);
}

/** Every limit of the plans, how fast they go, and the resets that are still there. */
function UsageBreakdown({
	plans,
	news,
	className,
}: {
	plans: PlanUsage[];
	news?: CodexNews | null;
	className?: string;
}) {
	const now = useNow();
	const hasPace = plans.some(({ windows }) =>
		windows.some((limit) => isWorthShowing(limit) && paceOf(limit, now)),
	);
	return (
		<div
			data-slot="usage-breakdown"
			className={cn(
				"flex w-full flex-col gap-4 text-xs tabular-nums",
				className,
			)}
		>
			{plans.map(({ provider, plan, windows, resets }, index) => (
				<section
					key={provider}
					aria-label={providerNames[provider]}
					className={cn(
						"flex flex-col gap-3",
						index > 0 && "border-divider border-t pt-4",
					)}
				>
					<h3 className="flex items-center gap-2 text-sm font-medium">
						<ProviderIcon provider={provider} />
						{providerNames[provider]}
						{plan && (
							<span className="text-soft ml-auto text-xs font-normal">
								{plan}
							</span>
						)}
					</h3>
					<ul className="flex flex-col gap-3.5">
						{windows.filter(isWorthShowing).map((limit) => (
							<LimitRow key={limit.id} limit={limit} now={now} />
						))}
					</ul>
					{resets && (
						<BankedResets
							resets={resets}
							model={windows.find(({ model }) => model)?.model}
						/>
					)}
					{provider === "codex" && news && <CodexNewsLine news={news} />}
				</section>
			))}
			{hasPace && (
				<p className="border-divider text-soft flex items-center gap-2 border-t pt-3">
					<span
						aria-hidden="true"
						className="bg-primary h-3 w-0.5 shrink-0 rounded-full"
					/>
					Where you’d be if you used it evenly
				</p>
			)}
		</div>
	);
}

/** The limits of one plan, each in one line. */
function PlanLines({ plan }: { plan: PlanUsage }) {
	const now = useNow();
	const { provider, windows, resets } = plan;
	return (
		<div className="flex min-w-0 flex-1 flex-col gap-1.5">
			{windows.filter(isWorthShowing).map((limit) => {
				const { id, resetsAt } = limit;
				const isOver = resetsAt !== null && resetsAt <= now;
				const used = isOver ? 0 : limit.used;
				return (
					<div key={id} className="flex items-center gap-2.5 tabular-nums">
						<span className="text-muted-foreground w-18 shrink-0 whitespace-nowrap">
							{nameOf(limit)}
						</span>
						<PixelMeter
							value={used}
							mark={isOver ? undefined : paceOf(limit, now)?.even}
							label={`${providerNames[provider]}, ${nameOf(limit)}`}
						/>
						<span
							className={cn(
								"w-8 text-right font-medium",
								used >= 0.9 && "text-warning",
							)}
						>
							{Math.round(used * 100)}%
						</span>
						<span className="text-soft w-10 text-right">
							{!isOver && resetsAt
								? formatLeft((resetsAt - now) / 1000, true)
								: ""}
						</span>
					</div>
				);
			})}
			{resets && resets.count > 0 && (
				<p className="text-lavender flex items-center gap-1.5">
					<Icon icon={RestoreIcon} size={13} />
					{resets.count === 1
						? "1 banked reset"
						: `${resets.count} banked resets`}
				</p>
			)}
		</div>
	);
}

/** Every plan in short, one line for each limit. */
function UsageLines({
	plans,
	news,
}: {
	plans: PlanUsage[];
	news?: CodexNews | null;
}) {
	return (
		<div data-slot="usage-lines" className="flex flex-col gap-3 text-xs">
			{plans.map((plan) => {
				const { provider } = plan;
				return (
					<section
						key={provider}
						aria-label={providerNames[provider]}
						className="flex gap-3.5"
					>
						<ProviderIcon
							provider={provider}
							className="text-muted-foreground mt-px shrink-0"
						/>
						<div className="flex min-w-0 flex-1 flex-col gap-2">
							<PlanLines plan={plan} />
							{provider === "codex" && news && (
								<CodexNewsLine news={news} isShort />
							)}
						</div>
					</section>
				);
			})}
		</div>
	);
}

export {
	type CodexNews,
	CodexNewsLine,
	PlanLines,
	type PlanUsage,
	UsageBreakdown,
	UsageLines,
};
