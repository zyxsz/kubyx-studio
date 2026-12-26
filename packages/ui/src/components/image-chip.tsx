import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import {
	AssetIcon,
	CodeIcon,
	DesignIcon,
	ImageIcon,
	SkillIcon,
	WorkflowIcon,
} from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

function Chip({
	icon,
	className,
	children,
	...props
}: React.ComponentProps<"span"> & { icon: IconShape }) {
	return (
		<span
			className={cn(
				"bg-foreground/11 mx-px inline-flex items-center gap-1 rounded-md px-1.5 align-[-0.15em] text-[0.88em]/[1.55] font-medium",
				className,
			)}
			{...props}
		>
			<Icon icon={icon} size={13} className="text-muted-foreground" />
			{children}
		</span>
	);
}

/** Points at an attached image from inside the text. */
function ImageChip(props: React.ComponentProps<"span">) {
	return <Chip data-slot="image-chip" icon={ImageIcon} {...props} />;
}

/** A skill the agent should use, tagged inside the text. */
function SkillChip(props: React.ComponentProps<"span">) {
	return <Chip data-slot="skill-chip" icon={SkillIcon} {...props} />;
}

/** Something of the Project that a message can tag. */
export type Tag = {
	kind: "design" | "model" | "workflow" | "code";
	id: string;
};

const tags = {
	design: { icon: DesignIcon, open: "Open this Design" },
	model: { icon: AssetIcon, open: "Open this 3D model" },
	workflow: { icon: WorkflowIcon, open: "Open this workflow" },
	code: { icon: CodeIcon, open: "Open it in the editor" },
} as const;

export const isTag = (link: string) =>
	/^(design|model|workflow|code):/.test(link);

export function readTag(link: string): Tag | undefined {
	const [, kind, id] = link.match(/^(design|model|workflow|code):(.+)$/) ?? [];
	return kind && id ? { kind: kind as Tag["kind"], id } : undefined;
}

/** A Design, a 3D model, a workflow or code, tagged inside the text. In a message, the app opens it on a click. */
function TagChip({
	tag: { kind, id },
	canOpen = false,
	children,
}: {
	tag: Tag;
	canOpen?: boolean;
	children: React.ReactNode;
}) {
	const chip = (
		<Chip
			data-slot="tag-chip"
			icon={tags[kind].icon}
			className={
				canOpen
					? "group-hover/tag:bg-foreground/17 mx-0 transition-colors duration-100"
					: undefined
			}
		>
			{children}
		</Chip>
	);
	if (!canOpen) return chip;
	return (
		// It isn't a button element, because the browser leaves the words of those out when text is copied.
		// biome-ignore lint/a11y/useSemanticElements: see above.
		<span
			role="button"
			tabIndex={0}
			onKeyDown={(event) => {
				if (event.key === "Enter") event.currentTarget.click();
			}}
			data-tag={`${kind}:${id}`}
			title={tags[kind].open}
			className={cn(
				"group/tag mx-px inline cursor-pointer rounded-md",
				focusRing,
			)}
		>
			{chip}
		</span>
	);
}

export { ImageChip, SkillChip, TagChip };
