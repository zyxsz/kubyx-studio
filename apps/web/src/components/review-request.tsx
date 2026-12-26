import type { Approval } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { PixelIcon } from "@kubyx-studio/ui/components/pixel-icon";
import { count } from "@/lib/models-3d";
import { usePanelActions } from "@/lib/panel";

type Request = Extract<Approval["request"], { type: "review" }>;

/** The agent wants the user to look at a 3D model. The answer is given on its page. */
export function ReviewRequest({
	request: { modelId, title, ask, clips },
	onLater,
}: {
	request: Request;
	/** The agent stops waiting. The review stays on the model's page. */
	onLater: () => void;
}) {
	const { openModel } = usePanelActions();
	return (
		<section
			data-slot="review-request"
			aria-label={`Review ${title}`}
			className="glass-tab text-2sm mx-2 -mb-3.5 rounded-t-[17px] px-3.5 pt-3 pb-3.5"
		>
			<div className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2.5">
				<PixelIcon name="needs-you" className="mt-0.5" />
				<div>
					<h3 className="text-sm font-medium">
						Have a look at “{title}”
						{clips.length > 0 && (
							<span className="text-soft pl-2 font-normal">
								{count(clips.length, "animation")}
							</span>
						)}
					</h3>
					<p className="text-muted-foreground text-pretty">{ask}</p>
				</div>
			</div>
			<div className="flex items-center gap-1.5 pt-2.5 pb-3">
				<Button variant="ghost" className="-ml-1.5" onClick={onLater}>
					Not now
				</Button>
				<Button className="ml-auto" onClick={() => openModel({ id: modelId })}>
					Have a look
				</Button>
			</div>
		</section>
	);
}
