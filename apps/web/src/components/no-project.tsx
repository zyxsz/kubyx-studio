import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptySuggestion,
	EmptySuggestions,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { OpenFolderIcon, PlaytestIcon } from "@kubyx-studio/ui/lib/icons";
import { askBringGame } from "@/lib/bring-game";
import { useOpenProject } from "@/lib/use-open-project";

/** The first thing anyone sees. */
export function NoProject() {
	const openProject = useOpenProject();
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
					icon={OpenFolderIcon}
					detail="Agents work on the files inside it"
					onClick={() => void openProject()}
				>
					Open a folder
				</EmptySuggestion>
				<EmptySuggestion
					icon={PlaytestIcon}
					detail="An agent copies it into files, and puts them in order"
					onClick={() => askBringGame()}
				>
					Bring a game from Roblox
				</EmptySuggestion>
			</EmptySuggestions>
		</Empty>
	);
}
