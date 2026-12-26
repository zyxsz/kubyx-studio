import preview from "#.storybook/preview";

const meta = preview.meta({ title: "Foundations", tags: ["!autodocs"] });

const colors = [
	{
		title: "Surfaces",
		items: [
			["background", "bg-background", "The app"],
			["muted", "bg-muted", "Your messages"],
			["card", "bg-card", "Code"],
			["popover", "bg-popover", "Menus and tooltips"],
			["secondary", "bg-secondary", "Quiet buttons"],
		],
	},
	{
		title: "Lavender-white",
		items: [
			["primary", "bg-primary", "The main action"],
			["primary-hover", "bg-primary-hover", "Hover"],
			["primary-pressed", "bg-primary-pressed", "Pressed"],
			["hover", "bg-hover", "Rows under the pointer"],
			["selected", "bg-selected", "Selected rows"],
		],
	},
	{
		title: "Status only",
		items: [
			["success", "bg-success", "Connected, added"],
			["warning", "bg-warning", "Needs you, near a limit"],
			["destructive", "bg-destructive", "Failed, removed"],
		],
	},
] as const;

export const Colors = meta.story({
	render: () => (
		<div className="flex flex-col gap-10">
			{colors.map((group) => (
				<section key={group.title}>
					<h2 className="mb-3 text-base font-medium">{group.title}</h2>
					<div className="grid grid-cols-5 gap-4">
						{group.items.map(([name, className, use]) => (
							<div key={name}>
								<div
									className={`inset-ring-border h-20 rounded-xl inset-ring ${className}`}
								/>
								<p className="text-2sm mt-2 font-medium">{name}</p>
								<p className="text-muted-foreground text-xs">{use}</p>
							</div>
						))}
					</div>
				</section>
			))}
		</div>
	),
});

const type = [
	["Heading", "20 / 28 medium", "font-medium text-xl", "Set up Kubyx Studio"],
	["Title", "16 / 24 medium", "font-medium text-base", "Lobby and matchmaking"],
	["Label", "14 / 20 medium", "font-medium text-sm", "Welcome screen"],
	[
		"Body",
		"14 / 22 regular",
		"text-sm/[1.57]",
		"The spawns are in place. Next is the safe zone.",
	],
	["Small", "13 / 18 regular", "text-2sm", "Boat gets stuck at the dock"],
	[
		"Caption",
		"12 / 16 regular",
		"text-muted-foreground text-xs",
		"Resets at 18:00",
	],
	["Status", "11 / 16 regular", "text-2xs text-warning", "Needs you 4m"],
	[
		"Code",
		"Geist Mono 12 / 20",
		"font-mono text-xs/(--code-line)",
		"ring.Parent = workspace.Lobby",
	],
] as const;

export const Type = meta.story({
	render: () => (
		<div className="flex max-w-3xl flex-col">
			{type.map(([name, size, className, sample]) => (
				<div
					key={name}
					className="border-divider grid grid-cols-[90px_160px_1fr] items-baseline border-t py-4 first:border-0"
				>
					<span className="text-2sm font-medium">{name}</span>
					<span className="text-soft text-xs">{size}</span>
					<span className={className}>{sample}</span>
				</div>
			))}
		</div>
	),
});

export const Materials = meta.story({
	render: () => (
		<div className="bg-background relative grid h-90 grid-cols-3 items-center gap-6 overflow-hidden rounded-2xl bg-[url(#)] p-8">
			<div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_40%,#cfcbd855,transparent_40%),radial-gradient(circle_at_75%_60%,#cfcbd844,transparent_45%)]" />
			{[
				["glass", "Message box", "glass rounded-3xl"],
				["glass-tab", "Queued Message", "glass-tab relative rounded-[17px]"],
				["glass-panel", "Side panel", "glass-panel rounded-[17px]"],
			].map(([name, use, className]) => (
				<div key={name} className={`h-40 p-5 ${className}`}>
					<p className="text-sm font-medium">{use}</p>
					<p className="text-muted-foreground font-mono text-xs">.{name}</p>
				</div>
			))}
		</div>
	),
});
