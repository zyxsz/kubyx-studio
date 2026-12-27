import { providers } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { StudioIcon } from "@kubyx-studio/ui/lib/icons";
import { t } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import { providerLooks } from "@/lib/models";
import { useOverview } from "@/lib/overview";
import { useStudios } from "@/lib/studios";
import { Lead, Title } from "./parts";

const pages = {
	claude: "https://claude.com/claude-code",
	codex: "https://developers.openai.com/codex",
	gemini: "https://antigravity.google/product/antigravity-cli",
	studio: "https://create.roblox.com",
};

/** Which agents can be used right now, and whether Studio can. */
export function useHelpers() {
	const { signedIn } = useOverview();
	const studios = useStudios();
	return {
		claude: signedIn.claude === true,
		codex: signedIn.codex === true,
		gemini: signedIn.gemini === true,
		studio: Boolean(studios?.isInstalled && studios.isSignedIn !== false),
	};
}

/** What the app works with. It says what's missing, and never stops anyone. */
export function Helpers() {
	const { signedIn } = useOverview();
	const studios = useStudios();
	const [isChecking, setIsChecking] = React.useState(false);
	const all = [
		...providers.map((provider) => ({
			key: provider,
			name: providerLooks[provider].name,
			icon: providerLooks[provider].icon,
			isReady: signedIn[provider],
			missing: t(providerLooks[provider].signIn),
			page: pages[provider],
		})),
		{
			key: "studio",
			name: "Roblox Studio",
			icon: StudioIcon,
			isReady: studios
				? studios.isInstalled && studios.isSignedIn !== false
				: undefined,
			missing:
				studios?.isInstalled === false
					? t("Install it, and sign in once")
					: t("Open it once, and sign in"),
			page: pages.studio,
		},
	];
	const isAgentThere = providers.some((provider) => signedIn[provider]);
	return (
		<>
			<Title>Who builds with you</Title>
			<Lead>
				Claude, Codex and Gemini are the agents. One of them is enough, and you
				use the plan you already have. They build in Roblox Studio for you.
			</Lead>
			<ul className="flex w-full max-w-108 flex-col">
				{all.map(({ key, name, icon, isReady, missing, page }) => (
					<li
						key={key}
						className="border-divider flex min-h-16 items-center gap-3.5 border-b py-2.5 last:border-0"
					>
						<Icon icon={icon} size={19} className="shrink-0" />
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="text-sm font-medium">{name}</span>
							{isReady === false && (
								<span className="text-muted-foreground text-2sm text-pretty">
									{missing}
								</span>
							)}
						</span>
						{isReady === undefined ? (
							<span className="text-muted-foreground flex items-center gap-2 text-xs">
								<PixelIcon name="working" />
								Looking
							</span>
						) : isReady ? (
							<span className="flex items-center gap-2 text-xs">
								<PixelIcon name="done" />
								Ready
							</span>
						) : (
							<Button variant="secondary" onClick={() => openOutside(page)}>
								Get it
							</Button>
						)}
					</li>
				))}
			</ul>
			{all.some(({ isReady }) => isReady === false) && (
				<div className="text-soft text-2sm flex items-center gap-2">
					<Button
						variant="ghost"
						loading={isChecking}
						className="-ml-3"
						onClick={async () => {
							setIsChecking(true);
							await attempt(api.settings.checkProviders.mutate());
							setIsChecking(false);
						}}
					>
						Check again
					</Button>
					{!isAgentThere &&
						"Without an agent, you can look around, but nothing gets built."}
				</div>
			)}
		</>
	);
}
