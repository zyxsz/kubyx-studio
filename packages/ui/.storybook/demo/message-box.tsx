import * as React from "react";
import {
	Composer,
	ComposerAttach,
	ComposerChip,
	ComposerContextBar,
	ComposerDock,
	ComposerHint,
	type ComposerImage,
	ComposerImages,
	ComposerInput,
	ComposerSend,
	ComposerStop,
	ComposerToolbar,
	QueuedMessage,
	type SubmitMode,
} from "../../src/components/composer";
import { AccessModePicker, ModelPicker } from "./pickers";
import { PlayButtonSample } from "./welcome-screen";

export type Sent = { text: string; images: ComposerImage[] };

/** The message box with everything in it, and a Queued Message that can be edited. */
export function MessageBox({
	working = false,
	placeholder = "Ask for a change",
	defaultText = "",
	selection,
	queued,
	onQueuedChange,
	above,
	isAnswer = false,
	onSend,
}: {
	working?: boolean;
	placeholder?: string;
	defaultText?: string;
	/** The part of a Design the message is about. */
	selection?: { selected: boolean; onRemove: () => void };
	queued?: Sent;
	onQueuedChange?: (queued: Sent | undefined) => void;
	/** A notice or an approval. */
	above?: React.ReactNode;
	/** The message answers an approval, so it can't be queued. */
	isAnswer?: boolean;
	onSend: (message: Sent, mode: SubmitMode) => void;
}) {
	const [text, setText] = React.useState(defaultText);
	const [images, setImages] = React.useState<ComposerImage[]>([]);
	return (
		<ComposerDock
			above={[
				above && <React.Fragment key="above">{above}</React.Fragment>,
				queued && (
					<QueuedMessage
						key="queued"
						onSendNow={() => {
							onQueuedChange?.(undefined);
							onSend(queued, "steer");
						}}
						onEdit={() => {
							setText(queued.text);
							setImages(queued.images);
							onQueuedChange?.(undefined);
						}}
						onRemove={() => onQueuedChange?.(undefined)}
					>
						{queued.text}
					</QueuedMessage>
				),
			]}
		>
			<Composer
				working={working}
				value={text}
				onValueChange={setText}
				images={images}
				onImagesChange={setImages}
				onSubmit={(value, mode) => {
					onSend({ text: value, images }, mode);
					setText("");
					setImages([]);
					selection?.onRemove();
				}}
			>
				<ComposerImages />
				<ComposerContextBar>
					{selection?.selected && (
						<ComposerChip
							media={<PlayButtonSample />}
							detail="Welcome screen"
							onRemove={selection.onRemove}
						>
							Play button
						</ComposerChip>
					)}
				</ComposerContextBar>
				<ComposerInput placeholder={placeholder} />
				<ComposerToolbar>
					<ComposerAttach />
					<ModelPicker />
					<AccessModePicker />
					{isAnswer ? <span className="ml-auto" /> : <ComposerHint />}
					{working && <ComposerStop />}
					<ComposerSend />
				</ComposerToolbar>
			</Composer>
		</ComposerDock>
	);
}
