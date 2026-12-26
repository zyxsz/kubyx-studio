import type {
	PlaytestRef,
	Preferences,
	Provider,
	WorkRef,
} from "@kubyx-studio/api/contract";
import { EffortMark } from "@kubyx-studio/ui/components/effort-mark";
import { issueStatusLooks } from "@kubyx-studio/ui/components/issue";
import type { ComposerOption } from "@kubyx-studio/ui/lib/composer-options";
import {
	AccessIcon,
	AssetIcon,
	BrowserIcon,
	DelegateIcon,
	DesignIcon,
	EffortIcon,
	FastIcon,
	IssueIcon,
	NewThreadIcon,
	PlaytestIcon,
	SettingsIcon,
	ShortenIcon,
	WorkflowIcon,
} from "@kubyx-studio/ui/lib/icons";
import * as React from "react";
import { kindIcons } from "@/components/model-picture";
import { accessLooks } from "@/components/preference-pickers";
import { api, attempt } from "./api";
import { AppActionsContext } from "./contexts";
import { PIECES, useDesigns } from "./designs";
import { effortLooks, providerLooks } from "./models";
import { useModels } from "./models-3d";
import { useActiveModels, useOverview, useProject } from "./overview";
import { usePanelActions } from "./panel";
import { formatWhen } from "./time";
import { isClosed, refOf, useWork } from "./work";
import { useWorkflows } from "./workflows";

/** What only the window around the message box can do. */
export type AppActions = {
	newThread: () => void;
	openSettings: () => void;
	/** Everything about a Thread. */
	openDetails: (threadId: string) => void;
};

/** What ! offers in the message box: things from the app that can go with a message. */
export function useThings(
	/** Attaches one to the message. */
	onPlaytest: (playtest: PlaytestRef) => void,
	onWork?: (work: WorkRef) => void,
): ComposerOption[] {
	const project = useProject();
	const { plans, issues } = useWork();
	const open = issues.filter((issue) => !isClosed(issue));
	const work = onWork
		? [
				...plans.flatMap((plan) => {
					const count = open.filter(({ planId }) => planId === plan.id).length;
					return count === 0
						? []
						: {
								id: plan.id,
								label: plan.title,
								detail: `${count} open ${count === 1 ? "issue" : "issues"}`,
								icon: IssueIcon,
								source: {
									icon: IssueIcon,
									label: plan.kind === "feature" ? "Feature" : "Plan",
								},
								onSelect: () => onWork(refOf(plan)),
							};
				}),
			]
		: [];
	const single = onWork
		? open.map((issue) => ({
				id: issue.id,
				label: `#${issue.number} ${issue.title}`,
				icon: issueStatusLooks[issue.status].icon,
				source: { icon: IssueIcon, label: "Issue" },
				onSelect: () => onWork(refOf(issue)),
			}))
		: [];
	const playtests = useOverview()
		.playtests.filter(
			({ projectId, comments }) => projectId === project?.id && comments > 0,
		)
		.slice(0, 30)
		.map(({ id, title, comments, startedAt }) => ({
			id,
			label: title,
			detail: `${comments} ${comments === 1 ? "comment" : "comments"}, ${formatWhen(startedAt)}`,
			icon: PlaytestIcon,
			source: { icon: PlaytestIcon, label: "Playtest" },
			onSelect: async () => {
				const found = await attempt(api.playtest.get.query({ id }));
				if (!found) return;
				onPlaytest({
					id,
					title,
					comments: found.comments.map((comment) => comment.id),
				});
			},
		}));
	return [...work, ...playtests, ...single];
}

