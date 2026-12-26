import { type Provider, providers } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { LoadingLine } from "@kubyx-studio/ui/components/loading";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import {
	AssetIcon,
	CheckIcon,
	OpenOutsideIcon,
	PluginIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside, pickProgram } from "@/lib/desktop";
import { useBlender, whyNoBlender } from "@/lib/model-way";
import { providerLooks } from "@/lib/models";
import { useOverview } from "@/lib/overview";
import { type Update, UpdateDialog } from "./update-dialog";

const REPO = "https://github.com/EL4CTEO/rust-blender-mcp";

/** Which Blender agents use, and what lets them work inside of it. */
export function BlenderSettings() {
	const { settings } = useOverview();
	const { status, isLooking, look } = useBlender();
	const [running, setRunning] = React.useState<Update>();
	if (!status) return <LoadingLine>Looking for Blender</LoadingLine>;
	const { path, version, isChosen, mcp } = status;
	const problem = whyNoBlender(status);
	const use = async (blender: string) => {
		await attempt(api.settings.change.mutate({ blender }));
		await look();
	};
	const choose = async () => {
		const picked = await pickProgram("Choose blender.exe");
		if (picked) await use(picked);
	};
	const install = () =>
		setRunning({
			what: "blender-mcp",
			projectId: "",
			title: mcp.path
				? "Updating rust-blender-mcp"
				: "Installing rust-blender-mcp",
			command: `rust-blender-mcp ${mcp.latest ?? ""}`.trim(),
			folder: "",
		});
	const aboutOf = (provider: Provider) => {
		const names = mcp.names[provider];
		if (names.length > 1)
			return `${names.join(", ")}. One is enough, because each takes some of an agent’s context. You can turn one off under MCP servers.`;
		if (names.length === 1) return names[0];
		return mcp.isFromApp[provider]
			? "rust-blender-mcp, from the app. Only for agents in here, and only in Projects that use Blender."
			: "Nothing yet. Agents still can run scripts in Blender, but they work slower and can’t look in between.";
	};
	return (
		<>
			<SettingGroup title="Blender">
				<div className="flex flex-wrap items-center gap-4 p-4">
					<span className="bg-foreground/7 grid size-12 shrink-0 place-items-center rounded-2xl">
						<Icon icon={AssetIcon} size={22} />
					</span>
					<div className="min-w-0 flex-1">
						<p className="flex items-baseline gap-2">
							<span className="font-medium">Blender</span>
							{version && (
								<span className="text-muted-foreground text-xs tabular-nums">
									{version}
								</span>
							)}
							{!problem && (
								<Icon
									icon={CheckIcon}
									size={14}
									className="text-success self-center"
									aria-label="Agents can use it"
								/>
							)}
						</p>
						<p
							className="text-soft text-2sm truncate"
							title={path ?? undefined}
						>
							{path ?? "It wasn’t found on this PC."}
						</p>
						{path && problem && (
							<p className="text-warning text-xs">{problem}</p>
						)}
					</div>
					{problem && (
						<Button
							variant="ghost"
							className="gap-1.5"
							onClick={() => openOutside("https://www.blender.org/download/")}
						>
							Get Blender
							<Icon icon={OpenOutsideIcon} size={13} />
						</Button>
					)}
					<Button
						variant="secondary"
						loading={isLooking}
						onClick={() => void look()}
					>
						Look again
					</Button>
				</div>
				<SettingRow
					title="Another one"
					detail={
						isChosen
							? "You chose this one. Without that, the app takes the newest it finds."
							: settings.blender
								? "The one you chose isn’t there anymore, so the app took the newest it found."
								: "When Blender is somewhere unusual, or you have several."
					}
				>
					{settings.blender && (
						<Button variant="ghost" onClick={() => void use("")}>
							Find it by itself
						</Button>
					)}
					<Button variant="secondary" onClick={() => void choose()}>
						Choose
					</Button>
				</SettingRow>
			</SettingGroup>
			<SettingGroup
				title="How agents work in it"
				detail="An MCP server lets them change a running Blender step by step, and look at it."
			>
				{providers.map((provider) => (
					<SettingRow
						key={provider}
						title={
							<span className="flex items-center gap-2.5">
								<Icon icon={providerLooks[provider].icon} size={16} />
								{providerLooks[provider].name}
							</span>
						}
						detail={aboutOf(provider)}
					/>
				))}
				<div className="flex flex-wrap items-center gap-4 p-4">
					<span className="bg-foreground/7 grid size-12 shrink-0 place-items-center rounded-2xl">
						<Icon icon={PluginIcon} size={22} />
					</span>
					<div className="min-w-0 flex-1">
						<p className="flex flex-wrap items-baseline gap-x-2">
							<span className="font-medium">rust-blender-mcp</span>
							{mcp.installed && (
								<span className="text-muted-foreground text-xs tabular-nums">
									{mcp.installed}
								</span>
							)}
							{mcp.isOutdated && (
								<span className="text-warning text-xs tabular-nums">
									{mcp.latest} is out
								</span>
							)}
						</p>
						<p
							className="text-soft text-2sm truncate"
							title={mcp.path ?? undefined}
						>
							{mcp.path ?? "It isn’t installed yet."}
						</p>
					</div>
					<Button
						variant="ghost"
						className="gap-1.5"
						onClick={() =>
							openOutside(mcp.isOutdated ? `${REPO}/releases` : REPO)
						}
					>
						{mcp.isOutdated ? "What’s new" : "GitHub"}
						<Icon icon={OpenOutsideIcon} size={13} />
					</Button>
					{(!mcp.path || mcp.isOutdated) && (
						<Button disabled={problem !== null} onClick={install}>
							{mcp.path ? "Update" : "Install"}
						</Button>
					)}
				</div>
				{(!mcp.path || mcp.isOutdated) && (
					<p className="text-soft px-4 py-3 text-xs text-pretty">
						The app downloads it from GitHub, compares it with the published
						checksum, and adds its extension to Blender. Close Blender before
						that. Your own Claude Code and Codex settings stay as they are.
					</p>
				)}
			</SettingGroup>
			{running && (
				<UpdateDialog
					update={running}
					onClose={() => {
						setRunning(undefined);
						void look();
					}}
				/>
			)}
		</>
	);
}
