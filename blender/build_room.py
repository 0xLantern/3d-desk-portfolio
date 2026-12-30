"""Builds the desk room in Blender, bakes its lighting and exports it for the web.

Run headless (Blender 4.5):
  blender --background --factory-startup --python blender/build_room.py -- preview [samples]
  blender --background --factory-startup --python blender/build_room.py -- bake [samples]

preview: renders the web camera view to assets-src/preview_{day,night}.png (check framing and light).
bake:    bakes 'day' (blind open, dusk sun) and 'night' (blind closed, lamp) into lightmaps,
         then writes public/room/room.glb, *_day.webp, *_night.webp and meta.json.

Blender is Z-up; the web (three.js) is Y-up. three = (x, z, -y).
"""
import bmesh
import bpy
import json
import math
import numpy as np
import os
import sys
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'assets-src')
PH = os.path.join(SRC, 'polyhaven')
OUT = os.path.join(ROOT, 'public', 'room')

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODE = args[0] if args else 'preview'
SAMPLES = int(args[1]) if len(args) > 1 else (96 if MODE == 'preview' else 512)

# ---------------------------------------------------------------- layout (Blender coords, metres)
ROOM = dict(x0=-3.0, x1=3.0, y0=-3.6, y1=2.0, h=2.9)       # inner faces; back wall at y = 2
WIN = dict(x0=0.35, x1=2.85, z0=0.9, z1=2.65, depth=0.22)   # window hole in the back wall
CAM = dict(pos=(0.85, -1.15, 1.62), look=(-0.05, 1.7, 1.18), fov=50)
DESK = dict(x0=-1.45, x1=0.6, y0=1.22, y1=1.97, top=0.75)
EXPOSURE = 0.6

GROUPS = {'shell': [], 'props': [], 'leaves': []}   # baked meshes
LIVE = []                                           # exported as-is, drawn live on the web
SPOTS = {}                                          # hotspot id -> objects


def t3(v):
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


# ---------------------------------------------------------------- scene setup
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
    except TypeError:
        continue
    gpus = [d for d in prefs.devices if d.type == kind]
    if gpus:
        for d in prefs.devices:
            d.use = d.type == kind
        scene.cycles.device = 'GPU'
        print('[room] render device', kind, [d.name for d in gpus])
        break
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = EXPOSURE

world = bpy.data.worlds.new('world')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.03, 0.025, 0.05, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0


# ---------------------------------------------------------------- materials
def principled(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


def textured(name, tex, scale=1.0, rough_mul=1.0, tint=None, bump=0.15):
    """Poly Haven texture set, box-projected in world space (no UVs needed)."""
    m = principled(name)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale, scale, scale)
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])

    def img(kind, data):
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(os.path.join(PH, 'textures', tex, f'{kind}.jpg'), check_existing=True)
        n.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
        n.projection = 'BOX'
        n.projection_blend = 0.2
        nt.links.new(mp.outputs['Vector'], n.inputs['Vector'])
        return n

    diff = img('diff', False)
    if tint:
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[7].default_value = (*tint, 1)
        nt.links.new(diff.outputs['Color'], mix.inputs[6])
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
    else:
        nt.links.new(diff.outputs['Color'], b.inputs['Base Color'])
    rough = img('rough', True)
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = rough_mul
    nt.links.new(rough.outputs['Color'], mul.inputs[0])
    nt.links.new(mul.outputs[0], b.inputs['Roughness'])
    bn = nt.nodes.new('ShaderNodeBump')
    bn.inputs['Strength'].default_value = bump
    nt.links.new(rough.outputs['Color'], bn.inputs['Height'])
    nt.links.new(bn.outputs['Normal'], b.inputs['Normal'])
    return m


def plaster(name, color, tex='white_plaster_02', scale=0.6, bump=0.08):
    """Flat painted plaster: solid colour, only the bump comes from the texture."""
    m = principled(name, color, 0.92)
    nt = m.node_tree
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale,) * 3
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = bpy.data.images.load(os.path.join(PH, 'textures', tex, 'rough.jpg'), check_existing=True)
    n.image.colorspace_settings.name = 'Non-Color'
    n.projection = 'BOX'
    n.projection_blend = 0.2
    nt.links.new(mp.outputs['Vector'], n.inputs['Vector'])
    bn = nt.nodes.new('ShaderNodeBump')
    bn.inputs['Strength'].default_value = bump
    nt.links.new(n.outputs['Color'], bn.inputs['Height'])
    nt.links.new(bn.outputs['Normal'], nt.nodes['Principled BSDF'].inputs['Normal'])
    return m


