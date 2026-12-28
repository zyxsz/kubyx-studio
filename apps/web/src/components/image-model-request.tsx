import {
	ANTIGRAVITY_IMAGES,
	type Approval,
	CODEX_IMAGES,
	GOOGLE_IMAGES,
	RECOMMENDED_IMAGES,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Checkbox } from "@kubyx-studio/ui/components/checkbox";
import { FoldButton } from "@kubyx-studio/ui/components/composer-notice";
import { Icon, type IconShape } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { StepThinking } from "@kubyx-studio/ui/components/step";
import { AntigravityIcon, CodexIcon } from "@kubyx-studio/ui/lib/icons";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { attachmentUrl } from "@/lib/api";
import { askForSettings } from "@/lib/background";
import {
	priceLine,
	searchImageModels,
	useImageModels,
} from "@/lib/image-models";
import { useOverview } from "@/lib/overview";

type Request = Extract<Approval["request"], { type: "image-model" }>;

/** One thing that can make pictures: what it is on the left, what it costs on the right. */
function Choice({
	name,
	detail,
	price,
	mark,
	icon,
	isChosen,
	onChoose,
}: {
	name: string;
	detail: string;
	price: string;
	mark?: string;
	icon?: IconShape;
	isChosen: boolean;
	onChoose: () => void;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: it's a whole row, like the answers of a question.
		<button
			type="button"
			role="radio"
			aria-checked={isChosen}
			onClick={onChoose}
			className={cn(
				"hover:bg-foreground/5 focus-visible:outline-ring grid shrink-0 cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2.5 rounded-xl px-1.5 py-2 text-left transition-colors duration-100 focus-visible:outline-2",
				isChosen && "bg-foreground/8 hover:bg-foreground/8",
			)}
		>
			<span
				className={cn(
					"inset-ring-foreground/35 mt-0.5 grid size-4 place-items-center rounded-full inset-ring-[1.5px]",
					isChosen && "bg-foreground inset-ring-foreground",
				)}
			>
				{isChosen && <span className="bg-background size-1.5 rounded-full" />}
			</span>
			<span className="min-w-0">
				<span className="flex items-center gap-1.5 font-medium">
					{icon && <Icon icon={icon} size={14} />}
					<span className="truncate">{name}</span>
					{mark && (
						<span className="bg-foreground/8 text-muted-foreground shrink-0 rounded-md px-1.5 text-xs font-normal">
							{mark}
						</span>
					)}
				</span>
				<span className="text-muted-foreground block truncate text-xs">
					{detail}
				</span>
			</span>
			<span className="text-muted-foreground pt-px text-xs whitespace-nowrap tabular-nums">
				{price}
			</span>
		</button>
	);
}

