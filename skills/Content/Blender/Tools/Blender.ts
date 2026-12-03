#!/usr/bin/env bun
/**
 * Blender.ts — Kaya's door into Blender, headless (no window).
 *
 *   bun Blender.ts doctor                                   # is Blender here? version, GPU, formats
 *   bun Blender.ts inspect <file>                           # objects, sizes (m), materials as JSON
 *   bun Blender.ts render <file> -o out.png [--engine cycles|eevee|workbench] [--samples 64]
 *                         [--res 1280x960] [--frame N] [--transparent] [--auto-frame] [--cpu]
 *   bun Blender.ts convert <in> <out>                       # glb/gltf/obj/fbx/stl/ply/usd/abc/blend
 *   bun Blender.ts script <file.py> [--input f] [--save out.blend] [-- script args...]
 *   bun Blender.ts exec "<python>" [--input f] [--save out.blend]
 *
 * Every command prints one JSON object on stdout ({ ok, command, ... }) and exits non-zero on failure.
 * Scripts get `bpy`, `args` (list of script args) and `kaya` (helpers: load, save, describe_scene,
 * frame_scene); set a global `result` to return data.
 */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const RUNNER = join(import.meta.dir, "kaya_blender.py");
const CANDIDATES = [
  process.env.BLENDER_BIN,
  "/opt/homebrew/bin/blender",
  "/Applications/Blender.app/Contents/MacOS/Blender",
  "/usr/local/bin/blender",
  "/usr/bin/blender",
].filter((p): p is string => Boolean(p));

export interface BlenderResult {
  ok: boolean;
  command: string;
  error?: string;
  traceback?: string;
  log_tail?: string;
  [key: string]: unknown;
}

export function findBlender(): string | null {
  for (const p of CANDIDATES) if (existsSync(p)) return p;
  const which = Bun.spawnSync(["which", "blender"]);
  const found = which.stdout.toString().trim();
  return which.exitCode === 0 && found ? found : null;
}

export async function runBlender(
  command: "doctor" | "inspect" | "render" | "convert" | "script",
  args: Record<string, unknown>,
  opts: { timeoutMs?: number } = {},
): Promise<BlenderResult> {
  const bin = findBlender();
  if (!bin) {
    return {
      ok: false,
      command,
      error: "Blender not found. Install it with `brew install --cask blender` or set BLENDER_BIN.",
    };
  }
  const dir = mkdtempSync(join(tmpdir(), "kaya-blender-"));
  const argsPath = join(dir, "args.json");
  const resultPath = join(dir, "result.json");
  writeFileSync(argsPath, JSON.stringify(args));
  const proc = Bun.spawn(
    [bin, "-b", "--factory-startup", "--python-exit-code", "1", "--python", RUNNER, "--", command, argsPath, resultPath],
    { stdout: "pipe", stderr: "pipe", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } },
  );
  const timeoutMs = opts.timeoutMs ?? 30 * 60_000;
  const timer = setTimeout(() => proc.kill(), timeoutMs);
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const exitCode = await proc.exited;
  clearTimeout(timer);
  const logTail = `${out}\n${err}`.trim().split("\n").slice(-25).join("\n");
  if (!existsSync(resultPath)) {
    return {
      ok: false,
      command,
      error: proc.killed ? `Blender timed out after ${timeoutMs} ms` : `Blender exited ${exitCode} without a result`,
      log_tail: logTail,
    };
  }
  const result = JSON.parse(readFileSync(resultPath, "utf8")) as BlenderResult;
  if (!result.ok) result.log_tail = logTail;
  return result;
}

function parseRes(v: string): [number, number] {
  const m = /^(\d+)x(\d+)$/.exec(v);
  if (!m) throw new Error(`--res must look like 1280x960, got ${v}`);
  return [Number(m[1]), Number(m[2])];
}

interface Parsed {
  positional: string[];
  flags: Record<string, string | true>;
  passthrough: string[];
}