M = {
    'floor': textured('floor', 'herringbone_parquet', 0.9, 0.9),
    'wall': plaster('wall', (0.74, 0.71, 0.67)),
    'leather': textured('leather', 'brown_leather', 3.0, 1.0, tint=(0.35, 0.3, 0.28)),
    'ceiling': principled('ceiling', (0.85, 0.83, 0.8), 0.9),
    'walnut': textured('walnut', 'american_walnut_veneer', 1.2, 1.25),
    'rug': textured('rug', 'fabric_pattern_05', 1.5, 1.0, tint=(0.75, 0.6, 0.5), bump=0.3),
    'trim': principled('trim', (0.86, 0.84, 0.8), 0.45),
    'frame_alu': principled('frame_alu', (0.06, 0.055, 0.05), 0.35, 0.8),
    'black': principled('black', (0.015, 0.015, 0.017), 0.35, 0.2),
    'plastic': principled('plastic', (0.03, 0.03, 0.033), 0.5),
    'alu': principled('alu', (0.55, 0.55, 0.56), 0.3, 1.0),
    'keycap': principled('keycap', (0.07, 0.07, 0.075), 0.55),
    'ceramic': principled('ceramic', (0.88, 0.86, 0.82), 0.15),
    'coffee': principled('coffee', (0.08, 0.04, 0.02), 0.1),
    'paper': principled('paper', (0.92, 0.9, 0.85), 0.8),
    'ink': principled('ink', (0.05, 0.05, 0.08), 0.6),
    'gold': principled('gold', (0.8, 0.6, 0.25), 0.3, 1.0),
    'note': principled('note', (0.95, 0.8, 0.25), 0.7),
    'mesh_grille': principled('mesh_grille', (0.1, 0.1, 0.1), 0.6, 0.6),
    'fan': principled('fan', (0.1, 0.05, 0.02), 0.5, 0, emit=(1.0, 0.55, 0.2), strength=6.0),
    'led': principled('led', (0.1, 0.3, 0.1), 0.5, 0, emit=(0.4, 1.0, 0.5), strength=8.0),
    'screen': principled('screen', (0, 0, 0), 0.2, 0, emit=(0.55, 0.62, 0.9), strength=0.8),
    'slat': principled('slat', (0.82, 0.78, 0.72), 0.6),
}
VIEW_MAT = bpy.data.materials.new('view')
VIEW_MAT.use_nodes = True
_vn = VIEW_MAT.node_tree.nodes
_vn.remove(_vn['Principled BSDF'])
_vimg = _vn.new('ShaderNodeTexImage')
_vimg.image = bpy.data.images.load(os.path.join(SRC, 'burj-dusk.jpg'))
_vem = _vn.new('ShaderNodeEmission')
VIEW_MAT.node_tree.links.new(_vimg.outputs['Color'], _vem.inputs['Color'])
VIEW_MAT.node_tree.links.new(_vem.outputs['Emission'], _vn['Material Output'].inputs['Surface'])


# ---------------------------------------------------------------- geometry helpers
def link(o, group=None, spot=None):
    if group:
        GROUPS[group].append(o)
    if spot:
        SPOTS.setdefault(spot, []).append(o)
    return o


def box(name, size, loc, mat, bevel=0.004, rot=0.0, group='props', spot=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=(0, 0, rot))
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
    o.data.materials.append(M[mat] if isinstance(mat, str) else mat)
    return link(o, group, spot)


