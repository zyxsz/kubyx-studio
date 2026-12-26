import { Checkbox } from "@kubyx-studio/ui/components/checkbox";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import { ArrowRightIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

const row =
	"hover:bg-hover relative flex min-h-11 items-center gap-3 px-4 py-2 text-sm transition-colors duration-100";

/** One thing the agents remember. The whole row opens it. */
function MemoryItem({
	title,
	detail,
	aside,
	onOpen,
}: {
	title: string;
	/** A line under it, such as where a search found something. */
	detail?: string;
	aside?: string;
	onOpen: () => void;
}) {
	return (
		<div
			data-slot="memory-item"
			className={cn(row, "first:rounded-t-2xl last:rounded-b-2xl")}
		>
			<div className="min-w-0 flex-1">
				<button
					type="button"
					onClick={onOpen}
					className={cn(
						"cursor-pointer rounded-[5px] text-left text-pretty after:absolute after:inset-0",
						focusRing,
					)}
				>
					{title}
				</button>
				{detail && <p className="text-soft truncate text-xs">{detail}</p>}
			</div>
			{aside && (
				<span className="text-soft shrink-0 text-xs tabular-nums">{aside}</span>
			)}
		</div>
	);
}

/** A suggested memory: the user can read it, and leave it out. */
function MemoryDraftItem({
	title,
	text,
	aside,
	checked,
	onCheckedChange,
	isLeftOut = false,
}: {
	title: string;
	/** Markdown. */
	text: string;
	aside?: string;
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
	/** The agent didn't want to keep it, so it starts unchecked. */
	isLeftOut?: boolean;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const id = React.useId();
	return (
		<div
			data-slot="memory-draft-item"
			className="first:*:first:rounded-t-2xl last:*:last:rounded-b-2xl"
		>
			<div className={row}>
				<Checkbox
					aria-label={`Save “${title}”`}
					checked={checked}
					onCheckedChange={onCheckedChange}
					className="z-1"
				/>
				<button
					type="button"
					aria-expanded={isOpen}
					aria-controls={id}
					onClick={() => setIsOpen(!isOpen)}
					className={cn(
						"min-w-0 flex-1 cursor-pointer rounded-[5px] text-left text-pretty transition-colors duration-100 after:absolute after:inset-0",
						!checked &&
							(isLeftOut ? "text-muted-foreground" : "text-faint line-through"),
						focusRing,
					)}
				>
					{title}
				</button>
				{aside && <span className="text-soft shrink-0 text-xs">{aside}</span>}
				<Icon
					icon={ArrowRightIcon}
					size={14}
					className={cn(
						"text-soft transition-transform duration-150",
						isOpen && "rotate-90",
					)}
				/>
			</div>
			{isOpen && (
				<div
					id={id}
					className="text-muted-foreground max-h-96 overflow-y-auto px-4 pt-1 pb-4 pl-11 select-text"
				>
					<Markdown className="text-2sm">{text}</Markdown>
				</div>
			)}
		</div>
	);
}

export { MemoryDraftItem, MemoryItem };
