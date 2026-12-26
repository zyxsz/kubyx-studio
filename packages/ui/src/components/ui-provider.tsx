import { TooltipProvider } from "@kubyx-studio/ui/components/tooltip";
import { playIconsOnHover } from "@kubyx-studio/ui/lib/play-once";
import { watchTabbing } from "@kubyx-studio/ui/lib/tabbing";
import { MotionConfig } from "motion/react";
import * as React from "react";

/** Put this once around the app. It shares tooltips' timing, respects Windows' animation setting, and lets icons move. */
function UiProvider({ children }: { children: React.ReactNode }) {
	React.useEffect(playIconsOnHover, []);
	React.useEffect(watchTabbing, []);
	return (
		<MotionConfig reducedMotion="user">
			<TooltipProvider>{children}</TooltipProvider>
		</MotionConfig>
	);
}

export { UiProvider };
