import { Button } from "@kubyx-studio/ui/components/button";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import {
	PixelIcon,
	type PixelIconName,
} from "@kubyx-studio/ui/components/pixel-icon";
import { ArrowDownIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";

const tab = "glass-tab mx-2 -mb-3.5 rounded-t-[17px] pb-3.5 text-2sm";

/** Folds a question away, so the conversation behind it can be read before it's answered. */
function FoldButton({
	isOpen,
	onChange,
}: {
	isOpen: boolean;
	onChange: (isOpen: boolean) => void;
}) {
	const label = isOpen ? "Fold it away to read" : "Show the answers";
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={label}
			aria-expanded={isOpen}
			title={label}
			onClick={() => onChange(!isOpen)}
			className="-my-1"
		>
			<Icon
				icon={ArrowDownIcon}
				size={15}
				className={cn(
					"transition-transform duration-150",
					!isOpen && "rotate-180",
				)}
			/>
		</Button>
	);
}

/** Something that holds the Thread up, and the way out of it. It sits above the message box. */
function ComposerNotice({
	icon = "waiting",
	title,
	detail,
	className,
	children,
}: {
	icon?: PixelIconName;
	title: string;
	/** What happens next. */
	detail?: string;
	className?: string;
	/** One button. */
	children?: React.ReactNode;
}) {
	return (
		<div
			data-slot="composer-notice"
			role="status"
			className={cn(
				tab,
				"flex min-h-13 items-center gap-2.5 pr-2 pl-3.5",
				className,
			)}
		>
			<PixelIcon name={icon} />
			<p className="min-w-0 flex-1 truncate py-2.5">
				<span className="font-medium">{title}</span>
				{detail && <span className="text-muted-foreground ml-2">{detail}</span>}
			</p>
			{children}
		</div>
	);
}

/**
 * The agent asks before it does something. Name the action in the title, and list exactly what it affects inside.
 * Writing a message instead of answering tells the agent what to do differently.
 */
function ApprovalRequest({
	title,
	reason,
	onAllow,
	onAlwaysAllow,
	onDeny,
	className,
	children,
}: {
	/** A question that names the action: "Delete 3 old shop signs from Studio?" */
	title: string;
	/** Why the agent wants it. */
	reason?: string;
	onAllow: () => void;
	/** Leave this out for things that must be asked every time. */
	onAlwaysAllow?: () => void;
	onDeny: () => void;
	className?: string;
	/** ApprovalItems, or a CodeBlock with the command. */
	children?: React.ReactNode;
}) {
	return (
		<section
			data-slot="approval-request"
			aria-label={title}
			className={cn(tab, "px-3.5 pt-3", className)}
		>
			<div className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2.5">
				<PixelIcon name="needs-you" className="mt-0.5" />
				<div>
					<h3 className="text-sm font-medium">{title}</h3>
					{reason && (
						<p className="text-muted-foreground text-pretty">{reason}</p>
					)}
				</div>
			</div>
			{children && (
				<div className="mt-2.5 max-h-52 overflow-y-auto rounded-xl bg-black/24 inset-ring inset-ring-white/6">
					{children}
				</div>
			)}
			<div className="flex items-center gap-1.5 pt-2.5 pb-3">
				<Button variant="ghost" className="-ml-1.5" onClick={onDeny}>
					Don’t allow
				</Button>
				{onAlwaysAllow && (
					<Button variant="ghost" className="ml-auto" onClick={onAlwaysAllow}>
						Always allow in this Thread
					</Button>
				)}
				<Button className={cn(!onAlwaysAllow && "ml-auto")} onClick={onAllow}>
					Allow
				</Button>
			</div>
		</section>
	);
}

/** One thing the action affects. */
function ApprovalItem({
	icon,
	detail,
	children,
}: {
	icon: IconShape;
	/** Where it is. */
	detail?: string;
	children: React.ReactNode;
}) {
	return (
		<div
			data-slot="approval-item"
			className="border-divider flex h-8 items-center gap-2.5 px-3 not-first:border-t"
		>
			<Icon icon={icon} size={15} className="text-soft" />
			<span className="shrink-0">{children}</span>
			{detail && (
				<span className="text-soft min-w-0 truncate font-mono text-xs">
					{detail}
				</span>
			)}
		</div>
	);
}

/**
 * A question of the agent, with answers to choose from. Alt and a number chooses. In the message box a number is only a
 * number, because what's written there is the user's own answer. Enter answers while nothing is written.
 */
