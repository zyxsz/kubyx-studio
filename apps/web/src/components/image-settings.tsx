import {
	ANTIGRAVITY_IMAGES,
	CODEX_IMAGES,
	GOOGLE_IMAGES,
	type GoogleKey,
	type ImageCosts,
	isOnPlan,
	RECOMMENDED_IMAGES,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import {
	SettingGroup,
	SettingRow,
} from "@kubyx-studio/ui/components/rail-dialog";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { Switch } from "@kubyx-studio/ui/components/switch";
import {
	AlertIcon,
	CheckIcon,
	OpenOutsideIcon,
} from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { openOutside } from "@/lib/desktop";
import {
	imageModelName,
	priceLine,
	searchImageModels,
	toDollars,
	useImageModels,
} from "@/lib/image-models";
import { useOverview } from "@/lib/overview";
import { changeSettings } from "./settings-parts";

/** The key is checked, encrypted, and never shown again. */
export function KeySetting({
	name,
	hasKey,
	problem,
	detail,
	page,
	save: keep,
}: {
	/** Whose key it is, such as "OpenRouter". */
	name: string;
	hasKey: boolean;
	problem?: string | null;
	detail: string;
	/** Where keys are made. */
	page: string;
	/** An empty one removes it. */
	save: (key: string) => Promise<unknown>;
}) {
	const [isChanging, setIsChanging] = React.useState(false);
	const [isSaving, setIsSaving] = React.useState(false);
	const save = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = event.currentTarget;
		const key = String(new FormData(form).get("key")).trim();
		if (!key) return;
		setIsSaving(true);
		const isSaved = await attempt(keep(key).then(() => true));
		setIsSaving(false);
		if (!isSaved) return;
		form.reset();
		setIsChanging(false);
		notify({ kind: "success", title: `${name} accepted the key` });
	};
	return (
		<SettingRow
			title={
				<span className="flex items-center gap-2.5">
					API key
					{hasKey && (
						<span
							className={cn(
								"flex items-center gap-1 text-xs",
								problem ? "text-warning" : "text-muted-foreground",
							)}
						>
							<Icon
								icon={problem ? AlertIcon : CheckIcon}
								size={13}
								className={problem ? undefined : "text-success"}
							/>
							{problem ? "Doesn’t work" : "Works"}
						</span>
					)}
				</span>
			}
			detail={tr(problem ?? undefined) ?? detail}
			below={
				(!hasKey || isChanging) && (
					<div className="flex flex-col gap-2.5">
						<form className="flex gap-2" onSubmit={(event) => void save(event)}>
							<Input
								name="key"
								type="password"
								autoComplete="off"
								spellCheck={false}
								aria-label={`${name} API key`}
								placeholder="Paste your key"
							/>
							<Button type="submit" className="h-8" loading={isSaving}>
								Save
							</Button>
						</form>
						<div className="flex items-center gap-3">
							<p className="text-soft min-w-0 flex-1 text-xs text-pretty">
								Windows encrypts it for your account, and agents never see it.
							</p>
							<Button variant="ghost" onClick={() => openOutside(page)}>
								Make a key
								<Icon icon={OpenOutsideIcon} size={13} />
							</Button>
						</div>
					</div>
				)
			}
		>
			{hasKey && !isChanging && (
				<div className="flex shrink-0 gap-1">
					<Button variant="ghost" onClick={() => void attempt(keep(""))}>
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

/** How much the app may spend with Google's key. Only the user can start it over. */
function GoogleSpend({
	google: { spent, limit, isUsedUp },
}: {
	google: GoogleKey;
}) {
	const [text, setText] = React.useState(String(limit));
	React.useEffect(() => setText(String(limit)), [limit]);
	const save = () => {
		const next = Math.round(Number(text.replace(",", ".")) * 100) / 100;
		if (!(next >= 1 && next <= 10_000)) return setText(String(limit));
		if (next !== limit) {
			void attempt(api.image.googleLimit.mutate({ limit: next }));
		}
	};
	return (
		<>
			<SettingRow
				title="Spending limit"
				detail="It stops at 90 % of this, because a picture’s exact cost is only known afterwards."
			>
				<label
					htmlFor="google-limit"
					className="text-muted-foreground flex items-center gap-2"
				>
					$
					<Input
						id="google-limit"
						aria-label="Spending limit in dollars"
						inputMode="decimal"
						value={text}
						onChange={({ target }) => setText(target.value)}
						onBlur={save}
						onKeyDown={({ key, currentTarget }) =>
							key === "Enter" && currentTarget.blur()
						}
						className="w-20 text-right tabular-nums"
					/>
				</label>
			</SettingRow>
			<SettingRow
				title={
					<span className={cn("tabular-nums", isUsedUp && "text-warning")}>
						{`${toDollars(spent)} of ${toDollars(limit)} spent`}
					</span>
				}
				detail={
					isUsedUp
						? "The limit is reached, so agents can’t make pictures with this key. Reset it to go on."
						: "Every picture counts, since you last reset it."
				}
			>
				<Button
					variant={isUsedUp ? "default" : "secondary"}
					disabled={spent === 0}
					onClick={() => void attempt(api.image.resetGoogleSpend.mutate())}
				>
					Reset limit
				</Button>
			</SettingRow>
		</>
	);
}

/** One line of the list to choose from. */
function ModelRow({
	name,
	detail,
	isChosen,
	isUsable = true,
	onChoose,
}: {
	name: string;
	detail: string;
	isChosen: boolean;
	isUsable?: boolean;
	onChoose: () => void;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: it's a whole row.
		<button
			type="button"
			role="radio"
			aria-checked={isChosen}
			disabled={!isUsable}
			onClick={onChoose}
			className="enabled:hover:bg-hover focus-visible:outline-ring flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left -outline-offset-2 transition-colors duration-100 focus-visible:outline-2 enabled:cursor-pointer"
		>
			<span className={cn("truncate", !isUsable && "text-soft")}>{name}</span>
			<span className="text-soft ml-auto text-xs whitespace-nowrap tabular-nums">
				{detail}
			</span>
			<Icon
				icon={CheckIcon}
				size={14}
				className={cn(!isChosen && "invisible")}
			/>
		</button>
	);
}

/** Whether agents make pictures, what makes them, and what that cost. */
export function ImageSettings() {
	const { settings, openRouter, googleKey } = useOverview();
	const { remaining, limit } = openRouter ?? {};
	const all = useImageModels(`${openRouter?.label} ${googleKey !== null}`);
	const [search, setSearch] = React.useState("");
	const [costs, setCosts] = React.useState<ImageCosts>();
	React.useEffect(() => {
		void attempt(api.image.costs.query()).then(setCosts);
	}, []);
	const use = (imageModel: string) => changeSettings({ imageModel });
	const models = all ? searchImageModels(all.models, search) : [];
	const recommended = models.find(({ id }) => id === RECOMMENDED_IMAGES);
	return (
		<>
			<SettingGroup>
				<SettingRow
					title="Agents can make pictures"
					detail="Icons, thumbnails, textures and concept art, right in a Thread."
				>
					<Switch
						aria-label="Agents can make pictures"
						checked={settings.images}
						onCheckedChange={(images) => changeSettings({ images })}
					/>
				</SettingRow>
			</SettingGroup>
			<SettingGroup title="Google AI Studio">
				<KeySetting
					name="Google"
					hasKey={googleKey !== null}
					problem={googleKey?.problem}
					detail={
						googleKey
							? "For Nano Banana 3, straight from Google."
							: "Nano Banana 3 straight from Google, for about 3 cents a picture. The key’s project needs billing, because this model isn’t in Google’s free tier."
					}
					page="https://aistudio.google.com/apikey"
					save={(key) => api.image.googleKey.mutate({ key })}
				/>
				{googleKey && <GoogleSpend google={googleKey} />}
			</SettingGroup>
			<SettingGroup title="OpenRouter">
				<KeySetting
					name="OpenRouter"
					hasKey={openRouter !== null}
					problem={openRouter?.problem}
					detail={
						!openRouter
							? "One account for models from Google, OpenAI, Black Forest Labs and others. You pay OpenRouter for each picture."
							: typeof remaining === "number"
								? `${toDollars(remaining)} of its limit of ${toDollars(limit ?? remaining)} are left.`
								: "It has no limit of its own. You can set one on OpenRouter, so it can never cost more."
					}
					page="https://openrouter.ai/settings/keys"
					save={(key) => api.image.key.mutate({ key })}
				/>
			</SettingGroup>
			<SettingGroup
				title="What makes them"
				detail="A Thread that already has a model keeps it."
				aside={
					all && (
						<Input
							aria-label="Search the models"
							placeholder="Search"
							value={search}
							onChange={({ target }) => setSearch(target.value)}
							className="w-44"
						/>
					)
				}
			>
				<div
					role="radiogroup"
					aria-label="What makes pictures"
					className="divide-divider flex max-h-80 flex-col divide-y overflow-y-auto"
				>
					{!search && (
						<>
							<ModelRow
								name="Ask in each Thread"
								detail="You choose once, with the first picture"
								isChosen={settings.imageModel === ""}
								onChoose={() => use("")}
							/>
							<ModelRow
								name="Codex"
								detail={
									all && !all.hasCodex ? "Not signed in" : "Part of your plan"
								}
								isUsable={all?.hasCodex ?? true}
								isChosen={settings.imageModel === CODEX_IMAGES}
								onChoose={() => use(CODEX_IMAGES)}
							/>
							<ModelRow
								name="Antigravity"
								detail={
									all && !all.hasAntigravity
										? "Not installed or not signed in"
										: "Nano Banana, part of your Google plan"
								}
								isUsable={all?.hasAntigravity ?? true}
								isChosen={settings.imageModel === ANTIGRAVITY_IMAGES}
								onChoose={() => use(ANTIGRAVITY_IMAGES)}
							/>
							<ModelRow
								name="Nano Banana 3, from Google"
								detail={
									googleKey === null
										? "Needs a key from AI Studio"
										: googleKey.isUsedUp
											? "Spending limit reached"
											: all
												? priceLine(all.google)
												: ""
								}
								isUsable={googleKey !== null}
								isChosen={settings.imageModel === GOOGLE_IMAGES}
								onChoose={() => use(GOOGLE_IMAGES)}
							/>
						</>
					)}
					{[
						...(recommended ? [recommended] : []),
						...models.filter((model) => model !== recommended),
					].map((model) => (
						<ModelRow
							key={model.id}
							name={
								model === recommended
									? `${model.name} (recommended)`
									: model.name
							}
							detail={priceLine(model)}
							isUsable={openRouter !== null}
							isChosen={settings.imageModel === model.id}
							onChoose={() => use(model.id)}
						/>
					))}
				</div>
			</SettingGroup>
			{costs && costs.pictures > 0 && (
				<SettingGroup
					title="What they cost"
					detail="As OpenRouter billed them, and by Google’s price list. Agents can look this up too."
				>
					<SettingRow title="This month">
						<span className="tabular-nums">{toDollars(costs.month)}</span>
					</SettingRow>
					<SettingRow title="In all">
						<span className="tabular-nums">{toDollars(costs.all)}</span>
					</SettingRow>
					{costs.models.slice(0, 8).map(({ model, pictures, cost }) => (
						<SettingRow
							key={model}
							title={imageModelName(model, all)}
							detail={pictures === 1 ? "1 picture" : `${pictures} pictures`}
						>
							<span className="text-muted-foreground tabular-nums">
								{isOnPlan(model) ? "On your plan" : toDollars(cost)}
							</span>
						</SettingRow>
					))}
				</SettingGroup>
			)}
		</>
	);
}
