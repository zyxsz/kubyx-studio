import type { ModelWay } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog } from "@kubyx-studio/ui/components/dialog";
import { PixelLight } from "@kubyx-studio/ui/components/pixel-light";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	type AskedWay,
	askModelWay,
	useAskedWay,
	wayNames,
} from "@/lib/model-way";
import { wayIsKnown } from "@/new-project/draft";
import { LearnSwitch, WayPicker, wayShape } from "@/new-project/way-picker";
import { WorldView } from "@/welcome/world-view";

/** Changes how a Project makes its 3D models. The first time, that's a question on the page for new games. */
function WayDialog({ asked }: { asked: AskedWay }) {
	const { projectId, name, way: before, hasFiles } = asked;
	const navigate = useNavigate();
	const [chosen, setChosen] = React.useState(before);
	const [pointed, setPointed] = React.useState<ModelWay | null>(null);
	const [learn, setLearn] = React.useState(hasFiles && before === null);
	const [isSaving, setIsSaving] = React.useState(false);
	const close = () => askModelWay(null);
	const canSave = chosen && (chosen !== before || learn);
	const save = async () => {
		if (!chosen) return;
		setIsSaving(true);
		const done = await attempt(
			api.model.way.mutate({ id: projectId, way: chosen, learn }),
		);
		setIsSaving(false);
		if (!done) return;
		wayIsKnown(projectId);
		close();
		if (!done.threadId) return;
		const { threadId } = done;
		notify({
			title: "An agent looks at how models are made here",
			description: "It writes down what the next one needs to know.",
			action: {
				label: "Watch it",
				onClick: () =>
					void navigate({ to: "/threads/$threadId", params: { threadId } }),
			},
		});
	};
	return (
		<Dialog
			open
			onOpenChange={close}
			title="How should 3D models be made?"
			isBare
			initialFocus={false}
			className="h-150 w-250 flex-row overflow-hidden rounded-3xl"
		>
			<div className="relative w-[46%] shrink-0 bg-[#121115]">
				<PixelLight
					active
					sources={[
						{ type: "horizon", x: 0.5 },
						{ type: "pool", x: 0.5, y: 0.4 },
					]}
				/>
				<WorldView
					shape={wayShape(pointed ?? chosen)}
					cell={2}
					zoom={0.86}
					seconds={1.1}
					className="absolute inset-0"
				/>
			</div>
			<div className="flex min-w-0 flex-1 flex-col gap-5 p-7">
				<header className="flex flex-col gap-1.5 pr-8">
					<h2 className="text-2xl leading-tight font-medium tracking-tight text-balance">
						How should 3D models be made?
					</h2>
					<p className="text-muted-foreground text-pretty">
						{`Every agent follows this for new models in ${name}. You can change it at any time, also by telling an agent.`}
					</p>
				</header>
				<div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 py-1">
					<WayPicker value={chosen} onChange={setChosen} onPoint={setPointed} />
					{hasFiles && <LearnSwitch checked={learn} onChange={setLearn} />}
				</div>
				<footer className="flex justify-end gap-2">
					<Button variant="ghost" onClick={close}>
						{before ? "Cancel" : "Decide later"}
					</Button>
					<Button
						disabled={!canSave}
						loading={isSaving}
						onClick={() => void save()}
					>
						{chosen ? `Use ${wayNames[chosen]}` : "Pick one"}
					</Button>
				</footer>
			</div>
		</Dialog>
	);
}

/** Asks how a Project makes its 3D models, whenever something in the app wants to know. */
export function ModelWayDialog() {
	const asked = useAskedWay();
	return asked && <WayDialog key={asked.projectId} asked={asked} />;
}
