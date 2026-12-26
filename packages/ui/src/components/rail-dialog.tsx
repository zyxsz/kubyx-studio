import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@kubyx-studio/ui/components/tooltip";
import { CloseIcon, TickIcon } from "@kubyx-studio/ui/lib/icons";
import { spring } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { motion } from "motion/react";
import * as React from "react";

export type RailSection<Value extends string> = {
	value: Value;
	label: string;
	/** What's in it, in one line. */
	about: string;
	icon: IconShape;
};

/** A dialog with more than one page. Its pages are icons at the edge, and each says its name when you point at it. */
function RailDialog<Value extends string>({
	open,
	onOpenChange,
	title,
	sections,
	value,
	onValueChange,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	sections: RailSection<Value>[];
	value: Value;
	onValueChange: (value: Value) => void;
	children: React.ReactNode;
}) {
	const id = React.useId();
	const rail = React.useRef<HTMLDivElement>(null);
	const at = sections.findIndex((section) => section.value === value);
	const current = sections[at];
	const go = (index: number) => {
		const next = sections[(index + sections.length) % sections.length];
		if (!next) return;
		onValueChange(next.value);
		rail.current
			?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)
			?.focus();
	};
	return (
		<DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-[#0b0a0d]/55 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<DialogPrimitive.Popup
					data-slot="rail-dialog"
					initialFocus={false}
					// On whole pixels and on a layer of its own that stays, or text and icons jump to other pixels in the moment the
					// entrance ends.
					className="bg-dialog text-popover-foreground shadow-dialog after:inset-ring-border ease-swift fixed top-[round(calc((100vh-var(--tall))/2),1px)] left-[round(calc((100vw-var(--wide))/2),1px)] z-50 flex h-(--tall) w-(--wide) overflow-hidden rounded-3xl text-sm transition-[opacity,scale] duration-200 will-change-[opacity,scale] outline-none [--tall:round(down,min(42.5rem,calc(100vh-64px)),1px)] [--wide:round(down,min(53.75rem,calc(100vw-48px)),1px)] after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:inset-ring data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:scale-98 data-starting-style:opacity-0"
				>
					<DialogPrimitive.Title className="sr-only">
						{title}
					</DialogPrimitive.Title>
					<div
						ref={rail}
						role="tablist"
						aria-orientation="vertical"
						aria-label={title}
						onKeyDown={({ key }) => {
							if (key === "ArrowDown") go(at + 1);
							else if (key === "ArrowUp") go(at - 1);
						}}
						className="border-divider flex w-[round(4.25rem,1px)] shrink-0 flex-col items-center gap-1.5 border-r bg-[#121115] pt-4"
					>
						{sections.map((section) => {
							const isCurrent = section.value === value;
							return (
								<Tooltip key={section.value}>
									<TooltipTrigger
										delay={120}
										render={
											<button
												type="button"
												role="tab"
												id={`${id}-${section.value}`}
												aria-label={section.label}
												aria-selected={isCurrent}
												aria-controls={`${id}-page`}
												tabIndex={isCurrent ? 0 : -1}
												data-value={section.value}
												onClick={() => onValueChange(section.value)}
												className={cn(
													"text-soft hover:text-foreground aria-selected:text-foreground relative isolate grid size-11 cursor-pointer place-items-center rounded-[14px] transition-colors duration-150",
													!isCurrent && "hover:bg-hover",
													focusRing,
												)}
											/>
										}
									>
										{isCurrent && (
											<motion.span
												layoutId={`${id}-mark`}
												transition={spring}
												className="absolute inset-0 -z-1 bg-[#2c2b32]"
												style={{ borderRadius: 14 }}
											/>
										)}
										<Icon icon={section.icon} size={19} />
									</TooltipTrigger>
									<TooltipContent side="right" sideOffset={10}>
										{section.label}
									</TooltipContent>
								</Tooltip>
							);
						})}
					</div>
					<div
						role="tabpanel"
						id={`${id}-page`}
						aria-labelledby={`${id}-${value}`}
						className="flex min-w-0 flex-1 flex-col"
					>
						<header className="min-h-[round(up,5.875rem,1px)] shrink-0 pt-6 pr-16 pb-5 pl-8">
							<h2 className="text-xl font-medium tracking-tight">
								{current?.label}
							</h2>
							<p className="text-muted-foreground pt-0.5 text-pretty">
								{current?.about}
							</p>
						</header>
						<div className="relative flex min-h-0 flex-1 flex-col">
							<div
								// Every page begins at its top.
								key={value}
								className="flex min-h-0 flex-1 [scrollbar-gutter:stable] flex-col gap-7 overflow-y-auto pr-6 pb-9 pl-8"
							>
								{children}
							</div>
							<div
								// A page appears from under this. Fading the page itself would move its text when that ends.
								key={`${value}-cover`}
								aria-hidden
								className="bg-dialog animate-in fade-in-100 pointer-events-none absolute inset-0 opacity-0 duration-200"
							/>
						</div>
					</div>
					<DialogPrimitive.Close
						render={
							<Button
								variant="ghost"
								size="icon"
								aria-label="Close"
								className="absolute top-5 right-5"
							/>
						}
					>
						<Icon icon={CloseIcon} size={15} />
					</DialogPrimitive.Close>
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}

/** Settings that belong together, on one surface. */
function SettingGroup({
	title,
	detail,
	aside,
	children,
}: {
	title?: React.ReactNode;
	detail?: string;
	/** A button or a count beside the title. */
	aside?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<section data-slot="setting-group" className="flex flex-col gap-2.5">
			{(title || aside) && (
				<div className="flex min-h-7 items-end gap-3 px-1">
					<div className="min-w-0 flex-1">
						<h3 className="flex items-center gap-2 font-medium">{title}</h3>
						{detail && (
							<p className="text-soft text-2sm text-pretty">{detail}</p>
						)}
					</div>
					{aside}
				</div>
			)}
			<div className="divide-divider bg-foreground/4 flex flex-col divide-y overflow-hidden rounded-2xl">
				{children}
			</div>
		</section>
	);
}

/** One setting: what it does on the left, and its control on the right, or below when that needs the room. */
function SettingRow({
	title,
	detail,
	below,
	children,
}: {
	title: React.ReactNode;
	detail?: React.ReactNode;
	below?: React.ReactNode;
	children?: React.ReactNode;
}) {
	return (
		<div data-slot="setting-row" className="flex flex-col gap-3.5 px-4 py-3.5">
			<div className="flex min-h-7 items-center justify-between gap-8">
				<div className="min-w-0">
					<p>{title}</p>
					{detail && (
						<p className="text-soft text-2sm pt-0.5 text-pretty">{detail}</p>
					)}
				</div>
				{children && <div className="shrink-0">{children}</div>}
			</div>
			{below}
		</div>
	);
}

/** A choice that shows what it does. */
function ChoiceTile({
	isChosen,
	label,
	className,
	children,
	...props
}: React.ComponentProps<"button"> & {
	isChosen: boolean;
	label: string;
	/** The picture of it. */
	children: React.ReactNode;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: it is a button with a picture in it.
		<button
			type="button"
			role="radio"
			aria-checked={isChosen}
			aria-label={label}
			data-slot="choice-tile"
			className={cn(
				"group/tile text-muted-foreground hover:text-foreground aria-checked:text-foreground flex min-w-0 cursor-pointer flex-col gap-2 rounded-2xl text-left transition-colors duration-150",
				focusRing,
				className,
			)}
			{...props}
		>
			<span
				className={cn(
					"relative grid h-20 w-full place-items-center overflow-hidden rounded-[14px] inset-ring transition-[background-color,box-shadow] duration-150",
					isChosen
						? "inset-ring-foreground/16 bg-[#302f37]"
						: "inset-ring-foreground/5 group-hover/tile:inset-ring-foreground/12 bg-[#151418]",
				)}
			>
				{children}
				{isChosen && (
					<span className="bg-foreground/14 text-foreground absolute top-2 right-2 grid size-4 place-items-center rounded-full">
						<Icon icon={TickIcon} size={10} strokeWidth={2.6} />
					</span>
				)}
			</span>
			<span className="text-2sm truncate px-0.5">{label}</span>
		</button>
	);
}

export { ChoiceTile, RailDialog, SettingGroup, SettingRow };
