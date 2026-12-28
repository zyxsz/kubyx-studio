import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportModel, findBlender, runBlender } from "./blender";

const folder = await mkdtemp(join(tmpdir(), "kubyx-export-"));
afterAll(() => rm(folder, { recursive: true, force: true, maxRetries: 10 }));

/** A library with painted cubes, and a file that links them as a mesh, as an object with a child, and as a collection. */
const MAKE = `
import bpy, sys, os
at = sys.argv[-1]

def cube(name, color):
    bpy.ops.mesh.primitive_cube_add()
    one = bpy.context.object
    one.name = one.data.name = name
    paint = one.data.color_attributes.new(name="Paint", type="BYTE_COLOR", domain="CORNER")
    for corner in paint.data:
        corner.color = color
    material = bpy.data.materials.new(name)
    if not material.node_tree:
        material.use_nodes = True
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    painted = tree.nodes.new("ShaderNodeVertexColor")
    painted.layer_name = "Paint"
    tree.links.new(painted.outputs["Color"], shader.inputs["Base Color"])
    one.data.materials.append(material)
    return one

bpy.ops.wm.read_factory_settings(use_empty=True)
paints = {"Mesh": (1, 0, 0, 1), "Object": (0, 1, 0, 1), "Child": (1, 1, 0, 1), "Group": (0, 1, 1, 1)}
for name, color in paints.items():
    one = cube(name, color)
    if name == "Child":
        one.parent = bpy.data.objects["Object"]
    if name == "Group":
        group = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(group)
        bpy.context.scene.collection.objects.unlink(one)
        group.objects.link(one)
library = os.path.join(at, "library.blend")
bpy.ops.wm.save_as_mainfile(filepath=library)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene.collection
# Has the same name as one that's linked.
cube("Mesh", (0, 0, 1, 1))
with bpy.data.libraries.load(library, link=True) as (_, wanted):
    wanted.meshes = ["Mesh"]
    wanted.objects = ["Object", "Child"]
    wanted.collections = ["Group"]
scene.objects.link(bpy.data.objects.new("Uses mesh", wanted.meshes[0]))
for one in wanted.objects:
    scene.objects.link(one)
placed = bpy.data.objects.new("Uses group", None)
placed.instance_type = "COLLECTION"
placed.instance_collection = wanted.collections[0]
scene.objects.link(placed)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(at, "game.blend"))
`;

/** Opens what was written, and says which color the picture has on each of them. */
const READ = `
import bpy, sys, json
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
colors = {}
for one in bpy.data.objects:
    if one.type != "MESH":
        continue
    picture = next((n.image for n in one.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE"), None)
    if not picture:
        continue
    places = one.data.uv_layers[-1].data
    side = one.data.polygons[0].loop_indices
    x, y = (sum(places[i].uv[axis] for i in side) / len(side) for axis in (0, 1))
    at = (int(y * picture.size[1]) * picture.size[0] + int(x * picture.size[0])) * 4
    colors[one.name] = [round(value) for value in picture.pixels[at : at + 3]] + [one.parent.name if one.parent else None]
print("KUBYX " + json.dumps(colors))
`;

test.skipIf(!(await findBlender()))(
	"what's linked from another Blender file keeps its painted colors",
	async () => {
		const script = join(folder, "make.py");
		await writeFile(script, MAKE);
		const made = await runBlender({ script, args: [folder], isClean: true });
		expect(made.output).not.toContain("Error");
		const out = join(folder, "game.glb");
		const { problems } = await exportModel(
			{ file: join(folder, "game.blend") },
			out,
			{ folder },
		);
		expect(problems).toEqual([]);
		const reader = join(folder, "read.py");
		await writeFile(reader, READ);
		const { answer } = await runBlender({
			script: reader,
			args: [out],
			isClean: true,
		});
		expect(JSON.parse(answer ?? "{}")).toEqual({
			Mesh: [0, 0, 1, null],
			"Uses mesh": [1, 0, 0, null],
			Object: [0, 1, 0, null],
			Child: [1, 1, 0, "Object"],
			Group: [0, 1, 1, null],
		});
	},
	120_000,
);
