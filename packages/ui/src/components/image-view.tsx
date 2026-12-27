import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { CloseIcon, CopyIcon, SaveIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

type Picture = { src: string; name: string };
/** What the app does with a picture. Without it, there are no buttons for it. */
const PictureActions = React.createContext<{
	copy: (picture: Picture) => void;
	save: (picture: Picture) => void;
} | null>(null);
const PictureActionsProvider = PictureActions.Provider;

const MAX_ZOOM = 6;

/** How far a picture grows: to its real size, to the whole window, or at least to twice its size. */
function zoomOf(image: HTMLElement, natural: number) {
	const { offsetWidth: width, offsetHeight: height } = image;
	const fit = Math.min(window.innerWidth / width, window.innerHeight / height);
	return Math.min(MAX_ZOOM, Math.max(2, natural / width, fit));
}

/** The part under the pointer. At the edge of the window, it's the edge of the picture. */
function placeOf(
	image: HTMLElement,
	scale: number,
	pointer: { clientX: number; clientY: number },
) {
	const along = (size: number, room: number, at: number) =>
		(0.5 - at / room) * Math.max(0, size * scale - room);
	const x = along(image.offsetWidth, window.innerWidth, pointer.clientX);
	const y = along(image.offsetHeight, window.innerHeight, pointer.clientY);
	return `translate(${x}px, ${y}px) scale(${scale})`;
}

/** A picture that opens as large as the window allows. A click on it zooms in, and one beside it closes it. */
function ImageView({
	src,
	name,
	className,
}: {
	src: string;
	/** What it shows, for people who can't see it. */
	name: string;
	/** The size of the small one. */
	className?: string;
}) {
	const [isOpen, setIsOpen] = React.useState(false);
	const [transform, setTransform] = React.useState<string>();
	const scale = React.useRef(1);
	const picture = React.useRef<HTMLImageElement>(null);
	const actions = React.use(PictureActions);
	const isZoomed = transform !== undefined;
	const change = (open: boolean) => {
		setIsOpen(open);
		if (open) setTransform(undefined);
	};
	return (
		<DialogPrimitive.Root open={isOpen} onOpenChange={change}>
			<DialogPrimitive.Trigger
				data-slot="image-view"
				aria-label={`See ${name} in full size`}
				className={cn(
					"after:inset-ring-foreground/10 relative w-fit cursor-zoom-in overflow-hidden rounded-xl after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring",
					focusRing,
				)}
			>
				<img src={src} alt={name} className={cn("block", className)} />
			</DialogPrimitive.Trigger>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-[#0b0a0d]/85 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<DialogPrimitive.Popup
					initialFocus={false}
					onClick={(event) => {
						// It covers the whole window, so this is beside the picture.
						if (event.target === event.currentTarget) change(false);
					}}
					onPointerMove={(event) => {
						if (!isZoomed || !picture.current) return;
						setTransform(placeOf(picture.current, scale.current, event));
					}}
					className="ease-swift fixed inset-0 z-50 grid place-items-center overflow-hidden p-12 transition-opacity duration-200 outline-none data-ending-style:opacity-0 data-starting-style:opacity-0"
				>
					<DialogPrimitive.Title className="sr-only">
						{name}
					</DialogPrimitive.Title>
					<button
						type="button"
						aria-label={isZoomed ? "Zoom out" : "Zoom in"}
						onClick={(event) => {
							const image = picture.current;
							if (!image) return;
							if (isZoomed) {
								setTransform(undefined);
								return;
							}
							scale.current = zoomOf(image, image.naturalWidth);
							// From the keyboard, there's no pointer to follow.
							const pointer =
								event.detail === 0
									? {
											clientX: window.innerWidth / 2,
											clientY: window.innerHeight / 2,
										}
									: event;
							setTransform(placeOf(image, scale.current, pointer));
						}}
						style={{ transform }}
						className={cn(
							"ease-swift rounded-2xl transition-transform duration-200 outline-none",
							isZoomed ? "cursor-zoom-out" : "cursor-zoom-in",
						)}
					>
						<img
							ref={picture}
							src={src}
							alt={name}
							draggable={false}
							className="shadow-dialog block max-h-[calc(100vh-96px)] max-w-[calc(100vw-96px)] rounded-2xl"
						/>
					</button>
					<div className="absolute top-4 right-4 flex gap-2">
						{actions && (
							<>
								<Button
									variant="secondary"
									size="lg"
									onClick={() => actions.copy({ src, name })}
								>
									<Icon icon={CopyIcon} size={15} />
									Copy
								</Button>
								<Button
									variant="secondary"
									size="lg"
									onClick={() => actions.save({ src, name })}
								>
									<Icon icon={SaveIcon} size={15} />
									Save
								</Button>
							</>
						)}
						<DialogPrimitive.Close
							render={
								<Button variant="secondary" size="icon-lg" aria-label="Close" />
							}
						>
							<Icon icon={CloseIcon} size={16} />
						</DialogPrimitive.Close>
					</div>
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}

export { ImageView, PictureActionsProvider };
