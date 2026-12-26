import type { DesignKit, DesignSummary } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@kubyx-studio/ui/components/empty";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { Markdown } from "@kubyx-studio/ui/components/markdown";
import {
	Page,
	PageHeader,
	PageNotice,
	PageSection,
} from "@kubyx-studio/ui/components/page";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import { DesignIcon, EditIcon, KitIcon } from "@kubyx-studio/ui/lib/icons";
import { tr } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { PIECES, useDesignPicture, useDesigns } from "@/lib/designs";
import { useProject } from "@/lib/overview";
import { usePrepareThread } from "@/lib/work";
import { KitStart } from "./kit-start";
import { DesignSlot } from "./live-design";

const NEW = "Design a screen for the game with me: ";
const BRING =
	"Bring the game’s own menus and screens to the Designs page, so I can see and comment on them there. Start with the ones the design kit was made from.";

const count = (many: number, one: string) =>
	`${many} ${one}${many === 1 ? "" : "s"}`;

/** A picture of a Design. It's taken the first time somebody looks, which needs a moment. */
export function DesignPicture({ path }: { path: string }) {
	const url = useDesignPicture(path);
	return (
		<span className="after:inset-ring-foreground/10 relative grid aspect-video w-full place-items-center overflow-hidden rounded-xl bg-[#1c1b20] after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring">
			{url ? (
				<img
					src={url}
					alt=""
					draggable={false}
					className="size-full object-cover"
				/>
			) : url === null ? (
				<Icon icon={DesignIcon} size={22} className="text-faint" />
			) : (
				<Spinner className="text-soft" />
			)}
		</span>
	);
}

export const thumbOf = (files: string, { id, stamp, chosen }: DesignSummary) =>
	`${files}thumb/${id}?v=${stamp}${chosen ?? ""}`;

function DesignCard({
	design,
	files,
	isUsed,
	onOpen,
}: {
	design: DesignSummary;
	files: string;
	isUsed: boolean;
	onOpen: () => void;
}) {
	const { title, about, variants, chosen, openComments } = design;
	const facts = [
		variants.length > 1 && count(variants.length, "variant"),
		variants.length > 1 && chosen && "Decided",
		openComments > 0 && count(openComments, "comment"),
	].filter(Boolean);
	return (
		<button
			type="button"
			onClick={onOpen}
			className={cn(
				"group/design flex min-w-0 cursor-pointer flex-col gap-2.5 rounded-xl text-left",
				focusRing,
			)}
		>
			<span className="relative">
				<DesignPicture path={thumbOf(files, design)} />
				{isUsed && (
					<span className="shadow-float text-2xs absolute top-2 left-2 flex items-center gap-1.5 rounded-full bg-[#17161b] py-1 pr-2.5 pl-2 font-medium">
						<span className="bg-lavender size-1.5 rounded-full" />
						In this Thread
					</span>
				)}
			</span>
			<span className="flex min-w-0 flex-col gap-0.5 px-1">
				<span className="flex items-baseline gap-3">
					<span className="min-w-0 truncate text-sm font-medium">{title}</span>
					<span className="text-soft ml-auto flex shrink-0 gap-3 text-xs">
						{facts.map((fact) => (
							<span key={String(fact)}>{fact}</span>
						))}
					</span>
				</span>
				{about && (
					<span className="text-muted-foreground truncate text-xs">
						{about}
					</span>
				)}
			</span>
		</button>
	);
}

/** Designs to choose from. Beside a Thread there's only room for one next to the other when the panel is wide. */
export function DesignGrid({
	designs,
	files,
	threadId,
	onOpen,
}: {
	designs: DesignSummary[];
	files: string;
	/** Marks the ones this Thread worked on or showed. */
	threadId?: string | null;
	onOpen: (id: string) => void;
}) {
	return (
		<div className="@container">
			<div className="grid gap-x-5 gap-y-7 @lg:grid-cols-2">
				{designs.map((design) => (
					<DesignCard
						key={design.id}
						design={design}
						files={files}
						isUsed={Boolean(threadId && design.threads.includes(threadId))}
						onOpen={() => onOpen(design.id)}
					/>
				))}
			</div>
		</div>
	);
}

