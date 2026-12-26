import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ReplyIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { createPortal } from "react-dom";
import { changeDraft, draftOf } from "@/lib/drafts";

const HEIGHT = 32;
/** The agent still has all of it, so this only has to say which part is meant. */
const MOST = 1500;

/** "> " before each line, so it stays a quote also when it has several. */
export function toQuote(text: string) {
	const plain = text
		.replaceAll("\r", "")
		.replace(/[ \t]+$/gm, "")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	const short =
		plain.length > MOST ? `${plain.slice(0, MOST).trimEnd()}…` : plain;
	return short.replace(/^/gm, "> ").replace(/^> $/gm, ">");
}

/** Appears above selected text of a Thread, and puts it into the message box. Several can go into one message. */
export const QuoteSelection = React.memo(function QuoteSelection({
	draftId,
	threadId,
}: {
	draftId: string;
	threadId: string;
}) {
	const [found, setFound] = React.useState<{
		text: string;
		left: number;
		top: number;
	} | null>(null);
	React.useEffect(() => {
		let isDown = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const look = () => {
			const selection = window.getSelection();
			if (isDown || !selection || selection.isCollapsed) {
				setFound(null);
				return;
			}
			const range = selection.getRangeAt(0);
			const { commonAncestorContainer: common } = range;
			const element = common instanceof Element ? common : common.parentElement;
			const log = element?.closest<HTMLElement>("[role=log]");
			// Only what's said in this Thread, and nothing that's being written.
			const isOwn =
				log?.closest("[data-thread]")?.getAttribute("data-thread") === threadId;
			const text = selection.toString();
			if (!isOwn || !text.trim()) {
				setFound(null);
				return;
			}
			const [first] = range.getClientRects();
			const area = log.getBoundingClientRect();
			if (!first) return;
			const isAbove = first.top - HEIGHT - 6 > area.top;
			const last = range.getBoundingClientRect();
			const top = isAbove ? first.top - HEIGHT - 6 : last.bottom + 6;
			const isIn = top > area.top - HEIGHT && top < area.bottom - HEIGHT;
			setFound(
				isIn ? { text, left: Math.max(area.left + 8, first.left), top } : null,
			);
		};
		const soon = () => {
			clearTimeout(timer);
			timer = setTimeout(look, 90);
		};
		const onDown = () => {
			isDown = true;
		};
		const onUp = () => {
			isDown = false;
			soon();
		};
		document.addEventListener("selectionchange", soon);
		window.addEventListener("pointerdown", onDown, true);
		window.addEventListener("pointerup", onUp, true);
		window.addEventListener("scroll", look, { capture: true, passive: true });
		window.addEventListener("resize", soon);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("selectionchange", soon);
			window.removeEventListener("pointerdown", onDown, true);
			window.removeEventListener("pointerup", onUp, true);
			window.removeEventListener("scroll", look, true);
			window.removeEventListener("resize", soon);
		};
	}, [threadId]);
	if (!found) return null;
	const { text, left, top } = found;
	return createPortal(
		// biome-ignore lint/a11y/noStaticElementInteractions: it only keeps the selection.
		<div
			data-slot="quote-selection"
			style={{ left, top }}
			className="bg-popover shadow-float inset-ring-border animate-in fade-in fixed z-40 rounded-[10px] p-0.5 inset-ring duration-150"
			onPointerDownCapture={(event) => event.preventDefault()}
			onMouseDown={(event) => event.preventDefault()}
		>
			<Button
				variant="ghost"
				title="Puts it into your message"
				onClick={() => {
					const before = draftOf(draftId).text.trimEnd();
					changeDraft(draftId, {
						text: `${before ? `${before}\n\n` : ""}${toQuote(text)}\n\n`,
					});
					window.getSelection()?.removeAllRanges();
					setFound(null);
				}}
				className="text-2sm h-7 gap-1.5 rounded-lg px-2.5"
			>
				<Icon icon={ReplyIcon} size={14} />
				Quote
			</Button>
		</div>,
		document.body,
	);
});
