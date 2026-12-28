// The app's own icons for things: a solid shape in a quiet tone, and what matters about it in the strong one. They're
// drawn for 13 to 18 pixels, so every detail is bold. Controls such as arrows stay HugeIcons, see `icons.ts`.

/**
 * What a part does once, when you point at the button or the tool call it's in. The motions are in styles/duo-icons.css.
 * Each one ends as it began.
 */
type Motion =
	| "draw"
	| "lift"
	| "drop"
	| "pop"
	| "blink"
	| "wiggle"
	| "swing"
	| "rock"
	| "crank"
	| "write"
	| "sweep"
	| "hop"
	| "breathe"
	| "squint"
	| "fold"
	| "flicker"
	| "left"
	| "right"
	| "turn-45"
	| "turn-60"
	| "turn-90"
	| "turn-360"
	| "turn-tilted";

type Attributes = Record<string, string | number>;
type Part = [d: string, attributes: Attributes];

export type DuoShape = {
	duo: Part[];
	/** How all of it moves. */
	whole?: Motion;
	/** The page it stands for, which has a larger icon that moves. */
	page?:
		| "issues"
		| "designs"
		| "models"
		| "sounds"
		| "workflows"
		| "places"
		| "playtests"
		| "studios"
		| "memory"
		| "settings";
};

const QUIET = 0.44;
const line = (d: string, width: number, more: Attributes = {}): Part => [
	d,
	{ stroke: "currentColor", strokeWidth: width, ...more },
];

/** A solid shape in the quiet tone. */
const tone = (d: string, more: Attributes = {}): Part => [
	d,
	{ fill: "currentColor", opacity: QUIET, ...more },
];
/** A solid shape in the strong tone. */
const ink = (d: string, more: Attributes = {}): Part => [
	d,
	{ fill: "currentColor", ...more },
];
const inkLine = (d: string, width = 2.4, more: Attributes = {}) =>
	line(d, width, more);
const toneLine = (d: string, width = 2.4, more: Attributes = {}) =>
	line(d, width, { opacity: QUIET, ...more });
/** Softer corners, by the width of its own line. */
const soft = (width: number): Attributes => ({
	stroke: "currentColor",
	strokeWidth: width,
});
/** Around which point, and after how many milliseconds. */
const moves = (
	motion: Motion,
	around = "12px 12px",
	delay = 0,
): Attributes => ({
	className: `duo-${motion}`,
	"data-around": around,
	...(delay > 0 && { "data-after": delay }),
	...(motion === "draw" && { pathLength: 1 }),
});

const box = (x: number, y: number, w: number, h: number, r: number) =>
	`M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1-${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1-${r}-${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r}-${r}z`;
const dot = (x: number, y: number, r: number) =>
	`M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1-${2 * r} 0z`;
const DISC = dot(12, 12, 10);
const TILTED = { transform: "rotate(15 12 12)" };

const around = (count: number, draw: (angle: number) => string) =>
	Array.from({ length: count }, (_, index) =>
		draw((index * 2 * Math.PI) / count),
	).join("");
const at = (angle: number, x: number, y: number) =>
	`${(12 + x * Math.cos(angle) - y * Math.sin(angle)).toFixed(2)} ${(12 + x * Math.sin(angle) + y * Math.cos(angle)).toFixed(2)}`;
const GEAR =
	dot(12, 12, 7.2) +
	around(
		8,
		(angle) =>
			`M${at(angle, -1.3, -9.2)}L${at(angle, 1.3, -9.2)}L${at(angle, 1.9, -5)}L${at(angle, -1.9, -5)}z`,
	);
const BADGE =
	dot(12, 12, 7.5) +
	around(8, (angle) => {
		const [x = 0, y = 0] = at(angle, 0, -6.6).split(" ").map(Number);
		return dot(x, y, 3.4);
	});

const SHIELD =
	"M11 2.35a3 3 0 0 1 2 0l6 2.2a3 3 0 0 1 2 2.85v4.4c0 4.9-3.3 8.3-8 10.1a3 3 0 0 1-2 0c-4.7-1.8-8-5.2-8-10.1V7.4a3 3 0 0 1 2-2.85z";
const BUBBLE =
	"M12 2.5c5.7 0 10 3.9 10 8.9s-4.3 8.9-10 8.9c-1.2 0-2.3-.1-3.4-.4l-3 1.5c-.8.4-1.7-.3-1.5-1.2l.6-2.6C3 16 2 13.9 2 11.4c0-5 4.3-8.9 10-8.9z";
const FOLDER =
	"M2 7a4 4 0 0 1 4-4h2.6a4 4 0 0 1 2.8 1.2l1.3 1.3H18a4 4 0 0 1 4 4V17a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z";
const MOON =
	"M20.9 14.6A9.5 9.5 0 1 1 9.4 3.1c.9-.2 1.5.8 1 1.5a6.8 6.8 0 0 0 9 9c.8-.4 1.8.2 1.5 1z";

