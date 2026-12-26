import { type MemoryDraft, memoryKinds } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { MemoryDraftItem } from "@kubyx-studio/ui/components/memory-item";
import {
	Page,
	PageHeader,
	PageSection,
} from "@kubyx-studio/ui/components/page";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useMemory } from "@/lib/memory";
import { useProject } from "@/lib/overview";
import { kindNames } from "./memory-page";

const toggled = (all: Set<string>, id: string, isIn: boolean) => {
	const next = new Set(all);
	if (isIn) next.add(id);
	else next.delete(id);
	return next;
};

/** What an agent made out of Claude's notes. The user decides what's saved. */
export function MemoryReview() {
	const id = useProject()?.id;
	const sync = useMemory()?.sync;
	const navigate = useNavigate();
	const [draft, setDraft] = React.useState<MemoryDraft>();
	const [without, setWithout] = React.useState(new Set<string>());
	const [restored, setRestored] = React.useState(new Set<string>());
	const [isSaving, setIsSaving] = React.useState(false);
	const [isLeaving, setIsLeaving] = React.useState(false);
	const goBack = () => void navigate({ to: "/memory" });
	// The agent may still improve it while the user looks.
	const version = sync && `${sync.kept} ${sync.dropped} ${sync.covered}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above.
	React.useEffect(() => {
		if (!id) return;
		void attempt(api.memory.draft.query({ id })).then((found) => {
			if (found) setDraft(found);
		});
	}, [id, version]);
	if (!id || !draft) return <Loading title="Opening the suggestions" />;
	const count = draft.memories.length - without.size + restored.size;
	const save = async () => {
		setIsSaving(true);
		const isSaved = await attempt(
			api.memory.accept
				.mutate({ id, without: [...without], restored: [...restored] })
				.then(() => true),
		);
		setIsSaving(false);
		if (!isSaved) return;
		notify({
			kind: "success",
			title: `${count} ${count === 1 ? "memory" : "memories"} saved`,
			description: "Every agent that starts in this Project knows them now.",
		});
		goBack();
	};
	return (
		<Page>
			<PageHeader
				back={{ label: "Memory", onClick: goBack }}
				title="Look at the suggestions"
				detail="Uncheck what agents shouldn’t remember. You can change every memory later."
			>
				<Button
					variant="ghost"
					disabled={isSaving}
					onClick={() => setIsLeaving(true)}
				>
					Discard
				</Button>
				<Button
					loading={isSaving}
					disabled={count === 0}
					onClick={() => void save()}
				>
					Save {count}
				</Button>
			</PageHeader>
			{memoryKinds.map((kind) => {
				const list = draft.memories.filter((memory) => memory.kind === kind);
				return (
					list.length > 0 && (
						<PageSection
							key={kind}
							title={kindNames[kind].many}
							count={list.length}
							detail={kindNames[kind].detail}
						>
							{list.map((memory) => (
								<MemoryDraftItem
									key={memory.id}
									title={memory.title}
									text={`${memory.text}\n\n*From: ${memory.from.join(", ")}*`}
									aside={
										memory.page
											? "Changes one you have"
											: memory.from.length > 1
												? `${memory.from.length} notes`
												: undefined
									}
									checked={!without.has(memory.id)}
									onCheckedChange={(isKept) =>
										setWithout(toggled(without, memory.id, !isKept))
									}
								/>
							))}
						</PageSection>
					)
				);
			})}
			{draft.dropped.length > 0 && (
				<PageSection
					title="Left out"
					count={draft.dropped.length}
					detail="Check one to keep it word for word"
				>
					{draft.dropped.map(({ from, reason }) => (
						<MemoryDraftItem
							key={from}
							title={from.replaceAll("-", " ")}
							text={reason}
							checked={restored.has(from)}
							onCheckedChange={(isKept) =>
								setRestored(toggled(restored, from, isKept))
							}
							isLeftOut
						/>
					))}
				</PageSection>
			)}
			<Dialog
				open={isLeaving}
				onOpenChange={setIsLeaving}
				title="Discard the suggestions?"
				description="Claude’s own notes stay, so you can start over. That uses your Claude limit again."
			>
				<DialogFooter>
					<Button variant="ghost" onClick={() => setIsLeaving(false)}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						onClick={() => {
							setIsLeaving(false);
							void attempt(api.memory.discard.mutate({ id })).then(goBack);
						}}
					>
						Discard
					</Button>
				</DialogFooter>
			</Dialog>
		</Page>
	);
}
