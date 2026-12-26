# In native code

This Project makes its models with native code. You write a script, and it draws the model. It runs in seconds, so change, show and look often.

## The file

A .ts file in the Project, usually `.kubyx-studio/models/<id>/source/model.ts`. It gives the model back with `export default`, as a `Model`, or as a function that returns one. Import from `kubyx`, the app's library, and from `three`, which is all of three.js with its addons (`three/addons/…`). Nothing has to be installed.

- X is right, Y is up, and the front looks along -Z, as in Roblox. 1 is 1 stud. It stands on Y = 0.
- Turns are in degrees.
- Put the numbers the user may want to change at the top, with names: height, colors, how many.
- One function for each thing. A map with thirty things has thirty small functions, and a comment about the hut changes one of them. Split long files, they can import each other.
- Several variants are several exports. `model_show` takes the name of one as `part`.

```ts
import { dice, Model, shade, shaded, Shape } from "kubyx";

const HEIGHT = 3.2;
const WOOD = "#a06a38";
const IRON = "#585c68";

const random = dice(7);
/** How wide the barrel is at a height from 0 to 1. */
const radius = (up: number) => 1.02 + 0.3 * Math.sin(up * Math.PI);

function barrel() {
	const shape = new Shape();
	shape.around(12, (stave) => {
		const color = shaded(random.vary(WOOD, 0.12), -0.2, 0.05);
		stave.loft(
			[0, 0.25, 0.5, 0.75, 1].map((up) => {
				const [out, half] = [radius(up), radius(up) * 0.255];
				return [
					up * HEIGHT,
					[
						[-half, -out],
						[half, -out],
						[half * 0.86, -out + 0.22],
						[-half * 0.86, -out + 0.22],
					],
				];
			}),
			{ color, material: "Wood" },
		);
	});
	for (const up of [0.12, 0.3, 0.7, 0.88]) {
		const out = radius(up) + 0.02;
		const y = up * HEIGHT;
		shape.lathe(
			[
				[out - 0.1, y - 0.13],
				[out + 0.07, y - 0.11],
				[out + 0.07, y + 0.11],
				[out - 0.1, y + 0.13],
			],
			{ sides: 24, material: "Metal", color: IRON },
		);
	}
	shape.cylinder([0, HEIGHT - 0.35, 0], [0, HEIGHT - 0.2, 0], 0.98, {
		sides: 24,
		color: "#7d5029",
		material: "WoodPlanks",
	});
	return shade(shape);
}

export default () => new Model("Barrel").part("Barrel", barrel());
```

## The library

**`new Shape()`** is what you draw into. Every method adds to it and gives it back. `material` is a name of Enum.Material, or Water, Foam, Smoke or Glow. `color` is `"#rrggbb"`, or a function that gets `{ x, y, z, up }`, with `up` from 0 at the bottom to 1 at the top. All take `at` and `turn`, unless they go from one point to another.

