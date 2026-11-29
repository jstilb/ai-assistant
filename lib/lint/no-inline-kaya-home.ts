/**
 * no-inline-kaya-home.ts — Architecture lint rule.
 *
 * Rule: Ban inline Kaya home path construction
 * Severity: ERROR
 * Exempt file: lib/core/KayaHome.ts
 *
 * Status: HARD-FAIL (no longer grandfathered). The full-tree burn-down
 * completed 2026-07-07 (plans/inline-kaya-home-burndown-2026-07.md) — every
 * Kaya-owned site now routes through getKayaHome()/defaultKayaHome(), so this
 * full-tree scan returns zero errors and run-all.ts enforces it. The only
 * exemptions are (1) vendored third-party plugin caches and (2) ScaffoldCLI's
 * generated-CLI template strings (self-contained generated code that cannot
 * import lib/core) — see the exemption block below. Any new inline site is a
 * genuine error; the staged gate (no-inline-kaya-home-staged.ts) blocks new
 * sites at commit time.
 *
 * Banned patterns:
 *   - process.env.HOME + "/.claude"
 *   - join(homedir(), '.claude')
 *   - join(process.env.HOME, ...)
 *   - process.env.KAYA_DIR || (followed by path join)
 *   - process.env.KAYA_HOME || (followed by path join)
 *   - a HOME const or homedir() in a template: `${HOME}/.claude/...`,
 *     `${homedir()}/.claude/...` (const HOME = homedir() hid the call)
 *   - join(HOME, ".claude"...) on a HOME const
 *   ".claude" must end there (quote, slash or line end): ".claude-BACKUP" and
 *   ".claude-browser-home" are other directories.
 *
 * A grep that fails (exit 2: bad pattern, unreadable dir, grep missing) is an
 * ERROR: the scan did not run, and a scan that did not run is not a pass.
 *
 * Usage: called by lib/lint/run-all.ts
 */

import { grepTree } from "./StagedDiff.ts";

export interface LintResult {
  errors: string[];
  warnings: string[];
}

const EXEMPT_FILE = "lib/core/KayaHome.ts";
const TEST_PATTERN = /\.(test|spec|e2e)\.(ts|tsx)$|__tests__\//;

/** Patterns that indicate inline Kaya home construction */
export const BANNED_PATTERNS = [
  `process\\.env\\.HOME.*\\/\\.claude`,
  `join\\(homedir\\(\\).*\\.claude`,
  `join\\(process\\.env\\.HOME.*\\.claude`,
  `process\\.env\\.KAYA_DIR\\s*\\|\\|`,
  `process\\.env\\.KAYA_HOME\\s*\\|\\|`,
  `"\\/Users\\/[^"]*\\/\\.claude"`, // hardcoded absolute paths
  // A HOME const (or homedir()) in a template: `${HOME}/.claude/x`. No `\/`: grep -E warns on it.
  `\\$\\{(HOME|homedir\\(\\))\\}/\\.claude([/"'\`]|$)`,
  // join on a HOME const: join(HOME, ".claude", ...) / join(HOME, ".claude/x")
  `join\\(HOME,\\s*["'\`]\\.claude([/"'\`]|$)`,
];

/**
 * ScaffoldCLI's generated-CLI template strings: SOURCE CODE emitted INTO
 * standalone scaffolded CLIs, which cannot import lib/core/KayaHome.ts. Only
 * lines inside an emitted template (they carry an escaped `\${`) or the
 * generated audit path ("cli-audit.jsonl") are exempt, so real generator code
 * is still linted. Shared with no-inline-kaya-home-staged.ts.
 */
export function isScaffoldTemplateLine(relativePath: string, line: string): boolean {
  return (
    relativePath.endsWith("CreateCLI/Tools/ScaffoldCLI.ts") &&
    (line.includes("cli-audit.jsonl") || line.includes("\\${"))
  );
}

export async function checkNoInlineKayaHome(rootDir: string = process.cwd()): Promise<LintResult> {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const pattern of BANNED_PATTERNS) {
    try {
      const output = grepTree(pattern, rootDir);

      const lines = output.split("\n").filter((l) => l.trim());

      for (const line of lines) {
        const [filePart] = line.split(":");
        if (!filePart) continue;

        const relativePath = filePart.replace(rootDir + "/", "");

        // Exempt: KayaHome.ts itself
        if (relativePath === EXEMPT_FILE || relativePath.endsWith(EXEMPT_FILE)) {
          continue;
        }

        // Exempt: test files
        if (TEST_PATTERN.test(relativePath)) {
          continue;
        }

        // Exempt: node_modules, worktrees (other branches)
        if (relativePath.includes("node_modules/") || relativePath.includes("worktrees/")) {
          continue;
        }

        // Exempt: this lint file itself
        if (relativePath.includes("lib/lint/")) {
          continue;
        }

        // Exempt: vendored third-party plugin caches (Claude Code plugin
        // cache + marketplace — gitignored, updated out-of-band, not Kaya
        // source; present on disk in the main checkout but never committed and
        // absent from worktrees). Like node_modules, they are not ours to fix.
        if (relativePath.includes("plugins/cache/") || relativePath.includes("plugins/marketplaces/")) {
          continue;
        }

        // Exempt: ScaffoldCLI's generated-CLI template strings (see isScaffoldTemplateLine).
        if (isScaffoldTemplateLine(relativePath, line)) {
          continue;
        }

        errors.push(
          `${line}: Inline Kaya home path construction. ` + `Use getKayaHome() from lib/core/KayaHome.ts instead.`,
        );
      }
    } catch (err) {
      // grepTree already maps exit 1 (no match) to "". Anything thrown means the scan did not
      // run: an ERROR, so run-all exits nonzero instead of printing a clean pass.
      errors.push(
        `no-inline-kaya-home: grep failed, scan skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // Deduplicate errors (a file might match multiple patterns)
  const seen = new Set<string>();
  const deduped = errors.filter((e) => {
    const key = e.split(":")[0] + ":" + e.split(":")[1];
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return { errors: deduped, warnings };
}
