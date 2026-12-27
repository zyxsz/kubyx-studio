import {
	type FastshStatus,
	type Provider,
	providers,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { LoadingLine } from "@kubyx-studio/ui/components/loading";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import { Switch } from "@kubyx-studio/ui/components/switch";
import {
	CheckIcon,
	OpenOutsideIcon,
	TerminalIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import { providerLooks } from "@/lib/models";
import { type Update, UpdateDialog } from "./update-dialog";

const REPO = "https://github.com/QwinkleTee/fastsh";

/** What it's called outside this app. */
const outside: Record<Provider, string> = {
	claude: "Claude Code",
	codex: "Codex",
	gemini: "Antigravity",
};

function aboutOf(provider: Provider, status: FastshStatus) {
	const { name } = providerLooks[provider];
	if (!status.hasProvider[provider]) return `${name} isn’t signed in.`;
	if (!status.path) return "Install it first.";
	if (provider === "gemini" && status.isOn.gemini) {
		return "With Ask and Full Access. In Auto, Gemini runs commands itself, because it can only judge its own.";
	}
	return status.isConfigured[provider]
		? `You also set it up in ${outside[provider]} itself. The switch only counts inside this app.`
		: `Only inside this app. ${outside[provider]}’s own settings stay as they are.`;
}

/** The program that runs commands for agents: whether it's there, and who uses it. */
export function FastshSettings() {
	const [status, setStatus] = React.useState<FastshStatus>();
	const [running, setRunning] = React.useState<Update>();
	const load = React.useCallback(() => {
		void attempt(api.fastsh.status.query()).then(
			(found) => found && setStatus(found),
		);
	}, []);
	React.useEffect(load, [load]);
	if (!status) return <LoadingLine>Looking for fastsh</LoadingLine>;
	const { path, installed, latest, isOutdated, isManaged, isOn } = status;
	const use = async (provider: Provider, next: boolean) => {
		setStatus({ ...status, isOn: { ...isOn, [provider]: next } });
		await attempt(api.fastsh.use.mutate({ provider, isOn: next }));
		load();
	};
	const run = () =>
		setRunning({
			what: "fastsh",
			projectId: "",
			title: path ? "Updating fastsh" : "Installing fastsh",
			command: `fastsh ${latest ?? ""}`.trim(),
			folder: "",
		});
	return (
		<>
			<SettingGroup title="On this PC">
				<div className="flex items-center gap-4 p-4">
					<span className="bg-foreground/7 grid size-12 shrink-0 place-items-center rounded-2xl">
						<Icon icon={TerminalIcon} size={22} />
					</span>
					<div className="min-w-0 flex-1">
						<p className="flex flex-wrap items-baseline gap-x-2">
							<span className="font-medium">fastsh</span>
							{installed && (
								<span className="text-muted-foreground text-xs tabular-nums">
									{installed}
								</span>
							)}
							{isOutdated && (
								<span className="text-warning text-xs tabular-nums">
									{latest} is out
								</span>
							)}
							{path && !isOutdated && latest && (
								<Icon
									icon={CheckIcon}
									size={14}
									className="text-success self-center"
									aria-label="Up to date"
								/>
							)}
						</p>
						<p
							className="text-soft text-2sm truncate"
							title={path ?? undefined}
						>
							{path ?? "It isn’t installed yet."}
						</p>
					</div>
					<Button
						variant="ghost"
						className="gap-1.5"
						title="What it is, and what’s new"
						onClick={() => openOutside(isOutdated ? `${REPO}/releases` : REPO)}
					>
						{isOutdated ? "What’s new" : "GitHub"}
						<Icon icon={OpenOutsideIcon} size={13} />
					</Button>
					{(!path || (isOutdated && !isManaged)) && (
						<Button onClick={run}>{path ? "Update" : "Install"}</Button>
					)}
				</div>
				{(!path || isOutdated) && (
					<p className="text-soft px-4 py-3 text-xs text-pretty">
						{isManaged
							? "Scoop or winget put it on this PC, so update it there."
							: "The app downloads it from GitHub and compares it with the published checksum before it uses it. Agents that are working go on with what they have."}
					</p>
				)}
			</SettingGroup>
			<SettingGroup
				title="Who uses it"
				detail="Both also say what each command is for, and you see that instead of the command."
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
						detail={aboutOf(provider, status)}
					>
						<Switch
							aria-label={`fastsh for ${providerLooks[provider].name}`}
							checked={path !== null && isOn[provider]}
							disabled={!path}
							onCheckedChange={(next) => void use(provider, next)}
						/>
					</SettingRow>
				))}
			</SettingGroup>
			{running && (
				<UpdateDialog
					update={running}
					onClose={() => {
						setRunning(undefined);
						load();
					}}
				/>
			)}
		</>
	);
}
