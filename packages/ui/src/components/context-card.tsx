import { Peek } from "@kubyx-studio/ui/components/peek";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { TokenUsage } from "@kubyx-studio/ui/components/usage";
import { tr } from "@kubyx-studio/ui/lib/language";
import { formatTokens } from "@kubyx-studio/ui/lib/tokens";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

type Context = {
	used: number;
	limit: number;
	/** The biggest first. */
	parts: { name: string; tokens: number }[];
	/** The agent summarizes older messages by itself when this many are used. */
	shortensAt: number | null;
	/** Tools that only take room once they're looked up. */
	onDemand: number;
	isEstimate: boolean;
};

/** One quiet color, fainter for smaller parts, so the biggest one is what you see first. */
const shades = [0.95, 0.68, 0.48, 0.34, 0.24, 0.17, 0.12];
const shadeOf = (index: number) =>
	`rgb(207 203 216 / ${shades[Math.min(index, shades.length - 1)]})`;

const share = (part: number, whole: number) => {
	const percent = (part / Math.max(1, whole)) * 100;
	return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
};

/** What fills an agent's context, as one bar and a list. */
function ContextBreakdown({
	context: { used, limit, parts, shortensAt, onDemand, isEstimate },
	className,
}: {
	context: Context;
	className?: string;
}) {
	return (
		<div
			data-slot="context-breakdown"
			className={cn("flex w-full flex-col gap-3 tabular-nums", className)}
		>
			<div className="flex items-baseline gap-1.5">
				<span className="text-sm font-medium">{formatTokens(used)}</span>
				<span className="text-muted-foreground">
					of {formatTokens(limit)} tokens
				</span>
				<span className="text-muted-foreground ml-auto">
					{share(used, limit)}
				</span>
			</div>
			<div
				aria-hidden="true"
				className="bg-foreground/8 flex h-2 gap-px overflow-hidden rounded-full"
			>
				{parts.map(({ name, tokens }, index) => (
					<span
						key={name}
						className="h-full min-w-px"
						style={{
							width: `${(tokens / Math.max(limit, used)) * 100}%`,
							background: shadeOf(index),
						}}
					/>
				))}
			</div>
			<ul className="flex flex-col gap-1.5 empty:hidden">
				{parts.map(({ name, tokens }, index) => (
					<li key={name} className="flex items-center gap-2">
						<span
							aria-hidden="true"
							className="size-2 shrink-0 rounded-[2.5px]"
							style={{ background: shadeOf(index) }}
						/>
						<span className="min-w-0 truncate">{tr(name)}</span>
						<span className="text-muted-foreground ml-auto pl-3">
							{formatTokens(tokens)}
						</span>
						<span className="text-soft w-8 text-right">
							{share(tokens, used)}
						</span>
					</li>
				))}
			</ul>
			{(shortensAt || onDemand > 0 || isEstimate) && (
				<p className="text-soft border-divider border-t pt-2.5 text-pretty">
					{[
						shortensAt &&
							`The agent compacts by itself at ${formatTokens(shortensAt)}.`,
						onDemand > 0 &&
							`Tools with another ${formatTokens(onDemand)} only load when it needs them.`,
						isEstimate &&
							"The parts are estimated from the length of the texts.",
					]
						.filter(Boolean)
						.join(" ")}
				</p>
			)}
		</div>
	);
}

/** Tokens used in a Thread. Point at them to see what they are, or click to keep it open. */
function ContextUsage({
	tokens,
	limit,
	load,
}: {
	tokens: number;
	limit: number;
	/** Asks what fills the context. \`null\` when nobody knows. */
	load: () => Promise<Context | null | undefined>;
}) {
	const [context, setContext] = React.useState<Context | null>();
	return (
		<Peek
			label={`${formatTokens(tokens)} of ${formatTokens(limit)} tokens used`}
			// What was there last time stays until the new one is here.
			onOpen={() => void load().then((found) => setContext(found ?? null))}
			card={
				context ? (
					<ContextBreakdown context={context} />
				) : context === undefined ? (
					<div className="flex w-full flex-col gap-3">
						<ContextBreakdown
							context={{
								used: tokens,
								limit,
								parts: [],
								shortensAt: null,
								onDemand: 0,
								isEstimate: false,
							}}
						/>
						<span className="text-muted-foreground flex items-center gap-2.5">
							<Spinner className="size-3.5" />
							Looking at what they are
						</span>
					</div>
				) : (
					<span className="text-muted-foreground flex items-center gap-2.5">
						{formatTokens(tokens)} of {formatTokens(limit)} tokens used
					</span>
				)
			}
		>
			<TokenUsage tokens={tokens} limit={limit} />
		</Peek>
	);
}

export { type Context, ContextBreakdown, ContextUsage };