| Method                                                          | For                                                                                                                                                                                                      |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `box([w, h, d], { cut, top, uneven })`                          | Its edges are cut a little by itself. `top: [0.7, 0.7]` makes it narrower at the top, `uneven: 0.06` as if made by hand                                                                                  |
| `beam(from, to, [w, h], { uneven })`                            | Planks, posts, roof beams                                                                                                                                                                                |
| `cylinder(from, to, r or [r1, r2], { sides, soft })`            | Posts, cones, wheels. Few sides without `soft` look carved                                                                                                                                               |
| `tube(points, r or (along) => r, { sides })`                    | Branches, tails, ropes, horns. Bend the points with `curve(points, 6)`                                                                                                                                   |
| `lathe([[radius, height], …], { sides, soft })`                 | Vases, towers, wheels, lamps                                                                                                                                                                             |
| `ball(r or [rx, ry, rz], { rough, cuts, floor, detail, soft })` | Eggs, treetops, stones. `rough: 0.25, cuts: [[1, 0.4, 0, 0.7]]` is a rock                                                                                                                                |
| `loft([[height, outline], …], { soft })`                        | A form between outlines, from low to high: bodies, helmets, leaves, roofs. `turn: [-90, 0, 0]` lays it down so it points forward. Outlines from `ring(r or [a, b], sides)` and `cutRectangle(w, d, cut)` |
| `plate(outline, thick, { cut })`                                | Any flat outline [x, y] with a thickness: signs, blades, wings, gears                                                                                                                                    |
| `face(corners, color, material)`                                | One flat surface, corners against the clock                                                                                                                                                              |
| `mesh(geometry, { color, material, scale })`                    | Anything from three.js: `new RoundedBoxGeometry(…)`, `TorusKnotGeometry`, `TextGeometry`                                                                                                                 |
| `put({ at, turn, scale }, (s) => …)`                            | Everything drawn inside is moved along                                                                                                                                                                   |
| `mirror((s) => …)`, `around(count, (s, i) => …)`                | Both sides, or a circle                                                                                                                                                                                  |
| `add(shape, { at, turn, scale })`                               | Another shape                                                                                                                                                                                            |
| `cut(shape)`, `keep(shape)`, `melt(shape)`                      | Doors out of walls, and forms that grow together. Both have to be closed                                                                                                                                 |
| `bend(([x, y, z]) => [x, y, z])`                                | Twist it, lean it, make it sag                                                                                                                                                                           |
| `paint((color, at, normal) => color)`                           | Snow or moss on what looks up, dirt at the bottom                                                                                                                                                        |

**`shade(shape, { strength, reach, ground })`** darkens where things touch. It does more for the look than anything else, so every finished shape goes through it once. `reach` is about a fifth of its size: 0.5 for a mug, 4 for a house. Turn `ground` off for what floats or hangs.

**`new Model(name)`** is what the user sees.

- `part(name, shape, { at, turn, parent })`: a named part. It turns around its own zero, so draw it from its joint. Names come back in comments, so call it “Left door” and not “box3”.
- `copies(name, shape, [{ at, turn, scale, tint }, …])`: one mesh, many times. Everything that comes more than once is made like this. `tint` colors a single copy.
- `plant(name, shape, spots, height)`: copies at places from a `Layout`.
- `light(at, { color, range, brightness })`, `spawn(at)`: for the game.
- `solid([w, h, d], { at })`: what players bump into, as simple invisible boxes. Without any, the meshes themselves stop players, which is slow and catches feet. So give a map some.
- `three(object, clips)`: any object of three.js, as it is.

**Colors:** `shaded(color, bottom, top)` is darker below and lighter above. `mix(a, b, t)`, `lighten(color, -0.2)`, `patches([a, b, c], size)` for grass and rock.

**Chance:** `dice(seed)` gives `between(a, b)`, `whole`, `around(by)`, `chance(share)`, `pick(list)` and `vary(color, by)`. Never `Math.random()`: the model would change every time it's built. `noise` and `fractal` are smooth fields from -1 to 1.

**Land:** areas are `circle`, `rectangle`, `polygon`, `path(points, width)`, joined with `together`, `without`, `overlap`, `grow`, and `rough(area, by)` for an edge drawn by hand. `along(points, every, aside)` finds places beside a path, for lamps and fences.

- `ground({ from, to, height, inside, color, layers, dark })`: land that rises and falls. Each layer is an area with a material, a color and a `step` up or down, such as a path 0.15 deeper. Edges are as sharp as they're drawn.
- `cliff({ outline, bottom, top, color, grass })`: rock with a flat top, and grass that hangs over the edge.
- `new Layout()`: remembers what stands where. `block(x, z, radius)` for a house, `scatter(dice, count, { from, to, where, away, radius, clump })` for trees and stones, and its `dark` gives the ground a shadow under each.

## What takes the plain look away

A model from code looks cheap for the same few reasons every time. Go through them before you show it:

