import type { Settings } from "@kubyx-studio/api/contract";
import type * as React from "react";
import { api, attempt } from "@/lib/api";

export const changeSettings = (settings: Partial<Settings>) =>
	void attempt(api.settings.change.mutate(settings));

export function Setting({
	title,
	detail,
	children,
}: {
	title: string;
	detail?: string;
	children?: React.ReactNode;
}) {
	return (
		<div className="flex items-center justify-between gap-6">
			<div className="min-w-0">
				<p className="font-medium">{title}</p>
				{detail && (
					<p className="text-muted-foreground text-2sm text-pretty">{detail}</p>
				)}
			</div>
			{children}
		</div>
	);
}
