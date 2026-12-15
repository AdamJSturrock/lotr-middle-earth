"""Run with Blender --background --factory-startup --python-exit-code 1 --python tools/crossing/buildAtlas.py."""

import sys

sys.dont_write_bytecode = True

from math import atan2, cos, hypot, radians, sin, tau
from pathlib import Path
from runpy import run_path
from struct import pack

import bpy
from mathutils import Euler


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUTPUT = ROOT / "public/crossing/atlas"
MASTER = ROOT.parent / "atlas-landmarks.blend"
LANDMARKS = (
    ("atlasHornburg.py", "helms-deep"),
    ("atlasHilltown.py", "edoras"),
    ("atlasWatch.py", "weathertop"),
)


def local(center, yaw):
    x, y, z = center
    c, s = cos(yaw), sin(yaw)
    return lambda u, v, w: (x + c*u - s*v, y + s*u + c*v, z + w)


def rgb(color):
    return color >> 16, (color >> 8) & 255, color & 255


def linear(byte):
    v = byte / 255
    return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4


class Kit:
    """Keep each solid connected and independently selectable in edit mode."""

    def __init__(self):
        self.vertices = []
        self.faces = []
        self.palette = {}
        self.slots = []
        self.two_sided = set()

    def _add(self, points, faces, color):
        start = len(self.vertices)
        self.vertices.extend(points)
        slot = self.palette.setdefault(color, len(self.palette))
        for face in faces:
            self.faces.append(tuple(start + i for i in face))
            self.slots.append(slot)

    def _solid(self, base, top, color):
        # Rings wind counterclockwise when viewed from the top.
        n = len(base)
        faces = [range(n-1, -1, -1)]
        if len(top) > 1:
            faces.append(range(n, 2*n))
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n) if len(top) == 1 else (i, j, n+j, n+i))
        self._add(base + top, faces, color)

    def box(self, center, sizes, color, yaw=0):
        at = local(center, yaw)
        x, y, z = (v / 2 for v in sizes)
        def ring(h):
            return [at(-x, -y, h), at(x, -y, h), at(x, y, h), at(-x, y, h)]
        self._solid(ring(-z), ring(z), color)

    def tower(self, base, radiusBottom, radiusTop, height, color, sides=12, yaw=0):
        x, y, z = base
        def ring(r, h):
            if r == 0:
                return [(x, y, z+h)]
            return [(x+r*cos(a), y+r*sin(a), z+h)
                    for a in (yaw + i*tau/sides for i in range(sides))]
        self._solid(ring(radiusBottom, 0), ring(radiusTop, height), color)

    def beam(self, a, b, width, color):
        dx, dy, dz = (v-u for u, v in zip(a, b))
        if dx == dy == dz == 0:
            return
        yaw = atan2(dy, dx)
        pitch = atan2(dz, hypot(dx, dy))
        w = width / 2
        def ring(center):
            at = local(center, yaw)
            return [at(-v*sin(pitch), u, v*cos(pitch))
                    for u, v in ((-w, -w), (w, -w), (w, w), (-w, w))]
        self._solid(ring(a), ring(b), color)

    def face(self, points, color):
        # Blender shows both sides of a single sheet. Emit its reverse only in BLN1.
        self.two_sided.add(len(self.faces))
        self._add(points, [range(len(points))], color)

    def roof(self, eave, widthX, depthY, rise, color, yaw=0):
        at = local(eave, yaw)
        def gable(y):
            return [at(-widthX/2, y, 0), at(0, y, rise), at(widthX/2, y, 0)]
        self._solid(gable(-depthY/2), gable(depthY/2), color)

    def mesh(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        for color in self.palette:
            label = f"#{color:06X}"
            material = bpy.data.materials.get(label) or bpy.data.materials.new(label)
            material.diffuse_color = (*map(linear, rgb(color)), 1)
            mesh.materials.append(material)
        mesh.polygons.foreach_set("material_index", self.slots)
        mesh.update()
        return mesh


def centimetres(co):
    x, y, z = co
    point = tuple(round(100 * v) for v in (x, z, -y))
    if min(point) < -32768 or max(point) > 32767:
        raise ValueError(f"Position outside signed centimetre range: {point}")
    return point


def degenerate(a, b, c):
    # Integer cross product catches collinear points after rounding as well.
    x, y, z = (v-u for u, v in zip(a, b))
    i, j, k = (v-u for u, v in zip(a, c))
    return y*k == z*j and z*i == x*k and x*j == y*i


def encode(mesh, kit):
    mesh.calc_loop_triangles()
    points = [centimetres(v.co) for v in mesh.vertices]
    colors = [rgb(color) for color in kit.palette]
    unique = {}
    indices = []
    culled = 0
    for tri in mesh.loop_triangles:
        corners = [points[i] for i in tri.vertices]
        if degenerate(*corners):
            culled += 1
            continue
        color = colors[tri.material_index]
        ids = [unique.setdefault(p + color, len(unique)) for p in corners]
        indices.extend(ids)
        if tri.polygon_index in kit.two_sided:
            indices.extend(reversed(ids))

    if not 0 < len(unique) < 65536:
        raise ValueError(f"{mesh.name}: invalid vertex count {len(unique)}")
    data = bytearray(pack("<4sII", b"BLN1", len(unique), len(indices)))
    for vertex in unique:
        data.extend(pack("<hhhBBBx", *vertex))
    data.extend(pack(f"<{len(indices)}H", *indices))
    print(f"{mesh.name}: {len(unique)} vertices, {len(indices)//3} triangles, "
          f"{culled} culled, {len(colors)} colors, {len(data)} bytes")
    return data


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    exports = {}
    right = 0
    for script, name in LANDMARKS:
        kit = Kit()
        run_path(str(HERE / script))["build"](kit)
        mesh = kit.mesh(name)
        exports[name] = encode(mesh, kit)
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        # Review spacing is an object transform, never baked into local coordinates.
        xs = [p[0] for p in kit.vertices]
        obj.location.x = right - min(xs)
        right += max(xs) - min(xs) + 50

    span = right - 50
    for obj in scene.objects:
        obj.location.x -= span / 2
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.color_type = "MATERIAL"
                space.clip_end = 5000
                view = space.region_3d
                view.view_perspective = "ORTHO"
                view.view_location = (0, 0, 25)
                view.view_rotation = Euler((radians(58), 0, 0)).to_quaternion()
                view.view_distance = span

    bpy.context.view_layer.update()
    if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(MASTER)):
        raise RuntimeError(f"Could not save {MASTER}")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, data in exports.items():
        (OUTPUT / f"{name}.dat").write_bytes(data)


if __name__ == "__main__":
    main()
