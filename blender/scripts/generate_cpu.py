"""Build an editable, layered die and export the viewer GLB. Run with pnpm generate:assets."""

import json
from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
LAYOUT = json.loads((ROOT / "apps/web/src/scene/layout.json").read_text())
MODEL = ROOT / "blender/models/silicon.blend"
EXPORT = ROOT / "apps/web/public/models/silicon.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0


def material(name, rgb, metal, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    rgba = tuple((v / 255) ** 2.2 for v in bytes.fromhex(rgb)) + (1.0,)
    mat.diffuse_color = rgba
    shader.inputs["Base Color"].default_value = rgba
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    if name.startswith("Silicon_") or name == "Redistribution":
        path = ROOT / "blender/materials" / f"{name}.png"
        image = bpy.data.images.load(str(path))
        image.pack()
        texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
        texture.location = (-480, 300)
        texture.image = image
        mat.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    return mat


ceramic = material("Ceramic", "18212c", 0.26, 0.36)
mask = material("SolderMask", "10403e", 0.36, 0.32)
gold = material("HardGold", "ffbe62", 0.92, 0.23)
bond = material("BondWire", "ffda8a", 0.84, 0.22)
copper = material("Copper", "e68c4d", 0.89, 0.28)
steel = material("Nickel", "b0bac4", 0.85, 0.26)
alloy = material("Titanium", "637589", 0.82, 0.34)
carbon = material("Carbon", "090d15", 0.15, 0.49)
glass = material("Passivation", "233448", 0.68, 0.18)
board = material("Redistribution", "1d3344", 0.36, 0.39)
solder = material("Solder", "96a4b0", 0.86, 0.28)
groups = {}


def group(name, x=0, z=0):
    parent = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(parent)
    parent.location = (x, -z, 0)
    parent["silicon_id"] = name
    groups[name] = parent
    return parent


# Coordinates follow the viewer floorplan. Map to Blender Z-up before export.
class Batch:
    def __init__(self, parent):
        self.parent = parent
        self.chunks = {}

    def geometry(self, mat, verts, faces):
        points, polys = self.chunks.setdefault(mat, ([], []))
        start = len(points)
        points.extend((x, -z, y) for x, y, z in verts)
        polys.extend([start + i for i in face] for face in faces)

    def plate(self, mat, x, z, w, d, bottom, top, clip=0, bevel=0):
        # Cut corners and polished bevels, with the correct outward winding.
        levels = [(bottom, 0), (top, 0)]
        if bevel:
            levels = [
                (bottom, bevel),
                (bottom + bevel, 0),
                (top - bevel, 0),
                (top, bevel),
            ]
        points = []
        for y, inset in levels:
            a, b = w / 2 - inset, d / 2 - inset
            r = min(clip, a * 0.85, b * 0.85)
            ring = [(-a, b), (a, b), (a, -b), (-a, -b)]
            if r:
                ring = [
                    (-a + r, b),
                    (a - r, b),
                    (a, b - r),
                    (a, -b + r),
                    (a - r, -b),
                    (-a + r, -b),
                    (-a, -b + r),
                    (-a, b - r),
                ]
            points.extend((x + i, y, z + j) for i, j in ring)
        n = len(ring)
        faces = [tuple(reversed(range(n))), tuple(range(len(points) - n, len(points)))]
        for k in range(len(levels) - 1):
            for i in range(n):
                a, b = k * n + i, k * n + (i + 1) % n
                faces.append((a, b, b + n, a + n))
        self.geometry(mat, points, faces)

    def plane(self, mat, width, depth, y):
        a, b = width / 2, depth / 2
        self.geometry(
            mat, [(-a, y, b), (a, y, b), (a, y, -b), (-a, y, -b)], [(0, 1, 2, 3)]
        )

    def wire(self, points):
        # An arched bond with a hexagonal cross-section.
        verts, faces = [], []
        for j, p in enumerate(points):
            tangent = (
                points[min(j + 1, len(points) - 1)] - points[max(j - 1, 0)]
            ).normalized()
            u = tangent.cross(Vector((0, 1, 0))).normalized()
            v = tangent.cross(u)
            for k in range(6):
                a = k * pi / 3
                verts.append(p + 0.012 * (u * cos(a) + v * sin(a)))
                if j:
                    i, h = (j - 1) * 6 + k, (j - 1) * 6 + (k + 1) % 6
                    faces.append((i, h, h + 6, i + 6))
        self.geometry(bond, verts, faces)

    def finish(self):
        for mat, (points, polys) in self.chunks.items():
            name = self.parent.name + "_" + mat.name
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(points, [], polys)
            mesh.materials.append(mat)
            if mat == bond:
                for face in mesh.polygons:
                    face.use_smooth = True
            if mat == board or mat.name.startswith("Silicon_"):
                uv = mesh.uv_layers.new()
                for i, pair in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
                    uv.data[i].uv = pair
            mesh.update()
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent = self.parent


def package():
    base = Batch(group("package"))
    base.plate(ceramic, 0, 0, 11.96, 9.02, -0.86, -0.48, 0.25, 0.055)
    base.plate(alloy, 0, 0, 11.98, 9.04, -0.69, -0.605, 0.25, 0.018)
    base.plate(copper, 0, 0, 11.95, 9.01, -0.52, -0.48, 0.25)
    base.plate(mask, 0, 0, 11.96, 9.02, -0.48, -0.285, 0.25, 0.025)
    base.plate(gold, 0, 0, 11.86, 8.92, -0.29, -0.266, 0.24)
    base.plate(mask, 0, 0, 11.8, 8.86, -0.267, -0.24, 0.23)
    base.plate(carbon, 0, 0, 11.04, 8.06, -0.24, -0.185, 0.1, 0.02)
    # Flip-chip attachment lands and ground planes visible on separation.
    for x, z, w, d in LAYOUT.values():
        base.plate(alloy, x, z, w + 0.13, d + 0.13, -0.185, -0.181, 0.045)
        base.plate(mask, x, z, w + 0.085, d + 0.085, -0.181, -0.178, 0.045)
        for i in range(int(w / 0.16)):
            for j in range(int(d / 0.16)):
                if 2 <= i < int(w / 0.16) - 2 and 2 <= j < int(d / 0.16) - 2:
                    continue
                base.plate(
                    gold,
                    x - w / 2 + 0.128 + 0.16 * i,
                    z - d / 2 + 0.128 + 0.16 * j,
                    0.082,
                    0.082,
                    -0.178,
                    -0.17,
                )
        base.plate(ceramic, x, z, w - 0.75, d - 0.75, -0.178, -0.172, 0.04)
    # Plated leadless lands on the underside and exposed edge pads.
    for ix in range(41):
        for iz in range(31):
            if 3 <= ix <= 37 and 3 <= iz <= 27:
                continue
            base.plate(
                gold,
                (ix - 20) * 0.28,
                (iz - 15) * 0.28,
                0.19,
                0.19,
                -0.955,
                -0.855,
                0.046,
            )
    for side in (0, 1):
        for sign in (-1, 1):
            half, edge = ((5.98, 4.51), (4.51, 5.98))[side]
            n = int((half - 0.44) / 0.182)
            for i in range(-n, n + 1):
                x, z = i * 0.182, sign * (edge - 0.009)
                base.plate(
                    gold,
                    *([x, z, 0.101, 0.033] if not side else [z, x, 0.033, 0.101]),
                    -0.475,
                    -0.316,
                )
            for i in range(-1, 2):
                x, z = (half - 0.42) * i, sign * (edge - 0.36)
                base.plate(
                    gold,
                    *([x, z, 0.2, 0.2] if not side else [z, x, 0.2, 0.2]),
                    -0.24,
                    -0.219,
                    0.055,
                )
    base.finish()


def routing():
    layer = Batch(group("interposer"))
    layer.plate(alloy, 0, 0, 10.94, 7.98, -0.17, -0.045, 0.09, 0.025)
    layer.plate(copper, 0, 0, 10.88, 7.93, -0.07, -0.033, 0.075)
    layer.plate(glass, 0, 0, 10.83, 7.89, -0.033, 0, 0.07)
    layer.plane(board, 10.66, 7.7, 0.002)
    # Wire bundles and metallized surface-mount passives along all four edges.
    for side in (0, 1):
        for sign in (-1, 1):
            edge, count = ((3.86, 8), (5.33, 6))[side]

            def xy(u, v, side=side, sign=sign):
                return (sign * v, u) if side else (u, sign * v)

            def pad(mat, u, v, w, d, b, t, r=0, side=side, xy=xy):
                layer.plate(mat, *xy(u, v), *([d, w] if side else [w, d]), b, t, 0, r)

            for section in range(count):
                c = (section - (count - 1) / 2) * 1.255
                for j in range(9):
                    u = c + (j - 4) * 0.093
                    pad(gold, u, edge - 0.17, 0.061, 0.158, 0.003, 0.025)
                    pad(gold, u, edge + 0.31, 0.063, 0.185, -0.238, -0.209)
                    pts = []
                    for k in range(7):
                        t = k / 6
                        x, z = xy(u, edge - 0.17 + t * 0.49)
                        pts.append(
                            Vector((x, 0.025 - 0.24 * t * t + 0.188 * sin(t * pi), z))
                        )
                    layer.wire(pts)
                if section < count - 1:
                    for j in (-1, 1):
                        u = c + 0.627 + j * 0.086
                        pad(carbon, u, edge + 0.224, 0.13, 0.31, -0.24, -0.108, 0.012)
                        for end in (-1, 1):
                            pad(
                                steel,
                                u,
                                edge + 0.224 + end * 0.129,
                                0.137,
                                0.071,
                                -0.24,
                                -0.103,
                                0.009,
                            )
    for side in (-1, 1):
        for i in range(33):
            z = (i - 16) * 0.206
            layer.plate(ceramic, side * 5.06, z, 0.25, 0.119, 0.005, 0.079, 0, 0.009)
            for dx in (-0.106, 0.106):
                layer.plate(
                    steel, side * 5.06 + dx, z, 0.058, 0.124, 0.005, 0.088, 0, 0.008
                )
    layer.finish()


def logic_unit(name, bounds):
    x, z, w, d = bounds
    part = Batch(group(name, x, z))
    accent = material("Trim_" + name, "aacfee", 0.58, 0.23)
    silicon = material("Silicon_" + name, "8798ad", 0.72, 0.27)
    # Socket, contact array, stepped metal seal and wafer.
    part.plate(carbon, 0, 0, w + 0.095, d + 0.095, 0.006, 0.059, 0.09, 0.009)
    part.plate(alloy, 0, 0, w - 0.04, d - 0.04, 0.059, 0.18, 0.08, 0.017)
    for side in (0, 1):
        span = (w, d)[side]
        edge = (d, w)[side] / 2
        count = int((span - 0.29) / 0.076)
        for sign in (-1, 1):
            for i in range(count):
                a, b = (i - (count - 1) / 2) * 0.076, sign * (edge - 0.002)
                part.plate(
                    gold,
                    *([a, b, 0.036, 0.089] if not side else [b, a, 0.089, 0.036]),
                    0.063,
                    0.146,
                )
    top = {
        "alu": 0.367,
        "decode": 0.26,
        "pc": 0.251,
        "regs": 0.292,
        "ram": 0.278,
        "imem": 0.278,
    }[name]
    part.plate(ceramic, 0, 0, w, d, 0.155, top - 0.055, 0.07, 0.013)
    part.plate(accent, 0, 0, w + 0.006, d + 0.006, top - 0.095, top - 0.073, 0.07)
    part.plate(steel, 0, 0, w - 0.045, d - 0.045, top - 0.058, top - 0.018, 0.06, 0.009)
    part.plate(glass, 0, 0, w - 0.112, d - 0.112, top - 0.02, top + 0.023, 0.039, 0.009)
    part.plane(silicon, w - 0.192, d - 0.192, top + 0.024)
    for sign in (-1, 1):
        for corner in (-1, 1):
            part.plate(
                accent,
                sign * (w / 2 - 0.263),
                corner * (d / 2 - 0.071),
                0.331,
                0.021,
                top + 0.023,
                top + 0.031,
            )
            part.plate(
                accent,
                sign * (w / 2 - 0.071),
                corner * (d / 2 - 0.263),
                0.021,
                0.331,
                top + 0.023,
                top + 0.031,
            )
    part.finish()


def studio():
    # Authoring rig for native renders. Web lights and cameras remain independent.
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1200
    world = bpy.data.worlds.new("Midnight")
    world.use_nodes = True
    scene.world = world
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (
        0.004,
        0.008,
        0.016,
        1,
    )

    def aim(data, position):
        obj = bpy.data.objects.new(data.name, data)
        bpy.context.collection.objects.link(obj)
        obj.location = position
        obj.rotation_euler = (-Vector(position)).to_track_quat("-Z", "Y").to_euler()
        return obj

    lens = bpy.data.cameras.new("Macro")
    lens.lens = 49
    lens.shift_y = -0.055
    cam = aim(lens, (9, -18, 12))
    lens.dof.use_dof = True
    lens.dof.focus_distance = cam.location.length - 0.25
    lens.dof.aperture_fstop = 0.32
    scene.camera = cam
    for name, position, color, power, width, height in [
        ("Key", (-6, -3, 10), (1, 0.84, 0.63), 1750, 9, 4),
        ("Rim", (6, 6, 5), (0.51, 0.76, 1), 1120, 5, 1),
        ("Strip", (-9, 3, 4), (0.66, 0.82, 1), 620, 3, 1),
        ("Fill", (6, -6, 4), (1, 0.76, 0.57), 600, 8, 4),
    ]:
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.shape = "RECTANGLE"
        lamp.energy, lamp.color, lamp.size, lamp.size_y = power, color, width, height
        aim(lamp, position)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.overlay.show_overlays = False
                space.region_3d.view_perspective = "CAMERA"
                space.shading.color_type = "TEXTURE"


package()
routing()
for unit, layout in LAYOUT.items():
    logic_unit(unit, layout)

MODEL.parent.mkdir(exist_ok=True, parents=True)
EXPORT.parent.mkdir(exist_ok=True, parents=True)
if "FINISHED" not in bpy.ops.export_scene.gltf(
    filepath=str(EXPORT),
    export_format="GLB",
    export_yup=True,
    export_extras=True,
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_texcoords=True,
    export_normals=True,
):
    raise RuntimeError("GLB export failed")
print("Exported", EXPORT, EXPORT.stat().st_size, "bytes")

studio()
bpy.ops.wm.save_as_mainfile(filepath=str(MODEL), compress=True)
