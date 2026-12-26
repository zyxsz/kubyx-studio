import { Button } from "@kubyx-studio/ui/components/button";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

/** The one thing to do next. Larger than in the app, because there's nothing else. */
export function MainButton({
	className,
	...props
}: React.ComponentProps<typeof Button>) {
	return (
		<Button
			className={cn("h-10 px-5.5 text-sm font-medium", className)}
			{...props}
		/>
	);
}

/** Something to choose from, with a line about it. */
export function Choice({
	title,
	detail,
	media,
	isChosen,
	className,
	children,
	...props
}: Omit<React.ComponentProps<"button">, "title"> & {
	title: React.ReactNode;
	detail?: React.ReactNode;
	media?: React.ReactNode;
	isChosen?: boolean;
}) {
	return (
		<button
			type="button"
			className={cn(
				"flex min-h-14 w-full cursor-pointer items-center gap-3.5 rounded-2xl bg-[#1f1e24]/90 px-4 py-2.5 text-left transition-[background-color,box-shadow] duration-150 hover:bg-[#2a2930] disabled:cursor-default disabled:opacity-60 disabled:hover:bg-[#1f1e24]/90",
				isChosen && "bg-[#34323b] hover:bg-[#34323b]",
				focusRing,
				className,
			)}
			{...props}
		>
			{media}
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="text-sm font-medium">{title}</span>
				{detail && (
					<span className="text-muted-foreground text-2sm text-pretty">
						{detail}
					</span>
				)}
			</span>
			{children}
		</button>
	);
}

/** Its words come out from behind blocks of pixels, one after the other. */
export const Title = ({
	children,
	className,
}: {
	children: string;
	className?: string;
}) => (
	<h1
		className={cn(
			"text-[calc(38px*var(--text-scale))] leading-[1.08] font-medium tracking-[-0.025em] text-balance",
			className,
		)}
	>
		{children.split(" ").map((word, index) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: the words of a title never move.
			<React.Fragment key={index}>
				{index > 0 && " "}
				<span
					className="welcome-word"
					style={{ "--word": index } as React.CSSProperties}
				>
					<span>{word}</span>
				</span>
			</React.Fragment>
		))}
	</h1>
);

export const Lead = ({ children }: { children: React.ReactNode }) => (
	<p className="text-muted-foreground max-w-108 text-base text-pretty">
		{children}
	</p>
);
