import type { DesignSummary, Shown } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Picker, PickerOptions } from "@kubyx-studio/ui/components/picker";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Tip } from "@kubyx-studio/ui/components/tip";
import {
	ArrowRightIcon,
	BackIcon,
	CheckIcon,
	DeleteIcon,
	EditIcon,
	FullScreenIcon,
	LeaveFullScreenIcon,
	MoreIcon,
	RestoreIcon,
	StudioIcon,
} from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { type DesignSession, useDesignSession } from "@/lib/design-session";
import { type DesignPlace, setFullDesign } from "@/lib/live-design";
import { DesignPanel, type PanelTab } from "./design-panel";
import { DesignSend } from "./design-send";
import { DesignStage } from "./design-stage";

/** Which of its pages the Design shows. It's above the preview, so it's there whatever the panel shows. */
function PageBar({ session }: { session: DesignSession }) {
	const { pages, page, setPage } = session;
	if (pages.length < 2 || !page) return null;
	const at = pages.findIndex(({ id }) => id === page);
	const go = (by: number) => {
		const next = pages[(at + by + pages.length) % pages.length];
		if (next) setPage(next.id);
	};
	return (
		<nav
			aria-label="Pages of this Design"
			className="flex h-10 shrink-0 items-center gap-0.5 px-1.5"
		>
			{[
				{ label: "Page before", icon: BackIcon, by: -1 },
				{ label: "Next page", icon: ArrowRightIcon, by: 1 },
			].map(({ label, icon, by }) => (
				<Tip key={label} label={label} side="bottom">
					<Button
						variant="ghost"
						size="icon"
						aria-label={label}
						onClick={() => go(by)}
					>
						<Icon icon={icon} size={15} />
					</Button>
				</Tip>
			))}
			<Picker label={pages[at]?.name ?? page} side="bottom" align="start">
				<PickerOptions
					title="Page"
					options={pages.map(({ id, name }) => ({ value: id, label: name }))}
					value={page}
					onValueChange={setPage}
				/>
			</Picker>
			<span className="text-soft ml-auto pr-2 text-xs tabular-nums">
				{at + 1} of {pages.length}
			</span>
		</nav>
	);
}

/**
 * A Design at work: its variants, the stage, and everything to set. On a page it has room for both side by side. In the
 * panel beside a Thread, the settings are below.
 */