export function parseCli(argv: string[]): Parsed {
  const dash = argv.indexOf("--");
  const main = dash === -1 ? argv : argv.slice(0, dash);
  const passthrough = dash === -1 ? [] : argv.slice(dash + 1);
  const BOOL = new Set(["transparent", "auto-frame", "cpu", "help"]);
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  const next = (i: number, flag: string): string => {
    const v = main[i];
    if (v === undefined) throw new Error(`${flag} needs a value`);
    return v;
  };
  for (let i = 0; i < main.length; i++) {
    const a = next(i, "argument");
    if (a === "-o") {
      flags.output = next(++i, "-o");
    } else if (a === "-h") {
      flags.help = true;
    } else if (a.startsWith("--")) {
      const key = a.slice(2);
      if (BOOL.has(key)) flags[key] = true;
      else flags[key] = next(++i, a);
    } else positional.push(a);
  }
  return { positional, flags, passthrough };
}

const abs = (p: string | true | undefined) => (typeof p === "string" ? resolve(p) : undefined);

export function buildRequest(p: Parsed): { command: Parameters<typeof runBlender>[0]; args: Record<string, unknown> } {
  const [cmd, a1, a2] = p.positional;
  const f = p.flags;
  switch (cmd) {
    case "doctor":
      return { command: "doctor", args: {} };
    case "inspect":
      if (!a1) throw new Error("inspect needs a file");
      return { command: "inspect", args: { input: resolve(a1) } };
    case "render": {
      if (!a1) throw new Error("render needs a file");
      const output = abs(f.output) ?? resolve(a1.replace(/\.[^./]+$/, "") + ".png");
      return {
        command: "render",
        args: {
          input: resolve(a1),
          output,
          engine: typeof f.engine === "string" ? f.engine : "cycles",
          samples: typeof f.samples === "string" ? Number(f.samples) : 64,
          resolution: typeof f.res === "string" ? parseRes(f.res) : [1280, 960],
          frame: typeof f.frame === "string" ? Number(f.frame) : null,
          transparent: f.transparent === true,
          autoFrame: f["auto-frame"] === true,
          device: f.cpu === true ? "cpu" : "gpu",
        },
      };
    }
    case "convert":
      if (!a1 || !a2) throw new Error("convert needs <in> <out>");
      return { command: "convert", args: { input: resolve(a1), output: resolve(a2) } };
    case "script":
      if (!a1) throw new Error("script needs a .py file");
      return {
        command: "script",
        args: { file: resolve(a1), input: abs(f.input), save: abs(f.save), scriptArgs: p.passthrough },
      };
    case "exec":
      if (!a1) throw new Error('exec needs Python code, e.g. exec "result = len(bpy.data.objects)"');
      return {
        command: "script",
        args: { code: a1, input: abs(f.input), save: abs(f.save), scriptArgs: p.passthrough },
      };
    default:
      throw new Error(`unknown command ${cmd ?? "(none)"}; use doctor | inspect | render | convert | script | exec`);
  }
}

if (import.meta.main) {
  let parsed: Parsed;
  try {
    parsed = parseCli(process.argv.slice(2));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: (e as Error).message }));
    process.exit(2);
  }
  if (parsed.flags.help || parsed.positional.length === 0) {
    const src = readFileSync(import.meta.path, "utf8");
    console.log((src.split("*/")[0] ?? "").replace(/^#!.*\n\/\*\*\n/, "").replace(/^ \* ?/gm, ""));
    process.exit(0);
  }
  let request: ReturnType<typeof buildRequest>;
  try {
    request = buildRequest(parsed);
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: (e as Error).message }));
    process.exit(2);
  }
  const timeout = typeof parsed.flags.timeout === "string" ? Number(parsed.flags.timeout) * 1000 : undefined;
  const result = await runBlender(request.command, request.args, { timeoutMs: timeout });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}
