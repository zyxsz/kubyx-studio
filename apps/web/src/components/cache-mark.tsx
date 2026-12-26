import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@kubyx-studio/ui/components/tooltip";
import { formatDuration } from "@kubyx-studio/ui/lib/duration";
import { ColdIcon, WarmIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { formatTokens } from "@kubyx-studio/ui/lib/tokens";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type { Cache } from "@/lib/conversation";
import { formatWhen } from "@/lib/time";

const ago = (at: number) => {
	const seconds = (Date.now() - at) / 1000;
	return seconds < 60 ? "just now" : `${formatDuration(seconds)} ago`;
};

/** Whether the Provider still has the conversation ready, which makes the next message much cheaper. */
export function CacheMark({
	cache: { isWarm, until, tokens, isExact },
	working,
}: {
	cache: Cache;
	working: boolean;
}) {
	const size = formatTokens(tokens);
	const left = (until - Date.now()) / 1000;
	return (
		<Tooltip>
			<TooltipTrigger
				closeOnClick={false}
				delay={60}
				render={
					<button
						type="button"
						data-slot="cache-mark"
						data-warm={isWarm || undefined}
						aria-label={isWarm ? "The cache is warm" : "The cache is cold"}
						className={cn(
							"bg-foreground/8 hover:bg-foreground/12 mr-1.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full transition-colors duration-100",
							isWarm ? "text-[#b3937a]" : "text-soft",
							focusRing,
						)}
					/>
				}
			>
				<Icon icon={isWarm ? WarmIcon : ColdIcon} size={16} />
			</TooltipTrigger>
			<TooltipContent className="max-w-72">
				{!isWarm && !isExact
					? `The cache may be cold: Codex keeps it for at least 30 minutes, and that ended ${ago(until)}. If it's gone, your next message reads all ${size} tokens again.`
					: !isWarm
						? `Cold cache: it expired ${ago(until)}. Your next message reads all ${size} tokens again, which uses more of your plan.`
						: working || left <= 0
							? "Warm cache. It stays warm while the agent works."
							: `Warm cache until ${isExact ? "" : "at least "}${formatWhen(until)}, for another ${formatDuration(Math.max(60, left))}. Messages before that use much less of your plan.`}
			</TooltipContent>
		</Tooltip>
	);
}

/** Asks before a message that reads the whole conversation again. */
export function ColdDialog({
	open,
	cache: { until, tokens },
	onCancel,
	onSend,
}: {
	open: boolean;
	cache: Cache;
	onCancel: () => void;
	onSend: (shorten: boolean) => void;
}) {
	const size = formatTokens(tokens);
	return (
		<Dialog
			open={open}
			onOpenChange={(isOpen) => !isOpen && onCancel()}
			title="The cache is cold"
			description={`It expired ${ago(until)}, so this message reads all ${size} tokens again and uses more of your plan. Compacting reads them once more too, but every message after it is smaller.`}
		>
			<DialogFooter>
				<Button variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button variant="secondary" onClick={() => onSend(true)}>
					Compact first
				</Button>
				<Button onClick={() => onSend(false)}>Send anyway</Button>
			</DialogFooter>
		</Dialog>
	);
}