/** What all of the game's interfaces share, at the top of the page. It's the first thing there is, before any screen. */
function KitCard({
	kit,
	pieces,
	files,
	onOpen,
}: {
	kit: DesignKit;
	pieces?: DesignSummary;
	files: string;
	onOpen: () => void;
}) {
	const { colors, fonts, pieces: parts } = kit;
	return (
		<button
			type="button"
			data-tour="kit"
			onClick={onOpen}
			className={cn(
				"inset-ring-divider hover:inset-ring-foreground/16 flex w-full cursor-pointer items-center gap-6 rounded-3xl bg-[#1c1b20] p-4 text-left inset-ring transition-shadow duration-150",
				focusRing,
			)}
		>
			{pieces && (
				<span className="w-72 shrink-0">
					<DesignPicture path={thumbOf(files, pieces)} />
				</span>
			)}
			<span className="flex min-w-0 flex-1 flex-col gap-3 py-1 pr-2">
				<span>
					<span className="flex items-center gap-2 text-lg font-medium tracking-tight">
						<Icon icon={KitIcon} size={17} />
						<span className="truncate">{kit.name} design kit</span>
					</span>
					<span className="text-muted-foreground text-2sm block pt-0.5 text-pretty">
						{kit.problem
							? "It can’t be read right now. Open it to see why."
							: "Every screen that agents design for this game follows it."}
					</span>
				</span>
				{colors.length > 0 && (
					<span className="flex flex-wrap gap-1.5">
						{colors.map(({ name, value }) => (
							<span
								key={name}
								title={name}
								className="inset-ring-foreground/12 size-7 rounded-lg inset-ring"
								style={{ background: value }}
							/>
						))}
					</span>
				)}
				<span className="text-soft text-xs">
					{[
						count(colors.length, "color"),
						count(fonts.length, "font"),
						count(parts.length, "piece"),
					].join(", ")}
				</span>
			</span>
		</button>
	);
}

/** Every menu and screen of the game that was designed here. */
export function DesignsPage() {
	const found = useDesigns();
	const navigate = useNavigate();
	const prepare = usePrepareThread();
	if (!found) return <Loading title="Looking for Designs" />;
	const { kit, files } = found;
	const designs = found.designs.filter(({ id }) => id !== PIECES);
	const openKit = () => void navigate({ to: "/designs/kit" });
	const isEmpty = designs.length === 0;
	if (isEmpty && !kit) {
		return (
			<Empty>
				<EmptyMedia icon={DesignIcon} />
				<EmptyHeader>
					<EmptyTitle>No Designs yet</EmptyTitle>
					<EmptyDescription>
						See a menu or a screen of your game exactly as it will be, before
						it’s built in Roblox. An agent shows you a few ideas first, and
						builds the ones you like.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button onClick={() => void prepare({ text: NEW })}>
						Design with an agent
					</Button>
					<Button variant="secondary" onClick={openKit}>
						Set up a design kit
					</Button>
				</EmptyContent>
			</Empty>
		);
	}
	return (
		<Page className="max-w-240">
			<PageHeader
				title="Designs"
				detail="Your game’s menus and screens, running from their real code"
			>
				<Button onClick={() => void prepare({ text: NEW })}>New Design</Button>
			</PageHeader>
			{kit ? (
				<KitCard
					kit={kit}
					pieces={found.designs.find(({ id }) => id === PIECES)}
					files={files}
					onOpen={openKit}
				/>
			) : (
				<PageNotice
					title="This game has no design kit yet."
					detail="With one, every new Design fits the game from the start."
				>
					<Button variant="secondary" onClick={openKit}>
						Set it up
					</Button>
				</PageNotice>
			)}
			{isEmpty ? (
				<section className="flex flex-col items-center gap-4 px-6 py-10 text-center">
					<div>
						<h2 className="text-base font-medium">No screens here yet</h2>
						<p className="text-muted-foreground text-2sm max-w-110 pt-1 text-pretty">
							Bring in the ones your game already has, or design a new one with
							the kit.
						</p>
					</div>
					<div className="flex gap-2">
						<Button onClick={() => void prepare({ text: BRING })}>
							Bring in the game’s screens
						</Button>
						<Button
							variant="secondary"
							onClick={() => void prepare({ text: NEW })}
						>
							Design a new one
						</Button>
					</div>
				</section>
			) : (
				<DesignGrid
					designs={designs}
					files={files}
					onOpen={(id) =>
						void navigate({
							to: "/designs/$designId",
							params: { designId: id },
						})
					}
				/>
			)}
		</Page>
	);
}