def cyl(name, r, h, loc, mat, verts=32, group='props', spot=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(M[mat])
    return link(o, group, spot)


def plane(name, w, h, loc, rot, mat, group='shell', spot=None):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = (w, h, 1)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(M[mat] if isinstance(mat, str) else mat)
    return link(o, group, spot)


def text(name, body, size, loc, rot, mat='ink', group='props', spot=None, extrude=0.0004):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.body = body
    o.data.size = size
    o.data.extrude = extrude
    o.data.align_x = 'CENTER'
    o.data.align_y = 'CENTER'
    bpy.ops.object.convert(target='MESH')
    o.data.materials.clear()
    o.data.materials.append(M[mat])
    return link(o, group, spot)


def bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return (Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))),
            Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts))))


def model(asset, loc, rot_deg=0.0, scale=1.0, decimate=None, group='props', spot=None):
    """Import a Poly Haven glTF, join it into one mesh, stand it on loc (z = bottom)."""
    path = os.path.join(PH, 'models', asset, f'{asset}_1k.gltf')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    o = bpy.context.object
    o.name = asset
    o.rotation_mode = 'XYZ'  # the glTF importer leaves QUATERNION, which ignores rotation_euler
    o.rotation_euler = (0, 0, math.radians(rot_deg))
    o.scale = (scale,) * 3
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    mn, mx = bounds([o])
    o.location += Vector((loc[0] - (mn.x + mx.x) / 2, loc[1] - (mn.y + mx.y) / 2, loc[2] - mn.z))
    bpy.ops.object.transform_apply(location=True)
    if decimate:
        d = o.modifiers.new('decimate', 'DECIMATE')
        d.ratio = decimate
    return link(o, group, spot)


def faces_with_material(o, needle):
    idx = [i for i, m in enumerate(o.data.materials) if m and needle in m.name]
    return [p for p in o.data.polygons if p.material_index in idx]


def delete_material_faces(o, needle):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    idx = {i for i, m in enumerate(o.data.materials) if m and needle in m.name}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in idx], context='FACES')
    bm.to_mesh(o.data)
    bm.free()


# ---------------------------------------------------------------- the room shell
R, W = ROOM, WIN
cx, cy = (R['x0'] + R['x1']) / 2, (R['y0'] + R['y1']) / 2
plane('floor', R['x1'] - R['x0'], R['y1'] - R['y0'], (cx, cy, 0), (0, 0, 0), 'floor')
plane('ceiling', R['x1'] - R['x0'], R['y1'] - R['y0'], (cx, cy, R['h']), (math.pi, 0, 0), 'ceiling')
plane('wall_left', R['y1'] - R['y0'], R['h'], (R['x0'], cy, R['h'] / 2), (math.pi / 2, 0, -math.pi / 2), 'wall')
plane('wall_right', R['y1'] - R['y0'], R['h'], (R['x1'], cy, R['h'] / 2), (math.pi / 2, 0, math.pi / 2), 'wall')
plane('wall_front', R['x1'] - R['x0'], R['h'], (cx, R['y0'], R['h'] / 2), (math.pi / 2, 0, 0), 'wall')
back = (math.pi / 2, 0, math.pi)  # faces -y, into the room
plane('wall_back_l', W['x0'] - R['x0'], R['h'], ((R['x0'] + W['x0']) / 2, R['y1'], R['h'] / 2), back, 'wall')
plane('wall_back_r', R['x1'] - W['x1'], R['h'], ((W['x1'] + R['x1']) / 2, R['y1'], R['h'] / 2), back, 'wall')
plane('wall_back_b', W['x1'] - W['x0'], W['z0'], ((W['x0'] + W['x1']) / 2, R['y1'], W['z0'] / 2), back, 'wall')
plane('wall_back_t', W['x1'] - W['x0'], R['h'] - W['z1'], ((W['x0'] + W['x1']) / 2, R['y1'], (W['z1'] + R['h']) / 2), back, 'wall')
# window reveal (the depth of the wall around the hole) and a stone sill
d, wy = W['depth'], R['y1'] + W['depth'] / 2
plane('reveal_l', d, W['z1'] - W['z0'], (W['x0'], wy, (W['z0'] + W['z1']) / 2), (math.pi / 2, 0, -math.pi / 2), 'wall')
plane('reveal_r', d, W['z1'] - W['z0'], (W['x1'], wy, (W['z0'] + W['z1']) / 2), (math.pi / 2, 0, math.pi / 2), 'wall')
plane('reveal_t', W['x1'] - W['x0'], d, ((W['x0'] + W['x1']) / 2, wy, W['z1']), (math.pi, 0, 0), 'wall')
box('sill', (W['x1'] - W['x0'] + 0.1, d + 0.06, 0.03), ((W['x0'] + W['x1']) / 2, wy - 0.03, W['z0'] - 0.015), 'trim', group='shell')
# slim dark aluminium window frame with one mullion
fy = R['y1'] + d - 0.03
for name, size, loc in [
    ('frame_t', (W['x1'] - W['x0'], 0.05, 0.05), ((W['x0'] + W['x1']) / 2, fy, W['z1'] - 0.025)),
    ('frame_b', (W['x1'] - W['x0'], 0.05, 0.05), ((W['x0'] + W['x1']) / 2, fy, W['z0'] + 0.025)),
    ('frame_l', (0.05, 0.05, W['z1'] - W['z0']), (W['x0'] + 0.025, fy, (W['z0'] + W['z1']) / 2)),
    ('frame_r', (0.05, 0.05, W['z1'] - W['z0']), (W['x1'] - 0.025, fy, (W['z0'] + W['z1']) / 2)),
    ('frame_m', (0.04, 0.05, W['z1'] - W['z0']), ((W['x0'] + W['x1']) / 2, fy, (W['z0'] + W['z1']) / 2)),
]:
    box(name, size, loc, 'frame_alu', 0.003, group='shell')
