import {
	Color,
	DoubleSide,
	type Material,
	MeshBasicMaterial,
	MeshStandardMaterial,
} from "three";
import { type Paint, rgb } from "./color";

/** Every Enum.Material a part can have in Roblox. */
export const robloxMaterials = [
	"Plastic",
	"SmoothPlastic",
	"Neon",
	"Glass",
	"ForceField",
	"Wood",
	"WoodPlanks",
	"Cardboard",
	"Carpet",
	"Leather",
	"Fabric",
	"Rubber",
	"Plaster",
	"Marble",
	"Granite",
	"Slate",
	"Basalt",
	"Rock",
	"Limestone",
	"Sandstone",
	"Pebble",
	"Cobblestone",
	"Concrete",
	"Asphalt",
	"Pavement",
	"Brick",
	"CeramicTiles",
	"ClayRoofTiles",
	"RoofShingles",
	"CrackedLava",
	"Ground",
	"Mud",
	"Sand",
	"Salt",
	"Snow",
	"Ice",
	"Glacier",
	"Grass",
	"LeafyGrass",
	"Metal",
	"CorrodedMetal",
	"DiamondPlate",
	"Foil",
] as const;

/** Names of the library's own, and what they are in Roblox. */
const own: Record<string, { is: string; opacity: number }> = {
	Water: { is: "SmoothPlastic", opacity: 0.72 },
	Foam: { is: "SmoothPlastic", opacity: 0.7 },
	Smoke: { is: "SmoothPlastic", opacity: 0.85 },
	Glow: { is: "Neon", opacity: 0.3 },
};

const roughness: Record<string, number> = {
	SmoothPlastic: 0.45,
	Glass: 0.08,
	Water: 0.12,
	Ice: 0.2,
	Glacier: 0.3,
	Marble: 0.35,
	CeramicTiles: 0.35,
	Metal: 0.35,
	Foil: 0.25,
	DiamondPlate: 0.4,
	CorrodedMetal: 0.7,
};
const metals = new Set(["Metal", "Foil", "DiamondPlate", "CorrodedMetal"]);
/** Thin things are seen from both sides. */
const thin = new Set(["LeafyGrass", "Fabric", "Water", "Foam", "Glow"]);

export const isMaterial = (name: string) =>
	name in own || (robloxMaterials as readonly string[]).includes(name);

/** What Roblox needs to know about one of the library's materials. */
export const inRoblox = (name: string) => ({
	material: own[name]?.is ?? (isMaterial(name) ? name : "SmoothPlastic"),
	transparency: own[name]
		? Math.round((1 - own[name].opacity) * 100) / 100
		: name === "Glass"
			? 0.35
			: 0,
	isThin: thin.has(name),
	castsShadow: !["Neon", "Glow", "Water", "Foam", "Smoke"].includes(name),
});

const made = new Map<string, Material>();
/** The picture of a Roblox material. The colors come from the shape, and `tint` goes over them. */
export function materialOf(name: string, tint?: Paint) {
	const hex = tint
		? rgb(tint)
				// So many of nearly the same color would each cost a material.
				.map((one) => Math.round(Math.min(1, Math.max(0, one)) * 31) / 31)
				.join()
		: "";
	const key = `${name} ${hex}`;
	const known = made.get(key);
	if (known) return known;
	const { transparency, isThin } = inRoblox(name);
	const [r, g, b] = hex ? hex.split(",").map(Number) : [1, 1, 1];
	const looks = {
		name,
		vertexColors: true,
		color: new Color().setRGB(r ?? 1, g ?? 1, b ?? 1, "srgb"),
		transparent: transparency > 0,
		opacity: 1 - transparency,
		...(isThin && { side: DoubleSide }),
	};
	// What glows isn't darker on its shadow side.
	const material =
		inRoblox(name).material === "Neon"
			? new MeshBasicMaterial(looks)
			: new MeshStandardMaterial({
					...looks,
					roughness: roughness[name] ?? 0.85,
					metalness: metals.has(name) ? 0.7 : 0,
				});
	made.set(key, material);
	return material;
}