const STAR =
	"M12 1.9c.7 0 1.3.4 1.6 1l2.3 4.8 5.2.7c1.5.2 2.1 2 1 3.1l-3.8 3.7.9 5.3c.3 1.5-1.3 2.6-2.6 1.9L12 19.9l-4.6 2.5c-1.3.7-2.9-.4-2.6-1.9l.9-5.3-3.8-3.7c-1.1-1.1-.5-2.9 1-3.1l5.2-.7 2.3-4.8c.3-.6.9-1 1.6-1z";

// Pages

export const IssueIcon: DuoShape = {
	page: "issues",
	duo: [
		tone(box(4, 4, 16, 18, 4.5)),
		ink(box(7.5, 1.75, 9, 5, 2.25)),
		inkLine("M8.25 14.25l2.6 2.6 5-5.35", 2.5, moves("draw")),
	],
};
export const DesignIcon: DuoShape = {
	page: "designs",
	duo: [
		ink(box(2, 3, 20, 5.75, 2.25)),
		tone(box(2, 11.25, 7.25, 10, 2.25), moves("lift", "6px 16px", 60)),
		tone(box(11.75, 11.25, 10.25, 10, 2.25), moves("lift", "17px 16px", 140)),
	],
};
export const AssetIcon: DuoShape = {
	page: "models",
	duo: [
		ink("M12 2.9l7.4 3.9L12 10.7 4.6 6.8z", { ...soft(1.5), ...moves("lift") }),
		tone("M3.75 10.6l6.25 3.3v6.9l-6.25-3.3z", soft(1.5)),
		tone("M20.25 10.6L14 13.9v6.9l6.25-3.3z", soft(1.5)),
	],
};
export const WorkflowIcon: DuoShape = {
	page: "workflows",
	duo: [
		inkLine(
			"M12 8v4M6 14.5a2.5 2.5 0 0 1 2.5-2.5h7a2.5 2.5 0 0 1 2.5 2.5",
			2.25,
		),
		ink(box(8, 1.75, 8, 7.25, 2.5)),
		tone(box(2, 15, 8, 7.25, 2.5), moves("pop", "6px 18.6px", 80)),
		tone(box(14, 15, 8, 7.25, 2.5), moves("pop", "18px 18.6px", 180)),
	],
};
export const PlaceIcon: DuoShape = {
	page: "places",
	whole: "hop",
	duo: [
		tone(
			"M3.5 10.3a8.5 8.5 0 0 1 17 0c0 5-4.3 9.2-7.1 11.3a2.3 2.3 0 0 1-2.8 0C7.8 19.5 3.5 15.3 3.5 10.3z",
		),
		ink(dot(12, 10.25, 3.4)),
	],
};
export const PlaytestIcon: DuoShape = {
	page: "playtests",
	whole: "rock",
	duo: [
		tone(
			"M7 4.75h10c2.5 0 4.2 1.6 4.6 4l.9 5.6c.4 2.7-1.3 4.9-3.6 4.9-1.2 0-2.3-.5-3-1.5L14.7 16H9.3l-1.2 1.75c-.7 1-1.8 1.5-3 1.5-2.3 0-4-2.2-3.6-4.9l.9-5.6c.4-2.4 2.1-4 4.6-4z",
		),
		inkLine("M8 8.25v4.5M5.75 10.5h4.5", 2.25),
		ink(dot(14.6, 12.1, 1.55)),
		ink(dot(17.4, 9, 1.55)),
	],
};
export const StudioIcon: DuoShape = {
	page: "studios",
	duo: [
		tone(box(3.5, 3.5, 17, 17, 4.5), {
			transform: "rotate(15)",
			...moves("turn-tilted"),
		}),
		ink(box(8.5, 8.5, 7, 7, 1.75), TILTED),
	],
};
export const MemoryIcon: DuoShape = {
	page: "memory",
	duo: [
		tone(box(4.5, 2, 17, 20, 4)),
		inkLine("M2.5 7.25h4M2.5 12h4M2.5 16.75h4", 2.25),
		ink(
			"M12.25 2h5.75v9.2c0 .9-1 1.2-1.6.6l-1.275-1.25-1.275 1.25c-.6.6-1.6.3-1.6-.6z",
			moves("drop", "15px 2px"),
		),
	],
};
export const SettingsIcon: DuoShape = {
	page: "settings",
	duo: [
		tone(GEAR, { ...soft(1.5), ...moves("turn-45") }),
		inkLine(dot(12, 12, 3.1), 2.5),
	],
};

// What agents do

