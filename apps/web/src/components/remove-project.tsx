import type { Project } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { isBusy, useThreads } from "@/lib/overview";
import { useOpenProject } from "@/lib/use-open-project";

/** Asks before a Project leaves the app. Nothing of it is deleted, so it can always come back. */
export function RemoveProject({
	project,
	isOpen,
	onClose,
	onGone,
}: {
	project: Project;
	/** It's the one the app works with. */
	isOpen: boolean;
	onClose: () => void;
	onGone: () => void;
}) {
	const { id, name, path } = project;
	const working = useThreads().filter(
		(thread) => thread.projectId === id && isBusy(thread),
	).length;
	const openProject = useOpenProject();
	const navigate = useNavigate();
	const [isRemoving, setIsRemoving] = React.useState(false);
	const remove = async () => {
		setIsRemoving(true);
		const isGone = await attempt(
			api.project.remove.mutate({ id }).then(() => true),
		);
		setIsRemoving(false);
		if (!isGone) return;
		onClose();
		onGone();
		// Whatever is on the screen belonged to it.
		if (isOpen) void navigate({ to: "/" });
		notify({
			title: `“${name}” is out of Kubyx`,
			description: "Its folder is still on your PC, with everything in it.",
			action: {
				label: "Bring it back",
				onClick: () => void openProject(path),
			},
		});
	};
	return (
		<Dialog
			open
			onOpenChange={(open) => !open && !isRemoving && onClose()}
			title={`Remove “${name}” from Kubyx?`}
			description="No file is deleted. The folder stays on your PC, and its Threads, issues and playtests come back when you add it again."
		>
			{working > 0 && (
				<p className="text-warning text-pretty">
					{working === 1
						? "An agent is working in it, and stops."
						: `${working} agents are working in it, and stop.`}
				</p>
			)}
			<p
				title={path}
				className="text-muted-foreground bg-foreground/5 truncate rounded-xl px-3.5 py-2.5 text-xs"
			>
				{path}
			</p>
			<DialogFooter>
				<Button variant="ghost" disabled={isRemoving} onClick={onClose}>
					Cancel
				</Button>
				<Button loading={isRemoving} onClick={() => void remove()}>
					Remove
				</Button>
			</DialogFooter>
		</Dialog>
	);
}
