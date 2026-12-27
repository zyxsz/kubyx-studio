import {
	type McpServer,
	type Provider,
	providers,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { SettingGroup } from "@kubyx-studio/ui/components/rail-dialog";
import {
	SegmentedControl,
	SegmentedControlItem,
} from "@kubyx-studio/ui/components/segmented-control";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { StepThinking } from "@kubyx-studio/ui/components/step";
import { Switch } from "@kubyx-studio/ui/components/switch";
import { OpenOutsideIcon } from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import { providerLooks } from "@/lib/models";
import { useOverview, useProject } from "@/lib/overview";
import { changeSettings } from "./settings-parts";

const sources: { source: McpServer["source"]; title: string }[] = [
	{ source: "personal", title: "Yours" },
	{ source: "project", title: "This Project’s" },
	{ source: "plugin", title: "From plugins" },
	{ source: "connector", title: "Connectors of your account" },
	{ source: "built-in", title: "Built in" },
];

/** "plugin:design:slack" as "slack, design". */
function labelOf({ name, source }: McpServer) {
	if (source === "connector")
		return { title: name.replace(/^claude\.ai /, "") };
	const [, plugin, server] = name.match(/^plugin:([^:]+):(.+)$/) ?? [];
	return { title: server ?? name, plugin };
}

const aboutOf = ({
	tools,
	problem,
	isReplaced,
	isFastsh,
	isFromApp,
}: McpServer) =>
	isFastsh
		? "It has its own page in the settings"
		: isFromApp
			? "From the app, only in Projects that use Blender"
			: isReplaced
				? "The app’s own Studio tools take its place"
				: problem === "sign-in"
					? "Not signed in"
					: problem === "failed"
						? "Doesn’t start"
						: tools !== undefined
							? `${tools} ${tools === 1 ? "tool" : "tools"}`
							: undefined;

const CONNECTORS = "https://claude.ai/settings/connectors";

/** The user signs in on the server's own page, in their browser. The app waits for it. */
function useSignIn(
	projectId: string | undefined,
	provider: Provider,
	onDone: () => void,
) {
	const [now, setNow] = React.useState<{ name: string; url?: string }>();
	const running = React.useRef<{ unsubscribe: () => void }>(undefined);
	const cancel = () => {
		running.current?.unsubscribe();
		running.current = undefined;
		setNow(undefined);
	};
	// Another Provider, or the settings closed.
	// biome-ignore lint/correctness/useExhaustiveDependencies: it only ends what began for this one.
	React.useEffect(() => cancel, [projectId, provider]);
	const start = (name: string) => {
		if (!projectId) return;
		cancel();
		setNow({ name });
		const end = (
			kind: "success" | "error",
			title: string,
			description?: string,
		) => {
			cancel();
			notify({ kind, title, description });
			onDone();
		};
		running.current = api.project.signIn.subscribe(
			{ projectId, provider, name },
			{
				onData: (event) => {
					if (event.type === "url") {
						setNow({ name, url: event.url });
						openOutside(event.url);
					} else if (event.type === "done") {
						end("success", `Signed in to ${name}`);
					} else {
						end("error", `Couldn’t sign in to ${name}`, tr(event.detail));
					}
				},
				onError: (error) =>
					end("error", `Couldn’t sign in to ${name}`, tr(error.message)),
			},
		);
	};
	return {
		now,
		start,
		cancel: () => {
			cancel();
			// It may be signed out by now.
			onDone();
		},
	};
}

/** Which of the user's MCP servers agents get inside the app. */
export function McpSettings() {
	const { settings } = useOverview();
	const project = useProject();
	const [provider, setProvider] = React.useState<Provider>("claude");
	const [all, setAll] = React.useState<Partial<Record<Provider, McpServer[]>>>(
		{},
	);
	const servers = all[provider];
	const off = settings.disabledServers[provider];
	const projectId = project?.id;
	React.useEffect(() => {
		if (!projectId || servers) return;
		let isCurrent = true;
		void attempt(api.project.servers.query({ projectId, provider })).then(
			(found = []) =>
				isCurrent && setAll((before) => ({ ...before, [provider]: found })),
		);
		return () => {
			isCurrent = false;
		};
	}, [projectId, provider, servers]);
	const [looks, lookAgain] = React.useReducer((count: number) => count + 1, 0);
	React.useEffect(() => {
		if (!projectId || looks === 0) return;
		let isCurrent = true;
		// The old list stays until the new one is there.
		void attempt(api.project.servers.query({ projectId, provider })).then(
			(found) =>
				isCurrent &&
				found &&
				setAll((before) => ({ ...before, [provider]: found })),
		);
		return () => {
			isCurrent = false;
		};
	}, [looks, projectId, provider]);
	const signIn = useSignIn(projectId, provider, lookAgain);
	const change = (names: string[]) =>
		changeSettings({
			disabledServers: { ...settings.disabledServers, [provider]: names },
		});
	const usable =
		servers?.filter(({ isReplaced, isFastsh }) => !isReplaced && !isFastsh) ??
		[];
	const idle = usable.filter(
		({ name, problem }) => problem && !off.includes(name),
	);
	return (
		<>
			<div className="flex items-center gap-3">
				<SegmentedControl<Provider>
					aria-label="Whose agents"
					value={provider}
					onValueChange={setProvider}
				>
					{providers.map((one) => (
						<SegmentedControlItem
							key={one}
							value={one}
							className="h-7.5 px-3.5"
						>
							<Icon icon={providerLooks[one].icon} size={14} />
							{providerLooks[one].name}
						</SegmentedControlItem>
					))}
				</SegmentedControl>
				{servers && (
					<span className="text-soft text-xs tabular-nums">
						{usable.filter(({ name }) => !off.includes(name)).length} of{" "}
						{usable.length} on
					</span>
				)}
				{idle.length > 0 && (
					<Button
						variant="secondary"
						className="ml-auto"
						onClick={() => change([...off, ...idle.map(({ name }) => name)])}
					>
						Turn off {idle.length} that don’t work
					</Button>
				)}
			</div>
			{!servers && (
				<StepThinking key={provider} label="Looking for MCP servers" />
			)}
			{servers?.length === 0 && (
				<p className="text-soft">
					{providerLooks[provider].name} has none on this PC.
				</p>
			)}
			{sources.map(({ source, title }) => {
				const own = servers?.filter((server) => server.source === source);
				if (!own?.length) return null;
				return (
					<SettingGroup key={source} title={title}>
						{own.map((server) => {
							const { name, isReplaced, isFastsh, problem } = server;
							const { title, plugin } = labelOf(server);
							const isOn = !isReplaced && !off.includes(name);
							const isSigningIn = signIn.now?.name === name;
							const about = isSigningIn
								? signIn.now?.url
									? "Go on in your browser. For another account, sign out on that page first, or open the link in a private window."
									: "Getting the page to sign in"
								: aboutOf(server);
							return (
								<label
									key={name}
									htmlFor={`mcp-${name}`}
									className="hover:bg-hover flex min-h-14 cursor-pointer items-center gap-4 px-4 py-2 transition-colors duration-100"
								>
									<span className="min-w-0 flex-1">
										<span
											className={cn("block truncate", !isOn && "text-soft")}
										>
											{title}
										</span>
										{(about || (plugin && plugin !== title)) && (
											<span
												className={cn(
													"block text-xs",
													isSigningIn ? "text-pretty" : "truncate",
													isOn && problem && !isSigningIn
														? "text-warning"
														: "text-soft",
												)}
											>
												{[plugin !== title && plugin, about]
													.filter(Boolean)
													.join(" · ")}
											</span>
										)}
									</span>
									{isSigningIn ? (
										<span className="flex shrink-0 gap-1">
											{signIn.now?.url && (
												<Button
													variant="ghost"
													onClick={() => {
														void navigator.clipboard
															.writeText(signIn.now?.url ?? "")
															.then(() =>
																notify({
																	kind: "success",
																	title: "Link copied",
																}),
															);
													}}
												>
													Copy link
												</Button>
											)}
											<Button variant="secondary" onClick={signIn.cancel}>
												Cancel
											</Button>
										</span>
									) : (
										server.signIn && (
											<Button
												variant={problem === "sign-in" ? "secondary" : "ghost"}
												className="shrink-0"
												disabled={signIn.now !== undefined}
												title={
													server.signIn === "web"
														? "Opens the connectors of your Claude account"
														: problem === "sign-in"
															? undefined
															: "Signs you out of it, and opens the page to sign in again"
												}
												onClick={() =>
													server.signIn === "web"
														? openOutside(CONNECTORS)
														: signIn.start(name)
												}
											>
												{problem === "sign-in" ? "Sign in" : "Switch account"}
												{server.signIn === "web" && (
													<Icon icon={OpenOutsideIcon} size={13} />
												)}
											</Button>
										)
									)}
									<Switch
										id={`mcp-${name}`}
										checked={isOn}
										hidden={isFastsh}
										disabled={isReplaced || isFastsh}
										onCheckedChange={(next) =>
											change(
												next
													? off.filter((other) => other !== name)
													: [...off, name],
											)
										}
									/>
								</label>
							);
						})}
					</SettingGroup>
				);
			})}
		</>
	);
}
