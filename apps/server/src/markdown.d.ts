/** Texts for agents, imported `with { type: "text" }`. */
declare module "*.md" {
	const text: string;
	export default text;
}

/** What a hidden Blender runs. */
declare module "*.py" {
	const text: string;
	export default text;
}

/** The Luau that stands in for Roblox when a Design runs. */
declare module "*.luau" {
	const text: string;
	export default text;
}
