"""Kaya's in-Blender runner. Blender runs this file headlessly:

    blender -b --factory-startup --python-exit-code 1 --python kaya_blender.py -- <command> <args.json> <result.json>

Blender prints a lot of noise to stdout, so every command writes its result as JSON to <result.json>.
The TypeScript wrapper (Blender.ts) builds the args file and reads the result; call that, not this.
"""

import json
import math
import os
import sys
import traceback

import bpy
from mathutils import Vector

MODEL_EXTS = {".glb", ".gltf", ".obj", ".fbx", ".stl", ".ply", ".usd", ".usda", ".usdc", ".usdz", ".abc", ".blend"}


# ---------- import / export ----------

def _op(*candidates):
    """First existing operator among dotted names like 'wm.obj_import'."""
    for name in candidates:
        mod, op = name.split(".")
        group = getattr(bpy.ops, mod)
        if hasattr(group, op):
            return getattr(group, op)
    raise RuntimeError(f"No Blender operator among {candidates}")


def load(path):
    """Open a .blend, or import a model file into an empty scene. Returns the imported objects."""
    path = os.path.abspath(path)
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    ext = os.path.splitext(path)[1].lower()
    if ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=path)
        return list(bpy.context.scene.objects)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    before = set(bpy.data.objects)
    if ext in (".glb", ".gltf"):
        _op("import_scene.gltf")(filepath=path)
    elif ext == ".obj":
        _op("wm.obj_import")(filepath=path)
    elif ext == ".fbx":
        _op("wm.fbx_import", "import_scene.fbx")(filepath=path)
    elif ext == ".stl":
        _op("wm.stl_import")(filepath=path)
    elif ext == ".ply":
        _op("wm.ply_import")(filepath=path)
    elif ext in (".usd", ".usda", ".usdc", ".usdz"):
        _op("wm.usd_import")(filepath=path)
    elif ext == ".abc":
        _op("wm.alembic_import")(filepath=path)
    else:
        raise ValueError(f"Unsupported input type {ext}; supported: {sorted(MODEL_EXTS)}")
    return [o for o in bpy.data.objects if o not in before]


