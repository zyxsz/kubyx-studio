import { notify } from "@kubyx-studio/ui/components/sonner";
import { useNavigate } from "@tanstack/react-router";
import { api, attempt } from "./api";

/** Claude wrote things down about this game that other agents can't see yet. */
export const tellAboutNotes = (
	{ name, newNotes }: { name: string; newNotes: number },
	onLook: () => unknown,
) =>
	notify({
		title: `Claude already has ${newNotes} ${newNotes === 1 ? "note" : "notes"} about ${name}`,
		description: "Bring them over, and every agent knows them.",
		action: { label: "Look at it", onClick: () => void onLook() },
	});

/** Opens a Project the app knows. New ones come in on a page of their own. */
export function useOpenProject() {
	const navigate = useNavigate();
	return async (path: string) => {
		const project = await attempt(api.project.open.mutate({ path }));
		if (project) await navigate({ to: "/" });
	};
}