# skirting boards
for name, size, loc in [
    ('skirt_back', (R['x1'] - R['x0'], 0.015, 0.08), (cx, R['y1'] - 0.0075, 0.04)),
    ('skirt_left', (0.015, R['y1'] - R['y0'], 0.08), (R['x0'] + 0.0075, cy, 0.04)),
    ('skirt_right', (0.015, R['y1'] - R['y0'], 0.08), (R['x1'] - 0.0075, cy, 0.04)),
]:
    box(name, size, loc, 'trim', 0.002, group='shell')

# The view: the Burj photo on a big emissive plane far behind the window. It also lights the room.
img = VIEW_MAT.node_tree.nodes['Image Texture'].image
vh = 7.85
vw = vh * img.size[0] / img.size[1]
view = plane('view', vw, vh, (2.4, R['y1'] + 8.0, 2.8), (math.pi / 2, 0, 0), VIEW_MAT, group=None)
view.visible_shadow = False  # the photo must not block the sun
LIVE.append(view)

# ---------------------------------------------------------------- desk and things on it
D = DESK
top = D['top']
dcx, dcy = (D['x0'] + D['x1']) / 2, (D['y0'] + D['y1']) / 2
box('desk_top', (D['x1'] - D['x0'], D['y1'] - D['y0'], 0.035), (dcx, dcy, top - 0.0175), 'walnut', 0.004)
for x in (D['x0'] + 0.08, D['x1'] - 0.08):          # black steel sled legs
    box('leg_v', (0.04, 0.04, top - 0.035), (x, dcy, (top - 0.035) / 2), 'black', 0.003)
    box('leg_foot', (0.05, D['y1'] - D['y0'] - 0.1, 0.03), (x, dcy, 0.015), 'black', 0.003)
    box('leg_top', (0.05, D['y1'] - D['y0'] - 0.1, 0.03), (x, dcy, top - 0.05), 'black', 0.003)
box('desk_rail', (D['x1'] - D['x0'] - 0.16, 0.03, 0.06), (dcx, D['y1'] - 0.06, top - 0.065), 'black', 0.003)
box('desk_mat', (0.8, 0.36, 0.003), (-0.45, 1.42, top + 0.0015), 'leather', 0.001)


