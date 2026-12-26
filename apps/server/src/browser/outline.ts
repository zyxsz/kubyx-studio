// What's on a web page, as a screen reader has it: short, in order, and with a number for everything that can be used.

type Value = { value?: unknown };
export type AxNode = {
	nodeId: string;
	parentId?: string;
	childIds?: string[];
	ignored?: boolean;
	role?: Value;
	name?: Value;
	value?: Value;
	properties?: { name: string; value: Value }[];
	backendDOMNodeId?: number;
};

/** What someone can click, type into or choose. */
const usable = new Set([
	"button",
	"link",
	"textbox",
	"searchbox",
	"combobox",
	"listbox",
	"option",
	"checkbox",
	"radio",
	"switch",
	"slider",
	"spinbutton",
	"tab",
	"menuitem",
	"menuitemcheckbox",
	"menuitemradio",
	"treeitem",
	"DisclosureTriangle",
	"PopUpButton",
]);
/** Boxes that say nothing by themselves. */
const plain = new Set([
	"generic",
	"none",
	"presentation",
	"paragraph",
	"LineBreak",
	"InlineTextBox",
	"RootWebArea",
	"LayoutTable",
	"LayoutTableRow",
	"LayoutTableCell",
	"Section",
	"group",
	"rowgroup",
]);
const states = ["checked", "selected", "expanded", "disabled", "pressed"];

const textOf = (value: Value | undefined) =>
	String(value?.value ?? "")
		.replace(/\s+/g, " ")
		.trim();

const MOST = 14_000;

export function outline(
	nodes: AxNode[],
	{ find, most = MOST }: { find?: string; most?: number } = {},
) {
	const all = new Map(nodes.map((node) => [node.nodeId, node]));
	const lines: { depth: number; text: string }[] = [];
	const visit = (node: AxNode | undefined, depth: number, above: string) => {
		if (!node) return;
		const role = textOf(node.role);
		const name = textOf(node.name);
		const props = new Map(
			(node.properties ?? []).map(({ name, value }) => [name, value.value]),
		);
		const isUsable =
			usable.has(role) ||
			(props.get("focusable") === true && role !== "RootWebArea");
		const isText = role === "StaticText";
		const isShown =
			!node.ignored &&
			role !== "" &&
			// A name is usually made of the texts inside, so those would only repeat it.
			(isText
				? name !== "" && !above.includes(name)
				: isUsable || (!plain.has(role) && (name !== "" || role === "image")));
		if (isShown) {
			const value = textOf(node.value);
			const level = props.get("level");
			lines.push({
				depth,
				text: isText
					? name.slice(0, 600)
					: [
							isUsable && node.backendDOMNodeId && `[${node.backendDOMNodeId}]`,
							level
								? `${role} ${level}`
								: role === "generic"
									? "element"
									: role,
							name && `“${name.slice(0, 200)}”`,
							value && value !== name && `= “${value.slice(0, 200)}”`,
							...states.map((state) => {
								const is = props.get(state);
								return is !== undefined && is !== false && is !== "false"
									? state
									: state === "expanded" && is === false
										? "closed"
										: false;
							}),
						]
							.filter(Boolean)
							.join(" "),
			});
		}
		for (const id of node.childIds ?? []) {
			visit(
				all.get(id),
				isShown && !isText ? depth + 1 : depth,
				isShown ? `${name} ${textOf(node.value)}` : above,
			);
		}
	};
	for (const node of nodes)
		if (!node.parentId || !all.has(node.parentId)) visit(node, 0, "");
	const wanted = find?.toLowerCase();
	const chosen = wanted
		? lines.filter(({ text }) => text.toLowerCase().includes(wanted))
		: lines;
	let text = "";
	let count = 0;
	for (const line of chosen) {
		const next = `${"  ".repeat(Math.min(6, wanted ? 0 : line.depth))}${line.text}\n`;
		if (text.length + next.length > most) break;
		text += next;
		count++;
	}
	const left = chosen.length - count;
	return left > 0
		? `${text}(${left} more lines. Use \`find\` to get to something further down.)`
		: text.trimEnd() ||
				(wanted
					? `Nothing on the page has “${find}” in it.`
					: "The page is empty.");
}
