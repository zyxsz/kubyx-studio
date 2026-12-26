import { AnimatedValue } from "@kubyx-studio/ui/components/animated-value";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { ArrowDownIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import type * as React from "react";

type PickerOption<Value extends string> = {
	value: Value;
	label: string;
	icon?: IconShape;
	/** A picture instead of an icon, such as an EffortMark. */
	media?: React.ReactNode;
	/** Explains the choice in a second line. */
	detail?: string;
	disabled?: boolean;
};

/** A quiet pill that opens a menu, such as the model or the Access Mode. It grows and shrinks smoothly with its value. */
function Picker({
	icon,
	label,
	mark,
	detail,
	className,
	disabled,
	children,
	...menu
}: React.ComponentProps<typeof DropdownMenuContent> & {
	icon?: IconShape;
	/** The current value. */
	label: string;
	/** A second value as a picture. Its key has to change with it. */
	mark?: React.ReactElement;
	/** Another, quieter value, such as "Fast". */
	detail?: string;
	disabled?: boolean;
}) {
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger
				disabled={disabled}
				render={
					<Button
						variant="ghost"
						className={cn(
							"text-foreground data-disabled:text-faint gap-[7px] px-2.5",
							className,
						)}
					/>
				}
			>
				<AnimatedValue
					id={`${label} ${mark?.key ?? ""} ${detail ?? ""}`}
					className="gap-[7px]"
				>
					{icon && (
						<Icon
							icon={icon}
							size={15}
							className={disabled ? undefined : "text-muted-foreground"}
						/>
					)}
					{label}
					{mark}
					{detail && (
						<span className="text-muted-foreground font-normal">{detail}</span>
					)}
				</AnimatedValue>
				<Icon
					icon={ArrowDownIcon}
					size={13}
					className="text-soft ease-swift transition-[rotate] duration-200 in-data-popup-open:rotate-180"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent side="top" {...menu}>
				{children}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** One group of choices inside a Picker. */
function PickerOptions<Value extends string>({
	title,
	options,
	value,
	onValueChange,
}: {
	title: string;
	options: readonly PickerOption<Value>[];
	value: Value;
	onValueChange: (value: Value) => void;
}) {
	return (
		<DropdownMenuGroup>
			<DropdownMenuLabel>{title}</DropdownMenuLabel>
			<DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
				{options.map((option) => (
					<DropdownMenuRadioItem
						key={option.value}
						value={option.value}
						disabled={option.disabled}
						closeOnClick
						icon={option.icon}
						media={option.media}
						detail={option.detail}
					>
						{option.label}
					</DropdownMenuRadioItem>
				))}
			</DropdownMenuRadioGroup>
		</DropdownMenuGroup>
	);
}

/** A second choice inside a Picker, in a menu of its own. The row shows the current value. */
function PickerSubmenu<Value extends string>({
	icon,
	...options
}: React.ComponentProps<typeof PickerOptions<Value>> & { icon?: IconShape }) {
	const chosen = options.options.find(({ value }) => value === options.value);
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger
				value={
					chosen && (
						<span className="flex items-center gap-2">
							{chosen.media}
							{chosen.label}
						</span>
					)
				}
			>
				{icon && <Icon icon={icon} className="text-muted-foreground" />}
				{options.title}
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent>
				<PickerOptions {...options} />
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}

export { Picker, type PickerOption, PickerOptions, PickerSubmenu };
