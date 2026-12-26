import { type Overview, providers } from "@kubyx-studio/api/contract";
import type { PlanUsage } from "@kubyx-studio/ui/components/usage-breakdown";

/** The plans the app knows something about, Claude first. */
export const plansOf = (usage: Overview["usage"]): PlanUsage[] =>
	providers.flatMap((provider) => {
		const found = usage[provider];
		return found
			? {
					provider,
					plan: found.plan,
					windows: found.windows,
					resets: found.resets,
				}
			: [];
	});
