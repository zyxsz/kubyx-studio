import { t } from "@kubyx-studio/ui/lib/language";
import { useProject } from "@/lib/overview";
import { Choice, Lead, MainButton, Title } from "./parts";

/** The last question before the app: what to build first. */
export function Wishes({
	isLeaving,
	onFinish,
}: {
	isLeaving: boolean;
	onFinish: (wish?: string) => void;
}) {
	const project = useProject();
	const wishes = [
		{
			title: t("Show me around my game"),
			detail: t("An agent looks at it, and tells you what’s there"),
			text: t(
				"Look around in this game, and tell me what’s there, how it’s built, and what you’d do next.",
			),
		},
		{
			title: t("Find an idea with me"),
			detail: t("For a new game, or for the next big thing"),
			text: t(
				"Help me find an idea for this game. Ask me a few questions first, then show me three ideas.",
			),
		},
		{
			title: t("Build something small"),
			detail: t("The quickest way to see how it works"),
			text: t(
				"Build a small island with a shop and two pets in front of it, so I can see how you work.",
			),
		},
	];
	return (
		<>
			<Title>What do we build first?</Title>
			<Lead>
				Take one of these to begin with, or go straight in. You can change every
				word before you send it.
			</Lead>
			<div className="flex w-full max-w-108 flex-col gap-2.5">
				{project &&
					wishes.map(({ title, detail, text }) => (
						<Choice
							key={title}
							title={title}
							detail={detail}
							disabled={isLeaving}
							onClick={() => onFinish(text)}
						/>
					))}
				<MainButton
					className="mt-2 self-start"
					loading={isLeaving}
					onClick={() => onFinish()}
				>
					Go to the app
				</MainButton>
			</div>
		</>
	);
}
