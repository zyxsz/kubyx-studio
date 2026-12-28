import { LinkPreview } from "@kubyx-studio/ui/components/link-preview";
import { Loading } from "@kubyx-studio/ui/components/loading";
import { Toaster } from "@kubyx-studio/ui/components/sonner";
import { UiProvider } from "@kubyx-studio/ui/components/ui-provider";
import { WindowControls } from "@kubyx-studio/ui/components/window-controls";
import {
	createRootRoute,
	useLocation,
	useParams,
} from "@tanstack/react-router";
import * as React from "react";
import { AppUpdate } from "@/components/app-update";
import { Closing } from "@/components/closing";
import { CrashScreen } from "@/components/crash-screen";
import { PictureMenu } from "@/components/picture-menu";
import { Shell } from "@/components/shell";
import {
	hideBrowserMenu,
	openLinksOutside,
	windowActions,
} from "@/lib/desktop";
import { SoundsProvider } from "@/lib/game-sounds";
import { MemoryProvider } from "@/lib/memory";
import { ModelsProvider } from "@/lib/models-3d";
import { OverviewProvider } from "@/lib/overview";
import { PlaytestOverlay } from "@/lib/playtest-overlay";
import { StudiosProvider } from "@/lib/studios";
import { useThreadAlerts } from "@/lib/thread-alerts";
import { WorkProvider } from "@/lib/work";
import { WorkflowsProvider } from "@/lib/workflows";
import { NewProjectPage } from "@/new-project/page";
import { Welcome } from "@/welcome/welcome";

/** The first part of an address, for everything that isn't a Thread. */
const pages = {
	issues: "issues",
	designs: "designs",
	"3d": "3d",
	sounds: "sounds",
	places: "places",
	playtests: "playtests",
	studios: "studios",
	memory: "memory",
	workflows: "workflows",
} as const;

export const Route = createRootRoute({
	component: Root,
	errorComponent: CrashScreen,
});

function Root() {
	const {
		threadId,
		placeId,
		playtestId,
		issueId,
		planId,
		designId,
		modelId,
		groupId,
		workflowId,
	} = useParams({ strict: false });
	const { pathname } = useLocation();
	const [, first, second] = pathname.split("/");
	const page =
		first === "memory" && second === "review"
			? "memory-review"
			: first === "designs" && second === "kit"
				? "design-kit"
				: pages[first as keyof typeof pages];
	React.useEffect(openLinksOutside, []);
	React.useEffect(hideBrowserMenu, []);
	return (
		<UiProvider>
			<PictureMenu>
				<OverviewProvider fallback={<Starting />}>
					<StudiosProvider>
						<WorkProvider>
							<MemoryProvider>
								<WorkflowsProvider>
									<ModelsProvider>
										<SoundsProvider>
											<Welcome>
												<NewProjectPage isOpen={first === "new"}>
													<Shell
														threadId={threadId ?? null}
														page={page}
														placeId={placeId}
														playtestId={playtestId}
														issueId={issueId}
														planId={planId}
														designId={designId}
														modelId={modelId}
														groupId={groupId}
														workflowId={workflowId}
													/>
												</NewProjectPage>
											</Welcome>
										</SoundsProvider>
									</ModelsProvider>
								</WorkflowsProvider>
							</MemoryProvider>
						</WorkProvider>
						<Closing />
						<AppUpdate />
						<ThreadAlerts />
						<PlaytestOverlay />
					</StudiosProvider>
				</OverviewProvider>
			</PictureMenu>
			<LinkPreview />
			<Toaster />
		</UiProvider>
	);
}

function ThreadAlerts() {
	useThreadAlerts();
	return null;
}

function Starting() {
	return (
		<div data-tauri-drag-region className="bg-background flex h-dvh">
			<WindowControls {...windowActions} className="absolute top-0 right-0" />
			<Loading title="Starting Kubyx Studio" />
		</div>
	);
}