export function DesignView({
	design,
	files,
	asked,
	place,
	isFull,
	title,
	onAsk,
	onGone,
}: {
	design: DesignSummary;
	files: string;
	/** What somebody opened it with. */
	asked?: Pick<Shown, "variant" | "device">;
	place: DesignPlace;
	/** It's in front of the whole app. */
	isFull: boolean;
	/** Before the variants. The panel beside a Thread has its own. */
	title?: React.ReactNode;
	/** Hands something to an agent. */
	onAsk: (text: string) => void;
	onGone: () => void;
}) {
	const session = useDesignSession(design, files, asked);
	const [tab, setTab] = React.useState<PanelTab>("state");
	const [isDeleting, setIsDeleting] = React.useState(false);
	const [isSending, setIsSending] = React.useState(false);
	const { variants, chosen, openComments } = design;
	const { variant, projectId = "", unsent } = session;
	const isDecided = variants.length === 0 || chosen === variant;
	// A Design of something that exists already runs from the game's own files.
	const isInGame = session.folder?.startsWith(".kubyx-studio/") === false;
	const shown = variants.find(({ id }) => id === variant);
	const name = `the Design “${design.title}”${shown ? ` (variant “${shown.title}”)` : ""}`;
	const choose = (next: string | null) =>
		void attempt(
			api.design.choose.mutate({
				id: projectId,
				design: design.id,
				variant: next,
			}),
		);
	return (
		<div className="@container/design flex min-h-0 flex-1 flex-col">
			<div
				className={cn(
					"flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2",
					(isFull || place.kind === "panel") && "pt-2",
				)}
			>
				{title}
				{variants.length > 1 && variant && (
					<SegmentedControl
						aria-label="Variant"
						value={variant}
						onValueChange={session.setVariant}
						className="max-w-full min-w-0 [scrollbar-width:none] overflow-x-auto"
					>
						{variants.map((one) => (
							<SegmentedControlItem
								key={one.id}
								value={one.id}
								title={one.about || undefined}
								className="shrink-0 px-3 whitespace-nowrap"
							>
								{one.title}
								{one.id === chosen && (
									<Icon
										icon={CheckIcon}
										size={13}
										className="text-success"
										aria-label="Your choice"
									/>
								)}
							</SegmentedControlItem>
						))}
					</SegmentedControl>
				)}
				<div className="ml-auto flex shrink-0 items-center gap-1.5">
					{!isDecided && (
						<Button
							variant={unsent.length > 0 ? "secondary" : "default"}
							title="Its picture joins the design kit, and the next Designs are measured against it"
							onClick={() => choose(variant)}
						>
							Choose this one
						</Button>
					)}
					{unsent.length > 0 ? (
						<Button onClick={() => setIsSending(true)}>
							{unsent.length === 1
								? "Send the comment"
								: `Send ${unsent.length} comments`}
						</Button>
					) : (
						openComments === 0 &&
						isDecided &&
						!isInGame && (
							<Button
								variant="secondary"
								onClick={() => onAsk(`Build ${name} into the game.`)}
							>
								<Icon icon={StudioIcon} size={14} />
								Build it into the game
							</Button>
						)
					)}
					<Tip
						label={isFull ? "Leave the full screen" : "Full screen"}
						side="bottom"
					>
						<Button
							variant="ghost"
							size="icon"
							aria-label={isFull ? "Leave the full screen" : "Full screen"}
							onClick={() => setFullDesign(!isFull)}
						>
							<Icon
								icon={isFull ? LeaveFullScreenIcon : FullScreenIcon}
								size={15}
							/>
						</Button>
					</Tip>
					<DropdownMenu modal={false}>
						<DropdownMenuTrigger
							render={<Button variant="ghost" size="icon" aria-label="More" />}
						>
							<Icon icon={MoreIcon} />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem onClick={() => onAsk(`Change ${name}: `)}>
								<Icon icon={EditIcon} className="text-muted-foreground" />
								Change it with an agent
							</DropdownMenuItem>
							{chosen && (
								<DropdownMenuItem onClick={() => choose(null)}>
									<Icon icon={RestoreIcon} className="text-muted-foreground" />
									Take the decision back
								</DropdownMenuItem>
							)}
							<DropdownMenuItem
								variant="destructive"
								onClick={() => setIsDeleting(true)}
							>
								<Icon icon={DeleteIcon} />
								Delete
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</div>
			<div
				className={cn(
					"flex min-h-0 flex-1 flex-col overflow-hidden bg-[#1c1b20]",
					(isFull || place.kind === "page") && "mx-2.5 mb-2.5 rounded-2xl",
					"@min-[760px]/design:flex-row",
				)}
			>
				<div className="flex min-h-0 min-w-0 flex-1 flex-col">
					<PageBar session={session} />
					<DesignStage
						session={session}
						onShowComments={() => setTab("comments")}
						onShowElement={() => setTab("element")}
					/>
				</div>
				<DesignPanel
					session={session}
					tab={tab}
					onTabChange={setTab}
					className="h-[42%] shrink-0 @min-[760px]/design:h-auto @min-[760px]/design:w-76"
				/>
			</div>
			<DesignSend
				open={isSending}
				onOpenChange={setIsSending}
				design={design}
				comments={unsent}
				threadId={place.kind === "panel" ? place.threadId : null}
			/>
			<Dialog
				open={isDeleting}
				onOpenChange={setIsDeleting}
				title={`Delete “${design.title}”?`}
				description={`Its files are deleted from the Project${variants.length > 1 ? `, with all ${variants.length} variants` : ""}. What was already built into the game stays.`}
			>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setIsDeleting(false)}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						onClick={async () => {
							setIsDeleting(false);
							onGone();
							await attempt(
								api.design.delete.mutate({ id: projectId, design: design.id }),
							);
						}}
					>
						Delete
					</Button>
				</DialogFooter>
			</Dialog>
		</div>
	);
}
