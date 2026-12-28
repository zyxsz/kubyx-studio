import type { IssueSummary } from "@kubyx-studio/api/contract";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
} from "@kubyx-studio/ui/components/context-menu";
import { DropdownMenuItem } from "@kubyx-studio/ui/components/dropdown-menu";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { KubyxMark } from "@kubyx-studio/ui/components/kubyx-mark";
import { formatClock } from "@kubyx-studio/ui/components/playtest";
import { Rail, RailItem } from "@kubyx-studio/ui/components/rail";
import { notify } from "@kubyx-studio/ui/components/sonner";
import { useElapsed } from "@kubyx-studio/ui/hooks/use-elapsed";
import { CheckIcon } from "@kubyx-studio/ui/lib/icons";
import { tt } from "@kubyx-studio/ui/lib/language";
import { useNavigate } from "@tanstack/react-router";
import { api, attempt } from "@/lib/api";
import { useAppUpdate } from "@/lib/app-update";
import { useGameSounds } from "@/lib/game-sounds";
import { stateOf, useModels } from "@/lib/models-3d";
import { useOverview, useProject, useThreads } from "@/lib/overview";
import { usePlaying } from "@/lib/playtest-overlay";
import { useStudios } from "@/lib/studios";
import { isClosed, useWork } from "@/lib/work";
import { useWorkflows } from "@/lib/workflows";
import type { PageName } from "./app-sidebar";

/** Everything in the app that isn't a Thread. */
export function AppRail({
	page,
	onOpenSettings,
}: {
	page?: PageName;
	onOpenSettings: () => void;
}) {
	const { places, playtests } = useOverview();
	const threads = useThreads();
	const project = useProject();
	const navigate = useNavigate();
	const { found } = useAppUpdate();
	const { issues } = useWork();
	const studios = useStudios()?.studios.length ?? 0;
	const playing = usePlaying();
	const played = useElapsed(playing?.startedAt ?? 0, playing !== undefined);
	const openIssues = issues.filter((issue) => !isClosed(issue)).length;
	const isBeingDone = ({ status, threadId }: IssueSummary) =>
		status === "in-progress" &&
		threads.some(({ id, status }) => id === threadId && status === "working");
	const own = (all: { projectId: string }[]) =>
		all.filter(({ projectId }) => projectId === project?.id).length;
	const models = (useModels()?.models ?? []).map(stateOf);
	const reviews = models.filter((state) => state === "review").length;
	const isMaking = models.some(
		(state) => state === "working" || state === "exporting",
	);
	/** They only stop waiting. Nothing is approved, and no agent is told. */
	const markDone = async () => {
		if (!project) return;
		const many = await attempt(
			api.model.putReviewsAside.mutate({ id: project.id }),
		);
		if (!many) return;
		notify({
			kind: "success",
			title:
				many === 1
					? "1 model no longer waits for you"
					: `${many} models no longer wait for you`,
			description: "Nothing was sent to the agents.",
		});
	};
	const sounds = useGameSounds();
	const waiting = sounds?.sounds.filter(({ ask }) => ask).length ?? 0;
	const { workflows = [], runs = [] } = useWorkflows() ?? {};
	const running = runs.filter(
		({ state, threadId }) =>
			state === "running" &&
			threads.some(({ id, status }) => id === threadId && status === "working"),
	).length;
	const count = (many: number, one: string, more: string) =>
		many > 0 ? `${many} ${many === 1 ? one : more}` : undefined;
	const current = (...names: PageName[]) =>
		page && names.includes(page) ? "page" : undefined;
	return (
		<Rail logo={<KubyxMark className="text-foreground/80" />}>
			<RailItem
				icon="issues"
				order={0}
				about={count(openIssues, "open issue", "open issues")}
				dot={
					issues.some(isBeingDone) ? "on" : openIssues > 0 ? "some" : undefined
				}
				disabled={!project}
				aria-current={current("issues")}
				onClick={() => void navigate({ to: "/issues" })}
			>
				Issues
			</RailItem>
			<RailItem
				icon="designs"
				order={1}
				disabled={!project}
				aria-current={current("designs", "design-kit")}
				onClick={() => void navigate({ to: "/designs" })}
			>
				Designs
			</RailItem>
			<ContextMenu>
				<ContextMenuTrigger className="flex flex-col rounded-xl">
					<RailItem
						icon="models"
						order={2}
						about={
							count(reviews, "model waits for you", "models wait for you") ??
							(isMaking
								? "A model is being made"
								: count(models.length, "model", "models"))
						}
						dot={isMaking ? "on" : reviews > 0 ? "some" : undefined}
						disabled={!project}
						aria-current={current("3d")}
						onClick={() => void navigate({ to: "/3d" })}
					>
						3D
					</RailItem>
				</ContextMenuTrigger>
				<ContextMenuContent>
					<DropdownMenuItem
						disabled={!project || reviews === 0}
						onClick={() => void markDone()}
					>
						<Icon icon={CheckIcon} className="text-muted-foreground" />
						{reviews === 0
							? "No model waits for you"
							: "Mark all that wait for you as done"}
					</DropdownMenuItem>
				</ContextMenuContent>
			</ContextMenu>
			<RailItem
				icon="sounds"
				order={3}
				about={
					count(waiting, "sound waits for you", "sounds wait for you") ??
					(sounds?.jobs.length
						? "Sounds are being made"
						: count(sounds?.sounds.length ?? 0, "sound", "sounds"))
				}
				dot={sounds?.jobs.length ? "on" : waiting > 0 ? "some" : undefined}
				disabled={!project}
				aria-current={current("sounds")}
				onClick={() => void navigate({ to: "/sounds" })}
			>
				Sounds
			</RailItem>
			<RailItem
				icon="workflows"
				order={4}
				about={
					count(running, "workflow is running", "workflows are running") ??
					count(workflows.length, "workflow", "workflows")
				}
				dot={running > 0 ? "on" : undefined}
				disabled={!project}
				aria-current={current("workflows")}
				onClick={() => void navigate({ to: "/workflows" })}
			>
				Workflows
			</RailItem>
			<RailItem
				icon="places"
				order={5}
				about={count(own(places), "place", "places")}
				disabled={!project}
				aria-current={current("places")}
				onClick={() => void navigate({ to: "/places" })}
			>
				Places
			</RailItem>
			<RailItem
				icon="playtests"
				order={6}
				about={
					playing
						? "You’re playing right now"
						: count(own(playtests), "playtest", "playtests")
				}
				dot={playing && "recording"}
				disabled={!project}
				aria-current={current("playtests")}
				onClick={() => void navigate({ to: "/playtests" })}
			>
				{playing ? formatClock(played) : "Playtests"}
			</RailItem>
			<RailItem
				icon="studios"
				order={7}
				about={count(studios, "Studio is open", "Studios are open")}
				dot={studios > 0 ? "on" : undefined}
				aria-current={current("studios")}
				onClick={() => void navigate({ to: "/studios" })}
			>
				Studios
			</RailItem>
			<RailItem
				icon="memory"
				order={8}
				disabled={!project}
				aria-current={current("memory") ?? current("memory-review")}
				onClick={() => void navigate({ to: "/memory" })}
				className="mt-auto"
			>
				Memory
			</RailItem>
			<RailItem
				icon="settings"
				order={9}
				about={
					found ? tt("Version {0} is ready for you", [found.version]) : "Ctrl ,"
				}
				dot={found ? "some" : undefined}
				onClick={onOpenSettings}
			>
				Settings
			</RailItem>
		</Rail>
	);
}
