import { Loading } from "@kubyx-studio/ui/components/loading";
import { useModels } from "@/lib/models-3d";
import { useProject } from "@/lib/overview";
import type { PanelState } from "@/lib/panel";
import { ModelView } from "./model-page";
import { ModelBrowser, NoModels } from "./models-page";

/** 3D models beside the Thread that makes them. */
export function ModelsSide({
	threadId,
	open,
	onOpen,
}: {
	threadId: string | null;
	open: PanelState["model"];
	onOpen: (open: PanelState["model"]) => void;
}) {
	const all = useModels();
	const project = useProject();
	if (!all || !project) return <Loading title="Opening the 3D models" />;
	const model = all.models.find(({ id }) => id === open?.id);
	if (model) {
		return (
			<ModelView
				key={model.id}
				model={model}
				files={all.files}
				projectId={project.id}
				place="panel"
				asked={open}
				onGone={() => onOpen({ group: model.group })}
			/>
		);
	}
	if (all.models.length === 0 && all.groups.length === 0) {
		return <NoModels canStart={false} />;
	}
	return (
		<div className="relative min-h-0 flex-1 overflow-y-auto p-4">
			<ModelBrowser
				key={open?.group ?? ""}
				isCompact
				all={all}
				projectId={project.id}
				group={open?.group ?? null}
				threadId={threadId}
				onGroup={(group) => onOpen({ group })}
				onModel={(id) => onOpen({ id })}
			/>
		</div>
	);
}