/** The workflows, Designs and 3D models that ! tags in the text. Workflows lead, and the rest begins with the newest. */
export function useTags(): ComposerOption[] {
	const models = useModels()?.models ?? [];
	const designs = useDesigns()?.designs ?? [];
	const workflows = useWorkflows()?.workflows ?? [];
	const steps = workflows.map(({ id, title, about, categories }) => ({
		id: `workflow:${id}`,
		label: title,
		detail: [categories.join(", "), about].filter(Boolean).join(" · "),
		icon: WorkflowIcon,
		source: { icon: WorkflowIcon, label: "Workflow" },
		tag: { kind: "workflow" as const, id },
	}));
	const seen = [
		...models.map(({ id, title, about, kind, updatedAt }) => ({
			updatedAt,
			option: {
				id: `model:${id}`,
				label: title,
				detail: about,
				icon: kindIcons[kind],
				source: { icon: AssetIcon, label: "3D model" },
				tag: { kind: "model" as const, id },
			},
		})),
		...designs
			.filter(({ id }) => id !== PIECES)
			.map(({ id, title, about, updatedAt }) => ({
				updatedAt,
				option: {
					id: `design:${id}`,
					label: title,
					detail: about,
					icon: DesignIcon,
					source: { icon: DesignIcon, label: "Design" },
					tag: { kind: "design" as const, id },
				},
			})),
	]
		.sort((a, b) => b.updatedAt - a.updatedAt)
		.map(({ option }) => option);
	return [...steps, ...seen];
}

/** What / does in the message box, besides skills. */
export function useCommands({
	preferences: { model, effort, fast, accessMode },
	provider,
	onChange,
	onShorten,
	onPlaytest,
}: {
	preferences: Preferences;
	/** A Thread that already began stays with its Provider. */
	provider?: Provider;
	onChange: (change: Partial<Preferences>) => void;
	/** Missing while there's nothing to shorten, or the agent works. */
	onShorten?: () => void;
	/** Attaches one to the message. */
	onPlaytest: (playtest: PlaytestRef) => void;
}): ComposerOption[] {
	const playtests = useThings(onPlaytest);
	const models = useActiveModels(model);
	const { openView } = usePanelActions();
	const { newThread, openSettings } = React.use(AppActionsContext);
	const current = models.find(({ id }) => id === model);
	const commands: (ComposerOption | false | undefined)[] = [
		{
			id: "model",
			label: "model",
			detail: "Choose who answers in this Thread",
			icon: providerLooks[current?.provider ?? "claude"].icon,
			options: models
				.filter((candidate) => !provider || candidate.provider === provider)
				.map(({ id, name, provider: from }) => ({
					id,
					label: name,
					icon: providerLooks[from].icon,
					isCurrent: id === model,
					onSelect: () => onChange({ model: id }),
				})),
		},
		current !== undefined &&
			current.efforts.length > 0 && {
				id: "effort",
				label: "effort",
				detail: "How long it thinks",
				icon: EffortIcon,
				options: current.efforts.map((value) => ({
					id: value,
					media: <EffortMark effort={value} labelled />,
					...effortLooks[value],
					isCurrent: value === effort,
					onSelect: () => onChange({ effort: value }),
				})),
			},
		current?.hasFast && {
			id: "fast",
			label: "fast",
			detail: fast ? "Back to normal speed" : "Answer faster, for more usage",
			icon: FastIcon,
			isCurrent: fast,
			onSelect: () => onChange({ fast: !fast }),
		},
		{
			id: "access",
			label: "access",
			detail: "How much the agent may do without asking",
			icon: AccessIcon,
			options: accessLooks.map(({ value, ...look }) => ({
				id: value,
				...look,
				isCurrent: value === accessMode,
				onSelect: () => onChange({ accessMode: value }),
			})),
		},
		onShorten && {
			id: "compact",
			label: "compact",
			detail: "Summarize older messages, to make room for more",
			icon: ShortenIcon,
			onSelect: onShorten,
		},
		playtests.length > 0 && {
			id: "playtest",
			label: "playtest",
			detail: "Attach what you wrote down while playing",
			icon: PlaytestIcon,
			options: playtests,
		},
		{
			id: "agents",
			label: "agents",
			detail: "Show the sub-agents of this Thread",
			icon: DelegateIcon,
			onSelect: () => openView("agents"),
		},
		{
			id: "browser",
			label: "browser",
			detail: "Open a browser beside the Thread",
			icon: BrowserIcon,
			onSelect: () => openView("browser"),
		},
		{
			id: "new",
			label: "new",
			detail: "Start a new Thread",
			icon: NewThreadIcon,
			onSelect: newThread,
		},
		{
			id: "settings",
			label: "settings",
			detail: "Fonts, text size and more",
			icon: SettingsIcon,
			onSelect: openSettings,
		},
	];
	return commands.filter((command) => Boolean(command)) as ComposerOption[];
}