def save(path):
    path = os.path.abspath(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ext = os.path.splitext(path)[1].lower()
    if ext == ".blend":
        bpy.ops.wm.save_as_mainfile(filepath=path)
    elif ext in (".glb", ".gltf"):
        _op("export_scene.gltf")(filepath=path, export_format="GLB" if ext == ".glb" else "GLTF_SEPARATE")
    elif ext == ".obj":
        _op("wm.obj_export")(filepath=path)
    elif ext == ".fbx":
        _op("export_scene.fbx", "wm.fbx_export")(filepath=path)
    elif ext == ".stl":
        _op("wm.stl_export")(filepath=path)
    elif ext == ".ply":
        _op("wm.ply_export")(filepath=path)
    elif ext in (".usd", ".usda", ".usdc", ".usdz"):
        _op("wm.usd_export")(filepath=path)
    elif ext == ".abc":
        _op("wm.alembic_export")(filepath=path)
    else:
        raise ValueError(f"Unsupported output type {ext}")
    return path


# ---------- scene facts ----------

def world_bounds(objects):
    pts = []
    for o in objects:
        if o.type in ("MESH", "CURVE", "SURFACE", "META", "FONT") and o.bound_box:
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    if not pts:
        return None
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def _r(v, n=4):
    return [round(x, n) for x in v]


def describe_scene():
    scene = bpy.context.scene
    objects = []
    for o in scene.objects:
        item = {"name": o.name, "type": o.type, "location": _r(o.location), "dimensions": _r(o.dimensions)}
        if o.type == "MESH":
            item["vertices"] = len(o.data.vertices)
            item["faces"] = len(o.data.polygons)
            item["materials"] = [m.name for m in o.data.materials if m]
        if o.parent:
            item["parent"] = o.parent.name
        objects.append(item)
    b = world_bounds(scene.objects)
    unit = scene.unit_settings
    return {
        "file": bpy.data.filepath or None,
        "scene": scene.name,
        "units": {"system": unit.system, "scale_length": unit.scale_length, "length_unit": unit.length_unit},
        "frame_range": [scene.frame_start, scene.frame_end],
        "render": {
            "engine": scene.render.engine,
            "resolution": [scene.render.resolution_x, scene.render.resolution_y],
        },
        "camera": scene.camera.name if scene.camera else None,
        "counts": {
            "objects": len(scene.objects),
            "meshes": sum(1 for o in scene.objects if o.type == "MESH"),
            "lights": sum(1 for o in scene.objects if o.type == "LIGHT"),
            "cameras": sum(1 for o in scene.objects if o.type == "CAMERA"),
            "materials": len(bpy.data.materials),
            "vertices": sum(len(o.data.vertices) for o in scene.objects if o.type == "MESH"),
        },
        "bounds_m": {"min": _r(b[0]), "max": _r(b[1]), "size": _r(b[1] - b[0])} if b else None,
        "objects": objects,
    }


# ---------- render ----------

def set_engine(scene, engine, samples, device):
    engine = (engine or "cycles").upper()
    engine = {"EEVEE": "BLENDER_EEVEE", "WORKBENCH": "BLENDER_WORKBENCH"}.get(engine, engine)
    scene.render.engine = engine
    used_device = None
    if engine == "CYCLES":
        scene.cycles.samples = samples
        scene.cycles.use_denoising = True
        want_gpu = device != "cpu"
        if want_gpu:
            try:
                prefs = bpy.context.preferences.addons["cycles"].preferences
                prefs.compute_device_type = "METAL"
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type == "METAL"]
                for d in prefs.devices:
                    d.use = d.type == "METAL"
                if gpus:
                    scene.cycles.device = "GPU"
                    used_device = gpus[0].name
            except Exception:
                pass
        if not used_device:
            scene.cycles.device = "CPU"
            used_device = "CPU"
    elif engine == "BLENDER_EEVEE":
        try:
            scene.eevee.taa_render_samples = samples
        except AttributeError:
            pass
    return engine, used_device


def frame_scene(objects, has_light):
    """Add a camera (and lights if none) so that `objects` fill the frame from a 3/4 view."""
    scene = bpy.context.scene
    b = world_bounds(objects)
    if not b:
        raise RuntimeError("Nothing visible to frame (no mesh objects).")
    lo, hi = b
    center = (lo + hi) / 2
    radius = max((hi - lo).length / 2, 1e-4)
    cam_data = bpy.data.cameras.new("KayaCamera")
    cam_data.lens = 50
    cam_data.clip_start = radius / 1000
    cam_data.clip_end = radius * 100
    cam = bpy.data.objects.new("KayaCamera", cam_data)
    scene.collection.objects.link(cam)
    direction = Vector((1.0, -1.2, 0.8)).normalized()
    # Sensor fit AUTO: the sensor width spans the longer image side, so the shorter side's angle limits.
    long_fov = 2 * math.atan(cam_data.sensor_width / (2 * cam_data.lens))
    aspect = scene.render.resolution_x / scene.render.resolution_y
    short_ratio = min(aspect, 1 / aspect)
    short_fov = 2 * math.atan(math.tan(long_fov / 2) * short_ratio)
    dist = radius / math.sin(short_fov / 2) * 1.05
    cam.location = center + direction * dist
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    if not has_light:
        sun_data = bpy.data.lights.new("KayaSun", "SUN")
        sun_data.energy = 4.0
        sun_data.angle = math.radians(5)
        sun = bpy.data.objects.new("KayaSun", sun_data)
        sun.rotation_euler = (math.radians(40), 0.0, math.radians(-20))
        scene.collection.objects.link(sun)
    if scene.world is None:  # only light a world we create; never repaint the caller's world
        world = bpy.data.worlds.new("KayaWorld")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.8, 0.82, 0.86, 1.0)
            bg.inputs[1].default_value = 0.3
    return cam.name


