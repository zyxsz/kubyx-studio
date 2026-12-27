import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PictureActionsProvider } from "@kubyx-studio/ui/components/image-view";
import {
	CodeIcon,
	CopyIcon,
	FolderIcon,
	SaveIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import {
	copyPicture,
	copyPicturePath,
	onPictureMenu,
	pictureAt,
	type ShownPicture,
	savePicture,
	showPictureFile,
} from "@/lib/pictures";

const actions = { copy: copyPicture, save: savePicture };

/** A right click on any picture of the app opens the same menu, and one that's open in full size has the buttons too. */
export function PictureMenu({ children }: { children: React.ReactNode }) {
	const [isOpen, setIsOpen] = React.useState(false);
	const [picture, setPicture] = React.useState<ShownPicture>();
	React.useEffect(
		() =>
			onPictureMenu((next) => {
				setPicture(next);
				setIsOpen(true);
			}),
		[],
	);
	React.useEffect(() => {
		const onMenu = (event: MouseEvent) => {
			const image = pictureAt(event);
			if (!image) return;
			event.preventDefault();
			event.stopPropagation();
			setPicture({
				src: image.src,
				name: image.alt,
				x: event.clientX,
				y: event.clientY,
			});
			setIsOpen(true);
		};
		// Before whatever the picture lies in opens a menu of its own.
		document.addEventListener("contextmenu", onMenu, true);
		return () => document.removeEventListener("contextmenu", onMenu, true);
	}, []);
	const anchor = React.useMemo(
		() => ({
			getBoundingClientRect: () =>
				new DOMRect(picture?.x ?? 0, picture?.y ?? 0, 0, 0),
		}),
		[picture],
	);
	const item = (
		label: string,
		icon: typeof CopyIcon,
		run: (picture: ShownPicture) => unknown,
		shortcut?: string,
	) => (
		<DropdownMenuItem
			shortcut={shortcut}
			onClick={() => picture && void run(picture)}
		>
			<Icon icon={icon} className="text-muted-foreground" />
			{label}
		</DropdownMenuItem>
	);
	return (
		<PictureActionsProvider value={actions}>
			{children}
			<DropdownMenu open={isOpen} onOpenChange={setIsOpen} modal={false}>
				<DropdownMenuContent anchor={anchor} sideOffset={2}>
					{item("Copy picture", CopyIcon, copyPicture, "C")}
					{item("Copy its path", CodeIcon, copyPicturePath, "P")}
					{item("Save to Downloads", SaveIcon, savePicture, "S")}
					{item("Show in its folder", FolderIcon, showPictureFile, "F")}
				</DropdownMenuContent>
			</DropdownMenu>
		</PictureActionsProvider>
	);
}
