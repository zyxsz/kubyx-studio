import type { RewindPlan } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Checkbox } from "@kubyx-studio/ui/components/checkbox";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { LoadingLine } from "@kubyx-studio/ui/components/loading";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { changeDraft, takeBack } from "@/lib/drafts";

const count = (many: number, one: string, more: string) =>
	`${many} ${many === 1 ? one : more}`;

/** Goes back to before one of the user's messages. What was said since then can't come back, so it asks first. */
export function RewindDialog({
	threadId,
	itemId,
	onRewound,
	onClose,
}: {
	threadId: string;
	/** The message. `null` while nothing is asked. */
	itemId: string | null;
	onRewound: () => void;
	onClose: () => void;
}) {
	const [plan, setPlan] = React.useState<RewindPlan>();
	const [undoFiles, setUndoFiles] = React.useState(true);
	const [isGoing, setIsGoing] = React.useState(false);
	const id = React.useId();
	React.useEffect(() => {
		if (!itemId) return;
		setPlan(undefined);
		setUndoFiles(true);
		let isCurrent = true;
		void attempt(api.thread.rewindPlan.query({ id: threadId, itemId })).then(
			(found) => {
				if (!isCurrent) return;
				if (found) setPlan(found);
				else onClose();
			},
		);
		return () => {
			isCurrent = false;
		};
		// biome-ignore lint/correctness/useExhaustiveDependencies: only another message asks again.
	}, [threadId, itemId]);

	const files = plan?.files.filter(({ canUndo }) => canUndo) ?? [];
	const stuck = plan?.files.filter(({ canUndo }) => !canUndo) ?? [];
	const go = async () => {
		if (!itemId) return;
		setIsGoing(true);
		const message = await attempt(
			api.thread.rewind.mutate({
				id: threadId,
				itemId,
				undoFiles: undoFiles && files.length > 0,
			}),
		);
		setIsGoing(false);
		if (!message) return;
		takeBack(threadId, message);
		// What it answered may be gone.
		changeDraft(threadId, { replyTo: message.replyTo });
		onRewound();
	};
	const stays = [
		stuck.length > 0 &&
			`${count(stuck.length, "file", "files")} changed again since then`,
		plan?.hasMore && "what commands and Roblox Studio did",
	].filter(Boolean);

	return (
		<Dialog
			open={itemId !== null}
			onOpenChange={(isOpen) => {
				if (!isOpen && !isGoing) onClose();
			}}
			title="Go back to before this message?"
			description="It returns to the message box. Everything after it leaves the conversation, and the agent forgets it."
		>
			{!plan ? (
				<LoadingLine>Looking at what changed since then</LoadingLine>
			) : (
				<div className="flex flex-col gap-3">
					{files.length > 0 && (
						<div className="inset-ring-divider rounded-xl bg-black/20 p-3 inset-ring">
							<label
								htmlFor={id}
								className="flex cursor-pointer items-center gap-2.5"
							>
								<Checkbox
									id={id}
									checked={undoFiles}
									onCheckedChange={(checked) => setUndoFiles(checked === true)}
								/>
								Undo the changes to {count(files.length, "file", "files")}
							</label>
							<ul className="text-muted-foreground flex max-h-36 flex-col gap-1 overflow-y-auto pt-2 pl-6.5 text-xs">
								{files.map(({ path }) => (
									<li key={path} className="truncate" title={path}>
										{path}
									</li>
								))}
							</ul>
						</div>
					)}
					{plan.agents > 0 && (
						<p className="text-muted-foreground">
							{count(plan.agents, "sub-agent", "sub-agents")} started since
							then, and {plan.agents === 1 ? "is" : "are"} deleted too.
						</p>
					)}
					{stays.length > 0 && (
						<p
							className="text-muted-foreground"
							title={stuck.map(({ path }) => path).join("\n")}
						>
							This stays as it is: {stays.join(", and ")}.
						</p>
					)}
				</div>
			)}
			<DialogFooter>
				<Button variant="ghost" disabled={isGoing} onClick={onClose}>
					Cancel
				</Button>
				<Button disabled={!plan} loading={isGoing} onClick={() => void go()}>
					Go back
				</Button>
			</DialogFooter>
		</Dialog>
	);
}