export const SearchIcon: DuoShape = {
	whole: "sweep",
	duo: [
		tone(dot(10.5, 10.5, 8.5)),
		inkLine("M17.5 17.5l3.5 3.5", 3),
		inkLine("M6.75 10.5a3.75 3.75 0 0 1 3.75-3.75", 2.2),
	],
};
export const CodeIcon: DuoShape = {
	duo: [
		inkLine("M7.25 7l-5 5 5 5", 2.5, moves("left")),
		inkLine("M16.75 7l5 5-5 5", 2.5, moves("right")),
		toneLine("M13.9 4.25l-3.8 15.5", 2.5),
	],
};
export const TerminalIcon: DuoShape = {
	duo: [
		tone(box(2, 3.25, 20, 17.5, 4.5)),
		inkLine("M6.75 8.75L10 12l-3.25 3.25", 2.4, moves("right")),
		inkLine("M13 15.25h4.25", 2.4, moves("blink", "15px 15px", 120)),
	],
};
export const ImageIcon: DuoShape = {
	duo: [
		tone(box(2, 3, 20, 18, 4.5)),
		ink(dot(8, 8.75, 2.1), moves("lift")),
		ink(
			"M2 17.2l4.9-3.9c.8-.6 1.9-.6 2.6.1l2.2 2.1 3.7-4c.8-.9 2.2-.9 3-.1L22 14.8v1.7a4.5 4.5 0 0 1-4.5 4.5h-11A4.5 4.5 0 0 1 2 17.2z",
		),
	],
};
export const SaveIcon: DuoShape = {
	whole: "breathe",
	duo: [
		tone(
			"M2.5 6.5a4 4 0 0 1 4-4h9.3a4 4 0 0 1 2.9 1.2l1.6 1.6a4 4 0 0 1 1.2 2.9v9.3a4 4 0 0 1-4 4h-11a4 4 0 0 1-4-4z",
		),
		ink(
			"M7.5 2.5h8v3.25a1.75 1.75 0 0 1-1.75 1.75h-4.5A1.75 1.75 0 0 1 7.5 5.75z",
		),
		ink("M6.75 21.5V16a2.5 2.5 0 0 1 2.5-2.5h5.5a2.5 2.5 0 0 1 2.5 2.5v5.5z"),
	],
};
export const UploadIcon: DuoShape = {
	duo: [
		tone(
			"M2.5 14.25h4.7c.6 0 1.1.3 1.4.8.7 1.2 1.9 1.85 3.4 1.85s2.7-.65 3.4-1.85c.3-.5.8-.8 1.4-.8h4.7v2.75a4.5 4.5 0 0 1-4.5 4.5H7A4.5 4.5 0 0 1 2.5 17z",
		),
		inkLine("M12 12.75V3.5M7.75 7.5L12 3.25l4.25 4.25", 2.5, moves("lift")),
	],
};
export const WebIcon: DuoShape = {
	duo: [
		tone(DISC),
		inkLine("M3 12h18", 2),
		inkLine(
			"M12 3c4.7 5.3 4.7 12.7 0 18M12 3c-4.7 5.3-4.7 12.7 0 18",
			2,
			moves("squint"),
		),
	],
};
export const SkillIcon: DuoShape = {
	whole: "breathe",
	duo: [
		tone(
			"M12 5.7C10 4.3 7.4 3.5 4.5 3.5A2.5 2.5 0 0 0 2 6v11a2.5 2.5 0 0 0 2.5 2.5c2.9 0 5.5.6 7.5 2 2-1.4 4.6-2 7.5-2A2.5 2.5 0 0 0 22 17V6a2.5 2.5 0 0 0-2.5-2.5c-2.9 0-5.5.8-7.5 2.2z",
		),
		inkLine("M12 7v13"),
	],
};
export const DelegateIcon: DuoShape = {
	duo: [
		ink(dot(9, 7.25, 4.25)),
		tone(
			"M1.5 18.25c0-3 2.6-4.75 7.5-4.75s7.5 1.75 7.5 4.75a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3z",
		),
		tone(
			"M15.3 11.45a4.25 4.25 0 0 0 0-8.4c1 1.2 1.5 2.6 1.5 4.2s-.5 3-1.5 4.2z",
			{ ...soft(1), ...moves("right") },
		),
		tone(
			"M19 20.75h.5a2.75 2.75 0 0 0 2.75-2.75c0-2.3-1.5-3.8-4.2-4.3.8 1.2 1.3 2.7 1.3 4.5 0 .9-.1 1.8-.35 2.55z",
			{ ...soft(1), ...moves("right") },
		),
	],
};
export const QuestionIcon: DuoShape = {
	duo: [
		tone(BUBBLE),
		inkLine(
			"M9.6 8.9a2.5 2.5 0 1 1 3.7 2.2c-.8.45-1.3.85-1.3 1.6",
			2.2,
			moves("wiggle", "12px 13px"),
		),
		ink(dot(12, 15.9, 1.4)),
	],
};
export const NotifyIcon: DuoShape = {
	whole: "swing",
	duo: [
		tone(
			"M12 2a6.75 6.75 0 0 0-6.75 6.75v3.1c0 .6-.15 1.1-.5 1.6l-1.15 1.8a2 2 0 0 0 1.7 3.1h13.4a2 2 0 0 0 1.7-3.1l-1.15-1.8c-.35-.5-.5-1-.5-1.6v-3.1A6.75 6.75 0 0 0 12 2z",
		),
		inkLine("M9.5 21.5h5", 2.5),
	],
};
export const CommentIcon: DuoShape = {
	duo: [
		tone(BUBBLE),
		inkLine("M12 7.75v7.25M8.4 11.4h7.2", 2.4, moves("turn-90", "12px 11.4px")),
	],
};
export const UnreadIcon: DuoShape = {
	duo: [
		tone(BUBBLE),
		ink(dot(18.5, 5.25, 3.75), moves("pop", "18.5px 5.25px")),
	],
};
export const ToolIcon: DuoShape = {
	whole: "crank",
	duo: [
		tone(
			"M21.1 7.7a6.4 6.4 0 0 1-8.3 7.5l-5.3 5.5a3 3 0 0 1-4.2-4.2l5.5-5.3A6.4 6.4 0 0 1 16.3 2.9c.8.2 1 1.1.5 1.7l-2.3 2.3a1 1 0 0 0-.25 1l.4 1.3c.1.3.35.55.65.65l1.3.4c.35.1.75 0 1-.25l2.3-2.3c.6-.5 1.5-.3 1.7.5z",
			soft(1),
		),
		ink(dot(5.6, 18.4, 1.5)),
	],
};
export const KitIcon: DuoShape = {
	duo: [
		tone(
			"M12 2.25C6.4 2.25 2 6.6 2 12s4.3 9.75 9.6 9.75c1.7 0 2.8-1.1 2.8-2.5 0-1.5-1.1-1.9-1.1-3.1 0-1 .8-1.7 1.9-1.7h2.4c2.7 0 4.4-1.8 4.4-4.5 0-4.5-4.4-7.7-10-7.7z",
		),
		ink(dot(6.9, 11.5, 1.75), moves("pop", "6.9px 11.5px")),
		ink(dot(10.6, 6.9, 1.75), moves("pop", "10.6px 6.9px", 90)),
		ink(dot(16.2, 7.8, 1.75), moves("pop", "16.2px 7.8px", 180)),
	],
};
export const AlertIcon: DuoShape = {
	whole: "wiggle",
	duo: [
		tone(
			"M9.3 3.7a3.1 3.1 0 0 1 5.4 0l7.1 12.5a3.1 3.1 0 0 1-2.7 4.6H4.9a3.1 3.1 0 0 1-2.7-4.6z",
		),
		inkLine("M12 8.25v5", 2.5),
		ink(dot(12, 17, 1.5)),
	],
};
export const AsleepIcon: DuoShape = {
	duo: [
		tone(MOON),
		ink("M17.5 3l.85 2.15L20.5 6l-2.15.85L17.5 9l-.85-2.15L14.5 6l2.15-.85z", {
			...soft(1),
			...moves("pop", "17.5px 6px"),
		}),
	],
};
export const AloneIcon = AsleepIcon;
export const PlanIcon: DuoShape = {
	duo: [
		toneLine(
			"M9 18.5h6.25a3.25 3.25 0 0 0 0-6.5h-6.5a3.25 3.25 0 0 1 0-6.5H15",
			2.5,
		),
		ink(dot(5.5, 18.5, 3.25), moves("pop", "5.5px 18.5px")),
		ink(dot(18.5, 5.5, 3.25), moves("pop", "18.5px 5.5px", 180)),
	],
};

