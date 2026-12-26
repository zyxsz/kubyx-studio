import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { RailIcon } from "@kubyx-studio/ui/components/rail-icon";
import { ArrowRightIcon } from "@kubyx-studio/ui/lib/icons";
import { swift } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { motion } from "motion/react";
import type * as React from "react";

/** What a place shows before it has anything in it. Always say what to do next. */
function Empty({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="empty"
			className={cn(
				"flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-5 p-8 text-center",
				className,
			)}
			{...props}
		/>
	);
}

/** The icon on a small stage: two blank cards fanned out behind it, in a pool of pixel light. */
function EmptyMedia({
	icon,
	className,
}: {
	icon: IconShape;
	className?: string;
}) {
	const card =
		"absolute inset-0 m-auto h-19 w-15 rounded-xl bg-[#2a292f] inset-ring inset-ring-foreground/10";
	return (
		<div
			data-slot="empty-media"
			aria-hidden="true"
			className={cn("relative h-34 w-80 max-w-full", className)}
		>
			<PixelLight
				className="[mask:radial-gradient(closest-side,#000_30%,transparent)]"
				sources={[{ type: "pool", x: 0.5, y: 0.5, size: 110, strength: 0.75 }]}
			/>
			<motion.div
				className={card}
				initial={{ rotate: 0, x: 0, y: 0 }}
				animate={{ rotate: -13, x: -30, y: 5 }}
				transition={{ ...swift, duration: 0.5, delay: 0.08 }}
			/>
			<motion.div
				className={card}
				initial={{ rotate: 0, x: 0, y: 0 }}
				animate={{ rotate: 13, x: 30, y: 5 }}
				transition={{ ...swift, duration: 0.5, delay: 0.08 }}
			/>
			<motion.div
				className={cn(
					card,
					"shadow-float inset-ring-foreground/16 grid place-items-center bg-[#38363e]",
				)}
				initial={{ scale: 0.92 }}
				animate={{ scale: 1 }}
				transition={{ ...swift, duration: 0.5 }}
			>
				{"page" in icon && icon.page ? (
					<RailIcon name={icon.page} order={4} className="text-foreground" />
				) : (
					<Icon icon={icon} size={24} className="text-foreground" />
				)}
			</motion.div>
		</div>
	);
}

function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="empty-header"
			className={cn("flex max-w-84 flex-col gap-1.5", className)}
			{...props}
		/>
	);
}

function EmptyTitle({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="empty-title"
			className={cn("text-base font-medium text-balance", className)}
			{...props}
		/>
	);
}

function EmptyDescription({ className, ...props }: React.ComponentProps<"p">) {
	return (
		<p
			data-slot="empty-description"
			className={cn("text-muted-foreground text-sm text-pretty", className)}
			{...props}
		/>
	);
}

function EmptyContent({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="empty-content"
			className={cn("flex items-center gap-2", className)}
			{...props}
		/>
	);
}

/** Things to start with, so nobody faces a blank page. */
function EmptySuggestions({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="empty-suggestions"
			className={cn("flex w-full max-w-96 flex-col", className)}
			{...props}
		/>
	);
}

function EmptySuggestion({
	icon,
	detail,
	className,
	children,
	...props
}: React.ComponentProps<"button"> & {
	icon: IconShape;
	/** Explains it in a second line, and makes the row taller. */
	detail?: string;
}) {
	return (
		<button
			type="button"
			data-slot="empty-suggestion"
			className={cn(
				"group/suggestion text-foreground/90 hover:bg-hover text-2sm flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 text-left transition-colors duration-100",
				detail && "h-15 pl-3",
				focusRing,
				className,
			)}
			{...props}
		>
			{detail ? (
				<span className="bg-foreground/9 grid size-9 shrink-0 place-items-center rounded-[10px]">
					<Icon icon={icon} size={18} />
				</span>
			) : (
				<Icon icon={icon} className="text-soft" />
			)}
			<span className="flex min-w-0 flex-col">
				<span className={cn("truncate", detail && "text-sm font-medium")}>
					{children}
				</span>
				{detail && <span className="text-muted-foreground">{detail}</span>}
			</span>
			<Icon
				icon={ArrowRightIcon}
				size={14}
				className="text-soft ml-auto -translate-x-1 opacity-0 transition-[translate,opacity] duration-150 group-hover/suggestion:translate-x-0 group-hover/suggestion:opacity-100"
			/>
		</button>
	);
}

export {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptySuggestion,
	EmptySuggestions,
	EmptyTitle,
};
