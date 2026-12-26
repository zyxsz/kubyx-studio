import type {
	ModelGroup,
	ModelSummary,
	Models,
} from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Dialog, DialogFooter } from "@kubyx-studio/ui/components/dialog";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { Input } from "@kubyx-studio/ui/components/input";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { Textarea } from "@kubyx-studio/ui/components/textarea";
import {
	AssetIcon,
	CheckIcon,
	EntityIcon,
	FolderIcon,
	MapIcon,
	ObjectIcon,
} from "@kubyx-studio/ui/lib/icons";
import { spring } from "@kubyx-studio/ui/lib/motion";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { motion } from "motion/react";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import {
	asTree,
	canMove,
	type Dragged,
	keyOf,
	modelsIn,
	withInner,
} from "@/lib/model-groups";
import { count, stateOf, useModel } from "@/lib/models-3d";

const kindIcons = { entity: EntityIcon, object: ObjectIcon, map: MapIcon };

/**
 * A folder with a sheet for each of the first things in it. It opens a little under the pointer, and more when something is
 * held over it.
 */
export function FolderPicture({
	kinds,
	isOver = false,
	className,
	children,
}: {
	/** What the sheets stand for. */
	kinds: (ModelSummary["kind"] | "group")[];
	isOver?: boolean;
	className?: string;
	/** Written on its front. */
	children?: React.ReactNode;
}) {
	const sheets = kinds.slice(0, 3);
	return (
		<span
			data-slot="folder"
			data-over={isOver || undefined}
			className={cn("folder relative block [perspective:900px]", className)}
		>
			<span className="absolute top-0 left-0 h-[22%] w-[42%] rounded-t-[14px] bg-[#34323b]" />
			<span className="absolute inset-x-0 top-[9%] bottom-0 rounded-2xl rounded-tl-none bg-[#34323b]" />
			{sheets.map((kind, index) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: sheets have nothing but their place.
					key={index}
					data-sheet={index}
					style={
						{
							"--sheet": sheets.length - 1 - index,
							left: `${9 + (sheets.length - 1 - index) * 2.5}%`,
							right: `${9 + (sheets.length - 1 - index) * 2.5}%`,
						} as React.CSSProperties
					}
					className="folder-sheet absolute top-[17%] h-1/2 rounded-xl bg-[#bcb8c8]"
				>
					{index === sheets.length - 1 && (
						<Icon
							icon={kind === "group" ? FolderIcon : kindIcons[kind]}
							size={15}
							className="absolute top-2 right-2.5 text-[#4a4655]"
						/>
					)}
				</span>
			))}
			<span
				className={cn(
					"folder-front inset-ring-foreground/10 absolute inset-x-0 bottom-0 flex h-[66%] flex-col justify-end rounded-2xl bg-[#26252c] inset-ring",
					isOver && "inset-ring-lavender! inset-ring-2",
				)}
			>
				{children}
			</span>
		</span>
	);
}

/** What lies right in a group, the models first. */
const kindsIn = (id: string, { models, groups }: Models) => [
	...models.filter(({ group }) => group === id).map(({ kind }) => kind),
	...groups.filter(({ parent }) => parent === id).map(() => "group" as const),
];

export function GroupMark({ group, all }: { group: ModelGroup; all: Models }) {
	return (
		<FolderPicture
			kinds={kindsIn(group.id, all)}
			className="aspect-4/3 w-19 shrink-0 *:rounded-lg [&_[data-slot=icon]]:hidden"
		/>
	);
}

/** What's in a group, in a few words. */
export function describeGroup(id: string, { models, groups }: Models) {
	const inner = withInner(groups, id).size - 1;
	const many = modelsIn(models, groups, id).length;
	return [
		many > 0 || inner === 0 ? count(many, "model") : undefined,
		inner > 0 && count(inner, "group"),
	]
		.filter(Boolean)
		.join(" · ");
}

