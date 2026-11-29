/**
 * Full-tree mode of no-inline-kaya-home, run with real grep over a planted tree, so each pattern
 * is proven in grep -E (full tree) as well as in JS RegExp (staged mode).
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { BANNED_PATTERNS, checkNoInlineKayaHome, isScaffoldTemplateLine } from "./no-inline-kaya-home.ts";

let root: string;
let errors: string[];

function plant(rel: string, text: string): void {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
}

const flagged = [
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
  ["const HOME = homedir();\nexport const A = `${HOME}/.claude/MEMORY/x`;\n", "template on a HOME const", 2],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
  ["export const B = `${HOME}/.claude`;\n", "template ending at .claude", 1],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
  ["export const C = `${homedir()}/.claude/bin`;\n", "template on homedir()", 1],
  ['const HOME = homedir();\nexport const D = join(HOME, ".claude");\n', "join on a HOME const", 2],
  ['export const E = join(HOME, ".claude", "skills");\n', "join with more segments", 1],
  ["export const F = join(HOME, '.claude/skills');\n", "join with a slash path", 1],
] as const;

const clean = [
  ['export const G = join(HOME, ".claude-BACKUP");\n', "another dir: .claude-BACKUP"],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
  ["export const H = `${homedir()}/.claude-browser-home`;\n", "another dir: .claude-browser-home"],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
  ["export const I = `${HOME}/.local/share`;\n", "no .claude"],
] as const;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "no-inline-kaya-home-"));
  for (const [n, [text]] of flagged.entries()) plant(`skills/X/Tools/Flagged${n}.ts`, text);
  for (const [n, [text]] of clean.entries()) plant(`skills/X/Tools/Clean${n}.ts`, text);
  // Exempt: a test file and ScaffoldCLI's emitted template line.
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
  plant("skills/X/Tools/Flagged.test.ts", "const t = `${HOME}/.claude/x`;\n");
  // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
  plant("skills/Development/CreateCLI/Tools/ScaffoldCLI.ts", "    path: \\`\\${homedir()}/.claude/secrets.json\\`,\n");
  ({ errors } = await checkNoInlineKayaHome(root));
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("no-inline-kaya-home full tree (real grep)", () => {
  flagged.forEach(([, name, line], n) => {
    test(`flags a ${name}`, () => {
      expect(errors.filter((e) => e.includes(`skills/X/Tools/Flagged${n}.ts:${line}:`))).toHaveLength(1);
    });
  });

  clean.forEach(([, name], n) => {
    test(`passes ${name}`, () => {
      expect(errors.filter((e) => e.includes(`Clean${n}.ts`))).toEqual([]);
    });
  });

  test("passes test files and ScaffoldCLI's emitted template line", () => {
    expect(errors.filter((e) => e.includes("Flagged.test.ts") || e.includes("ScaffoldCLI.ts"))).toEqual([]);
  });

  test("reports nothing else (no grep failure, no stray match)", () => {
    expect(errors).toHaveLength(flagged.length);
  });
});

describe("isScaffoldTemplateLine", () => {
  test("exempts only ScaffoldCLI lines inside an emitted template or the audit path", () => {
    const f = "skills/Development/CreateCLI/Tools/ScaffoldCLI.ts";
    // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
    expect(isScaffoldTemplateLine(f, "path: \\`\\${homedir()}/.claude/x\\`")).toBe(true);
    expect(isScaffoldTemplateLine(f, 'join(homedir(), ".claude", "cli-audit.jsonl")')).toBe(true);
    expect(isScaffoldTemplateLine(f, 'const home = join(homedir(), ".claude");')).toBe(false);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: fixture text is source code
    expect(isScaffoldTemplateLine("skills/X/Tools/Other.ts", "path: \\`\\${homedir()}/.claude/x\\`")).toBe(false);
  });
});

test("the pattern list is pinned: 6 original + 2 HOME-const patterns", () => {
  expect(BANNED_PATTERNS).toHaveLength(8);
});
