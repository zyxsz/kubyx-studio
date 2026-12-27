import type {
	BlenderWork,
	ModelComment,
	ModelPace,
	ModelReview,
	ModelSummary,
	Models,
	ModelVariant,
} from "@kubyx-studio/api/contract";
import { locale } from "@kubyx-studio/ui/lib/language";
import * as React from "react";
import { api, attempt, designUrl } from "./api";
import { ModelsContext } from "./contexts";
import {
	useOverview,
	useOverviewPart,
	useProject,
	useThreads,
} from "./overview";

/** Keeps the 3D models of the open Project up to date. They change often while one is made, so it asks one at a time. */
export function ModelsProvider({ children }: { children: React.ReactNode }) {
	const { modelRevision } = useOverview();
	const threads = useThreads();
	const id = useProject()?.id;
	const [found, setFound] = React.useState<{ id: string; all: Models }>();
	const asking = React.useRef<{ isBusy: boolean; isOld: boolean }>({
		isBusy: false,
		isOld: false,
	});
	// Whether an agent is at one of them depends on its Thread.
	const makers = new Set(found?.all.models.map(({ threadId }) => threadId));
	const states = threads
		.filter((thread) => makers.has(thread.id))
		.map((thread) => `${thread.id}${thread.status}`)
		.sort()
		.join();
	// biome-ignore lint/correctness/useExhaustiveDependencies: these say that something changed.
	React.useEffect(() => {
		if (!id) return;
		let isCurrent = true;
		const ask = async () => {
			if (asking.current.isBusy) {
				asking.current.isOld = true;
				return;
			}
			asking.current = { isBusy: true, isOld: false };
			const all = await api.model.all.query({ id }).catch(() => null);
			asking.current.isBusy = false;
			if (all && isCurrent) setFound({ id, all });
			if (asking.current.isOld) void ask();
		};
		void ask();
		return () => {
			isCurrent = false;
		};
	}, [id, modelRevision, states]);
	return (
		<ModelsContext value={found && found.id === id ? found.all : null}>
			{children}
		</ModelsContext>
	);
}

/** Null until they're here. */
export const useModels = () => React.use(ModelsContext);

export function useModel(id: string) {
	const all = useModels();
	return {
		isReady: all !== null,
		files: all?.files ?? "",
		model: all?.models.find((model) => model.id === id),
	};
}

export const modelUrls = (files: string, id: string) => ({
	variant: ({ id: variant, stamp }: Pick<ModelVariant, "id" | "stamp">) =>
		designUrl(`${files}file/${id}/${variant}.glb?v=${stamp}`),
	draft: (stamp: string) => designUrl(`${files}draft/${id}?v=${stamp}`),
	thumb: (stamp: string) => designUrl(`${files}thumb/${id}?v=${stamp}`),
	picture: (comment: string) => designUrl(`${files}picture/${id}/${comment}`),
	decoder: designUrl(`${files}draco/`),
});

/** Whether the agent is still at it, waits, or left it unfinished. */
export const stateOf = ({
	status,
	isWorking,
	review,
	exporting,
}: ModelSummary) =>
	exporting
		? "exporting"
		: // It asked the user to look, so there's nothing in the making until they did.
			review
			? "review"
			: status === "working"
				? isWorking
					? "working"
					: "stopped"
				: "ready";

/**
 * What its agent does right now, by the steps of its Thread or of the one it works for. Nothing when that Thread makes
 * several at once, because the step may be about another one.
 */
export function useMakerStep(model: ModelSummary) {
	const { threadId } = model;
	const making = (useModels()?.models ?? []).filter(
		(one) => one.threadId === threadId && stateOf(one) === "working",
	);
	const isOnly = making.length === 1 && making[0]?.id === model.id;
	return useOverviewPart(({ threads }) => {
		if (!isOnly) return undefined;
		let thread = threads.find(({ id }) => id === threadId);
		while (thread && !thread.trail && thread.parentId) {
			const { parentId } = thread;
			thread = threads.find(({ id }) => id === parentId);
		}
		return thread?.trail?.steps.find(({ state }) => state === "working")?.title;
	});
}

export function useModelComments(projectId: string, id: string) {
	const { modelRevision } = useOverview();
	const [comments, setComments] = React.useState<ModelComment[]>([]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision means something changed.
	React.useEffect(() => {
		let isCurrent = true;
		void api.model.comments.query({ id: projectId, model: id }).then(
			(all) => isCurrent && setComments(all),
			() => {},
		);
		return () => {
			isCurrent = false;
		};
	}, [projectId, id, modelRevision]);
	return comments;
}

/** What Blender does and takes, asked for only while somebody looks. */
export function useBlenderWork(isOn: boolean): BlenderWork | null {
	const [work, setWork] = React.useState<BlenderWork | null>(null);
	React.useEffect(() => {
		if (!isOn) {
			setWork(null);
			return;
		}
		let isCurrent = true;
		let timer: ReturnType<typeof setTimeout>;
		const ask = async () => {
			const next = await api.model.work.query().catch(() => null);
			if (!isCurrent) return;
			setWork(next);
			timer = setTimeout(ask, 1100);
		};
		void ask();
		return () => {
			isCurrent = false;
			clearTimeout(timer);
		};
	}, [isOn]);
	return work;
}

export type Verdict = "good" | "changes";
export type ReviewDraft = {
	/** Of the model itself. */
	verdict?: Verdict;
	clips: Record<string, Verdict>;
	text: string;
};

/** A pace of an animation is judged like an animation of its own. */
export const paceKey = (
	clip: string,
	{ title, size }: Pick<ModelPace, "title" | "size">,
) => `${clip} @ ${size ? `${size}, ` : ""}${title}`;

/** The paces an animation has in one size. */
export const pacesIn = (paces: ModelPace[], size: string | null) =>
	paces.filter((pace) => !pace.size || pace.size === size);

/** One mark for several things: good once all are, and to change as soon as one is. */
export const markOfAll = (marks: (Verdict | undefined)[]) =>
	marks.includes("changes")
		? "changes"
		: marks.length > 0 && marks.every((mark) => mark === "good")
			? "good"
			: undefined;

const empty: ReviewDraft = { clips: {}, text: "" };
/** What the user chose so far. It stays while they look at something else. */
const drafts = new Map<string, ReviewDraft>();

export function useReviewDraft(modelId: string, review: ModelReview | null) {
	const key = `${modelId}/${review?.id ?? ""}`;
	const [, redraw] = React.useReducer((count: number) => count + 1, 0);
	const draft = drafts.get(key) ?? empty;
	return {
		draft,
		change: (change: Partial<ReviewDraft>) => {
			drafts.set(key, { ...(drafts.get(key) ?? empty), ...change });
			redraw();
		},
		clear: () => {
			drafts.delete(key);
			redraw();
		},
	};
}

export const sendReview = (
	projectId: string,
	model: string,
	variant: string | null,
	draft: ReviewDraft,
	/** The Thread that gets it. */
	to: string,
) =>
	attempt(
		api.model.answer.mutate({ id: projectId, model, variant, to, ...draft }),
	);

export const kindNames = {
	map: "Map",
	object: "Object",
	entity: "Character",
} as const;

export const count = (many: number, one: string) =>
	`${many.toLocaleString(locale())} ${one}${many === 1 ? "" : "s"}`;

export async function toBase64(blob: Blob) {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let text = "";
	for (let at = 0; at < bytes.length; at += 8192) {
		text += String.fromCharCode(...bytes.subarray(at, at + 8192));
	}
	return btoa(text);
}