/** A target, for what the user wants to be true in the end. */
export const GoalIcon: DuoShape = {
	duo: [
		tone(dot(12, 12, 9.25)),
		ink(dot(12, 12, 4), moves("pop", "12px 12px")),
	],
};

export const FeatureIcon: DuoShape = {
	duo: [
		tone("M10 5l1.9 5.1L17 12l-5.1 1.9L10 19l-1.9-5.1L3 12l5.1-1.9z", soft(3)),
		inkLine("M19 2.75v5M16.5 5.25h5", 2.4, moves("turn-90", "19px 5.25px")),
	],
};

// The sidebar and the message box

export const NewThreadIcon: DuoShape = {
	duo: [
		tone(box(2.5, 4.5, 17, 17, 4.5)),
		ink("M18.2 2.7a2.2 2.2 0 0 1 3.1 3.1l-8.3 8.3-4 .9.9-4z", {
			...soft(1),
			...moves("write"),
		}),
	],
};
export const EditIcon: DuoShape = {
	whole: "write",
	duo: [
		tone(
			"M14.8 3.9a3.25 3.25 0 0 1 4.6 0l.7.7a3.25 3.25 0 0 1 0 4.6L9 20.3l-5 1.15a1.2 1.2 0 0 1-1.45-1.45L3.7 15z",
		),
		inkLine("M12.75 6.5l4.75 4.75"),
	],
};
export const DeleteIcon: DuoShape = {
	duo: [
		tone(
			"M4.75 7.5h14.5l-.75 10.75a3.5 3.5 0 0 1-3.5 3.25H9a3.5 3.5 0 0 1-3.5-3.25z",
		),
		inkLine(
			"M3.25 6h17.5M8.75 5.5l.5-1.4a2 2 0 0 1 1.9-1.35h1.7a2 2 0 0 1 1.9 1.35l.5 1.4",
			2.25,
			moves("lift"),
		),
	],
};
export const FolderIcon: DuoShape = {
	duo: [tone(FOLDER), inkLine("M3.2 10.25h17.6", 2.4, moves("lift"))],
};
export const OpenFolderIcon: DuoShape = {
	duo: [
		tone(
			"M2 7a4 4 0 0 1 4-4h2.6a4 4 0 0 1 2.8 1.2l1.3 1.3H17a4 4 0 0 1 4 4V14H2z",
		),
		ink(
			"M6.4 11h13.1a2.5 2.5 0 0 1 2.4 3.2l-1.1 3.9a4 4 0 0 1-3.85 2.9H4.9a3 3 0 0 1-2.9-3.85l1.15-3.85A3.4 3.4 0 0 1 6.4 11z",
			moves("fold", "12px 21px"),
		),
	],
};
export const NewProjectIcon: DuoShape = {
	duo: [
		tone(FOLDER),
		inkLine("M12 9.75v7M8.5 13.25h7", 2.4, moves("turn-90", "12px 13.25px")),
	],
};
export const AccessIcon: DuoShape = {
	duo: [
		tone(SHIELD),
		ink(
			"M12 2.2c.35 0 .7.05 1 .15l6 2.2a3 3 0 0 1 2 2.85v4.4c0 4.9-3.3 8.3-8 10.1-.3.1-.65.15-1 .15z",
			moves("blink"),
		),
	],
};
export const AskIcon: DuoShape = {
	duo: [
		tone(SHIELD),
		inkLine(
			"M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.8.45-1.3.85-1.3 1.5",
			2.2,
			moves("wiggle", "12px 13px"),
		),
		ink(dot(12, 16.3, 1.4)),
	],
};
export const AutoIcon: DuoShape = {
	duo: [tone(SHIELD), inkLine("M8 12.25l2.8 2.8 5.2-5.6", 2.5, moves("draw"))],
};
export const FullAccessIcon: DuoShape = {
	duo: [
		tone(DISC),
		ink(
			"M13.3 5.3l-5.9 7.1c-.45.55-.05 1.4.65 1.4H11l-.85 4.2c-.15.85.9 1.35 1.45.7l5.7-7.15c.45-.55.05-1.4-.65-1.4h-2.9l1.05-4.2c.2-.85-.95-1.35-1.5-.65z",
			moves("pop"),
		),
	],
};
export const ActionIcon = FullAccessIcon;
export const WarmIcon: DuoShape = {
	duo: [
		tone(
			"M11 2.3c.3-.6 1.1-.6 1.3 0 .8 2.7 2.1 4.2 3.7 5.9 1.9 2 3.75 3.9 3.75 7a7.75 7.75 0 0 1-15.5 0c0-2.6.95-4.5 2.2-5.9.55-.6 1.45-.3 1.6.5.1.7.35 1.25.8 1.6.1-3.6.6-6.5 2.15-9.1z",
		),
		ink(
			"M11.5 12.6c.3-.25.7-.25 1 0 1.7 1.5 3 2.8 3 4.7a3.5 3.5 0 0 1-7 0c0-1.9 1.3-3.2 3-4.7z",
			moves("flicker", "12px 20.8px"),
		),
	],
};
export const ColdIcon: DuoShape = {
	whole: "turn-60",
	duo: [
		...[0, 60, 120].flatMap((angle): Part[] => [
			toneLine("M12 2.75v18.5", 2.4, { transform: `rotate(${angle} 12 12)` }),
		]),
		...[0, 60, 120, 180, 240, 300].map((angle) =>
			inkLine("M9.5 3.5L12 5.9l2.5-2.4", 2.1, {
				transform: `rotate(${angle} 12 12)`,
			}),
		),
	],
};
export const ShortenIcon: DuoShape = {
	duo: [
		toneLine("M14.5 9.5l6-6M9.5 14.5l-6 6", 2.5),
		inkLine("M20 9.75h-5.75V4", 2.5, moves("right")),
		inkLine("M4 14.25h5.75V20", 2.5, moves("left")),
	],
};
export const QueuedIcon: DuoShape = {
	duo: [tone(DISC), inkLine("M12 6.75V12l3.5 2.25", 2.4, moves("turn-360"))],
};
/** A calendar with a clock: something that happens by itself, later. */
export const ScheduleIcon: DuoShape = {
	duo: [
		tone(box(2.75, 4, 18.5, 17.5, 4.5)),
		inkLine("M7.75 2.5v3.25M16.25 2.5v3.25", 2.4, moves("drop", "12px 4px")),
		inkLine("M12 10v3.75l2.5 1.5", 2.2),
	],
};
export const LockIcon: DuoShape = {
	duo: [
		tone(box(3.75, 10, 16.5, 12, 4)),
		inkLine("M7.75 10V7a4.25 4.25 0 0 1 8.5 0v3", 2.4, moves("lift")),
		ink(dot(12, 16, 1.9)),
	],
};
export const UnlockIcon: DuoShape = {
	duo: [
		tone(box(3.75, 10, 16.5, 12, 4)),
		inkLine("M7.75 10V7a4.25 4.25 0 0 1 8-2", 2.4, moves("lift")),
		ink(dot(12, 16, 1.9)),
	],
};
export const StopIcon: DuoShape = {
	duo: [tone(DISC), ink(box(8, 8, 8, 8, 2), moves("pop"))],
};

