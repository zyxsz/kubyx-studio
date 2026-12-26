import { notify } from "@kubyx-studio/ui/components/sonner";
import { useNavigate } from "@tanstack/react-router";
import { api, attempt } from "./api";
import { pickFolder } from "./desktop";
import { askModelWay } from "./model-way";

/** Opens a Project the app knows, or lets the user pick a folder. */
export function useOpenProject() {
	const navigate = useNavigate();
	return async (known?: string) => {
		const path = known ?? (await attempt(pickFolder()));
		if (!path) return;
		const project = await attempt(api.project.open.mutate({ path }));
		if (!project) return;
		await navigate({ to: "/" });
		if (project.asksModelWay) {
			const { id: projectId, name, hasFiles } = project;
			askModelWay({ projectId, name, way: null, hasFiles });
		}
		if (!project.newNotes) return;
		notify({
			title: `Claude already has ${project.newNotes} ${project.newNotes === 1 ? "note" : "notes"} about ${project.name}`,
			description: "Bring them over, and every agent knows them.",
			action: {
				label: "Look at it",
				onClick: () => void navigate({ to: "/memory" }),
			},
		});
	};
}
