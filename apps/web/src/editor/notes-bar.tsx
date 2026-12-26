import { toCodeMention } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ArrowDownIcon, CommentIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import type { Note } from "./memory";
import { type EditorSession, useSession } from "./session";
import { type OnMention, ThreadChoices } from "./thread-choices";

export const notesText = (notes: Note[]) =>
	`Work on my ${notes.length === 1 ? "comment" : "comments"}:\n\n${notes
		.map(
			({ path, from, to, text }) =>
				`- ${toCodeMention({ path, from, to })} ${text.replaceAll("\n", "\n  ")}`,
		)
		.join("\n")}`;

/** Every comment that waits, and the way to an agent for all of them at once. */
export function NotesBar({
	session,
	threadId,
	onMention,
}: {
	session: EditorSession;
	threadId: string | null;
	onMention: OnMention;
}) {
	const { notes } = useSession(session);
	const [at, setAt] = React.useState(-1);
	if (notes.length === 0) return null;
	const files = new Set(notes.map(({ path }) => path)).size;
	const send = async (to?: string | null) => {
		const all = await session.takeNotes();
		if (all.length > 0) onMention({ text: notesText(all) }, to);
	};
	const next = () => {
		const index = (at + 1) % notes.length;
		const note = notes[index];
		setAt(index);
		if (note) void session.open(note.path, { from: note.from, to: note.to });
	};
	return (
		<div
			data-slot="notes-bar"
			className="border-divider text-2sm flex h-10.5 shrink-0 items-center gap-2 border-t bg-[#1b1a1f] pr-2.5 pl-3.5"
		>
			<Icon icon={CommentIcon} size={15} className="text-muted-foreground" />
			<button
				type="button"
				title="Go to the next one"
				onClick={next}
				className="hover:text-foreground cursor-pointer tabular-nums"
			>
				{notes.length} {notes.length === 1 ? "comment" : "comments"}
				<span className="text-soft">
					{" "}
					in {files} {files === 1 ? "file" : "files"}
				</span>
			</button>
			<span className="flex-1" />
			<Button variant="ghost" onClick={() => session.clearNotes()}>
				Remove all
			</Button>
			<div className="flex">
				<Button className="rounded-r-none pr-3" onClick={() => void send()}>
					Put into a message
				</Button>
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								aria-label="Choose a Thread for the comments"
								className="ml-px rounded-l-none px-2"
							>
								<Icon icon={ArrowDownIcon} size={14} />
							</Button>
						}
					/>
					<ThreadChoices
						projectId={session.projectId}
						threadId={threadId}
						onChoose={(to) => void send(to)}
					/>
				</DropdownMenu>
			</div>
		</div>
	);
}
