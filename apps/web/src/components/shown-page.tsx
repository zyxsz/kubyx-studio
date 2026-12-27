import { readShown } from "@kubyx-studio/api/contract";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { MessageAction } from "@kubyx-studio/ui/components/message-actions";
import { PageFrame } from "@kubyx-studio/ui/components/page-frame";
import {
	ExpandIcon,
	OpenOutsideIcon,
	PageIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { designUrl } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import { changeDraft, draftOf } from "@/lib/drafts";
import { usePanelActions } from "@/lib/panel";
import { showPictureMenu } from "@/lib/pictures";

/** What was chosen on each page, so another choice takes its place in the message. */
const chosen = new Map<string, string>();

function choose(threadId: string, pageId: string, text: string) {
	const before = chosen.get(pageId);
	chosen.set(pageId, text);
	const draft = draftOf(threadId).text;
	const next =
		before && draft.includes(before)
			? draft.replace(before, () => text)
			: [draft.trimEnd(), text].filter(Boolean).join("\n\n");
	changeDraft(threadId, { text: text ? next : next.trim() });
}

/** A page the agent put into the conversation. */
export function ShownPage({
	id,
	threadId,
	pageId,
	title,
	height,
}: {
	/** Of the step that showed it. */
	id: string;
	threadId: string;
	pageId: string;
	title: string;
	height: number;
}) {
	const [isLarge, setIsLarge] = React.useState(false);
	const { openShown } = usePanelActions();
	const src = designUrl(`pages/${pageId}`);
	const page = {
		src,
		title,
		height,
		onOpenLink: openOutside,
		onChoose: (text: string) => choose(threadId, pageId, text),
		onShow: (target: string) => {
			const [kind = "", ...rest] = target.split(":");
			setIsLarge(false);
			openShown(
				kind === "design" ? "design" : "model",
				readShown(rest.join(":")),
			);
		},
		onPicture: ({
			src,
			name,
			x,
			y,
		}: {
			src: string;
			name: string;
			x: number;
			y: number;
		}) => showPictureMenu({ src, name, x, y }),
	};
	return (
		<section
			id={id}
			data-slot="shown-page"
			aria-label={title}
			className="group/page flex flex-col gap-2 py-1"
		>
			<header className="text-soft flex h-7 items-center gap-2 text-xs select-none">
				<Icon icon={PageIcon} size={14} className="shrink-0" />
				<span className="truncate">{title}</span>
				<span className="ml-auto flex shrink-0 opacity-0 transition-opacity duration-100 group-focus-within/page:opacity-100 group-hover/page:opacity-100">
					<MessageAction
						icon={ExpandIcon}
						label="Show it larger"
						onClick={() => setIsLarge(true)}
					/>
					<MessageAction
						icon={OpenOutsideIcon}
						label="Open in your own browser"
						onClick={() => openOutside(src)}
					/>
				</span>
			</header>
			<PageFrame {...page} />
			<Dialog
				open={isLarge}
				onOpenChange={setIsLarge}
				title={title}
				initialFocus={false}
				className="h-[calc(100vh-64px)] w-300 overflow-hidden"
			>
				<PageFrame {...page} canScroll className="min-h-0 flex-1" />
			</Dialog>
		</section>
	);
}
