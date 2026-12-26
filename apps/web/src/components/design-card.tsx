import type { Tag } from "@kubyx-studio/ui/components/image-chip";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useDesigns } from "@/lib/designs";
import { DesignPicture, thumbOf } from "./designs-page";

/** A Design that an agent put on a line of its own, with its picture. A click opens it beside the Thread, like any tag. */
function DesignCard({ id, label }: { id: string; label: string }) {
	const found = useDesigns();
	const design = found?.designs.find((one) => one.id === id);
	const isGone = found !== undefined && !design;
	return (
		<button
			type="button"
			disabled={isGone}
			data-tag={`design:${id}`}
			className={cn(
				"bg-card enabled:hover:bg-foreground/8 my-1 flex w-80 max-w-full items-center gap-3.5 rounded-2xl p-2 pr-4 text-left transition-colors duration-100 select-none enabled:cursor-pointer",
				focusRing,
			)}
		>
			<span className="w-28 shrink-0">
				{found && design ? (
					<DesignPicture path={thumbOf(found.files, design)} />
				) : (
					<span className="bg-foreground/4 block aspect-video rounded-xl" />
				)}
			</span>
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="text-foreground truncate text-sm font-medium">
					{design?.title ?? label}
				</span>
				<span className="text-muted-foreground line-clamp-2 text-xs">
					{isGone
						? "This Design is gone"
						: design?.about || "Open it beside the Thread"}
				</span>
			</span>
		</button>
	);
}

export const cardOf = ({ kind, id }: Tag, label: string) =>
	kind === "design" ? <DesignCard id={id} label={label} /> : null;
