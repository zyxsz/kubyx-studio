import { Icon } from "@kubyx-studio/ui/components/icon";
import { ScrollArea } from "@kubyx-studio/ui/components/scroll-area";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import {
	type ComposerOption,
	type ComposerTrigger,
	isSkill,
} from "@kubyx-studio/ui/lib/composer-options";
import { CheckIcon } from "@kubyx-studio/ui/lib/icons";
import { swift } from "@kubyx-studio/ui/lib/motion";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { motion } from "motion/react";
import * as React from "react";

/** The list that opens above the message box while you type /, $ or !. The cursor stays in the text. */
function ComposerMenu({
	id,
	trigger,
	options,
	highlighted,
	isLoading,
	onHighlight,
	onChoose,
}: {
	id: string;
	trigger: ComposerTrigger;
	options: ComposerOption[];
	/** Its index. */
	highlighted: number;
	isLoading: boolean;
	onHighlight: (index: number) => void;
	onChoose: (option: ComposerOption) => void;
}) {
	const current = options[highlighted];
	const list = React.useRef<HTMLDivElement>(null);
	const isPointing = React.useRef(false);
	// Moving with the keyboard keeps the row in view. Under the pointer, the list shouldn't move by itself.
	React.useLayoutEffect(() => {
		if (isPointing.current) return;
		list.current?.children[highlighted]?.scrollIntoView({ block: "nearest" });
	}, [highlighted]);
	const isChoosingValue = trigger.kind === "/" && trigger.query.includes(" ");

	return (
		<motion.div
			data-slot="composer-menu"
			initial={{ opacity: 0, y: 8 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{ opacity: 0, y: 4 }}
			transition={swift}
			// Clicking it doesn't take the cursor out of the text.
			onMouseDown={(event) => event.preventDefault()}
			className="bg-popover text-popover-foreground shadow-dialog inset-ring-border absolute inset-x-2 bottom-[calc(100%+8px)] z-20 overflow-hidden rounded-[18px] inset-ring"
		>
			<ScrollArea className="max-h-[min(312px,38dvh)]">
				<div
					ref={list}
					id={id}
					role="listbox"
					aria-label={
						{ $: "Skills", "/": "Commands", "!": "Tag or attach" }[trigger.kind]
					}
					onPointerMove={() => {
						isPointing.current = true;
					}}
					onPointerLeave={() => {
						isPointing.current = false;
					}}
					className="flex flex-col p-1.5"
				>
					{options.map((option, index) => (
						<Row
							key={option.id}
							id={`${id}-${index}`}
							option={option}
							prefix={
								trigger.kind !== "/" || isChoosingValue
									? undefined
									: isSkill(option)
										? "/skill:"
										: "/"
							}
							isHighlighted={index === highlighted}
							onHighlight={() => {
								if (isPointing.current) onHighlight(index);
							}}
							onChoose={() => onChoose(option)}
						/>
					))}
					{isLoading && (
						<p className="text-muted-foreground text-2sm flex h-8 items-center gap-2.5 px-2.5">
							<Spinner className="size-3.5" />
							Looking for skills
						</p>
					)}
				</div>
			</ScrollArea>
			{trigger.kind === "$" && current?.detail && (
				// Two lines, always, so the list doesn't jump while you move through it.
				<p className="border-border text-muted-foreground border-t px-4 py-2 text-xs">
					<span className="line-clamp-2 min-h-[2lh]">{current.detail}</span>
				</p>
			)}
		</motion.div>
	);
}

function Row({
	id,
	option: { label, detail, icon, media, source, isCurrent, disabled, hint },
	prefix,
	isHighlighted,
	onHighlight,
	onChoose,
}: {
	id: string;
	option: ComposerOption;
	/** Typed before the name, in a quieter color. */
	prefix?: string;
	isHighlighted: boolean;
	onHighlight: () => void;
	onChoose: () => void;
}) {
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard is handled in the text, where the cursor stays.
		<div
			id={id}
			role="option"
			tabIndex={-1}
			aria-selected={isHighlighted}
			aria-disabled={disabled}
			onPointerMove={onHighlight}
			onClick={disabled ? undefined : onChoose}
			className={cn(
				"text-2sm flex h-8.5 shrink-0 cursor-pointer items-center gap-2.5 rounded-[11px] px-2.5 select-none",
				isHighlighted && "bg-selected",
				disabled && "text-faint cursor-default",
			)}
		>
			{media}
			{icon && (
				<Icon
					icon={icon}
					size={15}
					className={isHighlighted ? undefined : "text-muted-foreground"}
				/>
			)}
			<span className="max-w-[60%] shrink-0 truncate font-medium">
				{prefix && <span className="text-soft font-normal">{prefix}</span>}
				{label}
				{hint && <span className="text-soft font-normal"> {hint}</span>}
			</span>
			{detail && (
				<span className="text-soft min-w-0 flex-1 truncate text-xs">
					{detail}
				</span>
			)}
			{isCurrent && (
				<Icon icon={CheckIcon} className="text-lavender ml-auto shrink-0" />
			)}
			{source && (
				<span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-1.5 pl-2 text-xs">
					<Icon icon={source.icon} size={13} />
					{source.label}
				</span>
			)}
		</div>
	);
}

export { ComposerMenu };
