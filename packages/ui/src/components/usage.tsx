import { PixelMeter } from "@kubyx-studio/ui/components/pixel-meter";
import {
	type Provider,
	ProviderIcon,
} from "@kubyx-studio/ui/components/provider-icon";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

const names = { claude: "Claude", codex: "Codex" } as const;

/** How much of a Provider's plan limit is used, and when it resets. */
function Usage({
	provider,
	used,
	resets,
	className,
	...props
}: React.ComponentProps<"div"> & {
	provider: Provider;
	/** From 0 to 1. */
	used: number;
	/** Such as "18:00" or "Mon". */
	resets: string;
}) {
	return (
		<div
			data-slot="usage"
			title={`${names[provider]} resets ${resets}`}
			className={cn(
				"flex items-center gap-[9px] text-xs tabular-nums",
				className,
			)}
			{...props}
		>
			<ProviderIcon provider={provider} className="text-muted-foreground" />
			<PixelMeter value={used} label={`${names[provider]} plan used`} />
			<span
				className={cn(
					"min-w-8 text-right font-medium",
					used >= 0.9 && "text-warning",
				)}
			>
				{Math.round(used * 100)}%
			</span>
			<span className="text-muted-foreground min-w-9 text-right">{resets}</span>
		</div>
	);
}

/** Tokens used in a Thread, as a ring of its context. */
function TokenUsage({
	tokens,
	limit,
	className,
	...props
}: React.ComponentProps<"span"> & { tokens: number; limit: number }) {
	const label = tokens < 1000 ? tokens : `${(tokens / 1000).toFixed(1)}k`;
	return (
		<span
			data-slot="token-usage"
			className={cn(
				"text-muted-foreground flex items-center gap-[7px] text-xs whitespace-nowrap tabular-nums",
				className,
			)}
			{...props}
		>
			<svg
				viewBox="0 0 18 18"
				fill="none"
				strokeWidth="2.5"
				className="size-[18px] -rotate-90"
				aria-hidden="true"
			>
				<circle cx="9" cy="9" r="6.5" className="stroke-foreground/20" />
				<circle
					cx="9"
					cy="9"
					r="6.5"
					pathLength="100"
					strokeLinecap="round"
					strokeDasharray={`${Math.min(100, (tokens / limit) * 100)} 100`}
					className={
						tokens / limit >= 0.9 ? "stroke-warning" : "stroke-lavender"
					}
				/>
			</svg>
			{label} tokens
		</span>
	);
}

export { TokenUsage, Usage };
