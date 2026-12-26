// What the server, the app and the engine all know about a running Design. Only types, so the server can use them too.

/** One face of a font family, as the server offers it. */
export type Face = {
	/** Roblox's name for the family, such as "FredokaOne". */
	family: string;
	weight: number;
	style: "normal" | "italic";
	/** Relative to the design files' address. */
	url: string;
	/** The weights one file holds, such as "200 1000". */
	range?: string;
};

/** Everything needed to open one design. The server puts it together. */
export type StartData = {
	files: Record<string, string>;
	api: string;
	tree: string;
	/** The game's files that the design needed the last time, by path. */
	sources: Record<string, string>;
	fonts: Face[];
	/** The design's folder inside the Project. */
	folder: string;
	name: string;
	source: string;
	variant?: { name: string; source: string };
	/** What the game's server and world would have given its interface. */
	standIns?: string;
};

export type Screen = {
	w: number;
	h: number;
	/** The height of Roblox's own bar at the top. */
	inset: number;
	touch?: boolean;
};

export type Value = string | number | boolean;

export type State = Record<string, Value>;

/** Something the user can turn while the design runs. */
export type Control = {
	id: string;
	label: string;
	type: "text" | "number" | "switch" | "choice";
	default: Value;
	min?: number;
	max?: number;
	step?: number;
	/** For a choice: values, or pairs of a value and its name. */
	options?: (Value | [Value, string])[];
	/** The part it belongs to. */
	part?: string;
} & OnPage;

/** The pages something belongs to. Without any, it's there on all of them. */
export type OnPage = { page?: string | string[] };

/** One of several screens a design shows, one at a time. Which one is in its state, as `page`. */
export type Page = { id: string; name: string };

/** What a design says about itself. */
export type DesignInfo = {
	title: string;
	/** A color. */
	backdrop?: string;
	/** `Left:Card` is the Card of Left.luau, `Event:*` anything from that file or folder, `TitleBar` one from anywhere. */
	parts: { name: string; of: string[] }[];
	/** None for a design that is one screen. */
	pages: Page[];
	controls: Control[];
	/** Situations: values that belong together. They never lead to another page. */
	presets: ({ name: string; set: State } & OnPage)[];
	/** What can be made to happen. */
	actions: ({ name: string } & OnPage)[];
	state: State;
};

/** A component on screen, with the ids of what it draws. */
export type Component = {
	name: string;
	file?: string;
	line?: number;
	key?: string | number;
	ids: number[];
	kids: Component[];
};

/** Everything about one element. */
export type Element = {
	id: number;
	name: string;
	class: string;
	path: string;
	x: number;
	y: number;
	w: number;
	h: number;
	/** The components around it, the closest first, and where each one is used. */
	chain: {
		name: string;
		file?: string;
		line?: number;
		usedIn?: string;
		usedAt?: number;
	}[];
	file?: string;
	line?: number;
	props: Record<string, string>;
	parts: Record<string, Record<string, string>>;
};

export type Shot = {
	/** A page by its id or name. */
	page?: string;
	/** A situation by its name. */
	situation?: string;
	set?: State;
	/** Things to make happen, by name. */
	actions?: string[];
	/** Texts to click on, one after another. */
	click?: string[];
	part?: string;
	/** Seconds to wait before the picture. */
	wait?: number;
};

export type Seen = {
	/** The part that was asked for, in the page. */
	clip: { x: number; y: number; width: number; height: number };
	problems: string[];
	/** What the design sent to the game's server, clicked or played. */
	events: string[];
	/** Nothing at all is on screen. */
	isEmpty: boolean;
	/** What the design was asked for and doesn't have. */
	missing: string[];
	/** Things that move in whole pixels, and where they're made. */
	stepping: string[];
};
