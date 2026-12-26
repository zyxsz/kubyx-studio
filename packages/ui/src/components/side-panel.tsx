import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { BackIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** What opens beside the Thread: a Design, an Asset, sub-agents, a browser. Simple glass, a step lighter than the app. */
function SidePanel({ className, ...props }: React.ComponentProps<"section">) {
	return (
		<section
			data-slot="side-panel"
			className={cn(
				"glass-panel flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[17px]",
				className,
			)}
			{...props}
		/>
	);
}

function SidePanelHeader({
	title,
	kind,
	onBack,
	className,
	children,
	...props
}: Omit<React.ComponentProps<"header">, "title"> & {
	title: React.ReactNode;
	/** What it is, such as "Design", or something short about it. */
	kind?: React.ReactNode;
	/** Goes back to the list it was chosen from. */
	onBack?: (() => void) | null;
}) {
	return (
		<header
			data-slot="side-panel-header"
			className={cn(
				"flex h-13 shrink-0 items-center gap-1 pr-2.5",
				onBack ? "pl-2.5" : "pl-4.5",
				className,
			)}
			{...props}
		>
			{onBack && (
				<Button variant="ghost" size="icon" aria-label="Back" onClick={onBack}>
					<Icon icon={BackIcon} />
				</Button>
			)}
			<div className="mr-auto flex min-w-0 items-baseline gap-2 pr-2">
				<h2 className="truncate text-sm font-medium">{title}</h2>
				{kind && (
					<span className="max-w-[65%] shrink-0 truncate text-xs text-[#b0aeb6]">
						{kind}
					</span>
				)}
			</div>
			{children}
		</header>
	);
}

/** The paler area that shows the work itself. */
function SidePanelCanvas({
	active,
	plain = false,
	className,
	children,
	...props
}: React.ComponentProps<"div"> & {
	active?: boolean;
	/** One dark, solid color without any light, for something to read. */
	plain?: boolean;
}) {
	return (
		<div
			data-slot="side-panel-canvas"
			className={cn(
				// Your own messages stay a step lighter than what's behind them.
				"bg-foreground/3 @container-[size] relative mx-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl [--muted:#37353d]",
				plain && "bg-[#19181c] [--muted:#2b2a30]",
				className,
			)}
			{...props}
		>
			{!plain && (
				<PixelLight
					active={active}
					color={[236, 233, 246]}
					sources={[
						{
							type: "skylight",
							x: 0.56,
							width: 620,
							height: 380,
							strength: 0.3,
						},
						{
							type: "horizon",
							x: 0.5,
							height: 230,
							strength: 0.38,
						},
					]}
				/>
			)}
			{children}
		</div>
	);
}

function SidePanelFooter({
	className,
	...props
}: React.ComponentProps<"footer">) {
	return (
		<footer
			data-slot="side-panel-footer"
			className={cn(
				"text-2sm flex h-14 shrink-0 items-center justify-between gap-3 pr-3 pl-4.5 text-[#b0aeb6]",
				className,
			)}
			{...props}
		/>
	);
}

export { SidePanel, SidePanelCanvas, SidePanelFooter, SidePanelHeader };
