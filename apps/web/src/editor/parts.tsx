import { Button } from "@kubyx-studio/ui/components/button";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { cn } from "@kubyx-studio/ui/lib/utils";

export const sizeOf = (bytes: number) =>
	bytes < 1024
		? `${bytes} bytes`
		: bytes < 1024 ** 2
			? `${Math.round(bytes / 1024)} KB`
			: `${(bytes / 1024 ** 2).toFixed(1)} MB`;

export function IconButton({
	icon,
	label,
	shortcut,
	isOn,
	onClick,
	className,
}: {
	icon: IconShape;
	label: string;
	shortcut?: string;
	isOn?: boolean;
	onClick: () => void;
	className?: string;
}) {
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={label}
			aria-pressed={isOn}
			title={shortcut ? `${label} (${shortcut})` : label}
			onClick={onClick}
			className={cn(
				"aria-pressed:bg-selected aria-pressed:text-foreground",
				className,
			)}
		>
			<Icon icon={icon} size={15} />
		</Button>
	);
}
