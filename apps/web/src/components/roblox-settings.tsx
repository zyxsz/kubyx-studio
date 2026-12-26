import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	ChoiceTile,
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Switch } from "@kubyx-studio/ui/components/switch";
import {
	AlertIcon,
	CheckIcon,
	OpenOutsideIcon,
	StudioIcon,
} from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import { useOverview } from "@/lib/overview";
import { useStudios } from "@/lib/studios";
import { changeSettings } from "./settings-parts";

/** Everything the app uses, by the names Roblox's own form has for it. */
const permissions = [
	{
		scope: "asset",
		name: "Assets",
		operations: ["read", "write"],
		about: "Uploads pictures straight to Roblox, several at once",
	},
	{
		scope: "universe.place",
		name: "Places",
		operations: ["read"],
		about: "Shows versions and server size, and whether a publish worked",
	},
	{
		scope: "universe",
		name: "Experiences",
		operations: ["read"],
		about: "Shows who can play a game before you publish it",
	},
];

/** Opens Roblox's form with all of them chosen. The user looks at it, and makes the key. */
function newKeyUrl() {
	const url = new URL("https://create.roblox.com/dashboard/credentials");
	url.searchParams.set("prefill", "1");
	for (const { scope, operations } of permissions) {
		url.searchParams.append("scope", `${scope}:*:${operations.join(",")}`);
	}
	return url.toString();
}

/** The user's own key for Roblox's web services. It's checked, encrypted, and never shown again. */
function KeySetting() {
	const { robloxKey } = useOverview();
	const [isChanging, setIsChanging] = React.useState(false);
	const [isSaving, setIsSaving] = React.useState(false);
	const isTyping = isChanging || !robloxKey;
	const scopes = robloxKey?.scopes ?? [];
	const has = ({ scope, operations }: (typeof permissions)[number]) =>
		operations.every((operation) => scopes.includes(`${scope}:${operation}`));
	const missing = permissions.filter((one) => !has(one));
	const isWhole = missing.length === 0;
	const form = (
		<div className="flex flex-col gap-2.5">
			<form
				className="flex gap-2"
				onSubmit={async (event) => {
					event.preventDefault();
					const form = event.currentTarget;
					const key = String(new FormData(form).get("key")).trim();
					if (!key) return;
					setIsSaving(true);
					const isSaved = await attempt(
						api.roblox.key.mutate({ key }).then(() => true),
					);
					setIsSaving(false);
					if (!isSaved) return;
					form.reset();
					setIsChanging(false);
					notify({ kind: "success", title: "Roblox accepted the key" });
				}}
			>
				<Input
					name="key"
					type="password"
					autoComplete="off"
					spellCheck={false}
					aria-label="Roblox API key"
					placeholder="Paste your key"
				/>
				<Button type="submit" className="h-8" loading={isSaving}>
					Save
				</Button>
			</form>
			<p className="text-soft text-xs text-pretty">
				Windows encrypts it for your account, and agents never see it.
			</p>
		</div>
	);
	return (
		<SettingRow
			title={
				<span className="flex items-center gap-2.5">
					API key
					{robloxKey && (
						<span
							className={cn(
								"flex items-center gap-1 text-xs",
								robloxKey.problem || !isWhole
									? "text-warning"
									: "text-muted-foreground",
							)}
						>
							<Icon
								icon={robloxKey.problem || !isWhole ? AlertIcon : CheckIcon}
								size={13}
								className={
									robloxKey.problem || !isWhole ? undefined : "text-success"
								}
							/>
							{robloxKey.problem
								? "Doesn’t work"
								: isWhole
									? "Can do everything"
									: "Can’t do everything"}
						</span>
					)}
				</span>
			}
			detail={
				robloxKey
					? (tr(robloxKey.problem ?? undefined) ??
						(isWhole
							? "It has every permission the app uses."
							: "It works, but it misses the permissions below. Add them to the key on Roblox, then paste it here again."))
					: "Optional. The app works without one, but with it these three things work better."
			}
			below={
				<>
					<ul className="bg-foreground/3 divide-divider flex flex-col divide-y rounded-xl">
						{permissions.map((one) => {
							const isThere = robloxKey !== null && has(one);
							return (
								<li
									key={one.scope}
									className="flex items-center gap-3 px-3.5 py-2.5"
								>
									<div className="min-w-0 flex-1">
										<p className="text-2sm flex flex-wrap items-baseline gap-x-2">
											{one.name}
											<code className="text-soft font-mono text-xs select-text">
												{one.scope}
											</code>
										</p>
										<p className="text-soft text-xs text-pretty">{one.about}</p>
									</div>
									<span className="text-muted-foreground flex shrink-0 gap-1 text-xs">
										{one.operations.map((operation) => (
											<span
												key={operation}
												className="bg-foreground/7 rounded-md px-2 py-0.5 capitalize"
											>
												{operation}
											</span>
										))}
									</span>
									{robloxKey && (
										<Icon
											icon={isThere ? CheckIcon : AlertIcon}
											size={15}
											aria-label={isThere ? "It has this" : "It misses this"}
											className={isThere ? "text-success" : "text-warning"}
										/>
									)}
								</li>
							);
						})}
					</ul>
					{(isTyping || !isWhole) && (
						<Button
							variant="secondary"
							className="self-start"
							title="Opens Roblox’s own form with these permissions chosen. You look at them, make the key, and paste it here."
							onClick={() => openOutside(newKeyUrl())}
						>
							Make a key with all of these
							<Icon icon={OpenOutsideIcon} size={13} />
						</Button>
					)}
					{isTyping && form}
				</>
			}
		>
			{robloxKey && !isChanging && (
				<div className="flex shrink-0 gap-1">
					<Button
						variant="ghost"
						onClick={() => void attempt(api.roblox.key.mutate({ key: "" }))}
					>
						Remove
					</Button>
					<Button variant="secondary" onClick={() => setIsChanging(true)}>
						Change
					</Button>
				</div>
			)}
		</SettingRow>
	);
}

