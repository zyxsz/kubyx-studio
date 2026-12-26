import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import {
	DeleteIcon,
	EditIcon,
	MoreIcon,
	NewThreadIcon,
} from "@kubyx-studio/ui/lib/icons";
import preview from "#.storybook/preview";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuTrigger,
} from "./dropdown-menu";

const meta = preview.meta({
	title: "Base/Dropdown menu",
	component: DropdownMenu,
});

export const Default = meta.story({
	render: () => (
		<div className="h-60">
			<DropdownMenu defaultOpen modal={false}>
				<DropdownMenuTrigger
					render={<Button variant="ghost" size="icon" aria-label="More" />}
				>
					<Icon icon={MoreIcon} />
				</DropdownMenuTrigger>
				<DropdownMenuContent className="w-56">
					<DropdownMenuItem>
						<Icon icon={NewThreadIcon} className="text-muted-foreground" />
						New Thread
						<DropdownMenuShortcut>Ctrl N</DropdownMenuShortcut>
					</DropdownMenuItem>
					<DropdownMenuItem>
						<Icon icon={EditIcon} className="text-muted-foreground" />
						Rename
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem variant="destructive">
						<Icon icon={DeleteIcon} />
						Delete Thread
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	),
});
