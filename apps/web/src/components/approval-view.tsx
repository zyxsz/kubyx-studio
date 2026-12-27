import type { Answer, Approval } from "@kubyx-studio/api/contract";
import { CodeBlock, CodeDiff } from "@kubyx-studio/ui/components/code-block";
import {
	ApprovalItem,
	ApprovalRequest,
} from "@kubyx-studio/ui/components/composer-notice";
import { CodeIcon, WebIcon } from "@kubyx-studio/ui/lib/icons";
import type * as React from "react";
import { fileName, readable } from "./step-view";

/** The app's own Studio tools, in plain words. */
const studioQuestions: Record<string, string> = {
	run: "Run this in Studio?",
	playtest: "Playtest the game with these steps?",
	save: "Save the place?",
	publish: "Publish the game to Roblox?",
};

function describe({ request }: Approval): {
	title: string;
	content?: React.ReactNode;
} {
	switch (request.type) {
		case "command":
			return {
				title: "Run this command?",
				content: (
					<CodeBlock wrap code={request.command} className="bg-transparent" />
				),
			};
		case "edit":
			return {
				title: request.isOutside
					? "Change a file outside the Project?"
					: request.others
						? `Change ${request.others + 1} files?`
						: `Change ${fileName(request.path)}?`,
				content: request.patch ? (
					<>
						{(request.isOutside || request.path.includes("/")) && (
							<ApprovalItem icon={CodeIcon}>{request.path}</ApprovalItem>
						)}
						<CodeDiff
							name={request.path}
							patch={request.patch}
							className="max-h-none rounded-none bg-transparent"
						/>
						{request.others && (
							<ApprovalItem icon={CodeIcon}>
								{request.others === 1
									? "And 1 more file"
									: `And ${request.others} more files`}
							</ApprovalItem>
						)}
					</>
				) : (
					<ApprovalItem icon={CodeIcon} detail={request.path}>
						{fileName(request.path)}
					</ApprovalItem>
				),
			};
		// These have a view of their own.
		case "question":
			return { title: request.questions[0]?.question ?? "" };
		case "review":
		case "image-model":
			return { title: request.title };
		case "web":
			return {
				title: "Read this web page?",
				content: <ApprovalItem icon={WebIcon}>{request.url}</ApprovalItem>,
			};
		case "tool":
			if (request.server === "Roblox Studio" && studioQuestions[request.name]) {
				return {
					title: studioQuestions[request.name] ?? "",
					content: request.input && (
						<CodeBlock
							wrap
							name={request.name === "run" ? "luau" : ""}
							code={request.input}
							className="bg-transparent"
						/>
					),
				};
			}
			return {
				title: request.server
					? `Use ${readable(request.name)} from ${readable(request.server)}?`
					: `Use ${readable(request.name)}?`,
				content: request.input !== "{}" && (
					<CodeBlock
						name="json"
						code={request.input}
						className="bg-transparent"
					/>
				),
			};
	}
}

/** The agent's question, in the app's words. */
export function ApprovalView({
	approval,
	onAnswer,
}: {
	approval: Approval;
	onAnswer: (answer: Answer) => void;
}) {
	const { title, content } = describe(approval);
	return (
		<ApprovalRequest
			title={title}
			reason={approval.reason}
			onAllow={() => onAnswer("allow")}
			onAlwaysAllow={
				approval.canAlwaysAllow ? () => onAnswer("always") : undefined
			}
			onDeny={() => onAnswer("deny")}
		>
			{content}
		</ApprovalRequest>
	);
}
