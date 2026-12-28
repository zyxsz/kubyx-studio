# Runs inside a hidden Blender, and turns one model of a file into a GLB the app can show.
#   blender --background file.blend --python export.py -- job.json
# The job says what to take: {"out", "collection"?, "objects"?, "scene"?, "clips"?, "source"?, "effects"?, "pixels"?, "draft"?}. The answer is one line
# that begins with "KUBYX ". The file itself is never saved, so everything here may be taken apart.
import json
import logging
import math
import re
import struct
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

job = json.load(open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8"))
problems = []
notes = []


def say(answer):
    print("KUBYX " + json.dumps({"problems": problems, "notes": notes, **answer}), flush=True)


def stop(message):
    problems.append(message)
    say({"ok": False})
    sys.exit(0)


def step(share, name):
    """How far it is, from 0 to 1, for the bar the user sees."""
    print(f"KUBYX_PROGRESS {share:.3f} {name}", flush=True)


def some(names, most=8):
    names = list(names)
    return ", ".join(names[:most]) + (f" and {len(names) - most} more" if len(names) > most else "")


def curves_of(action):
    """Every F-curve of an action, whichever Blender made it."""
    if hasattr(action, "layers"):
        return [curve for layer in action.layers for strip in layer.strips for bag in strip.channelbags for curve in bag.fcurves]
    return list(action.fcurves)


def choose(objects):
    """Selects exactly these, and makes the first one active."""
    for one in bpy.context.view_layer.objects:
        one.select_set(False)
    for one in objects:
        one.select_set(True)
    bpy.context.view_layer.objects.active = objects[0] if objects else None


if job.get("source"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=job["source"])

if job.get("scene"):
    scene = bpy.data.scenes.get(job["scene"])
    if not scene:
        stop(f"There's no scene “{job['scene']}”. The file has: {some(s.name for s in bpy.data.scenes)}.")
    bpy.context.window.scene = scene
scene = bpy.context.scene
layer = bpy.context.view_layer
if bpy.context.object and bpy.context.object.mode != "OBJECT":
    bpy.ops.object.mode_set(mode="OBJECT")

# What belongs to it

SHOWN = {"MESH", "CURVE", "SURFACE", "FONT", "META", "ARMATURE", "EMPTY", "CURVES"}


def branches(branch):
    yield branch
    for child in branch.children:
        yield from branches(child)


if job.get("objects"):
    missing = [name for name in job["objects"] if name not in bpy.data.objects]
    if missing:
        stop(f"There's no object {some(missing)}.")
    wanted = [bpy.data.objects[name] for name in job["objects"]]
    wanted += [child for one in wanted for child in one.children_recursive]
elif job.get("collection"):
    collection = bpy.data.collections.get(job["collection"])
    if not collection:
        stop(f"There's no collection “{job['collection']}”. The file has: {some((c.name for c in bpy.data.collections), 20)}.")
    wanted = [one for one in collection.all_objects if not one.hide_render]
else:
    # What a render would show.
    off = {one for branch in branches(layer.layer_collection) if branch.exclude or branch.collection.hide_render for one in branch.collection.objects}
    wanted = [one for one in scene.objects if not one.hide_render and one not in off]
# Effects of an attack, such as puffs and sparks. They go into the same file, marked, so the app can hide them.
FX = re.compile(r"(^|[^a-z])v?fx([^a-z]|$)|effect", re.I)
effects = set()
for name in job.get("effects") or []:
    group, single = bpy.data.collections.get(name), bpy.data.objects.get(name)
    if not group and not single:
        problems.append(f"There's no collection or object “{name}” with effects.")
    effects |= set(group.all_objects) if group else {single, *single.children_recursive} if single else set()
if not job.get("effects"):
    effects = {one for group in bpy.data.collections if FX.search(group.name) for one in group.all_objects if one in wanted}
    effects |= {one for one in wanted if FX.search(one.name)}
effects = {one for one in effects if one.type in SHOWN - {"ARMATURE"}}
wanted = {one for one in wanted if one.type in SHOWN} | effects
# What something hangs from has to come along, or the exporter never gets to it. A shape that nobody asked for stays out, and
# what hung from it keeps its place.
for one in list(wanted):
    while one.parent and one.parent not in wanted:
        if one.parent.type in {"EMPTY", "ARMATURE"}:
            one = one.parent
            wanted.add(one)
        else:
            place = one.matrix_world.copy()
            one.parent = None
            one.matrix_world = place
# A mesh without its armature would stand still.
wanted |= {m.object for one in wanted for m in one.modifiers if m.type == "ARMATURE" and m.object}
wanted |= {one.parent for one in wanted if one.parent and one.parent.type == "ARMATURE"}
# A bone's own picture, such as a circle to grab it by, isn't part of the model.
wanted -= {bone.custom_shape for one in wanted if one.type == "ARMATURE" for bone in one.pose.bones if bone.custom_shape}

# What's linked from another file can't be changed, and Blender mostly doesn't even say so. So copies take its place. Blender's own
# way to make things local takes minutes for a map.
local = {one: one.copy() for one in wanted if one.library}
if local:
    wanted = {local.get(one, one) for one in wanted}
    effects = {local.get(one, one) for one in effects}
    for one in wanted:
        if one.parent in local:
            one.parent = local[one.parent]
        for link in (*one.modifiers, *one.constraints, *(c for bone in (one.pose.bones if one.pose else ()) for c in bone.constraints)):
            for name in ("object", "target", "pole_target"):
                if getattr(link, name, None) in local:
                    setattr(link, name, local[getattr(link, name)])

# Everything else leaves the scene, so Blender doesn't work it out again for every frame.
stage = bpy.data.collections.new("Kubyx")
for child in list(scene.collection.children):
    scene.collection.children.unlink(child)
for one in list(scene.collection.objects):
    scene.collection.objects.unlink(one)
scene.collection.children.link(stage)
for one in wanted:
    stage.objects.link(one)
    one.hide_viewport = False
    one.hide_select = False
layer.update()
for one in wanted:
    one.hide_set(False)
scene.render.use_simplify = False
scene.frame_set(scene.frame_start)

# Copies that only exist while Blender draws, such as a collection placed many times.
copying = [one for one in wanted if one.is_instancer]
if copying:
    choose(copying)
    before = set(scene.objects)
    bpy.ops.object.duplicates_make_real()
    wanted |= {one for one in scene.objects if one not in before and one.type in SHOWN}

local_meshes = {}
for one in wanted:
    if one.type == "MESH" and one.data.library:
        if one.data not in local_meshes:
            local_meshes[one.data] = one.data.copy()
        one.data = local_meshes[one.data]

if not any(one.type not in {"ARMATURE", "EMPTY"} for one in wanted):
    stop("There's nothing to show in it: no mesh that's visible in a render.")

# Which clips there are, and where they lie on the file's timeline

# A rough version only shows the shape.
asked = [""] if job.get("draft") else job.get("clips") or None
bones_of = {one: set(one.pose.bones.keys()) for one in wanted if one.type == "ARMATURE"}


effect_slots, effect_moves = {}, {}


def lying_on(one):
    data = one.animation_data
    return [strip for track in data.nla_tracks for strip in track.strips if strip.action] if data else []


def moves(action, names):
    """Whether an action was made for these bones."""
    moved = {path.split('"')[1] for path in {curve.data_path for curve in curves_of(action)} if path.startswith('pose.bones["')}
    return len(moved & names) >= max(1, len(moved) * 0.6)


laid = {}
for one in bones_of:
    for strip in lying_on(one):
        laid.setdefault(strip.action, strip)
in_use = {one.animation_data.action for one in wanted if one.animation_data and one.animation_data.action}
in_use |= {strip.action for one in wanted for strip in lying_on(one)}
if asked:
    chosen = [action for action in bpy.data.actions if action.name in asked]
elif bones_of:
    # The ones on the timeline. A file is often full of older tries.
    chosen = list(laid) or [action for action in bpy.data.actions if any(moves(action, names) for names in bones_of.values())]
else:
    chosen = [action for action in bpy.data.actions if action in in_use]

# An effect plays at its place on the timeline. What it does during a clip becomes a part of that clip.
moving = [one for one in effects if one.animation_data and one.animation_data.action or lying_on(one) or one.constraints]


def is_simple(one):
    """Only moved by the curves of one action, so nothing else has to be worked out."""
    data = one.animation_data
    return data and data.action and not data.drivers and not data.nla_tracks and not one.constraints and one.rotation_mode != "AXIS_ANGLE"


def read_curves(one, frames):
    """Place, turn and size at each frame, straight from the curves."""
    data = one.animation_data
    slot = getattr(data, "action_slot", None)
    bags = [bag for l in data.action.layers for strip in l.strips for bag in strip.channelbags if not slot or bag.slot == slot]
    curves = {(curve.data_path, curve.array_index): curve for bag in bags for curve in bag.fcurves}

    def of(path, index, still):
        curve = curves.get((path, index))
        return [curve.evaluate(frame) for frame in frames] if curve else [still] * len(frames)

    places = [of("location", i, one.location[i]) for i in range(3)]
    sizes = [of("scale", i, one.scale[i]) for i in range(3)]
    if one.rotation_mode == "QUATERNION":
        turns = list(zip(*[of("rotation_quaternion", i, one.rotation_quaternion[i]) for i in range(4)]))
    else:
        around = zip(*[of("rotation_euler", i, one.rotation_euler[i]) for i in range(3)])
        turns = [tuple(Euler(angles, one.rotation_mode).to_quaternion()) for angles in around]
    hidden = np.maximum(of("hide_render", 0, one.hide_render), of("hide_viewport", 0, one.hide_viewport)) > 0.5
    values = np.column_stack([*places, turns, *sizes]).astype(np.float32)
    values[hidden, 7:] = 0
    return values


if moving and laid and "layers" in bpy.types.Action.bl_rna.properties:
    wanted_parts = [(action, strip) for action, strip in laid.items() if action in chosen]
    simple = [one for one in moving if is_simple(one)]
    others = [one for one in moving if one not in simple]
    # The model itself would only slow this down.
    for one in wanted - effects:
        one.hide_viewport = one.type != "EMPTY"
    for at, (action, strip) in enumerate(wanted_parts):
        first, last = int(strip.frame_start), int(strip.frame_end)
        step(0.02 + 0.06 * at / len(wanted_parts), f"Reading the effects of {action.name}")
        rows = {}
        for one in simple:
            start, end = one.animation_data.action.frame_range
            if start <= last and end >= first:
                rows[one] = read_curves(one, range(first, last + 1))
        if others:
            rows |= {one: [] for one in others}
            for frame in range(first, last + 1):
                scene.frame_set(frame)
                for one in others:
                    place, turn, size = one.matrix_basis.decompose()
                    rows[one].append((*place, *turn, *((0, 0, 0) if one.hide_render or one.hide_viewport else size)))
        times = [strip.action_frame_start + (frame - strip.frame_start) / (strip.scale or 1) for frame in range(first, last + 1)]
        bags = action.layers[0].strips[0]
        for one, values in rows.items():
            values = np.array(values, dtype=np.float32)
            # Not seen, or not moving, during this clip.
            if values[:, 7:].max() < 0.002 or np.ptp(values, axis=0).max() < 1e-4:
                continue
            # The same turn can be written in two ways, and jumping between them makes it spin.
            for index in range(1, len(values)):
                if np.dot(values[index, 3:7], values[index - 1, 3:7]) < 0:
                    values[index, 3:7] *= -1
            if one.parent_type != "BONE":
                effect_moves.setdefault(action.name, {})[one] = (one.matrix_parent_inverse.copy() if one.parent else None, values)
                continue
            # On a bone, Blender's exporter knows best where it is.
            slot = action.slots.new("OBJECT", one.name)
            bag = bags.channelbag(slot, ensure=True)
            for path, columns in (("location", (0, 1, 2)), ("rotation_quaternion", (3, 4, 5, 6)), ("scale", (7, 8, 9))):
                for index, column in enumerate(columns):
                    curve = bag.fcurves.new(path, index=index)
                    curve.keyframe_points.add(len(times))
                    points = np.empty(len(times) * 2, dtype=np.float32)
                    points[0::2], points[1::2] = times, values[:, column]
                    curve.keyframe_points.foreach_set("co", points)
                    curve.keyframe_points.foreach_set("interpolation", np.ones(len(times), dtype=np.int32))
                    curve.update()
            effect_slots.setdefault(one, []).append((action, slot))
    for one in wanted - effects:
        one.hide_viewport = False
    scene.frame_set(scene.frame_start)
    for one in moving:
        one.animation_data_clear()
        one.hide_viewport = False
        one.rotation_mode = "QUATERNION"
        # Only there while its clip plays.
        one.scale = (0, 0, 0)

# Every shape as it really is: modifiers are worked out once, and only the bones stay.

step(0.08, "Working out the shapes")
moved_by_bones = {}
for one in wanted:
    for modifier in one.modifiers:
        if modifier.type == "ARMATURE":
            moved_by_bones.setdefault(one, []).append(modifier.object)
            modifier.show_viewport = False
        else:
            modifier.show_viewport = modifier.show_render
            if hasattr(modifier, "render_levels"):
                modifier.levels = modifier.render_levels
if any(one.type == "MESH" and one.data.shape_keys for one in wanted):
    notes.append("It has shape keys. They're shown as they are now and don't move, because Roblox doesn't take them: use bones.")

# All of them in one go. One by one, Blender would work out the whole scene again after each.
to_flatten = [
    one
    for one in wanted
    if one.type in {"CURVE", "SURFACE", "FONT", "META", "CURVES"}
    or (one.type == "MESH" and (one.data.shape_keys or any(m.type != "ARMATURE" for m in one.modifiers)))
]
if to_flatten:
    choose(to_flatten)
    before = set(scene.objects)
    bpy.ops.object.convert(target="MESH")
    after = set(scene.objects)
    wanted = {one for one in wanted if one in after} | (after - before)
    effects = {one for one in effects if one in after}
for one, armatures in moved_by_bones.items():
    if one not in wanted:
        continue
    one.modifiers.clear()
    for armature in armatures:
        if armature:
            kept = one.modifiers.new("Armature", "ARMATURE")
            kept.object = armature
            # Only the bones move while it's written. The shape doesn't have to follow.
            kept.show_viewport = False
solid = [one for one in wanted if one.type == "MESH"]
solid = [one for one in solid if len(one.data.polygons) > 0]

# How large and how heavy it is

low, high = Vector((1e9,) * 3), Vector((-1e9,) * 3)
heavy, many_bones = [], []
triangles = 0
counted = {}
for one in solid:
    mesh = one.data
    if mesh not in counted:
        mesh.calc_loop_triangles()
        counted[mesh] = len(mesh.loop_triangles)
        if counted[mesh] > 20000:
            heavy.append(f"{one.name} ({counted[mesh]:,})")
        if one in moved_by_bones:
            most = max((sum(1 for g in v.groups if g.weight > 0.001) for v in mesh.vertices), default=0)
            if most > 4:
                many_bones.append(f"{one.name} ({most})")
    triangles += counted[mesh]
    if one in effects:
        continue
    for corner in one.bound_box:
        point = one.matrix_world @ Vector(corner)
        low = Vector(map(min, low, point))
        high = Vector(map(max, high, point))
if heavy:
    problems.append(f"Roblox takes at most 20,000 triangles in one mesh. Over that: {some(heavy)}.")
if many_bones:
    problems.append(f"Roblox takes at most 4 bones for each point. More than that: {some(many_bones)}.")

# Materials that only Blender can draw. Their colors are baked into a picture, roughly, so nobody looks at a white model.

OWN, GENERATED = "KubyxOwn", "KubyxGenerated"
SOCKETS = ("Base Color", "Roughness", "Metallic", "Normal")


def before_socket(socket):
    seen, todo = set(), [link.from_node for link in socket.links]
    while todo:
        node = todo.pop()
        if node not in seen:
            seen.add(node)
            todo += [link.from_node for i in node.inputs for link in i.links]
    return seen


def is_made_up(socket):
    """The exporter understands pictures and plain values, and nothing that Blender works out."""
    if not socket or not socket.is_linked:
        return False
    plain = {"TEX_IMAGE", "UVMAP", "TEX_COORD", "MAPPING", "NORMAL_MAP", "VALUE", "RGB", "SEPARATE_COLOR", "REROUTE", "FRAME"}
    return any(node.type not in plain for node in before_socket(socket))


local_materials = {}
for one in solid:
    for slot in one.material_slots:
        linked = slot.material
        if linked and linked.library:
            if linked not in local_materials:
                local_materials[linked] = linked.copy()
            slot.material = local_materials[linked]
used = {slot.material for one in solid for slot in one.material_slots if slot.material and slot.material.node_tree}
to_bake, strange = {}, []
for material in used:
    nodes = material.node_tree.nodes
    shader = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not shader:
        if not any(n.type == "EMISSION" for n in nodes):
            strange.append(material.name)
        continue
    made = [name for name in SOCKETS if is_made_up(shader.inputs.get(name))]
    if "Base Color" in made:
        to_bake[material] = shader
    for name in made:
        if name != "Base Color":
            for link in list(shader.inputs[name].links):
                material.node_tree.links.remove(link)
dark = []
for material in used:
    shader = next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not shader:
        continue
    # Left alone, the exporter would write a white light over the whole shape.
    glowing = [shader.inputs[name] for name in ("Emission Color", "Emission", "Emission Strength") if name in shader.inputs]
    if any(is_made_up(socket) for socket in glowing):
        for socket in glowing:
            for link in list(socket.links):
                material.node_tree.links.remove(link)
        if "Emission Strength" in shader.inputs:
            shader.inputs["Emission Strength"].default_value = 0
        dark.append(material.name)
if dark:
    problems.append(f"What glows in these materials is made up by nodes, such as an attribute, so it's shown without any glow: {some(dark)}. Use a picture for the emission, or a material of its own for the parts that glow.")
if strange:
    problems.append(f"These materials have no Principled BSDF, so they may look wrong: {some(strange)}.")
if to_bake and not job.get("draft"):
    shapes = {}
    for one in solid:
        if any(slot.material in to_bake for slot in one.material_slots):
            shapes.setdefault(one.data, one)
    holders = list(shapes.values())
    size = job.get("pixels") or (4096 if len(holders) > 400 else 2048)
    # Without limits first: many materials are brighter than white, and count on Blender's own exposure.
    picture = bpy.data.images.new("KubyxColors", size, size, float_buffer=True)
    for mesh in shapes:
        mesh.uv_layers.new(name="KubyxColors")
    wired = []
    for material in {slot.material for one in holders for slot in one.material_slots if slot.material}:
        if not material.node_tree:
            material.use_nodes = True
        tree = material.node_tree
        target = tree.nodes.new("ShaderNodeTexImage")
        target.image = picture
        for node in tree.nodes:
            node.select = node == target
        tree.nodes.active = target
        shader = to_bake.get(material)
        output = next((n for n in tree.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
        if shader and output:
            glow = tree.nodes.new("ShaderNodeEmission")
            tree.links.new(shader.inputs["Base Color"].links[0].from_socket, glow.inputs["Color"])
            tree.links.new(glow.outputs[0], output.inputs["Surface"])
            wired.append((tree, shader, output, glow, target))
        else:
            wired.append((tree, None, None, None, target))
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    # The graphics card is many times faster, if Blender can use it.
    try:
        cycles = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
            try:
                cycles.compute_device_type = kind
            except TypeError:
                continue
            cycles.refresh_devices()
            cards = [device for device in cycles.devices if device.type == kind]
            for device in cycles.devices:
                device.use = device in cards
            if cards:
                scene.cycles.device = "GPU"
                print(f"Baking on {cards[0].name} with {kind}", flush=True)
                break
    except (KeyError, AttributeError, RuntimeError):
        pass
    scene.cycles.use_denoising = False
    # One bake for everything, because each one takes seconds, however small it is. So all shapes become one for a moment. Patterns
    # follow the coordinates of the object they're on, and those are kept as attributes.
    trees, seen_trees = [m.node_tree for m in to_bake], set()
    while trees:
        tree = trees.pop()
        if tree in seen_trees:
            continue
        seen_trees.add(tree)
        for node in list(tree.nodes):
            if node.type == "GROUP" and node.node_tree:
                trees.append(node.node_tree)
            wants = []
            if node.type == "TEX_COORD" and not node.object:
                wants = [(link.to_socket, GENERATED if name == "Generated" else OWN) for name in ("Generated", "Object") for link in node.outputs[name].links]
            elif node.type.startswith("TEX_") and node.type != "TEX_IMAGE" and "Vector" in node.inputs and not node.inputs["Vector"].is_linked:
                wants = [(node.inputs["Vector"], GENERATED)]
            for socket, name in wants:
                attribute = tree.nodes.new("ShaderNodeAttribute")
                attribute.attribute_name = name
                tree.links.new(attribute.outputs["Vector"], socket)
    # Put together by hand: Blender's own way takes a minute for a map.
    asked_layers = {node.attribute_name if node.type == "ATTRIBUTE" else node.layer_name for tree in seen_trees for node in tree.nodes if node.type in {"ATTRIBUTE", "VERTEX_COLOR"}} - {OWN, GENERATED}
    for tree in seen_trees:
        for node in tree.nodes:
            if node.type == "UVMAP":
                node.uv_map = ""
    parts = {name: [] for name in ("co", "sized", "own", "generated", "corner", "start", "material", "made", "uv")}
    painted = {name: [] for name in asked_layers}
    all_materials, points_before, corners = [], 0, 0

    def read(collection, name, width, kind):
        values = np.empty(len(collection) * width, dtype=kind)
        collection.foreach_get(name, values)
        return values

    for one in holders:
        mesh = one.data
        own = read(mesh.vertices, "co", 3, np.float32).reshape(-1, 3)
        least, most = own.min(axis=0), own.max(axis=0)
        matrix = np.array(one.matrix_world, dtype=np.float32)
        materials = [slot.material for slot in one.material_slots]
        made = np.array([material in to_bake for material in materials])
        which = np.clip(read(mesh.polygons, "material_index", 1, np.int32), 0, len(materials) - 1)
        for material in materials:
            if material not in all_materials:
                all_materials.append(material)
        places = np.array([all_materials.index(material) for material in materials], dtype=np.int32)
        real = own @ matrix[:3, :3].T
        parts["co"].append(real + matrix[:3, 3])
        # Something large gets more room in the picture, but not all of it.
        extent = float(np.linalg.norm(real.max(axis=0) - real.min(axis=0))) or 1
        parts["sized"].append(real / extent**0.6)
        parts["own"].append(own)
        parts["generated"].append((own - least) / np.maximum(most - least, 1e-6))
        parts["corner"].append(read(mesh.loops, "vertex_index", 1, np.int32) + points_before)
        parts["start"].append(read(mesh.polygons, "loop_start", 1, np.int32) + corners)
        parts["material"].append(places[which])
        parts["made"].append(made[which])
        first = next((layer for layer in mesh.uv_layers if layer.active_render), None)
        parts["uv"].append(read(first.data, "uv", 2, np.float32) if first and len(first.data) else np.zeros(len(mesh.loops) * 2, dtype=np.float32))
        for name in asked_layers:
            layer_of = mesh.color_attributes.get(name) or (mesh.color_attributes.active_color if not name else None)
            values = np.ones((len(mesh.loops), 4), dtype=np.float32)
            if layer_of:
                values = read(layer_of.data, "color", 4, np.float32).reshape(-1, 4)
                if layer_of.domain == "POINT":
                    values = values[parts["corner"][-1] - points_before]
            painted[name].append(values)
        points_before += len(own)
        corners += len(mesh.loops)
    joined = {name: np.concatenate(values) for name, values in parts.items()}
    mesh = bpy.data.meshes.new("KubyxBake")
    mesh.vertices.add(points_before)
    mesh.vertices.foreach_set("co", joined["sized"].ravel())
    mesh.loops.add(corners)
    mesh.loops.foreach_set("vertex_index", joined["corner"])
    mesh.polygons.add(len(joined["start"]))
    mesh.polygons.foreach_set("loop_start", joined["start"])
    for material in all_materials:
        mesh.materials.append(material)
    mesh.polygons.foreach_set("material_index", joined["material"])
    for name, values in ((OWN, joined["own"]), (GENERATED, joined["generated"])):
        mesh.attributes.new(name, "FLOAT_VECTOR", "POINT").data.foreach_set("vector", values.ravel())
    for name, values in painted.items():
        layer_of = mesh.color_attributes.new(name=name or "KubyxPaint", type="FLOAT_COLOR", domain="CORNER")
        layer_of.data.foreach_set("color", np.concatenate(values).ravel())
        mesh.color_attributes.active_color = layer_of
    mesh.uv_layers.new(name="KubyxFirst").data.foreach_set("uv", joined["uv"])
    # What isn't baked gets no room at all. By default, every piece would lie across the whole picture.
    mesh.uv_layers.new(name="KubyxColors", do_init=False).data.foreach_set("uv", np.zeros(corners * 2, dtype=np.float32))
    mesh.uv_layers["KubyxFirst"].active_render = True
    mesh.uv_layers.active = mesh.uv_layers["KubyxColors"]
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set("select", joined["made"])
    whole = bpy.data.objects.new("KubyxBake", mesh)
    stage.objects.link(whole)
    was_hidden = {one: one.hide_render for one in wanted}
    for one in wanted:
        one.hide_render = True
    choose([whole])
    step(0.12, "Laying the colors out flat")
    scene.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=1.15, margin_method="FRACTION", island_margin=1.5 / size)
    bpy.ops.object.mode_set(mode="OBJECT")
    whole.data.vertices.foreach_set("co", joined["co"].ravel())
    whole.data.update()
    places = read(whole.data.uv_layers["KubyxColors"].data, "uv", 2, np.float32).reshape(-1, 2)
    at = 0
    for one in holders:
        many = len(one.data.loops)
        one.data.uv_layers["KubyxColors"].data.foreach_set("uv", places[at : at + many].ravel())
        at += many
    step(0.3, f"Baking the colors of {len(to_bake)} materials")
    try:
        bpy.ops.object.bake(type="EMIT", margin=2, margin_type="EXTEND", use_clear=True)
    except RuntimeError as error:
        problems.append(f"The colors that Blender makes up couldn't be baked: {str(error).strip()[:300]}")
    bpy.data.objects.remove(whole)
    for one, hidden in was_hidden.items():
        one.hide_render = hidden
    # Saved the way it's exported, or it would be written anew for every material.
    colors = np.empty(size * size * 4, dtype=np.float32)
    picture.pixels.foreach_get(colors)
    colors = colors.reshape(-1, 4)
    brightest = colors[:, :3].max(axis=1, keepdims=True)
    colors[:, :3] = np.clip(colors[:, :3] / np.maximum(brightest, 1), 0, 1)
    light = colors[:, :3]
    colors[:, :3] = np.where(light <= 0.0031308, light * 12.92, 1.055 * np.power(light, 1 / 2.4) - 0.055)
    colors[:, 3] = 1
    picture = bpy.data.images.new("KubyxColors", size, size)
    picture.pixels.foreach_set(colors.ravel())
    picture.filepath_raw = job["out"] + ".colors.webp"
    picture.file_format = "WEBP"
    picture.save(quality=88)
    picture = bpy.data.images.load(picture.filepath_raw)
    picture.pack()
    for tree, shader, output, glow, target in wired:
        target.image = picture
        if not shader:
            tree.nodes.remove(target)
            continue
        tree.links.new(shader.outputs[0], output.inputs["Surface"])
        tree.nodes.remove(glow)
        where = tree.nodes.new("ShaderNodeUVMap")
        where.uv_map = "KubyxColors"
        tree.links.new(where.outputs[0], target.inputs["Vector"])
        tree.links.new(target.outputs["Color"], shader.inputs["Base Color"])
    notes.append(
        f"{len(to_bake)} materials make their colors inside Blender ({some((m.name for m in to_bake), 5)}). They were baked roughly for this view, all into one picture. Roblox needs a proper bake."
    )

# The exporter only sees actions that lie on a track, so each one gets a track of its own.

clips = {}


def lay(one, action, slot=None):
    data = one.animation_data or one.animation_data_create()
    track = data.nla_tracks.new()
    track.name = action.name
    strip = track.strips.new(action.name, int(action.frame_range[0]), action)
    if hasattr(strip, "action_slot"):
        if slot:
            strip.action_slot = slot
        elif strip.action_slot is None and strip.action_suitable_slots:
            strip.action_slot = strip.action_suitable_slots[0]
    clips[action.name] = [float(edge) for edge in action.frame_range]


for one in sorted(wanted, key=lambda one: one.name):
    data = one.animation_data
    on_tracks = [(strip.action, getattr(strip, "action_slot", None)) for strip in lying_on(one)]
    own = dict(on_tracks)
    if data and data.action:
        own[data.action] = getattr(data, "action_slot", None)
    fitting = [action for action in chosen if action in own or (one in bones_of and moves(action, bones_of[one]))]
    if data:
        data.action = None
        for track in list(data.nla_tracks):
            data.nla_tracks.remove(track)
    for action in fitting:
        lay(one, action, own.get(action))
for one, parts in effect_slots.items():
    if one.name in scene.objects:
        for action, slot in parts:
            lay(one, action, slot)
gone = [name for name in asked or [] if name and name not in clips]
if gone:
    problems.append(f"No animation called {some(gone)} fits this model. The file has: {some((a.name for a in bpy.data.actions), 20) or 'none'}.")

# Out

options = {
    "filepath": job["out"],
    "export_format": "GLB",
    "use_selection": True,
    "export_apply": False,
    "export_yup": True,
    "export_cameras": False,
    "export_lights": False,
    "export_extras": True,
    "export_morph": False,
    "export_image_format": "WEBP",
    "export_image_quality": 88,
    "export_animations": bool(clips),
    "export_animation_mode": "ACTIONS",
    # Only what was laid out above, and not every old try that fits the bones.
    "export_anim_single_armature": False,
    "export_anim_slide_to_zero": True,
    "export_force_sampling": True,
    "export_optimize_animation_size": True,
    # Without it, a large map would be hundreds of megabytes. Precise enough that no gaps open between its parts.
    "export_draco_mesh_compression_enable": triangles > 60000,
    "export_draco_position_quantization": 16,
    "export_draco_normal_quantization": 10,
    "export_draco_texcoord_quantization": 14,
}
known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
options = {name: value for name, value in options.items() if name in known}
for one in wanted:
    for block in (one, one.data):
        for key in list(block.keys()) if block else []:
            del block[key]
    if one in effects:
        one["fx"] = 1

# How far the exporter is, from what it writes into its log and from the frames it goes through.
seen = {"shapes": 0, "frames": 0}
all_frames = max(1, sum(end - start + 1 for start, end in clips.values()))
share_of_clips = 0.2 if clips else 0


class Listener(logging.Handler):
    def emit(self, record):
        if "Extracting primitive" in record.getMessage():
            seen["shapes"] += 1
            if seen["shapes"] % max(1, len(solid) // 50) == 0:
                step(0.55 + (0.43 - share_of_clips) * min(1, seen["shapes"] / len(solid)), "Writing the shapes")


def count_frame(*_):
    seen["frames"] += 1
    if seen["frames"] % 60 == 0:
        step(0.78 + 0.2 * (1 - math.exp(-seen["frames"] / (6 * all_frames))), f"Writing {len(clips)} animation{'s' if len(clips) > 1 else ''}")


logging.getLogger("glTFImporter").addHandler(Listener())
bpy.app.handlers.frame_change_post.append(count_frame)
choose(list(wanted))
step(0.55, "Writing the shapes")
try:
    bpy.ops.export_scene.gltf(**options)
except RuntimeError as error:
    stop(f"Blender couldn't export it: {str(error).strip()[:600]}")


def add_effects(path):
    """Writes the movement of the effects into the clips. Blender's exporter would replay every clip once for each piece."""
    data = open(path, "rb").read()
    size = struct.unpack_from("<I", data, 12)[0]
    file = json.loads(data[20 : 20 + size])
    body = bytearray(data[20 + size + 8 :])
    file["buffers"][0]["byteLength"] = len(body)
    nodes = {node.get("name"): index for index, node in enumerate(file["nodes"])}
    animations = {animation["name"]: animation for animation in file.get("animations", [])}
    on_bones = [nodes[one.name] for one in effect_slots if one.name in nodes]

    def add(values, kind):
        values = np.ascontiguousarray(values, dtype=np.float32)
        while len(body) % 4:
            body.append(0)
        view = {"buffer": 0, "byteOffset": len(body), "byteLength": values.nbytes}
        body.extend(values.tobytes())
        file["bufferViews"].append(view)
        accessor = {"bufferView": len(file["bufferViews"]) - 1, "componentType": 5126, "count": len(values), "type": kind}
        if kind == "SCALAR":
            accessor |= {"min": [float(values.min())], "max": [float(values.max())]}
        file["accessors"].append(accessor)
        return len(file["accessors"]) - 1

    rate = scene.render.fps / scene.render.fps_base
    for name, moves_of in effect_moves.items():
        animation = animations.get(name)
        if not animation:
            continue
        every = max(len(values) for _, values in moves_of.values())
        times = add(np.arange(every) / rate, "SCALAR")
        start = add(np.zeros(1), "SCALAR")
        for one, (before, values) in moves_of.items():
            node = nodes.get(one.name)
            if node is None:
                continue
            place, turn, scale = values[:, :3], values[:, 3:7], values[:, 7:]
            if before and before != Matrix.Identity(4):
                rows = [(before @ Matrix.LocRotScale(Vector(p), Quaternion(q), Vector(z))).decompose() for p, q, z in zip(place, turn, np.maximum(scale, 1e-6))]
                place = np.array([row[0] for row in rows])
                turn = np.array([row[1] for row in rows])
                scale = np.where(scale == 0, 0, np.array([row[2] for row in rows]))
            # Blender's Z points up, and here it's Y.
            for what, kind, numbers in (
                ("translation", "VEC3", place[:, [0, 2, 1]] * (1, 1, -1)),
                ("rotation", "VEC4", turn[:, [1, 3, 2, 0]] * (1, 1, -1, 1)),
                ("scale", "VEC3", scale[:, [0, 2, 1]]),
            ):
                is_still = np.ptp(numbers, axis=0).max() < 1e-5
                animation["samplers"].append({"input": start if is_still else times, "output": add(numbers[:1] if is_still else numbers, kind), "interpolation": "LINEAR"})
                animation["channels"].append({"sampler": len(animation["samplers"]) - 1, "target": {"node": node, "path": what}})
    # One on a bone is only there in its own clips. The exporter forgets that, and it would hang there in all the others.
    for node in on_bones:
        file["nodes"][node]["scale"] = [0, 0, 0]
        for animation in animations.values():
            if any(channel["target"].get("node") == node and channel["target"]["path"] == "scale" for channel in animation["channels"]):
                continue
            animation["samplers"].append({"input": add(np.zeros(1), "SCALAR"), "output": add(np.zeros((1, 3)), "VEC3"), "interpolation": "LINEAR"})
            animation["channels"].append({"sampler": len(animation["samplers"]) - 1, "target": {"node": node, "path": "scale"}})
    while len(body) % 4:
        body.append(0)
    file["buffers"][0]["byteLength"] = len(body)
    head = json.dumps(file, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as out:
        out.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(head) + 8 + len(body)))
        out.write(struct.pack("<I4s", len(head), b"JSON") + head)
        out.write(struct.pack("<I4s", len(body), b"BIN\0") + body)


if effect_moves or effect_slots:
    add_effects(job["out"])
step(1, "Written")

say(
    {
        "ok": True,
        "fps": scene.render.fps / scene.render.fps_base,
        "clips": clips,
        # Some scripts keep how fast an animation walks right on it.
        "speeds": {name: float(bpy.data.actions[name]["speed"]) for name in clips if isinstance(bpy.data.actions[name].get("speed"), (int, float))},
        "size": [round(v, 3) for v in (high - low)],
        "floor": round(low.z, 3),
        "effects": len(effects),
        "blender": bpy.app.version_string,
    }
)