export function GroupCard({
	group,
	all,
	isOver,
	onOpen,
	...props
}: Omit<React.ComponentProps<"button">, "ref"> & {
	group: ModelGroup;
	all: Models;
	/** Something is held over it, and would land in it. */
	isOver: boolean;
	onOpen: () => void;
}) {
	const waiting = modelsIn(all.models, all.groups, group.id).filter(
		(model) => stateOf(model) === "review",
	).length;
	return (
		<button
			type="button"
			data-slot="group-card"
			data-drop-group={group.id}
			onClick={onOpen}
			title={group.about || undefined}
			className={cn(
				"group/card w-full cursor-pointer rounded-2xl text-left select-none",
				focusRing,
			)}
			{...props}
		>
			<FolderPicture
				kinds={kindsIn(group.id, all)}
				isOver={isOver}
				className="aspect-4/3 w-full"
			>
				<span className="flex min-w-0 flex-col px-4 pb-3.5">
					{waiting > 0 && (
						<span className="flex items-center gap-1.5 pb-2.5 text-xs font-medium">
							<PixelIcon name="needs-you" />
							{waiting} waiting for you
						</span>
					)}
					<span className="truncate text-sm font-medium">{group.title}</span>
					<span className="text-soft truncate pt-0.5 text-xs">
						{describeGroup(group.id, all)}
					</span>
				</span>
			</FolderPicture>
		</button>
	);
}

/** Makes a group, or changes one. */
export function GroupDialog({
	projectId,
	group,
	parent,
	onClose,
	onMade,
}: {
	projectId: string;
	/** Left out for a new one. */
	group?: ModelGroup;
	/** Where a new one goes. */
	parent: string | null;
	onClose: () => void;
	onMade?: (id: string) => void;
}) {
	const [title, setTitle] = React.useState(group?.title ?? "");
	const [about, setAbout] = React.useState(group?.about ?? "");
	const [isSaving, setIsSaving] = React.useState(false);
	const save = async () => {
		if (!title.trim() || isSaving) return;
		setIsSaving(true);
		const saved = await attempt(
			api.model.saveGroup.mutate({
				id: projectId,
				group: group?.id,
				title,
				about,
				...(!group && { parent }),
			}),
		);
		setIsSaving(false);
		if (!saved) return;
		onClose();
		if (!group) onMade?.(saved.id);
	};
	return (
		<Dialog
			open
			onOpenChange={onClose}
			title={group ? "Edit the group" : "New group"}
		>
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<div className="flex flex-col gap-2">
					<Input
						autoFocus
						aria-label="Name"
						placeholder="Name, such as Pets"
						value={title}
						maxLength={80}
						onChange={({ target }) => setTitle(target.value)}
					/>
					<Textarea
						aria-label="Description"
						placeholder="What belongs in it. Agents read this too."
						value={about}
						maxLength={600}
						onChange={({ target }) => setAbout(target.value)}
					/>
				</div>
				<DialogFooter>
					<Button type="button" variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button type="submit" loading={isSaving} disabled={!title.trim()}>
						{group ? "Save" : "Create"}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	);
}

export const move = (
	projectId: string,
	{ type, id }: Dragged,
	to: string | null,
) =>
	attempt(
		api.model.move.mutate({
			id: projectId,
			models: type === "model" ? [id] : [],
			groups: type === "group" ? [id] : [],
			to,
		}),
	);

/** Puts a model or a group somewhere else. */
export function MoveDialog({
	projectId,
	all: { models, groups },
	what,
	title,
	onClose,
}: {
	projectId: string;
	all: Models;
	what: Dragged;
	title: string;
	onClose: () => void;
}) {
	const place =
		what.type === "model"
			? models.find(({ id }) => id === what.id)?.group
			: groups.find(({ id }) => id === what.id)?.parent;
	const rows = [
		{ id: null, title: "3D models", depth: 0, icon: AssetIcon },
		...asTree(groups).map(({ group: { id, title }, depth }) => ({
			id,
			title,
			depth: depth + 1,
			icon: FolderIcon,
		})),
	];
	return (
		<Dialog open onOpenChange={onClose} title={`Move “${title}”`}>
			<ul className="-mx-2 flex max-h-90 flex-col overflow-y-auto">
				{rows.map(({ id, title, depth, icon }) => {
					const isHere = id === (place ?? null);
					return (
						<li key={id ?? ""}>
							<button
								type="button"
								disabled={!canMove(what, id, models, groups)}
								onClick={() => {
									onClose();
									void move(projectId, what, id);
								}}
								style={{ paddingLeft: 10 + depth * 18 }}
								className={cn(
									"hover:bg-hover disabled:text-faint text-2sm flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg pr-3 text-left transition-colors duration-100 disabled:cursor-default disabled:hover:bg-transparent",
									focusRing,
								)}
							>
								<Icon icon={icon} size={15} className="text-soft shrink-0" />
								<span className="min-w-0 flex-1 truncate">{title}</span>
								{isHere && (
									<span className="text-soft flex items-center gap-1 text-xs">
										<Icon icon={CheckIcon} size={13} />
										Here now
									</span>
								)}
							</button>
						</li>
					);
				})}
			</ul>
		</Dialog>
	);
}

