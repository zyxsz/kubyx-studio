import { Button } from "@kubyx-studio/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { WindowControls } from "@kubyx-studio/ui/components/window-controls";
import { AlertIcon } from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { windowActions } from "@/lib/desktop";

const LAST = "last-crash";

/** Shown when the interface breaks. The agents keep working, because they run in the server. */
export function CrashScreen({ error }: { error: unknown }) {
	React.useEffect(() => {
		// While developing, a live update can break the page once. Loading it again is enough.
		if (!import.meta.env.DEV) return;
		const last = Number(sessionStorage.getItem(LAST) ?? 0);
		sessionStorage.setItem(LAST, String(Date.now()));
		if (Date.now() - last > 10_000) window.location.reload();
	}, []);
	return (
		<div
			data-tauri-drag-region
			className="bg-background text-foreground relative flex h-dvh"
		>
			<WindowControls
				{...windowActions}
				className="absolute top-0 right-0 z-1"
			/>
			<Empty>
				<EmptyMedia icon={AlertIcon} />
				<EmptyHeader>
					<EmptyTitle>Something broke in this window</EmptyTitle>
					<EmptyDescription>
						Your Threads are safe, and agents that were working still are.
						Reload to continue.
					</EmptyDescription>
				</EmptyHeader>
				<Button size="lg" onClick={() => window.location.reload()}>
					Reload
				</Button>
				<p className="text-soft max-w-120 font-mono text-xs [overflow-wrap:anywhere] select-text">
					{error instanceof Error ? error.message : String(error)}
				</p>
			</Empty>
		</div>
	);
}
