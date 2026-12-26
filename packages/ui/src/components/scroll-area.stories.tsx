import { ClaudeIcon, CodexIcon } from "@kubyx-studio/ui/lib/icons";
import { useState } from "react";
import preview from "#.storybook/preview";
import { Picker, PickerOptions } from "./picker";

const models = [
	"Opus 5.6",
	"Opus 5.5",
	"Sonnet 5.6",
	"Haiku 5.5",
	"Fable 5.2",
	"GPT-6.3 Astra",
	"GPT-6.2 Astra",
	"GPT-6.2 Sol",
	"GPT-6.1 Terra",
	"GPT-6.1 Sol",
	"GPT-6 Astra",
	"GPT-6 Sol",
	"GPT-6 Luna",
].map((label) => ({
	value: label,
	label,
	icon: label.startsWith("GPT") ? CodexIcon : ClaudeIcon,
}));

function Example() {
	const [model, setModel] = useState("Haiku 5.5");
	return (
		<div className="flex h-90 items-end">
			<Picker label={model} align="start">
				<PickerOptions
					title="Model"
					options={models}
					value={model}
					onValueChange={setModel}
				/>
			</Picker>
		</div>
	);
}

const meta = preview.meta({ title: "Base/Scroll area", component: Example });

/** Open the menu: it doesn't fit, so it scrolls. */
export const LongMenu = meta.story();