/** Where something would land between the others. */
type Gap = { key: string; side: "before" | "after" };

const typeOf = (key: string) => key.split(":")[0];

/**
 * Drags cards into groups, and between each other to sort them. Everything with `data-drop-group` takes them, and an empty one
 * is outside of all groups. Everything with `data-sort` has a side to land on. It's done by hand, because the app's window
 * keeps the browser's own way of dragging for files.
 */
export function useCardDrag(
	projectId: string,
	all: Models | null,
	/** Called with the new order of what's shown. */
	onSort?: (what: Dragged, gap: Gap) => void,
) {
	const [held, setHeld] = React.useState<{
		what: Dragged;
		title: string;
		over: string | null | undefined;
		gap: Gap | undefined;
	}>();
	const ghost = React.useRef<HTMLDivElement>(null);
	const latest = React.useRef({ all, onSort });
	latest.current = { all, onSort };
	const start = (event: React.PointerEvent, what: Dragged, title: string) => {
		if (event.button !== 0 || !event.isPrimary) return;
		const from = { x: event.clientX, y: event.clientY };
		const own = keyOf(what);
		let isDragging = false;
		let over: string | null | undefined;
		let gap: Gap | undefined;
		const onMove = ({ clientX, clientY }: PointerEvent) => {
			if (!isDragging) {
				if (Math.hypot(clientX - from.x, clientY - from.y) < 7) return;
				isDragging = true;
			}
			const pointed = document.elementFromPoint(clientX, clientY);
			const target = pointed?.closest<HTMLElement>("[data-drop-group]");
			const place = target ? target.dataset.dropGroup || null : undefined;
			const { all: known, onSort: canSort } = latest.current;
			over =
				place !== undefined &&
				known &&
				canMove(what, place, known.models, known.groups)
					? place
					: undefined;
			const card = pointed?.closest<HTMLElement>("[data-sort]");
			const key = card?.dataset.sort;
			gap = undefined;
			if (canSort && card && key && key !== own && typeOf(key) === what.type) {
				const { left, width } = card.getBoundingClientRect();
				const share = (clientX - left) / width;
				// The middle of a group takes it in, and its edges are for sorting.
				const isIntoIt = over !== undefined && share > 0.28 && share < 0.72;
				if (!isIntoIt) {
					gap = { key, side: share < 0.5 ? "before" : "after" };
					over = undefined;
				}
			}
			setHeld((before) =>
				before?.over === over &&
				before?.gap?.key === gap?.key &&
				before?.gap?.side === gap?.side
					? before
					: { what, title, over, gap },
			);
			const move = `translate(${clientX + 12}px, ${clientY + 10}px)`;
			if (ghost.current) ghost.current.style.transform = move;
			else {
				requestAnimationFrame(() => {
					if (ghost.current) ghost.current.style.transform = move;
				});
			}
		};
		const stop = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", stop);
			window.removeEventListener("keydown", onKey, true);
			setHeld(undefined);
		};
		const onUp = () => {
			stop();
			if (!isDragging) return;
			// Letting go isn't a click on the card.
			const swallow = (click: MouseEvent) => {
				click.preventDefault();
				click.stopPropagation();
			};
			window.addEventListener("click", swallow, { capture: true, once: true });
			setTimeout(() => window.removeEventListener("click", swallow, true), 50);
			if (gap) latest.current.onSort?.(what, gap);
			else if (over !== undefined) void move(projectId, what, over);
		};
		const onKey = (key: KeyboardEvent) => {
			if (key.key !== "Escape") return;
			key.preventDefault();
			key.stopPropagation();
			stop();
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", stop);
		window.addEventListener("keydown", onKey, true);
	};
	return {
		held,
		/** Whether what's held would land in this group. */
		isOver: (group: string | null) => held !== undefined && held.over === group,
		/** On which side of this card it would land. */
		gapAt: (key: string) =>
			held?.gap?.key === key ? held.gap.side : undefined,
		start,
		ghost: held && (
			<div
				ref={ghost}
				className="shadow-float inset-ring-border pointer-events-none fixed top-0 left-0 z-50 flex h-8 max-w-60 items-center gap-2 rounded-full bg-[#26252b] pr-3.5 pl-3 text-xs font-medium inset-ring"
			>
				<Icon
					icon={held.what.type === "model" ? AssetIcon : FolderIcon}
					size={14}
					className="text-soft shrink-0"
				/>
				<span className="truncate">{held.title}</span>
			</div>
		),
	};
}

