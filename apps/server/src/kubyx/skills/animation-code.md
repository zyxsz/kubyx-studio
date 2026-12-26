# In native code

A character is made of stiff parts that hang on each other, as a Roblox character is. Each part turns around its own zero, so draw it from its joint: a leg hangs down from the hip, an arm from the shoulder. Where two parts meet, let one reach into the other a little, so no gap opens when it bends.

`model.animate(name, { seconds, loops, speed }, (time, pose) => …)` writes a movement. It's asked for every frame, with `time` from 0 to 1, and says where each part is. What you don't name stands as it was built.

- `pose("Arm", { turn: [30, 0, 0], move: [0, 0.1, 0] })`: added to how the part stands at rest, in degrees and studs. `turn` around X swings it forward and back, Y looks left and right, Z leans to the side.
- `pose.reach("Leg", "Shin", [0, -1.2, 0], [x, y, z])`: bends a leg so its foot gets to a place in the model. The third is the foot, seen from the shin's joint. The last argument is the way the knee points, and [0, 0, -1] is forward. Pose the body first, then let the feet reach, or they move along with it.
- `pose.where("Hand", [0, -1, 0])`: where a point is right now.

`speed` is how fast it moves over the ground, in studs a second. A foot on the ground then has to move back by exactly `speed × seconds` in one round, times the share it's down.

```ts
import { cutRectangle, lerp, Model, shade, shaded, Shape, smooth } from "kubyx";

const SKIN = "#f0c090";
const SHIRT = "#d95b43";
const PANTS = "#3f4a6b";
const SPEED = 5;
const SECONDS = 0.62;
const HIP = 2.1;

const block = (w: number, h: number, d: number, color: string, top = 1) =>
	shade(
		new Shape().loft(
			[
				[-h, cutRectangle(w * 0.92, d * 0.92)],
				[-h + 0.08, cutRectangle(w, d)],
				[-0.08, cutRectangle(w * top, d * top)],
				[0, cutRectangle(w * top * 0.92, d * top * 0.92)],
			],
			{ color: shaded(color) },
		),
		{ ground: false, reach: 0.6 },
	);

/** Where a foot is in the round: back along the ground, then forward through the air. */
function step(time: number) {
	const t = time % 1;
	const down = 0.58;
	const long = SPEED * SECONDS * down;
	if (t < down) return { z: lerp(-long / 2, long / 2, t / down), y: 0 };
	const air = (t - down) / (1 - down);
	return {
		z: lerp(long / 2, -long / 2, smooth(0, 1, air)),
		y: Math.sin(air * Math.PI) * 0.55,
	};
}

export default () => {
	const hero = new Model("Hero")
		.part("Body", block(1.9, 1.8, 1, SHIRT, 1.08), { at: [0, HIP + 1.75, 0] })
		.part(
			"Head",
			shade(
				new Shape()
					.box([1.25, 1.2, 1.2], {
						at: [0, 0.65, 0],
						color: shaded(SKIN),
						cut: 0.16,
					})
					.mirror((side) =>
						side.box([0.14, 0.24, 0.06], {
							at: [0.27, 0.72, -0.61],
							color: "#2b2430",
						}),
					)
					.box([1.36, 0.42, 1.32], {
						at: [0, 1.2, 0.03],
						color: shaded("#5a3825"),
						cut: 0.14,
					}),
				{ ground: false, reach: 0.5 },
			),
			{ parent: "Body", at: [0, 0, 0] },
		);
	for (const [side, x] of [
		["Left", -1],
		["Right", 1],
	] as const) {
		hero
			.part(`${side} arm`, block(0.7, 1.9, 0.75, SHIRT), {
				parent: "Body",
				at: [x * 1.38, -0.08, 0],
			})
			.part(`${side} leg`, block(0.85, 1.12, 0.9, PANTS), {
				at: [x * 0.48, HIP, 0],
			})
			.part(`${side} shin`, block(0.8, 1.1, 0.85, "#2f3750"), {
				parent: `${side} leg`,
				at: [0, -1, 0],
			});
	}
	return hero.animate(
		"Hero_Walk",
		{ seconds: SECONDS, speed: SPEED },
		(time, pose) => {
			const swing = Math.sin(time * Math.PI * 2);
			// Lowest just after a foot lands, twice in a round.
			const sink = -0.18 - 0.05 * Math.cos((time - 0.08) * Math.PI * 4);
			pose("Body", { move: [0, sink, 0], turn: [-7, swing * 7, 0] });
			pose("Head", { turn: [5, -swing * 6, 0] });
			for (const [side, x, by] of [
				["Left", -1, 0],
				["Right", 1, 0.5],
			] as const) {
				const foot = step(time + by);
				pose(`${side} leg`, { move: [0, sink, 0] });
				pose.reach(
					`${side} leg`,
					`${side} shin`,
					[0, -1.1, 0],
					[x * 0.48, foot.y, foot.z],
				);
				pose(`${side} arm`, {
					turn: [Math.cos((time + by) * Math.PI * 2) * 34, 0, x * 4],
				});
			}
		},
	);
};
```

In the game nothing has to be published: `model_publish` writes the movements as Luau files into a folder that Rojo puts into ReplicatedStorage, with `ModelPlayer.luau` beside them. The game's client code calls its `start()` once. After that, `model:SetAttribute("Playing", "Hero_Walk")` changes what a model does, and “PlayingSpeed” how fast. For a walk, that's how fast the character moves divided by the `speed` of the animation, so its feet don't slide.

Things that go wrong:

- **Legs that are too short for the stride.** While a foot is down it goes `speed × seconds × share`, and a leg of 2 studs can only cover about 1.8. `reach` stretches a leg as far as it goes, and the foot then hangs in the air. Take shorter steps, more of them a second, or a lower body.
- **Everything at once.** Give the head, the arms and the tail a little of the same movement, some time later: `Math.sin((time - 0.08) * …)`.
- **Jumps at the end.** In a loop, only use functions that are the same at 0 and 1. For moments, use `smooth(0.2, 0.35, time)`, which goes from 0 to 1 between two times.
- **Effects** are parts with `effect: true`. Scale them with `pose` from nearly 0 up and back down, at the frame that hits.

Skin that bends smoothly isn't possible this way. When a character needs it, say so and offer Blender for this one.
