import {
	ANTIGRAVITY_IMAGES,
	CODEX_IMAGES,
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
function KeySetting() {
	const { openRouter } = useOverview();
	const [isChanging, setIsChanging] = React.useState(false);
	const [isSaving, setIsSaving] = React.useState(false);
	const { problem, remaining, limit } = openRouter ?? {};
	const save = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = event.currentTarget;
		const key = String(new FormData(form).get("key")).trim();
		if (!key) return;
		setIsSaving(true);
		const isSaved = await attempt(
			api.image.key.mutate({ key }).then(() => true),
		);
		setIsSaving(false);
		if (!isSaved) return;
		form.reset();
		setIsChanging(false);
		notify({ kind: "success", title: "OpenRouter accepted the key" });
	};
	return (
		<SettingRow
			title={
				<span className="flex items-center gap-2.5">
					API key
					{openRouter && (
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
			detail={
				openRouter
					? (tr(problem ?? undefined) ??
						(typeof remaining === "number"
							? `${toDollars(remaining)} of its limit of ${toDollars(limit ?? remaining)} are left.`
							: "It has no limit of its own. You can set one on OpenRouter, so it can never cost more."))
					: "One account for models from Google, OpenAI, Black Forest Labs and others. You pay OpenRouter for each picture."
			}
			below={
				(!openRouter || isChanging) && (
					<div className="flex flex-col gap-2.5">
						<form className="flex gap-2" onSubmit={(event) => void save(event)}>
							<Input
								name="key"
								type="password"
								autoComplete="off"
								spellCheck={false}
								aria-label="OpenRouter API key"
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
							<Button
								variant="ghost"
								onClick={() =>
									openOutside("https://openrouter.ai/settings/keys")
								}
							>
								Make a key
								<Icon icon={OpenOutsideIcon} size={13} />
							</Button>
						</div>
					</div>
				)
			}
		>
			{openRouter && !isChanging && (
				<div className="flex shrink-0 gap-1">
					<Button
						variant="ghost"
						onClick={() => void attempt(api.image.key.mutate({ key: "" }))}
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
	const { settings, openRouter } = useOverview();
	const all = useImageModels(openRouter?.label);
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
			<SettingGroup title="OpenRouter">
				<KeySetting />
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
					detail="As OpenRouter billed them. Agents can look this up too."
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
