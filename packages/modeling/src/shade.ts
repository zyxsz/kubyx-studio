import {
	BufferAttribute,
	BufferGeometry,
	DoubleSide,
	Quaternion,
	Ray,
	Vector3,
} from "three";
import { MeshBVH } from "three-mesh-bvh";
import type { Shape } from "./shape";

const WAYS = 20;
/** Spread evenly over the half above a surface. */
const ways = Array.from({ length: WAYS }, (_, index) => {
	const y = 1 - ((index + 0.5) / WAYS) * 0.97;
	const out = Math.sqrt(1 - y * y);
	const angle = index * 2.39996;
	return new Vector3(Math.cos(angle) * out, y, Math.sin(angle) * out);
});
/** They don't darken anything, and nothing darkens them. */
const light = new Set(["Neon", "Glow", "Glass", "Water", "Foam", "Smoke"]);

/** Large flat triangles get more corners, or the shadow of a post would lie over the whole wall. */
function divide(shape: Shape, longest: number, most: number) {
	for (const [material, group] of shape.groups) {
		if (light.has(material) || group.smooth.length > most) continue;
		const { places, colors, smooth } = group;
		const next = {
			places: [] as number[],
			colors: [] as number[],
			smooth: [] as number[],
		};
		const add = (
			p: number[][],
			c: number[][],
			group: number,
			depth: number,
		) => {
			const sides = [0, 1, 2].map((index) => {
				const [a, b] = [p[index] as number[], p[(index + 1) % 3] as number[]];
				return Math.hypot(...a.map((one, axis) => one - (b[axis] ?? 0)));
			});
			const long = Math.max(...sides);
			if (depth > 7 || long <= longest) {
				next.places.push(...p.flat());
				next.colors.push(...c.flat());
				next.smooth.push(group);
				return;
			}
			const at = sides.indexOf(long);
			const [i, j, k] = [at, (at + 1) % 3, (at + 2) % 3];
			const half = (list: number[][]) =>
				(list[i] as number[]).map(
					(one, axis) => (one + (list[j]?.[axis] ?? 0)) / 2,
				);
			const [m, n] = [half(p), half(c)];
			add(
				[p[i] as number[], m, p[k] as number[]],
				[c[i] as number[], n, c[k] as number[]],
				group,
				depth + 1,
			);
			add(
				[m, p[j] as number[], p[k] as number[]],
				[n, c[j] as number[], c[k] as number[]],
				group,
				depth + 1,
			);
		};
		smooth.forEach((group, index) => {
			const cut = (list: number[]) =>
				[0, 3, 6].map((by) => list.slice(index * 9 + by, index * 9 + by + 3));
			add(cut(places), cut(colors), group, 0);
		});
		Object.assign(group, next);
	}
}

/**
 * Darkens where parts touch, into the colors. It's most of what makes a simple model look finished. Shapes on the ground get
 * darker near it too.
 */
export function shade(
	shape: Shape,
	{
		strength = 0.6,
		reach = 1.4,
		ground = true,
		detail = 1.1,
		others = [],
	}: {
		/** From 0 to 1. */
		strength?: number;
		/** How far away something still darkens, in studs. Larger for large things. */
		reach?: number;
		/** There's a floor at height 0. */
		ground?: boolean;
		/** The longest edge of a flat triangle, in studs. */
		detail?: number;
		/** Shapes beside it that darken it too, and don't change. */
		others?: Shape[];
	} = {},
) {
	divide(shape, detail, 3000);
	const places: number[] = [];
	for (const one of [shape, ...others]) {
		for (const [material, group] of one.groups) {
			if (light.has(material)) continue;
			for (const place of group.places) places.push(place);
		}
	}
	if (places.length === 0) return shape;
	const all = new BufferGeometry();
	all.setAttribute(
		"position",
		new BufferAttribute(new Float32Array(places), 3),
	);
	const tree = new MeshBVH(all);
	const ray = new Ray();
	const [a, b, c, normal, middle] = Array.from(
		{ length: 5 },
		() => new Vector3(),
	);
	const [up, turn] = [new Vector3(0, 1, 0), new Quaternion()];
	const corners = [a, b, c] as Vector3[];
	for (const [material, { places, colors }] of shape.groups) {
		if (light.has(material)) continue;
		const known = new Map<string, number>();
		for (let start = 0; start < places.length; start += 9) {
			for (const [index, corner] of corners.entries()) {
				corner.fromArray(places, start + index * 3);
			}
			(normal as Vector3)
				.subVectors(b as Vector3, a as Vector3)
				.cross((middle as Vector3).subVectors(c as Vector3, a as Vector3));
			if ((normal as Vector3).lengthSq() < 1e-14) continue;
			(normal as Vector3).normalize();
			(middle as Vector3)
				.copy(a as Vector3)
				.add(b as Vector3)
				.add(c as Vector3)
				.divideScalar(3);
			turn.setFromUnitVectors(up, normal as Vector3);
			corners.forEach((corner, index) => {
				const key = [
					...corner.toArray().map((one) => Math.round(one * 20)),
					...(normal as Vector3).toArray().map((one) => Math.round(one * 4)),
				].join();
				let left = known.get(key);
				if (left === undefined) {
					let dark = 0;
					for (const way of ways) {
						ray.direction.copy(way).applyQuaternion(turn);
						// A little inside its own triangle, or a corner would only see its neighbors.
						ray.origin
							.copy(corner)
							.lerp(middle as Vector3, 0.04)
							.addScaledVector(normal as Vector3, 0.015);
						let far =
							tree.raycastFirst(ray, DoubleSide, 0, reach)?.distance ?? reach;
						if (ground && ray.direction.y < 0)
							far = Math.min(far, Math.max(0, -ray.origin.y / ray.direction.y));
						if (far < reach) dark += 1 - (far / reach) * 0.8;
					}
					left = 1 - strength * Math.min(1, (dark / WAYS) * 1.5);
					known.set(key, left);
				}
				for (let axis = 0; axis < 3; axis++)
					colors[start + index * 3 + axis] =
						(colors[start + index * 3 + axis] ?? 0) * left;
			});
		}
	}
	return shape;
}
