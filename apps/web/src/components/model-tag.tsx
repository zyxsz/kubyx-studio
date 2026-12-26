import type { Thread } from "@kubyx-studio/api/contract";
import { EffortMark } from "@kubyx-studio/ui/components/effort-mark";
import { useOverview } from "@/lib/overview";

/** The model an agent uses and how it runs, such as "GPT-6.3 Astra", its effort, and "Fast". */
export function ModelTag({
	agent: { model: id, effort, fast },
}: {
	agent: Pick<Thread, "model" | "effort" | "fast">;
}) {
	const model = useOverview().models.find((candidate) => candidate.id === id);
	return (
		<span className="inline-flex max-w-full min-w-0 items-center gap-1.5 align-bottom">
			<span className="truncate">{model?.name ?? id}</span>
			{(!model || model.efforts.length > 0) && (
				<EffortMark effort={effort} alive className="size-4 opacity-75" />
			)}
			{fast && <span className="shrink-0">Fast</span>}
		</span>
	);
}
