import {
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { NewThreadIcon } from "@kubyx-studio/ui/lib/icons";
import type { OpenFile } from "@/lib/open-file";
import { useThreads } from "@/lib/overview";

/** A file, some lines of it, or words the app wrote for the user. */
export type Asked = OpenFile | { text: string };
/** Into the open Thread, or a certain one. `null` is a new one. */
export type OnMention = (what: Asked, to?: string | null) => void;

const MOST = 8;

/** The menu that says which Thread something goes to. */
export function ThreadChoices({
	projectId,
	threadId,
	onChoose,
}: {
	projectId: string;
	threadId: string | null;
	onChoose: (to?: string | null) => void;
}) {
	const threads = useThreads();
	const current = threads.find(({ id }) => id === threadId);
	const others = threads
		.filter(
			(thread) =>
				thread.projectId === projectId &&
				thread.parentId === null &&
				thread.settledAt === null &&
				thread.id !== threadId,
		)
		.sort((a, b) => b.statusSince - a.statusSince)
		.slice(0, MOST);
	return (
		<DropdownMenuContent className="w-72" align="end">
			<DropdownMenuItem onClick={() => onChoose(null)}>
				<Icon icon={NewThreadIcon} className="text-muted-foreground" />
				New Thread
			</DropdownMenuItem>
			{current && (
				<>
					<DropdownMenuSeparator />
					<DropdownMenuGroup>
						<DropdownMenuLabel>Open Thread</DropdownMenuLabel>
						<DropdownMenuItem onClick={() => onChoose()}>
							<span className="truncate">{current.title}</span>
						</DropdownMenuItem>
					</DropdownMenuGroup>
				</>
			)}
			{others.length > 0 && (
				<>
					<DropdownMenuSeparator />
					<DropdownMenuGroup>
						<DropdownMenuLabel>
							{current ? "Other Threads" : "Threads"}
						</DropdownMenuLabel>
						{others.map(({ id, title }) => (
							<DropdownMenuItem key={id} onClick={() => onChoose(id)}>
								<span className="truncate">{title}</span>
							</DropdownMenuItem>
						))}
					</DropdownMenuGroup>
				</>
			)}
		</DropdownMenuContent>
	);
}
