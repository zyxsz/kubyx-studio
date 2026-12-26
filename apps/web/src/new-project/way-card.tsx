import type { ModelWay } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Icon } from "@kubyx-studio/ui/components/icon";
import { ArrowRightIcon, AssetIcon } from "@kubyx-studio/ui/lib/icons";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import { shapes } from "@kubyx-studio/viewer/world/shapes";
import { useNavigate } from "@tanstack/react-router";
import { useModels } from "@/lib/models-3d";
import { useProject } from "@/lib/overview";
import { WorldView } from "@/welcome/world-view";
import { beginNewProject, isWayAnswered } from "./draft";

/** Goes to the question how the open Project makes its 3D models, and back here after it. Null once it's answered. */
export function useOpenWay() {
	const project = useProject();
	const way: ModelWay | null | undefined = useModels()?.way;
	const navigate = useNavigate();
	if (!project || way !== null || isWayAnswered(project.id)) return null;
	const { id, name, path } = project;
	return () => {
		beginNewProject({
			kind: "way",
			step: "way",
			project: { id, name, path },
			back: location.pathname,
		});
		void navigate({ to: "/new" });
	};
}

/** Keeps the question in sight after someone chose to decide later. */
export function WayCard({ className }: { className?: string }) {
	const choose = useOpenWay();
	if (!choose) return null;
	return (
		<section
			data-slot="way-card"
			aria-label="How 3D models are made"
			className={cn(
				"inset-ring-divider animate-in fade-in relative flex w-full items-center gap-4 overflow-hidden rounded-3xl bg-[#1c1b20] py-3 pr-4 pl-1 text-left inset-ring duration-200",
				className,
			)}
		>
			<WorldView
				shape={shapes.either}
				cell={2}
				zoom={1.3}
				className="-my-3 h-24 w-34 shrink-0"
			/>
			<div className="min-w-0 flex-1">
				<h2 className="text-sm font-medium">Blender or native code?</h2>
				<p className="text-muted-foreground text-2sm text-pretty">
					Choose how 3D models are made. Until then, agents ask you first.
				</p>
			</div>
			<Button onClick={choose}>Choose</Button>
		</section>
	);
}

/** The same in one row, for the sidebar. */
export function WayRow() {
	const choose = useOpenWay();
	if (!choose) return null;
	return (
		<button
			type="button"
			data-slot="way-row"
			onClick={choose}
			className={cn(
				"group/way animate-in fade-in mb-2.5 flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl bg-[#1f1e24] py-2 pr-2.5 pl-[11px] text-left transition-colors duration-100 hover:bg-[#2a2930]",
				focusRing,
			)}
		>
			<Icon icon={AssetIcon} className="text-soft" />
			<span className="min-w-0 flex-1">
				<span className="text-2sm block truncate font-medium">3D models</span>
				<span className="text-muted-foreground block truncate text-xs">
					Blender or native code?
				</span>
			</span>
			<Icon
				icon={ArrowRightIcon}
				size={14}
				className="text-soft transition-[translate] duration-150 group-hover/way:translate-x-0.5"
			/>
		</button>
	);
}
