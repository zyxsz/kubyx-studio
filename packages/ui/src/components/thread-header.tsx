import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	ArrowDownIcon,
	ArrowRightIcon,
	BranchIcon,
	ForkIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";

/** Another Thread that a click leads to. */
type Lead = { id: string; title: string; onClick: () => void };

/** A Thread's title and branch on the left, and its status on the right. */
function ThreadHeader({
	title,
	media,
	parents = [],
	forkedFrom,
	branch,
	menu,
	children,
}: {
	/** Leave it out for a Thread that hasn't started. */
	title?: string;
	/** Before the title. */
	media?: React.ReactNode;
	/** The Threads it works for, from the first one down. */
	parents?: Lead[];
	/** The Thread it's a copy of. */
	forkedFrom?: Lead;
	branch?: string;
	/** DropdownMenuItems, opened from the title. */
	menu?: React.ReactNode;
	/** StudioLink, TokenUsage and icon buttons. */
	children?: React.ReactNode;
}) {
	return (
		<>
			<div data-glide="start" className="flex min-w-0 items-center gap-2">
				{parents.length > 0 && (
					<nav
						aria-label="Works for"
						className="-mr-2 flex min-w-0 items-center"
					>
						{parents.map(({ id, title: parent, onClick }) => (
							<React.Fragment key={id}>
								<Button
									variant="ghost"
									title={parent}
									onClick={onClick}
									className="max-w-52 min-w-10 shrink rounded-[9px] px-2 text-sm font-normal"
								>
									<span className="truncate">{parent}</span>
								</Button>
								<Icon
									icon={ArrowRightIcon}
									size={13}
									className="text-faint shrink-0"
								/>
							</React.Fragment>
						))}
					</nav>
				)}
				{title && (
					<DropdownMenu modal={false}>
						<DropdownMenuTrigger
							render={
								<Button
									variant="ghost"
									className="text-foreground min-w-0 shrink rounded-[9px] px-2 text-sm"
								/>
							}
						>
							{media}
							<span className="truncate">{title}</span>
							<Icon
								icon={ArrowDownIcon}
								size={14}
								className="text-muted-foreground shrink-0"
							/>
						</DropdownMenuTrigger>
						{menu && <DropdownMenuContent>{menu}</DropdownMenuContent>}
					</DropdownMenu>
				)}
				{forkedFrom && (
					<Button
						variant="ghost"
						title={`Forked from “${forkedFrom.title}”. Click to open it.`}
						onClick={forkedFrom.onClick}
						className="text-soft max-w-60 min-w-0 shrink gap-[5px] rounded-[9px] px-1.5 text-xs font-normal"
					>
						<Icon icon={ForkIcon} size={13} className="shrink-0" />
						<span className="truncate">from {forkedFrom.title}</span>
					</Button>
				)}
				{branch && (
					<span className="text-soft flex cursor-default items-center gap-[5px] text-xs whitespace-nowrap select-none @max-[640px]:hidden">
						<Icon icon={BranchIcon} size={13} className="text-faint" />
						{branch}
					</span>
				)}
			</div>
			<div
				data-glide="end"
				className="ml-auto flex shrink-0 items-center gap-2"
			>
				{children}
			</div>
		</>
	);
}

export { ThreadHeader };
