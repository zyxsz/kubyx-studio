import type { IssuePriority, Plan, PlanKind } from "@kubyx-studio/api/contract";
import { issuePriorities } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	issuePriorityLabels,
	PriorityMark,
} from "@kubyx-studio/ui/components/issue";
import { Picker, PickerOptions } from "@kubyx-studio/ui/components/picker";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useProject } from "@/lib/overview";
import { useWork } from "@/lib/work";

const NONE = "none";

export function PriorityPicker({
	value,
	onChange,
}: {
	value: IssuePriority;
	onChange: (priority: IssuePriority) => void;
}) {
	return (
		<Picker
			label={issuePriorityLabels[value]}
			mark={<PriorityMark key={value} priority={value} />}
			side="bottom"
		>
			<PickerOptions
				title="Priority"
				value={value}
				onValueChange={onChange}
				options={issuePriorities.map((priority) => ({
					value: priority,
					label: issuePriorityLabels[priority],
					media: <PriorityMark priority={priority} />,
				}))}
			/>
		</Picker>
	);
}

export function PlanPicker({
	value,
	onChange,
}: {
	value: string | null;
	onChange: (planId: string | null) => void;
}) {
	const { plans } = useWork();
	return (
		<Picker
			label={plans.find(({ id }) => id === value)?.title ?? "No plan"}
			side="bottom"
		>
			<PickerOptions
				title="Plan"
				value={value ?? NONE}
				onValueChange={(next) => onChange(next === NONE ? null : next)}
				options={[
					...plans.map(({ id, title, kind }) => ({
						value: id,
						label: title,
						detail: kind === "feature" ? "Feature" : "Plan",
					})),
					{ value: NONE, label: "No plan" },
				]}
			/>
		</Picker>
	);
}

/** Writes down one thing that has to be done. */
export function NewIssue({
	open,
	planId,
	onClose,
}: {
	open: boolean;
	/** Where it goes, unless the user chooses another one. */
	planId: string | null;
	onClose: () => void;
}) {
	const project = useProject();
	const [plan, setPlan] = React.useState(planId);
	const [priority, setPriority] = React.useState<IssuePriority>("none");
	return (
		<Dialog
			open={open}
			onOpenChange={onClose}
			title="New issue"
			className="w-130"
		>
			<form
				className="flex flex-col gap-3"
				onSubmit={async (event) => {
					event.preventDefault();
					const form = new FormData(event.currentTarget);
					const title = String(form.get("title")).trim();
					if (!title || !project) return;
					const made = await attempt(
						api.work.create.mutate({
							projectId: project.id,
							planId: plan,
							title,
							spec: String(form.get("spec")).trim(),
							priority,
						}),
					);
					if (made) onClose();
				}}
			>
				<Input
					name="title"
					autoFocus
					aria-label="Title"
					placeholder="What should be different?"
					maxLength={140}
				/>
				<Textarea
					name="spec"
					aria-label="Spec"
					placeholder="What you know about it: what’s wrong or wanted, and why. An agent can work out the rest."
					className="max-h-80 min-h-32 overflow-y-auto"
					maxLength={30_000}
				/>
				<div className="-ml-2.5 flex items-center">
					<PlanPicker value={plan} onChange={setPlan} />
					<PriorityPicker value={priority} onChange={setPriority} />
				</div>
				<DialogFooter>
					<Button type="button" variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button type="submit">Create</Button>
				</DialogFooter>
			</form>
		</Dialog>
	);
}

/** Makes a plan, or changes one. */
export function PlanDialog({
	open,
	plan,
	onClose,
}: {
	open: boolean;
	/** The one that changes. */
	plan?: Plan;
	onClose: () => void;
}) {
	const project = useProject();
	const navigate = useNavigate();
	const [kind, setKind] = React.useState<PlanKind>(plan?.kind ?? "work");
	return (
		<Dialog
			open={open}
			onOpenChange={onClose}
			title={plan ? "Edit the plan" : "New plan"}
			className="w-150"
		>
			<form
				className="flex flex-col gap-3"
				onSubmit={async (event) => {
					event.preventDefault();
					const form = new FormData(event.currentTarget);
					const title = String(form.get("title")).trim();
					if (!title || !project) return;
					const saved = await attempt(
						api.work.savePlan.mutate({
							projectId: project.id,
							id: plan?.id,
							title,
							kind,
							brief: String(form.get("brief")).trim(),
						}),
					);
					if (saved) onClose();
				}}
			>
				<SegmentedControl<PlanKind>
					aria-label="What it is"
					value={kind}
					onValueChange={setKind}
				>
					<SegmentedControlItem value="work" className="h-7 px-3.5">
						Plan
					</SegmentedControlItem>
					<SegmentedControlItem value="feature" className="h-7 px-3.5">
						Feature
					</SegmentedControlItem>
				</SegmentedControl>
				<Input
					name="title"
					autoFocus
					aria-label="Title"
					placeholder={kind === "feature" ? "Pet trading" : "Overnight fixes"}
					defaultValue={plan?.title}
					maxLength={120}
				/>
				<Textarea
					name="brief"
					aria-label="Brief"
					placeholder={
						kind === "feature"
							? "What it is and why. What has to exist first, and what it should work together with."
							: "The goal, how to go about it, and when it’s finished."
					}
					className="max-h-96 min-h-44 overflow-y-auto"
					defaultValue={plan?.brief}
					maxLength={20_000}
				/>
				<DialogFooter>
					{plan && (
						<Button
							type="button"
							variant="destructive-soft"
							className="mr-auto"
							title="Its issues stay, without a plan"
							onClick={async () => {
								onClose();
								await navigate({ to: "/issues" });
								await attempt(api.work.deletePlan.mutate({ id: plan.id }));
							}}
						>
							Delete, but keep the issues
						</Button>
					)}
					<Button type="button" variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button type="submit">{plan ? "Save" : "Create"}</Button>
				</DialogFooter>
			</form>
		</Dialog>
	);
}