1. **One color on one part.** Real things are never one color. `shaded` on everything, `random.vary` on every plank and stone, a second tone where hands or weather touched it.
2. **No shadow where parts meet.** `shade`.
3. **Straight and even.** Lean a post by two degrees, let a roof sag, make no two stones the same. People notice a grid at once.
4. **Only boxes.** Taper them, `loft` between two outlines, bend a trunk. A box that's wider at the bottom already looks like something.
5. **Everything the same size.** One large form, a few middle ones, many small ones, and calm areas between them.
6. **Nothing around the edges.** A trim, a frame, a foot, a rope that holds it together. Ask how it was built, and draw that: beams carry the roof, nails hold the plank.
7. **Neon everywhere.** Glow is for one or two small places, with a `light` there.

Work from large to small: the masses in grey next to a player, then the middle forms, then the small ones, and color last. Show it with `model_look` after each step. It takes seconds.

## Maps

Give a map its own order: the land with its height, water and paths, then the large things people walk toward, then houses and bridges, then plants and stones, then lights. `Layout` keeps the later ones out of the way of the earlier ones.

```ts
import {
	circle,
	cliff,
	curve,
	dice,
	type Flat,
	fractal,
	ground,
	grow,
	Layout,
	lighten,
	Model,
	path,
	patches,
	polygon,
	rough,
	shade,
	shaded,
	Shape,
	without,
} from "kubyx";

const TOP = 9;
const SAND = "#e2c58c";
const LEAF = "#4f9b3a";
const random = dice(4);

const coast: Flat[] = [
	[-34, -20],
	[-12, -32],
	[18, -28],
	[36, -8],
	[30, 20],
	[6, 32],
	[-24, 26],
	[-38, 4],
];
const shore = polygon(curve(coast, 10, true));
const plateau: Flat[] = [
	[-20, 2],
	[-6, -8],
	[14, -4],
	[20, 10],
	[4, 20],
	[-16, 16],
];
const rock = polygon(curve(plateau, 10, true));
const road = curve<Flat>(
	[
		[0, -28],
		[-6, -20],
		[4, -13],
		[24, -6],
		[27, 6],
	],
	8,
);
const height = (x: number, z: number) =>
	1.2 + fractal(x / 14, 0, z / 14) * 0.9 - Math.max(0, shore(x, z) + 6) * 0.32;

function palm() {
	const shape = new Shape();
	const trunk = curve<[number, number, number]>(
		[
			[0, -0.4, 0],
			[0.5, 3, 0],
			[1.5, 6, 0.2],
			[3, 8.6, 0.3],
		],
		5,
	);
	shape.tube(
		trunk,
		(along) => 0.55 - along * 0.27 + (Math.round(along * 15) % 2) * 0.06,
		{
			sides: 7,
			soft: false,
			material: "Wood",
			color: shaded("#a9804d", -0.25, 0.1),
		},
	);
	shape.put({ at: [3, 8.6, 0.3] }, () => {
		shape.around(8, (leaf, index) => {
			const drop = index % 2 ? 2.4 : 1.2;
			const color = lighten(LEAF, index % 2 ? -0.12 : 0.05);
			for (const side of [-1, 1]) {
				leaf.loft(
					[0, 0.3, 0.6, 0.85, 1].map((t) => {
						const wide =
							0.95 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) + 0.03;
						const y = 0.7 * Math.sin(t * 2) - drop * t * t;
						return [
							t * 4.6,
							[
								[0, y + 0.1],
								[side * wide, y - wide * 0.45],
								[0, y],
							],
						];
					}),
					{
						// A loft grows upward, so it's laid down to point forward.
						turn: [-90, 0, 0],
						material: "LeafyGrass",
						color,
					},
				);
			}
		});
		for (const angle of [20, 150, 260])
			shape.put({ turn: [0, angle, 0] }, () =>
				shape.ball(0.38, { at: [0.45, -0.4, 0], color: "#6b4426", detail: 1 }),
			);
	});
	return shade(shape, { reach: 1.6 });
}

const stone = (seed: number) =>
	shade(
		new Shape().ball([1.4, 1, 1.2], {
			rough: 0.35,
			seed,
			soft: false,
			detail: 2,
			floor: -0.3,
			material: "Slate",
			cuts: [
				[1, 0.5, 0.2, 0.7],
				[-0.6, 0.8, 0.5, 0.65],
				[0.1, 0.3, -1, 0.75],
			],
			color: shaded("#8b8791", -0.25, 0.12),
		}),
	);

export default () => {
	const layout = new Layout();
	const [from, to]: [Flat, Flat] = [
		[-46, -40],
		[46, 40],
	];
	const trail = path(road, 4.5);
	const beach = grow(rough(shore, 1.6, 9), 8);
	const away = (x: number, z: number) => Math.min(trail(x, z), rock(x, z) - 1);
	const palms = layout.scatter(random, 26, {
		from,
		to,
		where: grow(shore, -5),
		away,
		radius: 1.1,
		clump: 12,
	});
	const stones = [1, 2, 3].map((seed) => ({
		seed,
		spots: layout.scatter(random, 14, {
			from,
			to,
			where: grow(shore, -1),
			away: trail,
			radius: 1.3,
			scale: [0.4, 1.5],
		}),
	}));
	const land = ground({
		from,
		to,
		every: 1.4,
		height,
		inside: grow(shore, 9),
		dark: layout.dark,
		color: patches(["#5c9a3c", "#6cab45", "#7fb84d"], 10),
		layers: [
			{
				where: without(() => -1, grow(beach, -13)),
				material: "Sand",
				color: patches([SAND, "#ecd6a4"], 8),
			},
			{
				where: trail,
				material: "Ground",
				step: -0.14,
				color: patches(["#b98f5c", "#c59e6b"], 5),
			},
		],
	});
	const map = new Model("Palm island")
		.part("Land", land)
		.part(
			"Plateau",
			shade(
				cliff({
					outline: plateau,
					bottom: -0.5,
					top: TOP,
					color: patches(["#7b6f78", "#8d7f83"], 7),
					out: 2.4,
				}),
				{ reach: 3 },
			),
		)
		.part(
			"Sea",
			new Shape().cylinder([0, -1.1, 0], [0, -0.9, 0], 70, {
				sides: 48,
				material: "Water",
				color: "#3fb6c9",
			}),
		)
		.plant("Palm", palm(), palms, height)
		.spawn([0, height(0, -26) + 0.2, -26]);
	for (const { seed, spots } of stones)
		map.plant(`Stone ${seed}`, stone(seed), spots, height);
	for (const { x, z, scale } of palms)
		map.solid([1 * scale, 8 * scale, 1 * scale], {
			at: [x, height(x, z) + 4 * scale, z],
		});
	return map;
};
```

That's the skeleton of a map, and not a finished one. What makes people remember it is still missing: a volcano, a temple, a harbor. Those get the most time.

Keep to about 3,000 pieces and 600,000 triangles for a whole map. `model_show` says how many there are.

## What code is bad at

Faces with a soft expression, animals with muscles and fur, cloth, anything that would need a painted texture, and skin that bends smoothly. A blocky or carved style of these works well. For the soft one, say so before you build it, and offer to make this one in Blender. Only change it with `model_way` when they agree.

## Scripts the Project already has

They stay as they are. A small file beside them hands over what they make, and everything else keeps working:

- Theirs builds three.js objects: `export default` the scene, or `{ scene, animations }`.
- Theirs makes lists of numbers: `fromTriangles({ Wood: { places, colors, smooth } })` makes a `Shape` of it, with nine numbers for each triangle, colors from 0 to 1 as in “#rrggbb”, and corners against the clock.
- Theirs writes a .glb: `model_show` takes that file.
- Theirs repeats meshes: give the places to `copies`, so they stay one mesh.
- Theirs looks along +Z: turn the whole model with `turn: [0, 180, 0]`.

Use the library for what's new, in the same style, and only rewrite an old script when the user wants it.