// How it stands with an issue, and with anything else

export const TriageIcon: DuoShape = {
	whole: "turn-60",
	duo: [
		toneLine(dot(12, 12, 8.75), 2.5, {
			pathLength: 24,
			strokeDasharray: "1.6 2.4",
		}),
		ink(dot(12, 12, 2.75)),
	],
};
export const InfoIcon: DuoShape = {
	duo: [
		tone(DISC),
		inkLine("M12 11.5v5", 2.5),
		ink(dot(12, 7.4, 1.5), moves("lift")),
	],
};
export const ReadyIcon: DuoShape = {
	duo: [tone(DISC), ink(dot(12, 12, 4), moves("pop"))],
};
export const PersonalIcon: DuoShape = {
	duo: [
		ink(dot(12, 7.25, 4.75), moves("lift")),
		tone(
			"M3.25 18.25c0-3.2 3.1-5 8.75-5s8.75 1.8 8.75 5a3.25 3.25 0 0 1-3.25 3.25h-11a3.25 3.25 0 0 1-3.25-3.25z",
		),
	],
};
export const InProgressIcon: DuoShape = {
	duo: [
		tone(DISC),
		ink("M12 5.5a6.5 6.5 0 0 1 0 13z", { ...soft(0.5), ...moves("turn-360") }),
	],
};
export const CheckIcon: DuoShape = {
	duo: [tone(DISC), inkLine("M7.5 12.4l3 3 6-6.5", 2.5, moves("draw"))],
};
export const WontFixIcon: DuoShape = {
	duo: [
		tone(DISC),
		inkLine("M8.75 8.75l6.5 6.5M15.25 8.75l-6.5 6.5", 2.4, moves("turn-90")),
	],
};
export const SuccessIcon: DuoShape = {
	duo: [
		tone(BADGE, moves("turn-45")),
		inkLine("M7.75 12.4l2.9 2.9 5.6-6.1", 2.5, moves("draw")),
	],
};

