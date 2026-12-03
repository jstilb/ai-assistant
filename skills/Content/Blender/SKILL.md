---
name: Blender
description: Drive Blender 5.3 headless (no window) from Kaya — check the install, inspect a 3D file (objects, sizes in metres, materials), render a still with Cycles on the M1 GPU or EEVEE, convert between glb/gltf/obj/fbx/stl/ply/usd/abc/blend, and run any bpy Python script or one-liner. USE WHEN blender, bpy, 3D model, render a model, render a scene, .blend file, glb, gltf, obj, fbx, stl, usd, convert 3D file, 3D scene, model dimensions, procedural 3D, Cycles, EEVEE.
---
# Blender

Blender is installed on this Mac with Homebrew (`brew install --cask blender`), at
`/Applications/Blender.app` with the `blender` command at `/opt/homebrew/bin/blender`. Update it with
`brew upgrade --cask blender`. Kaya uses it through one CLI that runs Blender headless and prints one JSON object.

## Workflow Routing

| Task | Command (`T=skills/Content/Blender/Tools/Blender.ts`) |
|---|---|
| Is Blender here and working? | `bun $T doctor` |
| What is in this file, how big is it? | `bun $T inspect model.glb` |
| Show me the model / scene | `bun $T render model.glb -o out.png` then Read the PNG |
| Change the format | `bun $T convert in.fbx out.glb` |
| Build or edit a scene with code | `bun $T exec "<python>" --save out.blend`, or `bun $T script build.py --save out.blend -- arg1 arg2` |
| Edit an existing file | `bun $T script edit.py --input in.blend --save out.blend` |

## Commands

- `doctor`: version, Python, Cycles devices (Metal GPU), the importers and exporters this build has.
- `inspect <file>`: scene name, units, frame range, camera, counts, the world bounding box in metres
  (`bounds_m.size`), and every object with type, location, dimensions, vertex/face count and materials.
- `render <file> [-o out.png|.jpg|.exr] [--engine cycles|eevee|workbench] [--samples 64] [--res 1280x960]
  [--frame N] [--transparent] [--auto-frame] [--cpu] [--timeout seconds]`.
  Cycles runs on the Metal GPU unless `--cpu`. A file with no camera (every glb/obj/stl import) gets an
  auto-framed 3/4 camera, and a sun plus a grey sky if it has no lights; `--auto-frame` forces the camera
  even when the file has one. A .blend keeps its own world.
- `convert <in> <out>`: the type comes from the extensions.
- `script <file.py>` / `exec "<code>"`: the code runs inside Blender with `bpy`, `args` (the words after
  `--`) and `kaya` (helpers: `kaya.load(path)`, `kaya.save(path)`, `kaya.describe_scene()`,
  `kaya.frame_scene(objects, has_light)`). Set a global `result` to any JSON value to get it back.
  `--input` loads a file first (otherwise an empty scene); `--save` writes the scene after the code.

Output: `{"ok": true, "command": ..., ...}`; on failure `ok: false`, `error`, the Python `traceback` and
the last lines of Blender's log. The exit code is 0 only on `ok: true`.

From TypeScript: `import { runBlender } from "skills/Content/Blender/Tools/Blender"` and call
`runBlender("render", { input, output, engine, samples, resolution, device })`.

## Rules

- **Look at the render.** After `render`, open the PNG with Read before saying a scene looks right.
- Sizes are metres (Blender's unit). glTF is Y-up; Blender's importer converts it, so `inspect` sizes
  come back as built (the test checks 2 × 1 × 0.5 m through .blend → .glb → inspect).
- Renders, .blend and model files are media: keep them in the project's ignored folder or `/tmp`,
  never in the Kaya repo.
- Time on this M1: an 800×600 Cycles render at 32 samples takes about 5 s including Blender start-up.

## Examples

**"Render this chair model so I can see it"**
→ `bun $T inspect chair.glb` (check size) → `bun $T render chair.glb -o /tmp/chair.png --samples 64` → Read the PNG.

**"Make a 3 m × 4 m room with a 2.4 m ceiling and save it as a .blend"**
→ write `room.py` with bpy (floor plane, four walls, a camera, a light) → `bun $T script room.py --save /tmp/room.blend`
→ `bun $T render /tmp/room.blend -o /tmp/room.png` → Read it, fix, repeat.

**"Turn this .fbx into a .glb for the web"**
→ `bun $T convert in.fbx out.glb` → `bun $T inspect out.glb` to confirm sizes.

## Live Blender window (interactive)

This skill is headless on purpose: it repeats, it runs in background jobs, and it needs no open window.
The community `ahujasid/blender-mcp` bridge drives a *running* Blender window instead. roomtwin reviewed and
rejected it for its core path (`~/projects/roomtwin/docs/adr/0001-stack.md`): it cannot run headless, it runs
any agent Python with no sandbox, and it sends telemetry by default. It is not installed. If a live
window is ever needed, set `DISABLE_TELEMETRY=1` and `BLENDERMCP_NO_UPDATE_CHECK=1` and leave the consent box off.

## Related

- roomtwin (`~/projects/roomtwin`) has its own Python builder on the same headless Blender for room models.
- Tests: `bun test skills/Content/Blender` (they run the real Blender: build, convert, inspect, render, error path).
