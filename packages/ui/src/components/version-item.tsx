import { Icon } from "@kubyx-studio/ui/components/icon";
import { CheckIcon } from "@kubyx-studio/ui/lib/icons";
import type * as React from "react";

/** Roblox's versions end in a long build number that says nothing to people. */
const short = (version: string) => version.split(".").slice(0, 3).join(".");

/** A program the app works with: which version is here, and whether a newer one is out. */
function VersionItem({
	name,
	installed,
	latest,
	isOutdated,
	detail,
	children,
}: {
	name: string;
	/** `null` when it isn't known. */
	installed: string | null;
	latest: string | null;
	isOutdated: boolean;
	/** How to update it. Only shows when there's something to update. */
	detail?: React.ReactNode;
	/** A button. */
	children?: React.ReactNode;
}) {
	return (
		<div
			data-slot="version-item"
			className="flex min-h-13 items-center gap-4 py-2 pr-2.5 pl-4 text-sm"
		>
			<div className="min-w-0 flex-1">
				<p className="truncate">{name}</p>
				{isOutdated && detail && (
					<div className="text-soft flex items-center gap-1 text-xs">
						{detail}
					</div>
				)}
			</div>
			{children}
			<span className="text-muted-foreground shrink-0 text-xs tabular-nums">
				{installed && short(installed)}
			</span>
			<span className="flex w-27 shrink-0 items-center gap-1.5 text-xs">
				{isOutdated && latest ? (
					<span className="text-warning tabular-nums">
						{short(latest)} is out
					</span>
				) : installed && latest ? (
					<>
						<Icon icon={CheckIcon} size={14} className="text-success" />
						<span className="text-muted-foreground">Up to date</span>
					</>
				) : (
					<span className="text-soft">
						{installed ? "Couldn’t check" : "Not installed"}
					</span>
				)}
			</span>
		</div>
	);
}

export { VersionItem };
