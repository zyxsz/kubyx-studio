import { Button } from "@kubyx-studio/ui/components/button";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "@kubyx-studio/ui/components/context-menu";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { notify } from "@kubyx-studio/ui/components/sonner";
import {
	CopyIcon,
	DeleteIcon,
	EditIcon,
	InfoIcon,
	PluginIcon,
	RestoreIcon,
	RetryIcon,
	SettleIcon,
	ShortenIcon,
	StopIcon,
	UnreadIcon,
} from "@kubyx-studio/ui/lib/icons";
import { useNavigate, useParams } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { AppActionsContext } from "@/lib/contexts";
import { providerLooks } from "@/lib/models";
import type { QuietThread } from "@/lib/overview-store";

function Item({
	icon,
	children,
	...props
}: React.ComponentProps<typeof DropdownMenuItem> & { icon: IconShape }) {
	return (
		<DropdownMenuItem {...props}>
			<Icon
				icon={icon}
				className={
					props.variant === "destructive" ? undefined : "text-muted-foreground"
				}
			/>
			{children}
		</DropdownMenuItem>
	);
}

/** Everything that can be done with a Thread, for its title and for a right click. Put `dialogs` beside the menu. */
export function useThreadMenu(thread: QuietThread) {
	const [asking, setAsking] = React.useState<"rename" | "delete">();
	const [isDeleting, setIsDeleting] = React.useState(false);
	const navigate = useNavigate();
	const { openDetails } = React.use(AppActionsContext);
	const { threadId } = useParams({ strict: false });
	const { id, title, status, settledAt, provider } = thread;
	const isBusy = status !== "idle" && status !== "done";
	const agent = providerLooks[provider].name;
	const close = () => setAsking(undefined);

	const retitle = async () => {
		const toast = notify({ kind: "loading", title: "Finding a new title" });
		try {
			await api.thread.retitle.mutate({ id });
			notify({ kind: "success", title: "It has a new title" }, { id: toast });
		} catch (error) {
			notify(
				{
					kind: "error",
					title: "It kept its title",
					description: error instanceof Error ? error.message : undefined,
				},
				{ id: toast },
			);
		}
	};
	const reload = async () => {
		if (await attempt(api.thread.reload.mutate({ id }).then(() => true))) {
			notify({
				kind: "success",
				title: "MCP servers and skills are reloaded",
				description: `${agent} starts again with your next message, and still knows this conversation.`,
			});
		}
	};
	const copy = async () => {
		const text = await attempt(api.thread.transcript.query({ id }));
		if (text === undefined) return;
		await navigator.clipboard.writeText(text);
		notify({ title: "Conversation copied" });
	};
	const remove = async () => {
		setIsDeleting(true);
		const isGone = await attempt(
			api.thread.delete.mutate({ id }).then(() => true),
		);
		setIsDeleting(false);
		if (!isGone) return;
		close();
		if (threadId === id) void navigate({ to: "/" });
	};

	const items = (
		<>
			<Item icon={EditIcon} shortcut="R" onClick={() => setAsking("rename")}>
				Rename
			</Item>
			<Item icon={RetryIcon} shortcut="T" onClick={() => void retitle()}>
				Regenerate the title
			</Item>
			{status === "idle" && !settledAt && (
				<Item
					icon={UnreadIcon}
					shortcut="U"
					onClick={() => {
						void attempt(api.thread.unsee.mutate({ id }));
						// Looking at it would mark it as seen again.
						if (threadId === id) void navigate({ to: "/" });
					}}
				>
					Mark as unread
				</Item>
			)}
			<DropdownMenuSeparator />
			{isBusy && (
				<Item
					icon={StopIcon}
					shortcut="X"
					onClick={() => void attempt(api.thread.stop.mutate({ id }))}
				>
					Stop the agent
				</Item>
			)}
			<Item icon={InfoIcon} shortcut="I" onClick={() => openDetails(id)}>
				Details
			</Item>
			<Item icon={CopyIcon} shortcut="C" onClick={() => void copy()}>
				Copy the conversation
			</Item>
			<Item
				icon={ShortenIcon}
				shortcut="P"
				disabled={isBusy}
				onClick={() => void attempt(api.thread.shorten.mutate({ id }))}
			>
				Compact the conversation
			</Item>
			<Item
				icon={PluginIcon}
				shortcut="L"
				disabled={isBusy}
				onClick={() => void reload()}
			>
				Reload MCP and skills
			</Item>
			<DropdownMenuSeparator />
			<Item
				icon={settledAt ? RestoreIcon : SettleIcon}
				shortcut={settledAt ? "B" : "S"}
				disabled={isBusy}
				onClick={() =>
					void attempt(api.thread.settle.mutate({ id, settled: !settledAt }))
				}
			>
				{settledAt ? "Bring back" : "Settle"}
			</Item>
			<Item
				icon={DeleteIcon}
				shortcut="D"
				variant="destructive"
				onClick={() => setAsking("delete")}
			>
				Delete
			</Item>
		</>
	);

	const dialogs = (
		<>
			<Dialog
				open={asking === "rename"}
				onOpenChange={close}
				title="Rename this Thread"
			>
				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						const name = String(
							new FormData(event.currentTarget).get("title"),
						).trim();
						close();
						if (name)
							void attempt(api.thread.rename.mutate({ id, title: name }));
					}}
				>
					<Input
						name="title"
						aria-label="Name"
						defaultValue={title}
						maxLength={200}
						onFocus={(event) => event.currentTarget.select()}
					/>
					<DialogFooter>
						<Button type="button" variant="ghost" onClick={close}>
							Cancel
						</Button>
						<Button type="submit">Rename</Button>
					</DialogFooter>
				</form>
			</Dialog>
			<Dialog
				open={asking === "delete"}
				onOpenChange={close}
				title={`Delete “${title}”?`}
				description={`${isBusy ? "Its agent stops. " : ""}The conversation, its sub-agents and its pictures are gone for good. What it changed in your Project stays. ${agent} may keep a copy in its own history on this PC.`}
			>
				<DialogFooter>
					<Button variant="ghost" disabled={isDeleting} onClick={close}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						loading={isDeleting}
						onClick={() => void remove()}
					>
						Delete
					</Button>
				</DialogFooter>
			</Dialog>
		</>
	);
	return { items, dialogs };
}

/** A right click on a Thread in the sidebar. */
export function ThreadContextMenu({
	thread,
	children,
}: {
	thread: QuietThread;
	children: React.ReactNode;
}) {
	const { items, dialogs } = useThreadMenu(thread);
	return (
		<>
			<ContextMenu>
				<ContextMenuTrigger>{children}</ContextMenuTrigger>
				<ContextMenuContent>{items}</ContextMenuContent>
			</ContextMenu>
			{dialogs}
		</>
	);
}