/** What one Studio takes, about. */
const EACH = 5;

export function RobloxSettings() {
	const { settings } = useOverview();
	const free = useStudios()?.freeMemory;
	const most = settings.maxStudios * EACH;
	return (
		<>
			<SettingGroup title="Studios on this PC">
				<SettingRow
					title="Awake at once"
					detail={
						<>
							Up to {most} GB of memory
							{free !== undefined && `, and ${free.toFixed(0)} GB are free now`}
							. When it runs low, fewer are used.
						</>
					}
					below={
						<div
							role="radiogroup"
							aria-label="Studios awake at once"
							className="grid grid-cols-4 gap-3"
						>
							{[1, 2, 3, 4].map((count) => (
								<ChoiceTile
									key={count}
									label={count === 1 ? "One Studio" : `${count} Studios`}
									isChosen={settings.maxStudios === count}
									onClick={() => changeSettings({ maxStudios: count })}
								>
									<span className="flex gap-1.5">
										{Array.from({ length: count }, (_, index) => (
											<Icon
												// biome-ignore lint/suspicious/noArrayIndexKey: they're all the same.
												key={index}
												icon={StudioIcon}
												size={count > 3 ? 19 : 22}
											/>
										))}
									</span>
								</ChoiceTile>
							))}
						</div>
					}
				/>
				<SettingRow
					title="Let unused ones sleep"
					detail="They take almost no memory then, and wake up at once when an agent needs them."
				>
					<Switch
						aria-label="Let unused Studios sleep"
						checked={settings.studiosSleep}
						onCheckedChange={(studiosSleep) => changeSettings({ studiosSleep })}
					/>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="Places">
				<SettingRow
					title="Hide place files"
					detail="Places that are only a file on this PC, such as .rbxlx, don’t show up on the Places and Studios pages. Agents can still open them."
				>
					<Switch
						aria-label="Hide place files"
						checked={settings.hidePlaceFiles}
						onCheckedChange={(hidePlaceFiles) =>
							changeSettings({ hidePlaceFiles })
						}
					/>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="Your Roblox account">
				<KeySetting />
			</SettingGroup>
		</>
	);
}