def monitor(name, sw, sh, x, y, yaw_deg, spot, screen_name):
    """Thin-bezel monitor on an aluminium stand. Returns the live screen plane."""
    yaw = math.radians(yaw_deg)
    rot = Matrix.Rotation(yaw, 4, 'Z')
    cz = top + 0.13 + sh / 2
    base = Vector((x, y, 0))

    def at(v):
        return base + rot @ Vector(v)
    box(f'{name}_body', (sw + 0.016, 0.02, sh + 0.016), at((0, 0, cz)), 'black', 0.003, rot=yaw, spot=spot)
    box(f'{name}_back', (sw * 0.55, 0.03, sh * 0.5), at((0, 0.02, cz)), 'plastic', 0.01, rot=yaw, spot=spot)
    box(f'{name}_neck', (0.05, 0.02, 0.2), at((0, 0.06, top + 0.15)), 'alu', 0.006, rot=yaw, spot=spot)
    box(f'{name}_foot', (0.24, 0.17, 0.008), at((0, 0.03, top + 0.004)), 'alu', 0.003, rot=yaw, spot=spot)
    s = plane(screen_name, sw, sh, at((0, -0.0105, cz)), (math.pi / 2, 0, yaw), 'screen', group=None, spot=spot)
    LIVE.append(s)
    return s


monitor('mon_main', 0.62, 0.35, -0.5, 1.74, -8, 'monitor', 'screen_main')
monitor('mon_side', 0.53, 0.3, 0.22, 1.66, -28, 'ads', 'screen_side')

# keyboard with real key caps
kb_c = Vector((-0.5, 1.4, top))
box('kb_base', (0.42, 0.13, 0.014), kb_c + Vector((0, 0, 0.007)), 'alu', 0.003)
for r in range(5):
    for c in range(15):
        box('key', (0.023, 0.021, 0.008), kb_c + Vector((-0.196 + c * 0.028, -0.052 + r * 0.026, 0.018)), 'keycap', 0.002)
mouse = cyl('mouse', 0.028, 0.025, (-0.17, 1.39, top + 0.0125), 'black')
mouse.scale = (0.75, 1.15, 1.0)

# coffee mug
cyl('mug', 0.042, 0.095, (0.33, 1.42, top + 0.0475), 'ceramic', 48, spot='book')
cyl('mug_coffee', 0.038, 0.002, (0.33, 1.42, top + 0.085), 'coffee', 48, spot='book')
bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.007, location=(0.378, 1.42, top + 0.05), rotation=(math.pi / 2, 0, 0))
link(bpy.context.object, 'props', 'book').data.materials.append(M['ceramic'])

# phone face up, its screen is live
box('phone', (0.075, 0.155, 0.008), (-1.05, 1.42, top + 0.004), 'black', 0.004, rot=math.radians(18), spot='phone')
LIVE.append(plane('screen_phone', 0.067, 0.146, (-1.05, 1.42, top + 0.0085), (0, 0, math.radians(18)), 'screen', group=None, spot='phone'))

# microphone on a small stand
mic_p = Vector((0.5, 1.58, top))
cyl('mic_base', 0.055, 0.012, mic_p + Vector((0, 0, 0.006)), 'black', spot='voice')
cyl('mic_pole', 0.006, 0.16, mic_p + Vector((0, 0, 0.09)), 'alu', 16, spot='voice')
cyl('mic_body', 0.028, 0.12, mic_p + Vector((0, 0, 0.23)), 'mesh_grille', 32, spot='voice')
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, location=mic_p + Vector((0, 0, 0.29)))
link(bpy.context.object, 'props', 'voice').data.materials.append(M['mesh_grille'])

# desk lamp (Poly Haven) and its bulb light
lamp = model('desk_lamp_arm_01', (-1.22, 1.78, top), scale=0.72)
bulb = [lamp.matrix_world @ p.center for p in faces_with_material(lamp, '_light')]
LAMP_POS = sum(bulb, Vector()) / len(bulb) if bulb else Vector((-1.1, 1.6, 1.25))
for mat in lamp.data.materials:
    if '_light' in mat.name:
        b = mat.node_tree.nodes['Principled BSDF']
        b.inputs['Emission Color'].default_value = (1.0, 0.75, 0.45, 1)
        b.inputs['Emission Strength'].default_value = 20.0

model('potted_plant_04', (0.5, 1.86, top), scale=1.0)

# ---------------------------------------------------------------- under and around the desk
pc = Vector((0.36, 1.6, 0))
box('pc_case', (0.21, 0.44, 0.46), pc + Vector((0, 0, 0.23)), 'black', 0.006, spot='stack')
box('pc_front', (0.19, 0.005, 0.42), pc + Vector((0, -0.222, 0.23)), 'mesh_grille', 0.002, spot='stack')
for i, z in enumerate((0.1, 0.23, 0.36)):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.006, location=pc + Vector((0, -0.226, z)), rotation=(math.pi / 2, 0, 0))
    link(bpy.context.object, 'props', 'stack').data.materials.append(M['fan'])

