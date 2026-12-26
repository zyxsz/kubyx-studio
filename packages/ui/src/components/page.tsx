import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	PixelIcon,
	type PixelIconName,
} from "@kubyx-studio/ui/components/pixel-icon";
import { BackIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** A page beside the sidebar that isn't a Thread. One calm column, as wide as a conversation. */
function Page({ className, children, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="page"
			className="relative flex min-h-0 flex-1 flex-col overflow-y-auto"
			{...props}
		>
			<div
				className={cn(
					"mx-auto flex w-full max-w-200 flex-1 flex-col gap-7 px-8 pt-8 pb-14",
					className,
				)}
			>
				{children}
			</div>
		</div>
	);
}

function PageHeader({
	title,
	number,
	detail,
	media,
	back,
	children,
}: {
	title: string;
	/** What it's counted as, such as "#12". Quieter, before the title. */
	number?: string;
	detail?: React.ReactNode;
	/** A picture before the title. */
	media?: React.ReactNode;
	/** Leads to the page above this one. The buttons then sit beside it, so a long title has the whole width. */
	back?: { label: string; onClick: () => void };
	/** Buttons. */
	children?: React.ReactNode;
}) {
	const actions = children && (
		<div className="flex shrink-0 items-center gap-2">{children}</div>
	);
	const about = (
		<div className="min-w-0 flex-1">
			<h1 className="text-2xl font-medium tracking-tight text-pretty">
				{number && (
					<span className="text-soft pr-2.5 font-normal tabular-nums">
						{number}
					</span>
				)}
				{title}
			</h1>
			{detail && (
				<p className="text-muted-foreground pt-1 text-sm text-pretty">
					{detail}
				</p>
			)}
		</div>
	);
	if (!back) {
		return (
			<header
				data-slot="page-header"
				className={cn("flex gap-4", media ? "items-center" : "items-end")}
			>
				{media}
				{about}
				{actions}
			</header>
		);
	}
	return (
		<header data-slot="page-header" className="-mt-2 flex flex-col gap-4">
			<div className="flex min-h-8 items-center justify-between gap-4">
				<Button
					variant="ghost"
					onClick={back.onClick}
					className="-ml-2.5 min-w-0 shrink gap-1 pr-3 pl-2"
				>
					<Icon icon={BackIcon} size={14} />
					<span className="truncate">{back.label}</span>
				</Button>
				{actions}
			</div>
			<div className="flex items-center gap-4">
				{media}
				{about}
			</div>
		</header>
	);
}

/** Rows that belong together, on one solid surface. */
function PageSection({
	title,
	detail,
	count,
	children,
}: {
	title: string;
	detail?: string;
	count?: number;
	children: React.ReactNode;
}) {
	return (
		<section data-slot="page-section" className="flex flex-col gap-2">
			<h2 className="text-2sm flex items-baseline gap-2 px-1 font-medium">
				{title}
				{count !== undefined && (
					<span className="text-soft font-normal tabular-nums">{count}</span>
				)}
				{detail && (
					<span className="text-soft ml-auto truncate text-xs font-normal">
						{detail}
					</span>
				)}
			</h2>
			<div className="inset-ring-divider divide-divider flex flex-col divide-y rounded-2xl bg-[#1c1b20] inset-ring">
				{children}
			</div>
		</section>
	);
}

/** One line in a PageSection: what it is, and its value. */
function PageFact({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div
			data-slot="page-fact"
			className="flex min-h-11 items-center gap-6 px-4 py-2 text-sm"
		>
			<span className="text-muted-foreground w-36 shrink-0">{label}</span>
			<span className="flex min-w-0 flex-1 items-center gap-2 select-text">
				{children}
			</span>
		</div>
	);
}

/** Something on this page needs the user, or can't work right now. */
function PageNotice({
	icon = "needs-you",
	title,
	detail,
	children,
}: {
	icon?: PixelIconName;
	title: string;
	/** What to do about it. */
	detail?: string;
	children?: React.ReactNode;
}) {
	return (
		<div
			data-slot="page-notice"
			role="status"
			className="inset-ring-divider flex items-center gap-3 rounded-2xl bg-[#1c1b20] py-3 pr-3 pl-4 text-sm inset-ring"
		>
			<PixelIcon name={icon} />
			<p className="min-w-0 flex-1 text-pretty">
				<span className="font-medium">{title}</span>
				{detail && <span className="text-muted-foreground"> {detail}</span>}
			</p>
			{children}
		</div>
	);
}

export { Page, PageFact, PageHeader, PageNotice, PageSection };
