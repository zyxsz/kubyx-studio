import type { StudioWindow } from "@kubyx-studio/api/contract";
import { tr } from "@kubyx-studio/ui/lib/language";

/** Whether scripts from the Project's files come into this Studio. */
export function RojoStatus({ studio }: { studio: StudioWindow }) {
	const { rojo, state } = studio;
	const isOpen = state === "ready" || state === "playing" || state === "asleep";
	if (!rojo || !isOpen) return null;
	if (rojo.state === "failed") {
		return (
			<span
				className="text-warning min-w-0 truncate"
				title={tr(rojo.problem ?? undefined)}
			>
				Rojo isn’t connected
			</span>
		);
	}
	return (
		<span className="text-soft shrink-0">
			{rojo.state === "connected"
				? "Rojo connected"
				: rojo.state === "connecting"
					? "Connecting Rojo"
					: "Rojo off"}
		</span>
	);
}