chair = model('modern_arm_chair_01', (-0.85, 0.95, 0), rot_deg=200, scale=0.95)

plant = model('potted_plant_02', (2.2, 1.5, 0), rot_deg=30, scale=1.35)

# ---------------------------------------------------------------- wall: shelf, NAS, books, certificates, note
box('shelf', (1.05, 0.22, 0.03), (-1.0, 1.89, 1.86), 'walnut', 0.003)
box('nas', (0.17, 0.2, 0.2), (-0.62, 1.88, 1.975), 'black', 0.008, spot='automation')
for i in range(4):
    LIVE.append(cyl(f'led_{i}', 0.004, 0.004, (-0.67 + i * 0.03, 1.779, 2.03), 'led', 12, group=None, spot='automation', rot=(math.pi / 2, 0, 0)))
model('book_encyclopedia_set_01', (-1.15, 1.9, 1.875), scale=0.9, decimate=0.3)
model('ceramic_vase_01', (-1.42, 1.9, 1.875), scale=0.5)

for x, title, line in [(-1.25, 'BS Information', 'Technology · 2017'), (-0.82, 'Google Ads', 'AdVenture Media · 2025')]:
    f = model('hanging_picture_frame_01', (x, 1.985, 2.12), scale=0.48, spot='credentials')
    delete_material_faces(f, '_glass')
    for slot in f.material_slots:
        if '_artwork' in slot.material.name:
            slot.material = M['paper']
    text('cert_t', title, 0.03, (x, 1.968, 2.36), (math.pi / 2, 0, 0), spot='credentials')
    text('cert_l', line, 0.017, (x, 1.968, 2.31), (math.pi / 2, 0, 0), spot='credentials')
    text('cert_seal', '●', 0.05, (x, 1.968, 2.2), (math.pi / 2, 0, 0), mat='gold', spot='credentials')

# sticky note on the main monitor's bezel
note_p = Vector((-0.76, 1.718, top + 0.14))
box('note', (0.07, 0.001, 0.07), note_p, 'note', 0, rot=math.radians(-8), spot='reviews')
text('note_t', '5.0 ★', 0.016, note_p + Vector((0, -0.002, 0.008)), (math.pi / 2, 0, math.radians(-8)), spot='reviews')
text('note_l', 'Google', 0.011, note_p + Vector((0, -0.002, -0.014)), (math.pi / 2, 0, math.radians(-8)), spot='reviews')

# the blind (closed, only for the night bake; drawn live on the web)
BLIND = []
n = 22
for i in range(n):
    z = W['z1'] - 0.04 - i * (W['z1'] - W['z0'] - 0.04) / n
    BLIND.append(box(f'slat_{i}', (W['x1'] - W['x0'] - 0.06, 0.06, 0.004), ((W['x0'] + W['x1']) / 2, R['y1'] + 0.07, z), 'slat', 0, group=None))
for s in BLIND:
    s.rotation_euler = (math.radians(-12), 0, 0)

# ---------------------------------------------------------------- lights
sun_data = bpy.data.lights.new('sun', 'SUN')
sun_data.color = (1.0, 0.6, 0.32)
sun_data.angle = math.radians(1.2)
sun = bpy.data.objects.new('sun', sun_data)
scene.collection.objects.link(sun)
sun.rotation_euler = Vector((0.35, -1.0, -0.3)).to_track_quat('-Z', 'Y').to_euler()

lamp_data = bpy.data.lights.new('lamp', 'POINT')
lamp_data.color = (1.0, 0.72, 0.45)
lamp_data.shadow_soft_size = 0.02
lamp_light = bpy.data.objects.new('lamp', lamp_data)
lamp_light.location = LAMP_POS + Vector((0, 0, -0.03))
scene.collection.objects.link(lamp_light)

