import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { CopyIcon } from "@kubyx-studio/ui/lib/icons";

export function CopyButton({ value, label }: { value: string; label: string }) {
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label={`Copy the ${label}`}
			onClick={() =>
				void navigator.clipboard
					.writeText(value)
					.then(() => notify({ title: "Copied" }))
			}
		>
			<Icon icon={CopyIcon} size={13} />
		</Button>
	);
}
