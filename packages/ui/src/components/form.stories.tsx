import preview from "#.storybook/preview";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Label } from "./label";
import { Switch } from "./switch";
import { Textarea } from "./textarea";

const meta = preview.meta({ title: "Base/Form controls", component: Input });

export const Fields = meta.story({
	render: () => (
		<div className="flex w-80 flex-col gap-3">
			<Input placeholder="Project name" />
			<Input defaultValue="Sky Islands Tycoon" />
			<Input defaultValue="C:/Games/missing" aria-invalid />
			<Input placeholder="Connect Studio first" disabled />
			<Textarea placeholder="What is this game about?" />
		</div>
	),
});

export const Toggles = meta.story({
	render: () => (
		<div className="flex flex-col gap-4">
			<Label>
				<Switch defaultChecked /> Play a sound when an agent needs me
			</Label>
			<Label>
				<Switch /> Open Studio when Kubyx starts
			</Label>
			<Label>
				<Switch disabled /> Not available yet
			</Label>
			<Label>
				<Checkbox defaultChecked /> Include the thumbnail
			</Label>
			<Label>
				<Checkbox /> Remember for this Thread
			</Label>
		</div>
	),
});
