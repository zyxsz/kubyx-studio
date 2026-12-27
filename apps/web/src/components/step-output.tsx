import type { Attachment } from "@kubyx-studio/api/contract";
import { ImageView } from "@kubyx-studio/ui/components/image-view";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { attachmentUrl } from "@/lib/api";

/** What a tool said, as it said it. */
export function Output({
	children,
	className,
}: {
	children: string;
	className?: string;
}) {
	if (!children.trim()) return <Silent />;
	return (
		<pre
			className={cn(
				"bg-card text-muted-foreground max-h-60 overflow-auto rounded-lg px-3.5 py-2.5 font-mono text-xs/(--code-line) [overflow-wrap:anywhere] whitespace-pre-wrap select-text",
				className,
			)}
		>
			{children}
		</pre>
	);
}

/** An empty box would look like something went wrong. */
export const Silent = () => (
	<p className="text-soft py-0.5 text-xs">It ran, and said nothing.</p>
);

export function Pictures({ images }: { images: Attachment[] }) {
	return (
		<div className="flex flex-wrap gap-1.5">
			{images.map(({ id, name }) => (
				<ImageView
					key={id}
					src={attachmentUrl(id)}
					name={name}
					className={images.length === 1 ? "max-h-72 w-auto" : "h-32 w-auto"}
				/>
			))}
		</div>
	);
}