/** A card that can be sorted. A line shows where the held one would land, and the others glide out of the way. */
export function SortCard({
	id,
	isHeld,
	gap,
	children,
}: {
	/** Such as "model:corgi". */
	id: string;
	isHeld: boolean;
	gap?: "before" | "after";
	children: React.ReactNode;
}) {
	return (
		<motion.div
			layout="position"
			transition={spring}
			data-sort={id}
			className={cn("relative min-w-0", isHeld && "opacity-35")}
		>
			{children}
			{gap && (
				<span
					className={cn(
						"bg-lavender absolute inset-y-1 w-[3px] rounded-full",
						gap === "before" ? "-left-[11.5px]" : "-right-[11.5px]",
					)}
				/>
			)}
		</motion.div>
	);
}

/** Asks before a model goes. */
export function DeleteModelDialog({
	projectId,
	id,
	title,
	onClose,
	onGone,
}: {
	projectId: string;
	id: string;
	title: string;
	onClose: () => void;
	/** Called right before it's deleted. */
	onGone?: () => void;
}) {
	const files = useModel(id).model?.ownFiles ?? [];
	const [text, setText] = React.useState("");
	const isSure = text.trim().toLowerCase() === "confirm";
	return (
		<Dialog
			open
			onOpenChange={onClose}
			title={`Delete “${title}”?`}
			description={`Its variants and your comments are deleted.${files.length > 0 ? "" : " The files it was made from stay where they are."}`}
		>
			<form
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					if (!isSure) return;
					onClose();
					onGone?.();
					void attempt(api.model.delete.mutate({ id: projectId, model: id }));
				}}
			>
				{files.length > 0 && (
					<div className="bg-destructive/10 flex flex-col gap-1.5 rounded-xl px-3.5 py-3">
						<p className="text-pretty">
							{files.length === 1
								? "This file is in the model’s folder, so it’s deleted too:"
								: `These ${files.length} files are in the model’s folder, so they’re deleted too:`}
						</p>
						<ul className="text-muted-foreground max-h-28 overflow-y-auto font-mono text-xs [overflow-wrap:anywhere]">
							{files.map((file) => (
								<li key={file}>{file}</li>
							))}
						</ul>
						<p className="text-muted-foreground text-xs text-pretty">
							Without its script or Blender file, the model can’t be changed or
							made again. Copy what you want to keep first.
						</p>
					</div>
				)}
				<label htmlFor="delete-model" className="flex flex-col gap-1.5">
					<span className="text-muted-foreground text-2sm">
						Type <span className="text-foreground font-medium">confirm</span> to
						delete it
					</span>
					<Input
						id="delete-model"
						value={text}
						autoComplete="off"
						spellCheck={false}
						placeholder="confirm"
						onChange={({ target }) => setText(target.value)}
					/>
				</label>
				<DialogFooter>
					<Button type="button" variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button type="submit" variant="destructive" disabled={!isSure}>
						Delete
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	);
}

/** Asks before a group goes. */
export function DeleteGroupDialog({
	projectId,
	group,
	onClose,
	onGone,
}: {
	projectId: string;
	group: ModelGroup;
	onClose: () => void;
	onGone: () => void;
}) {
	return (
		<Dialog
			open
			onOpenChange={onClose}
			title={`Delete the group “${group.title}”?`}
			description="The models and groups in it stay. They move to where this group is now."
		>
			<DialogFooter>
				<Button variant="ghost" onClick={onClose}>
					Cancel
				</Button>
				<Button
					variant="destructive"
					onClick={() => {
						onClose();
						onGone();
						void attempt(
							api.model.deleteGroup.mutate({ id: projectId, group: group.id }),
						);
					}}
				>
					Delete
				</Button>
			</DialogFooter>
		</Dialog>
	);
}

export type { ModelSummary };