# soft sky light coming in through the window (Cycles has no portal for an emissive plane)
sky_data = bpy.data.lights.new('sky', 'AREA')
sky_data.shape = 'RECTANGLE'
sky_data.size, sky_data.size_y = W['x1'] - W['x0'], W['z1'] - W['z0']
sky = bpy.data.objects.new('sky', sky_data)
sky.location = ((W['x0'] + W['x1']) / 2, R['y1'] + 0.12, (W['z0'] + W['z1']) / 2)
sky.rotation_euler = (-math.pi / 2, 0, 0)  # area lights shine down -Z; this aims it into the room (-y)
scene.collection.objects.link(sky)

STATES = {
    'day': dict(sun=5.0, view=2.2, lamp=8.0, blind=False, sky=180.0, sky_color=(1.0, 0.72, 0.62)),
    'night': dict(sun=0.0, view=0.35, lamp=30.0, blind=True, sky=12.0, sky_color=(0.55, 0.6, 1.0)),
}


def set_state(name):
    s = STATES[name]
    sun_data.energy = s['sun']
    lamp_data.energy = s['lamp']
    sky_data.energy = s['sky']
    sky_data.color = s['sky_color']
    for o in BLIND:
        o.hide_render = not s['blind']
    VIEW_MAT.node_tree.nodes['Emission'].inputs['Strength'].default_value = s['view']


# ---------------------------------------------------------------- camera
cam_data = bpy.data.cameras.new('cam')
cam_data.sensor_fit = 'VERTICAL'
cam_data.angle = math.radians(CAM['fov'])
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
cam.location = CAM['pos']
cam.rotation_euler = (Vector(CAM['look']) - Vector(CAM['pos'])).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam


# ---------------------------------------------------------------- meta (hotspot boxes, live bits)
def meta():
    spots = {}
    for sid, objs in SPOTS.items():
        mn, mx = bounds(objs)
        spots[sid] = {'min': [mn.x, mn.z, -mx.y], 'max': [mx.x, mx.z, -mn.y]}
    # window hotspot = the opening itself
    spots['window'] = {'min': [W['x0'], W['z0'], -(R['y1'] + 0.05)], 'max': [W['x1'], W['z1'], -(R['y1'] - 0.02)]}
    for v in spots.values():
        v['min'] = [round(c, 4) for c in v['min']]
        v['max'] = [round(c, 4) for c in v['max']]
    return {
        'camera': {'pos': t3(CAM['pos']), 'look': t3(CAM['look']), 'fov': CAM['fov']},
        'spots': spots,
        'window': {'min': t3((W['x0'] + 0.03, R['y1'] + 0.07, W['z0'])), 'max': t3((W['x1'] - 0.03, R['y1'] + 0.07, W['z1'] - 0.04)), 'slats': n},
        'screens': {'main': [0.62, 0.35], 'side': [0.53, 0.3]},
    }


# measured now: the bake joins (and so removes) the objects the hotspot boxes come from
META = meta()
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'meta.json'), 'w') as f:
    json.dump(META, f, indent=1)

# ---------------------------------------------------------------- preview
if MODE == 'preview':
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    for name in STATES:
        set_state(name)
        scene.render.filepath = os.path.join(SRC, f'preview_{name}.png')
        bpy.ops.render.render(write_still=True)
        print('[room] preview written', scene.render.filepath)
    sys.exit(0)

# ---------------------------------------------------------------- bake
os.makedirs(OUT, exist_ok=True)
SIZES = {'shell': 2048, 'props': 4096, 'leaves': 1024}

# The big plant's leaves use alpha cards: keep them as their own mesh so the web can cut them out.
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = plant
plant.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='DESELECT')
for i, slot in enumerate(plant.material_slots):
    if '_leaves' in slot.material.name:
        plant.active_material_index = i
        bpy.ops.object.material_slot_select()