/** An agent wants to make a picture, and the user chooses once what makes them in this Thread. */
export function ImageModelRequest({
	request: { title, prompt, references, count, facts },
	onAnswer,
	onSkip,
}: {
	request: Request;
	onAnswer: (model: string, isStandard: boolean) => void;
	onSkip: () => void;
}) {
	const { openRouter, googleKey } = useOverview();
	const all = useImageModels(`${openRouter?.label} ${googleKey !== null}`);
	const [picked, setPicked] = React.useState<string>();
	const [search, setSearch] = React.useState("");
	const [isStandard, setIsStandard] = React.useState(false);
	const [isOpen, setIsOpen] = React.useState(true);
	const models = all?.models ?? [];
	const recommended = models.find(({ id }) => id === RECOMMENDED_IMAGES);
	const chosen =
		picked ??
		(all?.hasGoogleKey && !googleKey?.isUsedUp
			? GOOGLE_IMAGES
			: all?.hasKey && recommended
				? recommended.id
				: all?.hasCodex
					? CODEX_IMAGES
					: all?.hasAntigravity
						? ANTIGRAVITY_IMAGES
						: undefined);
	const found = searchImageModels(models, search);
	// The recommended one stands above the list, unless somebody looks for another.
	const listed = search
		? found
		: [
				...(recommended ? [recommended] : []),
				...found.filter((model) => model !== recommended),
			];
	const wanted = [count > 1 && `${count} pictures`, ...facts].filter(Boolean);
	return (
		<section
			data-slot="image-model-request"
			aria-label="What should make the pictures?"
			className="glass-tab text-2sm mx-2 -mb-3.5 rounded-t-[17px] px-2 pt-3 pb-3.5"
		>
			<div
				className={cn(
					"grid grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2.5 pl-1.5",
					!isOpen && "pb-2.5",
				)}
			>
				<PixelIcon name="needs-you" className="mt-0.5" />
				<div className="min-w-0">
					<h3 className="text-sm font-medium text-pretty">
						What should make the pictures in this Thread?
					</h3>
					{(title || wanted.length > 0) && (
						<p className="text-muted-foreground truncate" title={prompt}>
							{[title, ...wanted].filter(Boolean).join(" · ")}
						</p>
					)}
					{references.length > 0 && (
						<div className="flex gap-1.5 pt-1.5">
							{references.slice(0, 6).map(({ id, name }) => (
								<img
									key={id}
									src={attachmentUrl(id)}
									alt={name}
									title={name}
									className="inset-ring-foreground/10 size-9 rounded-lg object-cover inset-ring"
								/>
							))}
						</div>
					)}
				</div>
				<FoldButton isOpen={isOpen} onChange={setIsOpen} />
			</div>
			{!isOpen ? null : !all ? (
				<div className="px-1.5 pt-2">
					<StepThinking label="Looking up models and prices" />
				</div>
			) : (
				<div className="mt-2 flex flex-col gap-0.5">
					{all.hasCodex && (
						<Choice
							name="Codex"
							icon={CodexIcon}
							detail="Part of your plan. Counts towards your Codex limit."
							price="No extra cost"
							isChosen={chosen === CODEX_IMAGES}
							onChoose={() => setPicked(CODEX_IMAGES)}
						/>
					)}
					{all.hasAntigravity && (
						<Choice
							name="Antigravity"
							icon={AntigravityIcon}
							detail="Nano Banana on your Google plan. Counts towards your limit there."
							price="No extra cost"
							isChosen={chosen === ANTIGRAVITY_IMAGES}
							onChoose={() => setPicked(ANTIGRAVITY_IMAGES)}
						/>
					)}
					{all.hasGoogleKey && googleKey?.isUsedUp && (
						<div className="flex items-center gap-3 px-1.5 py-2">
							<p className="text-warning min-w-0 flex-1 text-xs text-pretty">
								Your spending limit for Google’s Nano Banana 3 is reached.
							</p>
							<Button
								variant="secondary"
								onClick={() => askForSettings("images")}
							>
								Look at it
							</Button>
						</div>
					)}
					{all.hasGoogleKey && !googleKey?.isUsedUp && (
						<Choice
							name={all.google.name}
							icon={AntigravityIcon}
							detail={`From Google, paid with your key · up to ${all.google.maxReferences} references · up to 8K · transparent`}
							price={priceLine(all.google)}
							isChosen={chosen === GOOGLE_IMAGES}
							onChoose={() => setPicked(GOOGLE_IMAGES)}
						/>
					)}
					{all.hasKey ? (
						<>
							<div className="flex items-center gap-3 px-1.5 pt-1.5 pb-1">
								<span className="text-soft flex-1 text-xs">
									From OpenRouter, paid for each picture
								</span>
								{models.length > 0 && (
									<Input
										aria-label="Search the models"
										placeholder="Search"
										value={search}
										onChange={({ target }) => setSearch(target.value)}
										className="h-7 w-40"
									/>
								)}
							</div>
							<div
								role="radiogroup"
								aria-label="Models on OpenRouter"
								className="flex max-h-60 flex-col gap-0.5 overflow-y-auto"
							>
								{listed.map((model) => (
									<Choice
										key={model.id}
										name={model.name}
										mark={model === recommended ? "Recommended" : undefined}
										detail={[
											model.maker,
											model.maxReferences > 0
												? `up to ${model.maxReferences} references`
												: "no references",
											model.resolutions.length > 0 &&
												`up to ${model.resolutions.at(-1)}`,
											model.canBeTransparent && "transparent",
										]
											.filter(Boolean)
											.join(" · ")}
										price={priceLine(model)}
										isChosen={chosen === model.id}
										onChoose={() => setPicked(model.id)}
									/>
								))}
								{listed.length === 0 && (
									<p className="text-soft px-1.5 py-3 text-xs">
										{search
											? "No model is called that."
											: "OpenRouter didn’t answer. Try again in a moment."}
									</p>
								)}
							</div>
						</>
					) : (
						<div className="flex items-center gap-3 px-1.5 py-2">
							<p className="text-muted-foreground min-w-0 flex-1 text-xs text-pretty">
								{all.hasGoogleKey
									? "With an OpenRouter key you can also use other models. They cost a few cents for each picture."
									: "With a key from Google AI Studio or OpenRouter you can also use Nano Banana 3 and others. They cost a few cents for each picture."}
							</p>
							<Button
								variant="secondary"
								onClick={() => askForSettings("images")}
							>
								Add a key
							</Button>
						</div>
					)}
				</div>
			)}
			<div
				hidden={!isOpen}
				className="flex items-center gap-1.5 px-1.5 pt-2 pb-3 [&[hidden]]:hidden"
			>
				<Button variant="ghost" className="-ml-1.5" onClick={onSkip}>
					No pictures
				</Button>
				<label
					htmlFor="image-standard"
					className="text-muted-foreground ml-auto flex cursor-pointer items-center gap-2 pr-2 text-xs"
				>
					<Checkbox
						id="image-standard"
						checked={isStandard}
						onCheckedChange={(isOn) => setIsStandard(isOn === true)}
					/>
					In every Thread
				</label>
				<Button
					disabled={!chosen}
					onClick={() => chosen && onAnswer(chosen, isStandard)}
				>
					Use this
				</Button>
			</div>
		</section>
	);
}
