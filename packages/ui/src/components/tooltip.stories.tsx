import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Kbd } from "@kubyx-studio/ui/components/kbd";
import { PlaytestIcon, SidebarIcon } from "@kubyx-studio/ui/lib/icons";
import preview from "#.storybook/preview";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

const meta = preview.meta({ title: "Base/Tooltip", component: Tooltip });

export const Default = meta.story({
	render: () => (
		<div className="flex gap-3 p-16">
			<Tooltip>
				<TooltipTrigger
					render={
						<Button variant="ghost" size="icon" aria-label="Hide sidebar" />
					}
				>
					<Icon icon={SidebarIcon} />
				</TooltipTrigger>
				<TooltipContent>
					Hide sidebar <Kbd plain>Ctrl B</Kbd>
				</TooltipContent>
			</Tooltip>
			<Tooltip defaultOpen>
				<TooltipTrigger
					render={
						<Button
							variant="ghost"
							size="icon"
							aria-label="Playtest"
							disabled
							focusableWhenDisabled
						/>
					}
				>
					<Icon icon={PlaytestIcon} />
				</TooltipTrigger>
				<TooltipContent side="right">Connect Studio to playtest</TooltipContent>
			</Tooltip>
		</div>
	),
});