/** One Design with the whole window for it. */
export function DesignPage({ id }: { id: string }) {
	const found = useDesigns();
	const navigate = useNavigate();
	if (!found) return <Loading title="Opening the Design" />;
	if (!found.designs.some((one) => one.id === id)) {
		return (
			<Empty>
				<EmptyMedia icon={DesignIcon} />
				<EmptyHeader>
					<EmptyTitle>This Design is gone</EmptyTitle>
				</EmptyHeader>
				<Button
					variant="secondary"
					onClick={() =>
						void navigate({ to: id === PIECES ? "/designs/kit" : "/designs" })
					}
				>
					All Designs
				</Button>
			</Empty>
		);
	}
	return <DesignSlot id={id} place={{ kind: "page" }} />;
}

/** What every interface of this game has in common. */
export function DesignKitPage() {
	const found = useDesigns();
	const navigate = useNavigate();
	const back = {
		label: "Designs",
		onClick: () => void navigate({ to: "/designs" }),
	};
	if (!found) return <Loading title="Opening the design kit" />;
	const { kit, kits, files, designs } = found;
	return (
		<Page className="max-w-240">
			{kit ? (
				<Kit
					kit={kit}
					files={files}
					back={back}
					pieces={designs.find(({ id }) => id === PIECES)}
					isDesign={(id) => designs.some((design) => design.id === id)}
				/>
			) : (
				<>
					<PageHeader
						back={back}
						title="Give your game one look"
						detail="A design kit has its colors, fonts, pieces and rules, written down once. Agents follow it, so each new screen fits the others."
					/>
					<KitStart kits={kits} />
				</>
			)}
		</Page>
	);
}

function Kit({
	kit,
	files,
	back,
	pieces,
	isDesign,
}: {
	kit: DesignKit;
	files: string;
	back: { label: string; onClick: () => void };
	pieces?: DesignSummary;
	isDesign: (id: string) => boolean;
}) {
	const navigate = useNavigate();
	const prepare = usePrepareThread();
	const open = (id: string) =>
		void navigate({ to: "/designs/$designId", params: { designId: id } });
	return (
		<>
			<PageHeader
				back={back}
				title={`${kit.name} design kit`}
				detail="Agents follow it in everything they design for this game"
			>
				<Button
					onClick={() => void prepare({ text: "Change the design kit: " })}
				>
					Change it with an agent
				</Button>
			</PageHeader>
			{kit.problem && (
				<PageNotice title="The kit can’t be read." detail={tr(kit.problem)}>
					<Button
						variant="secondary"
						onClick={() =>
							void prepare({
								text: `Repair the design kit. The app says: ${kit.problem}`,
							})
						}
					>
						Repair it
					</Button>
				</PageNotice>
			)}
			{kit.colors.length > 0 && (
				<section className="flex flex-col gap-3">
					<h2 className="text-2sm px-1 font-medium">Colors</h2>
					<ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-4 gap-y-5">
						{kit.colors.map(({ name, value, use }) => (
							<li key={name} className="flex min-w-0 flex-col gap-2">
								<span
									className="inset-ring-foreground/10 h-16 rounded-xl inset-ring"
									style={{ background: value }}
								/>
								<span className="px-1 text-xs">
									<span className="flex justify-between gap-2">
										<span className="truncate font-medium">{name}</span>
										<span className="text-soft font-mono select-text">
											{value}
										</span>
									</span>
									<span className="text-muted-foreground block pt-0.5 text-pretty">
										{use}
									</span>
								</span>
							</li>
						))}
					</ul>
				</section>
			)}
			{pieces && (
				<section className="flex flex-col gap-3">
					<h2 className="text-2sm px-1 font-medium">Pieces</h2>
					<button
						type="button"
						aria-label="Open the pieces"
						onClick={() => open(PIECES)}
						className={cn("cursor-pointer rounded-xl", focusRing)}
					>
						<DesignPicture path={thumbOf(files, pieces)} />
					</button>
				</section>
			)}
			{kit.pieces.length > 0 && (
				<PageSection
					title={pieces ? "When to use them" : "Pieces"}
					count={pieces ? undefined : kit.pieces.length}
				>
					{kit.pieces.map(({ name, path, use }) => (
						<Row key={name} title={name} detail={path}>
							{use}
						</Row>
					))}
				</PageSection>
			)}
			{kit.fonts.length > 0 && (
				<PageSection title="Fonts">
					{kit.fonts.map(({ family, weight, use }) => (
						<Row key={`${family}${weight}`} title={family} detail={weight}>
							{use}
						</Row>
					))}
				</PageSection>
			)}
			<Rules rules={kit.rules} canEdit={!kit.problem} />
			{kit.screens.length > 0 && (
				<section className="flex flex-col gap-3">
					<h2 className="text-2sm px-1 font-medium">What you decided on</h2>
					<ul className="grid grid-cols-2 gap-5">
						{kit.screens.map(({ id, title }) => (
							<li key={id}>
								<button
									type="button"
									disabled={!isDesign(id)}
									onClick={() => open(id)}
									className={cn(
										"flex w-full flex-col gap-2 rounded-xl text-left text-sm enabled:cursor-pointer",
										focusRing,
									)}
								>
									<DesignPicture path={`${files}screen/${id}`} />
									<span className="px-1">{title}</span>
								</button>
							</li>
						))}
					</ul>
				</section>
			)}
		</>
	);
}

