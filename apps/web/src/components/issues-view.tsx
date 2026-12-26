import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import * as React from "react";

type View = "list" | "canvas";

const KEY = "issues-view";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => void listeners.delete(listener);
};
const read = () => localStorage.getItem(KEY) ?? "{}";

/** How the user last looked at a plan, or at all of them. A plan that was never switched looks like all of them. */
export function useIssuesView(planId?: string) {
	const saved = React.useSyncExternalStore(subscribe, read);
	const views: Record<string, View> = React.useMemo(
		() => JSON.parse(saved),
		[saved],
	);
	const view: View = (planId && views[planId]) || views.all || "list";
	const change = (next: View) => {
		localStorage.setItem(
			KEY,
			JSON.stringify({ ...views, [planId ?? "all"]: next }),
		);
		for (const listener of listeners) listener();
	};
	return [view, change] as const;
}

/** Switches between the list and the canvas, of one plan or of all of them. */
export function IssuesView({ planId }: { planId?: string }) {
	const [view, change] = useIssuesView(planId);
	return (
		<SegmentedControl<View>
			aria-label="How to show the issues"
			value={view}
			onValueChange={change}
		>
			<SegmentedControlItem value="list" className="px-3">
				List
			</SegmentedControlItem>
			<SegmentedControlItem value="canvas" className="px-3">
				Canvas
			</SegmentedControlItem>
		</SegmentedControl>
	);
}
