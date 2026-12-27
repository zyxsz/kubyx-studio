import type { DesignSummary, Shown } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Tip } from "@kubyx-studio/ui/components/tip";
import { BackIcon, SidePanelIcon } from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { createPortal } from "react-dom";
import { PIECES, useDesigns } from "@/lib/designs";
import { changeDraft, draftOf } from "@/lib/drafts";
import {
	type DesignPlace,
	setFullDesign,
	useDesignSlot,
	useLiveDesign,
} from "@/lib/live-design";
import { useOverview, useProject } from "@/lib/overview";
import { usePanelActions } from "@/lib/panel";
import { usePrepareThread } from "@/lib/work";
import { DesignView } from "./design-view";

const FILL = "flex min-h-0 min-w-0 flex-1 flex-col";

/** Where the open Design is shown. The Design itself comes from `LiveDesign`, so moving it doesn't open it again. */
export function DesignSlot({
	id,
	place,
	asked,
}: {
	id: string;
	place: DesignPlace;
	asked?: Pick<Shown, "variant" | "device">;
}) {
	return <div ref={useDesignSlot(id, place, asked)} className={FILL} />;
}

/** The Design that's open, wherever that is. There's one of it for the whole app. */
export function LiveDesign() {
	const live = useLiveDesign();
	const project = useProject();
	if (!live || !project) return null;
	return <Moving key={`${project.id}/${live.id}`} live={live} />;
}

function Moving({
	live: { id, asked, place, slot, isFull },
}: {
	live: NonNullable<ReturnType<typeof useLiveDesign>>;
}) {
	const [host] = React.useState(() => {
		const element = document.createElement("div");
		element.className = FILL;
		return element;
	});
	const frame = React.useRef<HTMLDivElement>(null);
	React.useLayoutEffect(() => {
		(isFull ? frame.current : slot)?.append(host);
	}, [host, slot, isFull]);
	React.useEffect(() => () => host.remove(), [host]);
	// What's behind the full screen can't be reached.
	React.useEffect(() => {
		if (!isFull) return;
		const app = document.querySelector("[data-slot=app-frame]");
		app?.toggleAttribute("inert", true);
		frame.current?.focus();
		return () => {
			app?.toggleAttribute("inert", false);
		};
	}, [isFull]);

	const found = useDesigns();
	const design = found?.designs.find((one) => one.id === id);
	const navigate = useNavigate();
	const project = useProject();
	const prepare = usePrepareThread();
	const { openDesign } = usePanelActions();
	const isGone = found !== undefined && !design;
	React.useEffect(() => {
		if (isGone) setFullDesign(false);
	}, [isGone]);

	return (
		<>
			{isFull &&
				createPortal(
					<div className="fixed inset-0 z-40 transition-opacity duration-150 starting:opacity-0">
						{/* biome-ignore lint/a11y/noStaticElementInteractions: there's a button for it too. */}
						{/* biome-ignore lint/a11y/useKeyWithClickEvents: see above. */}
						<div
							className="absolute inset-0 bg-[#0b0a0d]/65"
							onClick={() => setFullDesign(false)}
						/>
						<div
							ref={frame}
							role="dialog"
							aria-modal="true"
							aria-label={design?.title ?? "Design"}
							tabIndex={-1}
							className="shadow-dialog text-foreground after:inset-ring-foreground/10 absolute inset-x-[max(20px,2.5vw)] inset-y-7 flex flex-col overflow-hidden rounded-[20px] bg-[#131216] text-sm outline-none after:pointer-events-none after:absolute after:inset-0 after:z-30 after:rounded-[inherit] after:inset-ring"
						/>
					</div>,
					document.body,
				)}
			{createPortal(
				found && design && (
					<DesignView
						design={design}
						files={found.files}
						asked={asked}
						place={place}
						isFull={isFull}
						title={
							isFull ? (
								<h1
									className="truncate pl-1.5 text-sm font-medium"
									title={design.about}
								>
									{design.title}
								</h1>
							) : (
								place.kind === "page" && <PageTitle design={design} />
							)
						}
						onAsk={(wish) => {
							setFullDesign(false);
							if (place.kind === "page") return void prepare({ text: wish });
							const draftId = place.threadId ?? `new-${project?.id}`;
							changeDraft(draftId, {
								text: [draftOf(draftId).text.trim(), wish]
									.filter(Boolean)
									.join("\n\n"),
							});
						}}
						onGone={() => {
							setFullDesign(false);
							if (place.kind === "panel") return openDesign(undefined);
							void navigate({
								to: id === PIECES ? "/designs/kit" : "/designs",
							});
						}}
					/>
				),
				host,
			)}
		</>
	);
}

/** On its own page: its name, and the ways out, to the list and to the Thread with the Design beside it. */
function PageTitle({ design }: { design: DesignSummary }) {
	const navigate = useNavigate();
	const { threads } = useOverview();
	const { besideOf, openDesign } = usePanelActions();
	const find = (id: string | undefined) => threads.find((one) => one.id === id);
	// Where the user came from. Without a Thread there, the one that worked on it last.
	const thread = find(besideOf()) ?? find(design.threads[0]);
	return (
		<div className="flex min-w-0 items-center gap-1">
			<Tip label="All Designs" side="bottom">
				<Button
					variant="ghost"
					size="icon"
					aria-label="All Designs"
					onClick={() =>
						void navigate({
							to: design.id === PIECES ? "/designs/kit" : "/designs",
						})
					}
				>
					<Icon icon={BackIcon} />
				</Button>
			</Tip>
			<h1 className="truncate text-sm font-medium" title={design.about}>
				{design.title}
			</h1>
			{thread && (
				<Tip
					label={`Go back to “${thread.title}”, with this Design beside it`}
					side="bottom"
				>
					<Button
						variant="ghost"
						className="ml-1.5"
						onClick={() => {
							openDesign(design.id, undefined, thread.id);
							void navigate({
								to: "/threads/$threadId",
								params: { threadId: thread.id },
							});
						}}
					>
						<Icon icon={SidePanelIcon} size={14} />
						Back to the Thread
					</Button>
				</Tip>
			)}
		</div>
	);
}
