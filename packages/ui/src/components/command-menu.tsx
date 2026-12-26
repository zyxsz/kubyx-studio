import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { EnterIcon, SearchIcon } from "@kubyx-studio/ui/lib/icons";
import { swift } from "@kubyx-studio/ui/lib/motion";
import { motion } from "motion/react";
import * as React from "react";

type CommandItem = {
	id: string;
	label: string;
	icon: IconShape;
	/** Says more about it, beside the label. */
	detail?: string;
	/** Other words that find it. */
	keywords?: string;
	/** On the right, such as a status or a shortcut. */
	aside?: React.ReactNode;
	/** When it's in the list. By default, it's always there until a search doesn't match it. */
	show?: "searching" | "always";
	onSelect: () => void;
};

type CommandGroup = { title: string; items: CommandItem[] };

/** Every word has to be somewhere in the item, in any order. */
export function matchesCommand(item: CommandItem, query: string) {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (item.show === "always") return words.length > 0;
	if (words.length === 0) return item.show !== "searching";
	const text =
		`${item.label} ${item.detail ?? ""} ${item.keywords ?? ""}`.toLowerCase();
	return words.every((word) => text.includes(word));
}

/** Finds and does anything from the keyboard. */
function CommandMenu({
	open,
	onOpenChange,
	groups,
	query,
	onQueryChange,
	placeholder = "Search or do something",
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	groups: CommandGroup[];
	query: string;
	onQueryChange: (query: string) => void;
	placeholder?: string;
}) {
	const input = React.useRef<HTMLInputElement>(null);
	const [highlighted, setHighlighted] = React.useState<string>();
	const [height, setHeight] = React.useState<number>();
	const highlight = React.useId();

	const visible = React.useMemo(
		() =>
			groups
				.map(({ title, items }) => ({
					value: title,
					items: items.filter((item) => matchesCommand(item, query)),
				}))
				.filter(({ items }) => items.length > 0),
		[groups, query],
	);

	// The menu grows and shrinks with its results.
	const measure = React.useCallback((element: HTMLDivElement | null) => {
		if (!element) return;
		const resizes = new ResizeObserver(() => setHeight(element.offsetHeight));
		resizes.observe(element);
		return () => resizes.disconnect();
	}, []);

	return (
		<Dialog.Root
			open={open}
			onOpenChange={onOpenChange}
			onOpenChangeComplete={(isOpen) => {
				if (!isOpen) onQueryChange("");
			}}
		>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-[#0b0a0d]/55 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
				<Dialog.Popup
					data-slot="command-menu"
					initialFocus={input}
					className="bg-dialog text-popover-foreground shadow-dialog inset-ring-border ease-swift fixed top-[16vh] left-1/2 z-50 w-[min(640px,100vw-48px)] -translate-x-1/2 overflow-hidden rounded-[20px] inset-ring transition-[opacity,scale,translate] duration-200 outline-none data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-100 data-starting-style:-translate-y-2 data-starting-style:scale-98 data-starting-style:opacity-0"
				>
					<Dialog.Title className="sr-only">Command menu</Dialog.Title>
					<Autocomplete.Root
						open
						inline
						items={visible}
						filter={null}
						value={query}
						onValueChange={(value, { reason }) => {
							// Choosing an item doesn't write its name into the search.
							if (reason !== "item-press") onQueryChange(value);
						}}
						itemToStringValue={(item: CommandItem) => item.label}
						autoHighlight="always"
						keepHighlight
						onItemHighlighted={(item: CommandItem | undefined) =>
							setHighlighted(item?.id)
						}
					>
						<div className="border-border flex h-13 items-center gap-3 border-b px-4.5">
							<Icon icon={SearchIcon} size={17} className="text-soft" />
							<Autocomplete.Input
								ref={input}
								placeholder={placeholder}
								className="placeholder:text-soft text-md h-full min-w-0 flex-1 bg-transparent caret-white outline-none"
							/>
							<Kbd>Esc</Kbd>
						</div>
						<motion.div
							initial={false}
							animate={{ height }}
							transition={swift}
							className="overflow-hidden"
						>
							<div ref={measure}>
								<Autocomplete.Empty>
									<p className="text-muted-foreground px-4.5 py-10 text-center text-sm empty:hidden">
										Nothing matches “{query}”
									</p>
								</Autocomplete.Empty>
								<Autocomplete.List
									render={<motion.div layoutScroll />}
									className="flex max-h-[min(440px,56vh)] scroll-py-6 [scrollbar-width:none] flex-col overflow-y-auto overscroll-contain p-2 outline-none [mask:linear-gradient(transparent,#000_8px,#000_calc(100%-20px),transparent)] data-empty:p-0"
								>
									{(group: (typeof visible)[number]) => (
										<Autocomplete.Group
											key={group.value}
											items={group.items}
											className="not-first:mt-2"
										>
											<Autocomplete.GroupLabel className="text-soft px-2.5 pt-1 pb-1.5 text-xs">
												{group.value}
											</Autocomplete.GroupLabel>
											<Autocomplete.Collection>
												{(item: CommandItem) => (
													<Autocomplete.Item
														key={item.id}
														value={item}
														onClick={() => {
															onOpenChange(false);
															item.onSelect();
														}}
														className="group/command text-2sm relative isolate flex h-9.5 cursor-pointer items-center gap-3 rounded-[11px] px-2.5 outline-none select-none"
													>
														{highlighted === item.id && (
															<motion.span
																layoutId={highlight}
																transition={{ ...swift, duration: 0.14 }}
																className="bg-selected absolute inset-0 -z-1 rounded-[11px]"
															/>
														)}
														<Icon
															icon={item.icon}
															className="text-muted-foreground group-data-highlighted/command:text-foreground"
														/>
														<span className="max-w-[65%] min-w-0 shrink-0 truncate">
															{item.label}
														</span>
														{item.detail && (
															<span className="text-soft min-w-0 truncate text-xs">
																{item.detail}
															</span>
														)}
														<span className="text-soft ml-auto flex shrink-0 items-center gap-2.5 text-xs">
															{item.aside ?? (
																<Kbd className="invisible group-data-highlighted/command:visible">
																	<Icon icon={EnterIcon} size={11} />
																</Kbd>
															)}
														</span>
													</Autocomplete.Item>
												)}
											</Autocomplete.Collection>
										</Autocomplete.Group>
									)}
								</Autocomplete.List>
							</div>
						</motion.div>
					</Autocomplete.Root>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

export { type CommandGroup, type CommandItem, CommandMenu };