bpy.ops.mesh.separate(type='SELECTED')
bpy.ops.object.mode_set(mode='OBJECT')
leaves = [o for o in bpy.context.selected_objects if o is not plant][0]
leaves.name = 'leaves_src'
GROUPS['leaves'].append(leaves)
for slot in leaves.material_slots:
    for nd in slot.material.node_tree.nodes:
        if nd.type == 'TEX_IMAGE' and nd.image and nd.image.colorspace_settings.name == 'sRGB':
            # three.js alphaMap reads the green channel, so write the leaf alpha as a grey mask
            w, h = nd.image.size
            px = np.empty(w * h * 4, dtype=np.float32)
            nd.image.pixels.foreach_get(px)
            mask = np.repeat(px[3::4], 4)
            mask[3::4] = 1.0
            out = bpy.data.images.new('leaf_mask', w, h)
            out.pixels.foreach_set(mask)
            out.filepath_raw = os.path.join(OUT, 'leaves_mask.png')
            out.file_format = 'PNG'
            out.save()
            break

# Shell planes must face into the room: bakes sample the front side and the web culls the back.
inside = Vector((cx, cy, R['h'] / 2))
for o in GROUPS['shell']:
    if len(o.data.polygons) == 1:
        p0 = o.data.polygons[0]
        nrm = (o.matrix_world.to_3x3() @ p0.normal).normalized()
        if nrm.dot(inside - o.matrix_world @ p0.center) < 0:
            o.data.flip_normals()

BAKED = {}
for gname, objs in GROUPS.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        bpy.context.view_layer.objects.active = o
        if o.type == 'MESH' and not o.data.uv_layers:
            o.data.uv_layers.new(name='UVMap')
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
        o.data.uv_layers[0].name = 'UVMap'
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = gname
    bake_uv = o.data.uv_layers.new(name='Bake')
    o.data.uv_layers.active = bake_uv
    o.data.uv_layers['UVMap'].active_render = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.002, area_weight=1.0)
    bpy.ops.uv.pack_islands(margin=0.003, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    BAKED[gname] = o
    print('[room] group', gname, len(o.data.polygons), 'faces')

scene.render.bake.margin = 16
scene.render.bake.use_clear = True


def bake_group(o, state):
    size = SIZES[o.name]
    img = bpy.data.images.new(f'{o.name}_{state}', size, size, float_buffer=True)
    for slot in o.material_slots:
        nt = slot.material.node_tree
        node = nt.nodes.get('__bake') or nt.nodes.new('ShaderNodeTexImage')
        node.name = '__bake'
        node.image = img
        nt.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'GLOSSY', 'TRANSMISSION', 'EMIT'}, margin=16)
    return img


# Denoise each bake and write it through the AgX view transform, so the web shows it as-is.
den = bpy.data.scenes.new('denoise')
den.render.engine = 'CYCLES'
den.cycles.samples = 1
den.view_settings.view_transform = 'AgX'
den.view_settings.look = scene.view_settings.look
den.view_settings.exposure = EXPOSURE
den.render.image_settings.file_format = 'WEBP'
den.render.image_settings.quality = 88
den.render.image_settings.color_mode = 'RGB'
dcam = bpy.data.objects.new('dcam', bpy.data.cameras.new('dcam'))
den.collection.objects.link(dcam)
den.camera = dcam
den.use_nodes = True
dn = den.node_tree.nodes
dn.clear()
n_img = dn.new('CompositorNodeImage')
n_den = dn.new('CompositorNodeDenoise')
n_den.use_hdr = True
n_out = dn.new('CompositorNodeComposite')
den.node_tree.links.new(n_img.outputs['Image'], n_den.inputs['Image'])
den.node_tree.links.new(n_den.outputs['Image'], n_out.inputs['Image'])


def write(img, path):
    n_img.image = img
    den.render.resolution_x, den.render.resolution_y = img.size
    den.render.filepath = path
    bpy.ops.render.render(scene=den.name, write_still=True)
    print('[room] wrote', path)


for state in STATES:
    set_state(state)
    for gname, o in BAKED.items():
        img = bake_group(o, state)
        write(img, os.path.join(OUT, f'{gname}_{state}.webp'))

# ---------------------------------------------------------------- export
bpy.ops.object.select_all(action='DESELECT')
for o in list(BAKED.values()) + LIVE:
    o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, 'room.glb'), use_selection=True, export_format='GLB',
    export_materials='NONE', export_normals=False, export_texcoords=True, export_apply=True,
    export_yup=True, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
    export_draco_position_quantization=16, export_draco_texcoord_quantization=14)
print('[room] done')