// What menus and buttons do, and what else there is

export const CopyIcon: DuoShape = {
	duo: [
		tone(box(8, 8, 14, 14, 4)),
		inkLine(
			"M5.25 15.75A3.25 3.25 0 0 1 2.25 12.5V6A3.75 3.75 0 0 1 6 2.25h6.5a3.25 3.25 0 0 1 3.25 3",
			2.4,
			moves("left"),
		),
	],
};
export const RetryIcon: DuoShape = {
	whole: "turn-360",
	duo: [
		toneLine("M20.5 12a8.5 8.5 0 1 1-2.4-5.9", 2.5),
		inkLine("M20.5 2.75v5h-5", 2.5),
	],
};
export const PluginIcon: DuoShape = {
	duo: [
		inkLine("M8.75 2.75v4.5M15.25 2.75v4.5", 2.5, moves("lift")),
		tone("M5 8.75h14v3.5a7 7 0 0 1-14 0z", soft(1.5)),
		inkLine("M12 19.75v2", 2.5),
	],
};
export const SettleIcon: DuoShape = {
	duo: [
		tone("M3.75 10.75h16.5V17a4 4 0 0 1-4 4h-8.5a4 4 0 0 1-4-4z"),
		ink(box(2, 3, 20, 6, 2.25), moves("lift")),
		inkLine("M9.75 14.75h4.5"),
	],
};
export const RestoreIcon: DuoShape = {
	whole: "left",
	duo: [
		toneLine("M5 8.5h9a5.75 5.75 0 0 1 0 11.5H8.5", 2.5),
		inkLine("M8.5 4L4 8.5 8.5 13", 2.5),
	],
};
export const ReplyIcon: DuoShape = {
	whole: "left",
	duo: [
		toneLine("M5 9.5h8a7 7 0 0 1 7 7V19", 2.5),
		inkLine("M8.5 5L4 9.5 8.5 14", 2.5),
	],
};
export const OpenOutsideIcon: DuoShape = {
	duo: [
		tone(box(2.5, 5, 16.5, 16.5, 4.5)),
		inkLine("M11 13l9.25-9.25M14.5 3.25h6.25v6.25", 2.4, moves("right")),
	],
};
export const ForkIcon: DuoShape = {
	duo: [
		inkLine(
			"M5.5 7.5v1.25a3.25 3.25 0 0 0 3.25 3.25h6.5a3.25 3.25 0 0 0 3.25-3.25V7.5M12 12v4",
			2.25,
		),
		tone(dot(5.5, 5, 3.25), moves("pop", "5.5px 5px", 160)),
		tone(dot(18.5, 5, 3.25), moves("pop", "18.5px 5px", 160)),
		ink(dot(12, 19, 3.25), moves("pop", "12px 19px")),
	],
};
export const BranchIcon: DuoShape = {
	duo: [
		inkLine("M6 8v8M18 11a5 5 0 0 1-5 5H9", 2.25),
		tone(dot(6, 5, 3.25)),
		tone(dot(18, 8, 3.25), moves("pop", "18px 8px", 120)),
		ink(dot(6, 19, 3.25), moves("pop", "6px 19px")),
	],
};
export const PlayIcon: DuoShape = {
	duo: [
		tone(
			"M5.5 5.3c0-2 2.1-3.2 3.8-2.2l11.3 6.7a2.6 2.6 0 0 1 0 4.4L9.3 20.9c-1.7 1-3.8-.2-3.8-2.2z",
		),
		ink(
			"M9.25 9v6c0 .7.75 1.1 1.3.7l5-3a.85.85 0 0 0 0-1.4l-5-3c-.55-.4-1.3 0-1.3.7z",
			moves("right"),
		),
	],
};
export const PauseIcon: DuoShape = {
	duo: [
		tone(box(4, 3, 6.5, 18, 2.5)),
		ink(box(13.5, 3, 6.5, 18, 2.5), moves("breathe")),
	],
};
/** Two bars of a recording, and the loud ones between them. */
export const SoundIcon: DuoShape = {
	duo: [
		tone(box(2, 9, 3.5, 6, 1.75)),
		tone(box(18.5, 9, 3.5, 6, 1.75)),
		ink(box(7.5, 5, 3.5, 14, 1.75), moves("breathe")),
		ink(box(13, 2.5, 3.5, 19, 1.75), moves("breathe", undefined, 120)),
	],
	page: "sounds",
};
export const PhoneIcon: DuoShape = {
	duo: [
		tone(box(5.5, 1.75, 13, 20.5, 3.75)),
		inkLine("M10.25 18.25h3.5", 2.4, moves("blink", "12px 18px")),
	],
};
export const TabletIcon: DuoShape = {
	duo: [
		tone(box(3, 2, 18, 20, 4)),
		inkLine("M9.75 18h4.5", 2.4, moves("blink", "12px 18px")),
	],
};
export const LaptopIcon: DuoShape = {
	duo: [
		tone(box(3.5, 3.5, 17, 13, 3.5)),
		inkLine("M2.5 19.75h19", 2.75, moves("breathe", "12px 19.7px")),
	],
};
export const PcIcon: DuoShape = {
	duo: [tone(box(2, 3, 20, 14, 4)), inkLine("M12 17.25v3.25M8 20.75h8")],
};
/** Something an agent drew for the conversation. */
export const PageIcon: DuoShape = {
	duo: [
		tone(box(3, 3, 18, 18, 4.75)),
		ink(box(6.75, 7, 4.25, 10, 1.75), moves("pop", "8.9px 12px")),
		inkLine("M14.25 8.5h3M14.25 12h3M14.25 15.5h2", 2, moves("draw")),
	],
};
export const BrowserIcon: DuoShape = {
	duo: [
		tone(box(2, 3, 20, 18, 4.5)),
		inkLine("M3.2 9h17.6", 2.4, moves("lift")),
	],
};
export const MapIcon: DuoShape = {
	duo: [
		tone(
			"M9.7 4.6a2.7 2.7 0 0 1 4.6 0l7.5 12.5a2.7 2.7 0 0 1-2.3 4.15h-15a2.7 2.7 0 0 1-2.3-4.15z",
		),
		ink(
			"M9.7 4.6a2.7 2.7 0 0 1 4.6 0l2.7 4.5-2.5 1.7-2.5-2-2.5 2-2.5-1.7z",
			moves("lift"),
		),
	],
};
export const ObjectIcon: DuoShape = { duo: AssetIcon.duo };
export const OrchestratorIcon: DuoShape = { duo: WorkflowIcon.duo };
export const EntityIcon: DuoShape = {
	duo: [
		tone(
			"M12 11.5c3.3 0 6.5 3.4 6.5 6.3 0 2-1.5 3.45-3.3 3.45-1.2 0-2-.5-3.2-.5s-2 .5-3.2.5c-1.8 0-3.3-1.45-3.3-3.45 0-2.9 3.2-6.3 6.5-6.3z",
		),
		ink(dot(4.25, 11, 2.2), moves("pop", "4.2px 11px")),
		ink(dot(8.9, 5.25, 2.4), moves("pop", "8.9px 5.2px", 70)),
		ink(dot(15.1, 5.25, 2.4), moves("pop", "15.1px 5.2px", 140)),
		ink(dot(19.75, 11, 2.2), moves("pop", "19.7px 11px", 210)),
	],
};
export const FastIcon: DuoShape = {
	whole: "sweep",
	duo: [
		tone(
			"M20.7 3.3C15 2.8 10.9 4.6 8.2 9.3L4.5 11.2l8.3 8.3 1.9-3.7c4.7-2.7 6.5-6.8 6-12.5z",
			soft(1.5),
		),
		ink(dot(14.75, 9.25, 2.2)),
		inkLine("M6.25 17.75L3 21", 2.75),
	],
};
export const EffortIcon: DuoShape = {
	duo: [
		tone(
			"M12 3.5a10.25 10.25 0 0 0-8.7 15.7c.4.7 1.1 1.05 1.9 1.05h13.6c.8 0 1.5-.35 1.9-1.05A10.25 10.25 0 0 0 12 3.5z",
		),
		inkLine("M12 14.75l4-5", 2.5, moves("wiggle", "12px 14.7px")),
		ink(dot(12, 14.75, 2.25)),
	],
};
export const VariantsIcon: DuoShape = {
	duo: [
		ink("M12 3l8.25 4.25L12 11.5 3.75 7.25z", {
			...soft(1.5),
			...moves("lift"),
		}),
		toneLine("M3.5 12.25l8.5 4.25 8.5-4.25M3.5 17l8.5 4.25L20.5 17", 2.25),
	],
};
export const EffectsIcon: DuoShape = {
	duo: [
		inkLine("M3.5 20.5l8.25-8.25", 3),
		tone(
			"M15.5 3.5l1.35 3.65L20.5 8.5l-3.65 1.35L15.5 13.5l-1.35-3.65L10.5 8.5l3.65-1.35z",
			{ ...soft(2), ...moves("pop", "15.5px 8.5px") },
		),
		ink(dot(19.5, 17, 1.75), moves("pop", "19.5px 17px", 120)),
	],
};
export const InspectIcon: DuoShape = {
	duo: [
		tone(box(2.25, 2.25, 16.5, 16.5, 4.5)),
		ink("M10.5 10.5l10.25 3.7-4.5 2.05-2.05 4.5z", {
			...soft(2),
			...moves("write"),
		}),
	],
};
export const BonesIcon: DuoShape = {
	whole: "wiggle",
	duo: [
		tone(
			`${dot(5.5, 15.25, 3.25)}${dot(8.75, 18.5, 3.25)}${dot(15.25, 5.5, 3.25)}${dot(18.5, 8.75, 3.25)}M6.5 14.25l7.75-7.75 3.25 3.25-7.75 7.75z`,
		),
		inkLine("M10.25 13.75l3.5-3.5"),
	],
};
export const SidebarIcon: DuoShape = {
	duo: [
		tone(box(2, 3, 20, 18, 4.5)),
		ink(
			"M6.5 3H9v18H6.5A4.5 4.5 0 0 1 2 16.5v-9A4.5 4.5 0 0 1 6.5 3z",
			moves("squint", "2px 12px"),
		),
	],
};
export const SplitIcon: DuoShape = {
	duo: [
		tone(box(2, 3, 9, 18, 3.25), moves("left")),
		ink(box(13, 3, 9, 18, 3.25), moves("right")),
	],
};
export const HistoryIcon: DuoShape = {
	duo: [tone(DISC), inkLine("M12 6.75V12l3.5 2.25", 2.4, moves("turn-360"))],
};
/** An eye that goes along with someone. */
export const FollowIcon: DuoShape = {
	duo: [
		tone(
			"M12 4.5c4.9 0 8.4 3.2 9.9 6.2.4.8.4 1.8 0 2.6-1.5 3-5 6.2-9.9 6.2s-8.4-3.2-9.9-6.2a2.9 2.9 0 0 1 0-2.6C3.6 7.7 7.1 4.5 12 4.5z",
		),
		ink(dot(12, 12, 3.75), moves("squint", "12px 12px")),
	],
};
export const SidePanelIcon: DuoShape = {
	duo: [
		tone(box(2, 3, 20, 18, 4.5)),
		ink(
			"M15 3h2.5A4.5 4.5 0 0 1 22 7.5v9a4.5 4.5 0 0 1-4.5 4.5H15z",
			moves("squint", "22px 12px"),
		),
	],
};
/** The card beside a Thread. */
export const DetailsIcon: DuoShape = {
	duo: [
		tone(box(2, 3, 20, 18, 4.5)),
		inkLine("M13.5 8.5h4M13.5 12h4M13.5 15.5h2.5", 2.2, moves("draw")),
	],
};
export const ScaleIcon: DuoShape = {
	duo: [
		tone(box(1.75, 6.75, 20.5, 10.5, 3)),
		inkLine(
			"M6.25 7.75v3.5M10.1 7.75v5M13.9 7.75v3.5M17.75 7.75v5",
			2,
			moves("drop", "12px 7px"),
		),
	],
};
export const SizeIcon = ScaleIcon;
export const BlockedIcon: DuoShape = {
	duo: [tone(DISC), inkLine("M7.25 16.75l9.5-9.5", 2.5, moves("wiggle"))],
};
/** Something the user likes. The other one is the way to say so. */
export const FavoriteIcon: DuoShape = {
	duo: [ink(STAR, moves("pop"))],
};
export const NotFavoriteIcon: DuoShape = {
	duo: [toneLine(STAR, 2, moves("pop"))],
};
export const FontIcon: DuoShape = {
	duo: [
		tone(box(2.5, 2.5, 19, 19, 4.5)),
		inkLine("M7.75 17L12 7l4.25 10M9.5 13.5h5", 2.25),
	],
};