function Row({
	title,
	detail,
	children,
}: {
	title: string;
	detail: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex items-baseline gap-6 px-4 py-2.5 text-sm">
			<span className="w-56 shrink-0">
				<span className="block font-medium">{title}</span>
				<span className="text-soft block truncate text-xs" title={detail}>
					{detail}
				</span>
			</span>
			<span className="text-muted-foreground min-w-0 flex-1 text-pretty">
				{children}
			</span>
		</div>
	);
}

/** The rules can be read by everyone, so they can also be written here. */
function Rules({ rules, canEdit }: { rules: string; canEdit: boolean }) {
	const project = useProject();
	const [draft, setDraft] = React.useState<string>();
	const [isSaving, setIsSaving] = React.useState(false);
	const save = async () => {
		if (!project || draft === undefined) return;
		setIsSaving(true);
		const saved = await attempt(
			api.design.saveRules
				.mutate({ id: project.id, rules: draft })
				.then(() => true),
		);
		setIsSaving(false);
		if (saved) setDraft(undefined);
	};
	return (
		<section className="flex flex-col gap-2">
			<div className="flex h-7 items-center justify-between px-1">
				<h2 className="text-2sm font-medium">Rules</h2>
				{draft === undefined
					? canEdit && (
							<Button
								variant="ghost"
								size="icon"
								aria-label="Edit the rules"
								onClick={() => setDraft(rules)}
							>
								<Icon icon={EditIcon} size={14} />
							</Button>
						)
					: null}
			</div>
			{draft === undefined ? (
				<div className="inset-ring-divider rounded-2xl bg-[#1c1b20] px-5 py-4 inset-ring select-text">
					{rules ? (
						<Markdown className="text-sm">{rules}</Markdown>
					) : (
						<p className="text-muted-foreground text-sm">
							There are no rules yet.
						</p>
					)}
				</div>
			) : (
				<>
					<Textarea
						autoFocus
						aria-label="Rules"
						value={draft}
						maxLength={50_000}
						onChange={({ target }) => setDraft(target.value)}
						className="min-h-60 px-4 py-3 text-sm"
					/>
					<div className="flex justify-end gap-2">
						<Button variant="ghost" onClick={() => setDraft(undefined)}>
							Cancel
						</Button>
						<Button loading={isSaving} onClick={() => void save()}>
							Save
						</Button>
					</div>
				</>
			)}
		</section>
	);
}
