import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ArrowDownIcon, CommentIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { useThreads } from "@/lib/overview";
import { type EditorSession, useSession } from "./session";
import { type OnMention, ThreadChoices } from "./thread-choices";

const HEIGHT = 30;
const WIDTH = 320;

/** Where the selection begins, or ends when there's no room above. Null while it's out of view. */
function placeOf(session: EditorSession) {
	const view = session.view;
	if (!view) return null;
	const { from, to } = view.state.selection.main;
	if (!view.state.sliceDoc(from, Math.min(to, from + 2000)).trim()) return null;
	const area = view.scrollDOM.getBoundingClientRect();
	const origin = view.dom.getBoundingClientRect().top;
	const [first, last] = [view.coordsAtPos(from, 1), view.coordsAtPos(to, -1)];
	const isIn = (y: number) => y >= area.top && y <= area.bottom;
	const left = Math.min(
		Math.max((first ?? last)?.left ?? area.left, area.left + 60) - area.left,
		area.width - WIDTH,
	);
	if (first && isIn(first.top - HEIGHT - 6)) {
		return { top: first.top - origin - HEIGHT - 6, left };
	}
	if (last && isIn(last.bottom + HEIGHT + 6)) {
		return { top: last.bottom - origin + 6, left };
	}
	const { from: top, to: bottom } = view.viewport;
	return from < bottom && to > top ? { top: 8, left } : null;
}

/** Appears beside selected code, and puts it into a message. */
export function MentionSelection({
	session,
	threadId,
	onMention,
}: {
	session: EditorSession;
	threadId: string | null;
	onMention: OnMention;
}) {
	const { status, active } = useSession(session);
	const threads = useThreads();
	const [place, setPlace] = React.useState<ReturnType<typeof placeOf>>(null);
	const [isOpen, setIsOpen] = React.useState(false);
	const isAny = status.selected > 0;

	// biome-ignore lint/correctness/useExhaustiveDependencies: every new selection has another place.
	React.useEffect(() => {
		const view = session.view;
		if (!view || !isAny) {
			setPlace(null);
			setIsOpen(false);
			return;
		}
		// It would only be in the way while the mouse still selects.
		let isDown = false;
		const look = () =>
			view.requestMeasure({
				key: look,
				read: () => (isDown ? null : placeOf(session)),
				write: setPlace,
			});
		const onDown = () => {
			isDown = true;
			look();
		};
		const onUp = () => {
			isDown = false;
			look();
		};
		const timer = setTimeout(look, 120);
		view.scrollDOM.addEventListener("scroll", look, { passive: true });
		view.scrollDOM.addEventListener("pointerdown", onDown);
		window.addEventListener("pointerup", onUp);
		window.addEventListener("resize", look);
		return () => {
			clearTimeout(timer);
			view.scrollDOM.removeEventListener("scroll", look);
			view.scrollDOM.removeEventListener("pointerdown", onDown);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("resize", look);
		};
	}, [session, active, isAny, status.line, status.column, status.selected]);

	if (!place) return null;
	const mention = (to?: string | null) => {
		const file = session.selection();
		if (file) onMention(file, to);
	};
	const current = threads.find(({ id }) => id === threadId);
	return (
		<div
			role="toolbar"
			aria-label="Selected code"
			data-slot="mention-selection"
			style={place}
			className="bg-popover shadow-float inset-ring-border animate-in fade-in absolute z-6 flex h-7.5 items-center rounded-[10px] p-0.5 inset-ring duration-150"
			// The selection stays.
			onMouseDown={(event) => event.preventDefault()}
		>
			<Button
				variant="ghost"
				title={
					current
						? `Into “${current.title}” (Ctrl L)`
						: "Into a new Thread (Ctrl L)"
				}
				onClick={() => mention()}
				className="text-2sm h-6.5 gap-1.5 rounded-lg px-2"
			>
				<Icon icon={CommentIcon} size={14} />
				Mention
				<span className="text-soft pl-1 font-mono text-xs">Ctrl L</span>
			</Button>
			<DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
				<DropdownMenuTrigger
					render={
						<Button
							variant="ghost"
							aria-label="Choose a Thread"
							className="h-6.5 rounded-lg px-1"
						>
							<Icon icon={ArrowDownIcon} size={14} />
						</Button>
					}
				/>
				<ThreadChoices
					projectId={session.projectId}
					threadId={threadId}
					onChoose={mention}
				/>
			</DropdownMenu>
			<span className="bg-divider mx-0.5 h-4 w-px" />
			<Button
				variant="ghost"
				title="Leaves a comment for an agent here (Ctrl Shift M)"
				onClick={() => session.comment()}
				className="text-2sm h-6.5 rounded-lg px-2"
			>
				Comment
			</Button>
		</div>
	);
}
