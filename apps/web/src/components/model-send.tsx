import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { ProviderIcon } from "@kubyx-studio/ui/components/provider-icon";
import { ThreadStatus } from "@kubyx-studio/ui/components/thread-status";
import * as React from "react";
import { useThreads } from "@/lib/overview";
import type { QuietThread } from "@/lib/overview-store";
import { Choice } from "./design-send";

/** The Thread at the top, which leads all others below it. */
function rootOf(threads: QuietThread[], thread: QuietThread | undefined) {
	let at = thread;
	for (let deep = 0; at?.parentId && deep < 10; deep++) {
		const { parentId } = at;
		at = threads.find(({ id }) => id === parentId) ?? at;
	}
	return at;
}

/** Who can work on a model: the agent that leads the work first, then the sub-agent that made it, then all others. */
export function useModelThreads(projectId: string, makerId: string | null) {
	const threads = useThreads();
	const maker = threads.find(
		({ id, origin }) => id === makerId && origin !== "subagent",
	);
	const lead = rootOf(
		threads,
		threads.find(({ id }) => id === makerId),
	);
	const others = threads
		.filter(
			(one) =>
				one.projectId === projectId &&
				one.parentId === null &&
				one.origin === "user" &&
				one.settledAt === null &&
				one.id !== lead?.id,
		)
		.toSorted((a, b) => b.statusSince - a.statusSince);
	return { lead, maker: maker?.id === lead?.id ? undefined : maker, others };
}

/** Asks who gets what the user thinks of a 3D model, and sends it right away. */
export function ModelSend({
	open,
	onOpenChange,
	title,
	projectId,
	makerId,
	openThreadId,
	onSend,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** What's sent, such as “Send 3 comments”. */
	title: string;
	projectId: string;
	/** The Thread that made the model, which is often a sub-agent. */
	makerId: string | null;
	/** The Thread it's open beside. */
	openThreadId: string | null;
	/** Resolves once it's there, or didn't work. */
	onSend: (threadId: string) => Promise<void>;
}) {
	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			initialFocus={false}
			title={title}
			description="The agent you choose gets it right away, with the pictures."
			className="w-124"
		>
			{open && (
				<Choices
					projectId={projectId}
					makerId={makerId}
					openThreadId={openThreadId}
					onSend={onSend}
					onCancel={() => onOpenChange(false)}
				/>
			)}
		</Dialog>
	);
}

function Choices({
	projectId,
	makerId,
	openThreadId,
	onSend,
	onCancel,
}: {
	projectId: string;
	makerId: string | null;
	openThreadId: string | null;
	onSend: (threadId: string) => Promise<void>;
	onCancel: () => void;
}) {
	const { lead, maker, others } = useModelThreads(projectId, makerId);
	const [picked, setPicked] = React.useState<string | null>(null);
	const [isSending, setIsSending] = React.useState(false);
	const all = [lead, maker, ...others].filter((one) => one !== undefined);
	const chosen = all.find(({ id }) => id === picked) ?? all[0];

	const send = async (id: string) => {
		if (isSending) return;
		setIsSending(true);
		await onSend(id);
		setIsSending(false);
	};
	const choice = (thread: QuietThread, hint?: string) => (
		<Choice
			key={thread.id}
			isChosen={chosen?.id === thread.id}
			onPick={() => setPicked(thread.id)}
			onChoose={() => void send(thread.id)}
			icon={<ProviderIcon provider={thread.provider} size={16} />}
			title={thread.title}
			hint={hint ?? (thread.id === openThreadId ? "Open right now" : undefined)}
		>
			<ThreadStatus status={thread.status} since={thread.statusSince} />
		</Choice>
	);
	return (
		<form
			className="flex min-h-0 flex-col gap-3"
			onSubmit={(event) => {
				event.preventDefault();
				if (chosen) void send(chosen.id);
			}}
		>
			<div
				role="radiogroup"
				aria-label="Which agent"
				className="-mx-2 flex max-h-76 flex-col gap-0.5 overflow-y-auto px-2 py-0.5"
			>
				{lead &&
					choice(
						lead,
						maker
							? "Leads the work, and decides who does it"
							: "Made this model",
					)}
				{maker && choice(maker, "The sub-agent that made this model")}
				{others.length > 0 && (
					<p className="text-soft px-3 pt-3 pb-1 text-xs">Other Threads</p>
				)}
				{others.map((thread) => choice(thread))}
			</div>
			<DialogFooter>
				<Button variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit" loading={isSending} disabled={!chosen}>
					Send
				</Button>
			</DialogFooter>
		</form>
	);
}