def cmd_render(a):
    objects = load(a["input"])
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = a.get("resolution", [1280, 960])
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = bool(a.get("transparent", False))
    if a.get("frame") is not None:
        scene.frame_set(int(a["frame"]))
    added_camera = None
    if a.get("autoFrame") or scene.camera is None:
        has_light = any(o.type == "LIGHT" for o in scene.objects)
        targets = objects if objects else list(scene.objects)
        added_camera = frame_scene(targets, has_light)
    engine, device = set_engine(scene, a.get("engine"), int(a.get("samples", 64)), a.get("device", "gpu"))
    out = os.path.abspath(a["output"])
    os.makedirs(os.path.dirname(out), exist_ok=True)
    ext = os.path.splitext(out)[1].lower()
    scene.render.image_settings.file_format = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".exr": "OPEN_EXR"}.get(ext, "PNG")
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    return {"output": out, "engine": engine, "device": device, "resolution": [scene.render.resolution_x, scene.render.resolution_y],
            "camera": scene.camera.name, "added_camera": added_camera}


def cmd_inspect(a):
    load(a["input"])
    return describe_scene()


def cmd_convert(a):
    load(a["input"])
    out = save(a["output"])
    return {"output": out, "bytes": os.path.getsize(out), "scene": describe_scene()["counts"]}


def cmd_doctor(a):
    info = {"version": bpy.app.version_string, "python": sys.version.split()[0], "binary": bpy.app.binary_path}
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.get_devices()
        info["cycles_devices"] = [{"name": d.name, "type": d.type} for d in prefs.devices]
    except Exception as e:  # noqa: BLE001
        info["cycles_devices_error"] = str(e)
    info["importers"] = sorted(o for o in dir(bpy.ops.wm) if o.endswith("_import")) + [f"import_scene.{o}" for o in ("gltf", "fbx") if hasattr(bpy.ops.import_scene, o)]
    info["exporters"] = sorted(o for o in dir(bpy.ops.wm) if o.endswith("_export")) + [f"export_scene.{o}" for o in ("gltf", "fbx") if hasattr(bpy.ops.export_scene, o)]
    return info


def cmd_script(a):
    """Run a user Python file (or inline code) inside Blender. The code may set a global `result`
    (any JSON-serialisable value) which is returned; `args` holds the passed script args;
    `kaya` gives load/save/describe_scene/frame_scene helpers."""
    if a.get("input"):
        load(a["input"])
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
    if a.get("file"):
        path = os.path.abspath(a["file"])
        with open(path) as f:
            code = f.read()
    else:
        path, code = "<inline>", a["code"]
    ns = {"__name__": "__main__", "__file__": path, "bpy": bpy, "args": a.get("scriptArgs", []),
          "kaya": sys.modules[__name__], "result": None}
    exec(compile(code, path, "exec"), ns)  # noqa: S102 - running the caller's own script is the point
    out = {"result": ns.get("result")}
    if a.get("save"):
        out["saved"] = save(a["save"])
    return out


COMMANDS = {"render": cmd_render, "inspect": cmd_inspect, "convert": cmd_convert, "doctor": cmd_doctor, "script": cmd_script}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(argv) != 3 or argv[0] not in COMMANDS:
        print(f"usage: blender -b --python kaya_blender.py -- <{'|'.join(COMMANDS)}> <args.json> <result.json>")
        sys.exit(2)
    command, args_path, result_path = argv
    with open(args_path) as f:
        args = json.load(f)
    try:
        payload = {"ok": True, "command": command, **COMMANDS[command](args)}
        code = 0
    except Exception as e:  # noqa: BLE001
        payload = {"ok": False, "command": command, "error": f"{type(e).__name__}: {e}", "traceback": traceback.format_exc()}
        code = 1
    with open(result_path, "w") as f:
        json.dump(payload, f, indent=2, default=str)
    sys.stdout.flush()
    os._exit(code)


if __name__ == "__main__":
    main()
