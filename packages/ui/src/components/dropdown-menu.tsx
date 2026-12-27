import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { ScrollArea } from "@kubyx-studio/ui/components/scroll-area";
import { ArrowRightIcon, CheckIcon } from "@kubyx-studio/ui/lib/icons";
import { floatingMotion } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

/** A letter that an open menu's item has runs it, instead of only moving to it. */
function runShortcut(event: React.KeyboardEvent<HTMLElement>) {
	if (event.ctrlKey || event.altKey || event.metaKey) return;
	if (!/^[a-z]$/i.test(event.key)) return;
	const item = event.currentTarget.querySelector<HTMLElement>(
		`[data-shortcut="${event.key.toLowerCase()}"]:not([data-disabled])`,
	);
	if (!item) return;
	event.preventDefault();
	event.stopPropagation();
	item.click();
}

const itemStyle =
	"relative flex min-h-8 cursor-pointer select-none data-disabled:cursor-default items-center gap-2.5 rounded-lg px-2.5 text-2sm outline-none data-disabled:text-faint data-highlighted:bg-selected";

function DropdownMenu(props: MenuPrimitive.Root.Props) {
	return <MenuPrimitive.Root {...props} />;
}

function DropdownMenuTrigger(props: MenuPrimitive.Trigger.Props) {
	return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

function DropdownMenuContent({
	align = "start",
	alignOffset = 0,
	side = "bottom",
	sideOffset = 6,
	anchor,
	className,
	children,
	...props
}: MenuPrimitive.Popup.Props &
	Pick<
		MenuPrimitive.Positioner.Props,
		"align" | "alignOffset" | "side" | "sideOffset" | "anchor"
	>) {
	return (
		<MenuPrimitive.Portal>
			<MenuPrimitive.Positioner
				className="isolate z-50 outline-none"
				anchor={anchor}
				align={align}
				alignOffset={alignOffset}
				side={side}
				sideOffset={sideOffset}
			>
				<MenuPrimitive.Popup
					data-slot="dropdown-menu-content"
					onKeyDownCapture={runShortcut}
					className={cn(
						"bg-popover text-popover-foreground shadow-float inset-ring-border flex max-h-(--available-height) min-w-48 flex-col overflow-hidden rounded-2xl inset-ring outline-none",
						floatingMotion,
						className,
					)}
					{...props}
				>
					<ScrollArea>
						<div className="flex flex-col gap-0.5 p-1.5">{children}</div>
					</ScrollArea>
				</MenuPrimitive.Popup>
			</MenuPrimitive.Positioner>
		</MenuPrimitive.Portal>
	);
}

function DropdownMenuGroup(props: MenuPrimitive.Group.Props) {
	return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuLabel({
	className,
	...props
}: MenuPrimitive.GroupLabel.Props) {
	return (
		<MenuPrimitive.GroupLabel
			data-slot="dropdown-menu-label"
			className={cn("text-soft px-2.5 pt-1.5 pb-1 text-xs", className)}
			{...props}
		/>
	);
}

function DropdownMenuItem({
	className,
	variant = "default",
	shortcut,
	children,
	...props
}: MenuPrimitive.Item.Props & {
	variant?: "default" | "destructive";
	/** One letter that runs it while the menu is open. */
	shortcut?: string;
}) {
	return (
		<MenuPrimitive.Item
			data-slot="dropdown-menu-item"
			className={cn(
				itemStyle,
				variant === "destructive" &&
					"text-destructive data-highlighted:bg-destructive/12",
				className,
			)}
			data-shortcut={shortcut?.toLowerCase()}
			aria-keyshortcuts={shortcut}
			{...props}
		>
			{children}
			{shortcut && (
				<Kbd plain className="ml-auto pl-6">
					{shortcut}
				</Kbd>
			)}
		</MenuPrimitive.Item>
	);
}

function DropdownMenuCheckboxItem({
	className,
	children,
	...props
}: MenuPrimitive.CheckboxItem.Props) {
	return (
		<MenuPrimitive.CheckboxItem
			data-slot="dropdown-menu-checkbox-item"
			className={cn(itemStyle, "pr-9", className)}
			{...props}
		>
			{children}
			<MenuPrimitive.CheckboxItemIndicator className="absolute right-2.5">
				<Icon icon={CheckIcon} className="text-lavender" />
			</MenuPrimitive.CheckboxItemIndicator>
		</MenuPrimitive.CheckboxItem>
	);
}

function DropdownMenuRadioGroup(props: MenuPrimitive.RadioGroup.Props) {
	return (
		<MenuPrimitive.RadioGroup
			data-slot="dropdown-menu-radio-group"
			className="flex flex-col gap-0.5"
			{...props}
		/>
	);
}

/** One choice. `detail` explains it in a second line. */
function DropdownMenuRadioItem({
	className,
	children,
	icon,
	media,
	detail,
	...props
}: MenuPrimitive.RadioItem.Props & {
	icon?: IconShape;
	/** A picture instead of an icon. */
	media?: React.ReactNode;
	detail?: React.ReactNode;
}) {
	return (
		<MenuPrimitive.RadioItem
			data-slot="dropdown-menu-radio-item"
			className={cn(
				itemStyle,
				"group/item pr-10",
				detail && "items-start py-2",
				className,
			)}
			{...props}
		>
			{icon && (
				<Icon
					icon={icon}
					className={cn(
						"text-muted-foreground group-data-checked/item:text-foreground shrink-0",
						detail && "mt-px",
					)}
				/>
			)}
			{media && <span className="shrink-0 pt-px">{media}</span>}
			<span className="flex min-w-0 flex-col">
				<span>{children}</span>
				{detail && (
					<span className="text-muted-foreground text-xs">{detail}</span>
				)}
			</span>
			<MenuPrimitive.RadioItemIndicator className="absolute right-3 self-center">
				<Icon icon={CheckIcon} className="text-lavender" />
			</MenuPrimitive.RadioItemIndicator>
		</MenuPrimitive.RadioItem>
	);
}

function DropdownMenuSub(props: MenuPrimitive.SubmenuRoot.Props) {
	return <MenuPrimitive.SubmenuRoot {...props} />;
}

/** Opens another menu beside this one. `value` shows what's chosen in it. */
function DropdownMenuSubTrigger({
	className,
	children,
	value,
	...props
}: MenuPrimitive.SubmenuTrigger.Props & { value?: React.ReactNode }) {
	return (
		<MenuPrimitive.SubmenuTrigger
			data-slot="dropdown-menu-sub-trigger"
			className={cn(itemStyle, "data-popup-open:bg-selected", className)}
			{...props}
		>
			{children}
			{value && (
				<span className="text-muted-foreground ml-auto pl-6">{value}</span>
			)}
			<Icon
				icon={ArrowRightIcon}
				size={14}
				className={cn("text-muted-foreground", value ? "-ml-1" : "ml-auto")}
			/>
		</MenuPrimitive.SubmenuTrigger>
	);
}

function DropdownMenuSubContent({
	side = "right",
	sideOffset = 10,
	alignOffset = -6,
	...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
	return (
		<DropdownMenuContent
			side={side}
			sideOffset={sideOffset}
			alignOffset={alignOffset}
			{...props}
		/>
	);
}

function DropdownMenuSeparator({
	className,
	...props
}: MenuPrimitive.Separator.Props) {
	return (
		<MenuPrimitive.Separator
			data-slot="dropdown-menu-separator"
			className={cn("bg-border -mx-1.5 my-1 h-px shrink-0", className)}
			{...props}
		/>
	);
}

function DropdownMenuShortcut({
	className,
	...props
}: React.ComponentProps<"span">) {
	return (
		<span
			data-slot="dropdown-menu-shortcut"
			className={cn("text-soft ml-auto pl-6 text-xs", className)}
			{...props}
		/>
	);
}

export {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
};
