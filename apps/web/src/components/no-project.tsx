import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptySuggestion,
	EmptySuggestions,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { NewProjectIcon, PlaytestIcon } from "@kubyx-studio/ui/lib/icons";
import { useNavigate } from "@tanstack/react-router";
import { beginNewProject } from "@/new-project/draft";

/** The first thing anyone sees. */
export function NoProject() {
	const navigate = useNavigate();
	return (
		<Empty className="relative pb-20">
			<EmptyMedia icon={PlaytestIcon} />
			<EmptyHeader>
				<EmptyTitle>Start your first game</EmptyTitle>
				<EmptyDescription>
					A Project keeps one Roblox game together, in a folder on your PC. Pick
					one you already have, or make a new, empty one.
				</EmptyDescription>
			</EmptyHeader>
			<EmptySuggestions>
				<EmptySuggestion
					icon={NewProjectIcon}
					detail="A folder you have, a new one, or a game from Roblox"
					onClick={() => {
						beginNewProject();
						void navigate({ to: "/new" });
					}}
				>
					Add a game
				</EmptySuggestion>
			</EmptySuggestions>
		</Empty>
	);
}