function QuestionRequest({
	question,
	options,
	isMulti = false,
	position,
	onAnswer,
	onSkip,
}: {
	question: string;
	options: { label: string; detail?: string }[];
	isMulti?: boolean;
	/** Which one it is, when there are more. */
	position?: { at: number; of: number };
	onAnswer: (answer: string) => void;
	onSkip: () => void;
}) {
	const [chosen, setChosen] = React.useState<number[]>([]);
	const [isOpen, setIsOpen] = React.useState(true);
	const section = React.useRef<HTMLElement>(null);
	const choose = (index: number) =>
		setChosen((before) =>
			!isMulti
				? [index]
				: before.includes(index)
					? before.filter((one) => one !== index)
					: [...before, index].sort((a, b) => a - b),
		);
	const answer = () => {
		if (chosen.length === 0) return;
		onAnswer(chosen.map((index) => options[index]?.label).join(", "));
	};
	const act = React.useRef({ choose, answer, isOpen });
	/** Something is chosen, so Enter has something to answer. */
	const isReady = React.useRef(false);
	React.useEffect(() => {
		act.current = { choose, answer, isOpen };
		isReady.current = chosen.length > 0 && isOpen;
	});
	React.useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.ctrlKey || event.metaKey) return;
			const target = event.target as HTMLElement;
			const dock = section.current?.closest("[data-slot=composer-dock]");
			// With several conversations on the screen, only the one that's being used listens.
			const isHere =
				dock?.contains(target) ||
				(target === document.body &&
					document.querySelectorAll("[data-slot=question-request]").length ===
						1);
			if (!isHere) return;
			const isWriting =
				target.isContentEditable || target.matches("input, textarea");
			// With Alt, some keyboards write another sign.
			const digit = event.altKey
				? event.code.match(/^(?:Digit|Numpad)([1-9])$/)?.[1]
				: isWriting
					? undefined
					: event.key;
			const index = Number(digit) - 1;
			// Nobody chooses what they can't see.
			if (options[index] && act.current.isOpen) act.current.choose(index);
			else if (
				event.key === "Enter" &&
				!event.altKey &&
				!event.shiftKey &&
				target.tagName !== "BUTTON" &&
				!(isWriting && target.textContent?.trim()) &&
				isReady.current
			)
				act.current.answer();
			else return;
			event.preventDefault();
			event.stopPropagation();
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [options]);
	return (
		<section
			ref={section}
			data-slot="question-request"
			aria-label={question}
			className={cn(tab, "px-2 pt-3")}
		>
			<div
				className={cn(
					"grid grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2.5 pl-1.5",
					!isOpen && "pb-2.5",
				)}
			>
				<PixelIcon name="needs-you" className="mt-0.5" />
				<h3
					title={isOpen ? undefined : question}
					className={cn(
						"text-sm font-medium",
						isOpen ? "text-pretty" : "truncate",
					)}
				>
					{question}
				</h3>
				<span className="flex items-start gap-1">
					{position && (
						<span className="text-soft pt-0.5 text-xs tabular-nums">
							{position.at} of {position.of}
						</span>
					)}
					<FoldButton isOpen={isOpen} onChange={setIsOpen} />
				</span>
			</div>
			{/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: both roles have a name. */}
			<div
				role={isMulti ? "group" : "radiogroup"}
				aria-label={question}
				hidden={!isOpen}
				className="mt-2 flex max-h-72 flex-col gap-0.5 overflow-y-auto [&[hidden]]:hidden"
			>
				{options.map(({ label, detail }, index) => {
					const isChosen = chosen.includes(index);
					return (
						// biome-ignore lint/a11y/useAriaPropsSupportedByRole: both roles can be checked.
						<button
							key={label}
							type="button"
							role={isMulti ? "checkbox" : "radio"}
							aria-checked={isChosen}
							onClick={() => choose(index)}
							className={cn(
								"hover:bg-foreground/5 focus-visible:outline-ring grid shrink-0 cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2.5 rounded-xl px-1.5 py-2 text-left transition-colors duration-100 focus-visible:outline-2",
								isChosen && "bg-foreground/8 hover:bg-foreground/8",
							)}
						>
							<span
								className={cn(
									"inset-ring-foreground/35 mt-0.5 grid size-4 place-items-center inset-ring-[1.5px]",
									isMulti ? "rounded-[5px]" : "rounded-full",
									isChosen && "bg-foreground inset-ring-foreground",
								)}
							>
								{isChosen && (
									<span
										className={cn(
											"bg-background size-1.5",
											isMulti ? "rounded-[1.5px]" : "rounded-full",
										)}
									/>
								)}
							</span>
							<span className="min-w-0">
								<span className="block font-medium text-pretty">{label}</span>
								{detail && (
									<span className="text-muted-foreground block text-xs text-pretty">
										{detail}
									</span>
								)}
							</span>
							<kbd className="bg-foreground/7 text-soft mt-px grid size-5 place-items-center rounded-md font-sans text-xs">
								{index + 1}
							</kbd>
						</button>
					);
				})}
			</div>
			<div
				hidden={!isOpen}
				className="flex items-center gap-1.5 px-1.5 pt-2 pb-3 [&[hidden]]:hidden"
			>
				<Button variant="ghost" className="-ml-1.5" onClick={onSkip}>
					Skip
				</Button>
				{options.length > 0 && (
					<span className="text-soft ml-auto pr-2 text-xs">
						Alt and a number chooses
					</span>
				)}
				{/* Without options, the answer is written below. */}
				{options.length > 0 && (
					<Button disabled={chosen.length === 0} onClick={answer}>
						{position && position.at < position.of ? "Next" : "Answer"}
					</Button>
				)}
			</div>
		</section>
	);
}

export {
	ApprovalItem,
	ApprovalRequest,
	ComposerNotice,
	FoldButton,
	QuestionRequest,
};
