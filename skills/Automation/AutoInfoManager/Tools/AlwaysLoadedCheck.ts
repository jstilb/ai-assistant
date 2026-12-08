/**
 * AlwaysLoadedCheck — freshness check for the always-loaded text tier.
 *
 * WHY: context-pollution audit 2026-09-11, root cause RC-2 (re-checked
 * 2026-11-29, task t-mx2dcvgy-yphy64): FreshnessGuard watched the digests,
 * context/ and USER/TELOS/, but never the text that loads into EVERY session —
 * CLAUDE.md, the agent files and the skill descriptions. When a folder was
 * renamed (skills/CORE/ → lib/core/), those files kept pointing at the old
 * path for weeks and nothing noticed.
 *
 * Age is the wrong test for this tier (CLAUDE.md is not stale for being old;
 * audit RC-1 "freshness = mtime"), so the check judges CONTENT:
 *   - the file exists (CLAUDE.md is required);
 *   - agents and skills carry a non-empty frontmatter `description:`;
 *   - a skill description fits the 1024-character limit of the skill format;
 *   - every repo path written in backticks (`skills/...`, `~/.claude/bin/...`)
 *     still exists. A dead path is the commonest way this text goes stale.
 *
 * Reads only. FreshnessGuard.ts calls checkAlwaysLoaded() and adds every
 * stale surface to its staleFiles list.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** The always-loaded surfaces this check declares, relative to the repo root. */
export const ALWAYS_LOADED_SURFACES = [
  { kind: "claude-md", pattern: "CLAUDE.md", scope: "whole file" },
  { kind: "agent", pattern: "agents/*.md", scope: "whole file (description loads always; body loads on spawn)" },
  { kind: "skill-description", pattern: "skills/*/*/SKILL.md", scope: "frontmatter description only" },
] as const;

export type AlwaysLoadedKind = (typeof ALWAYS_LOADED_SURFACES)[number]["kind"];

/** The skill format's description limit (Agent Skills spec: max 1024 characters). */
export const SKILL_DESCRIPTION_MAX_CHARS = 1024;

/** Top-level repo folders a backticked path must start with to be checked. */
const REPO_DIRS = [
  "skills",
  "lib",
  "bin",
  "hooks",
  "agents",
  "docs",
  "USER",
  "context",
  "scripts",
  "servers",
  "tests",
  "Commands",
];

export interface AlwaysLoadedCheckResult {
  kind: AlwaysLoadedKind;
  /** Repo-relative path, e.g. "agents/Engineer.md". */
  artifact: string;
  absolutePath: string;
  stale: boolean;
  /** Every problem found, or a one-line "ok" note. */
  reason: string;
  deadPaths: string[];
}

/** The frontmatter `description:` value (outer quotes stripped), or null when absent. */
export function frontmatterDescription(text: string): string | null {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m?.[1]) return null;
  const lines = m[1].split(/\r?\n/);
  const i = lines.findIndex((l) => /^description:/.test(l));
  if (i < 0) return null;
  let value = (lines[i] ?? "").replace(/^description:\s*/, "");
  // YAML block scalar (| or >): gather the indented lines below.
  if (/^[|>][-+]?\s*$/.test(value)) {
    const body: string[] = [];
    for (const l of lines.slice(i + 1)) {
      if (!/^\s+\S/.test(l) && l.trim() !== "") break;
      body.push(l.trim());
    }
    value = body.join(" ").trim();
  }
  return value.replace(/^(["'])([\s\S]*)\1$/, "$2").trim();
}

/**
 * Repo paths written in backticks that do not exist under repoRoot.
 * Skips globs and placeholders (`*`, `<...>`, `{...}`, `$VAR`) and keeps only
 * the first word (so `bin/merge-to-main.sh <branch>` checks bin/merge-to-main.sh).
 */
export function deadRepoPaths(text: string, repoRoot: string): string[] {
  const dead = new Set<string>();
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    let p = (m[1] ?? "").trim().split(/\s+/)[0] ?? "";
    p = p.replace(/^~\/\.claude\//, "").replace(/^\.\//, "");
    p = p.replace(/[),.;:]+$/, "");
    const top = p.split("/")[0] ?? "";
    if (!p.includes("/") || !REPO_DIRS.includes(top)) continue;
    if (/[*<>{}$|]/.test(p)) continue;
    // `path:line` and `path#anchor` references: check the file part.
    p = p.replace(/(#.*|:\d+(-\d+)?)$/, "");
    if (!existsSync(join(repoRoot, p))) dead.add(p);
  }
  return [...dead].sort();
}

function result(
  kind: AlwaysLoadedKind,
  repoRoot: string,
  artifact: string,
  problems: string[],
  deadPaths: string[],
  okNote: string,
): AlwaysLoadedCheckResult {
  return {
    kind,
    artifact,
    absolutePath: join(repoRoot, artifact),
    stale: problems.length > 0,
    reason: problems.length > 0 ? problems.join("; ") : okNote,
    deadPaths,
  };
}

function deadNote(dead: string[]): string {
  return `${dead.length} dead path(s): ${dead.join(", ")}`;
}

function listDir(dir: string): string[] {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

/** Check CLAUDE.md, agents/*.md and every skills/<Category>/<Skill>/SKILL.md description. */
export function checkAlwaysLoaded(repoRoot: string): AlwaysLoadedCheckResult[] {
  const out: AlwaysLoadedCheckResult[] = [];

  // CLAUDE.md — required; whole file loads every session.
  const claudeMd = join(repoRoot, "CLAUDE.md");
  if (!existsSync(claudeMd)) {
    out.push(result("claude-md", repoRoot, "CLAUDE.md", ["missing file"], [], ""));
  } else {
    const dead = deadRepoPaths(readFileSync(claudeMd, "utf-8"), repoRoot);
    out.push(
      result(
        "claude-md",
        repoRoot,
        "CLAUDE.md",
        dead.length ? [deadNote(dead)] : [],
        dead,
        "all backticked paths exist",
      ),
    );
  }

  // agents/*.md — description loads in every session's agent list.
  for (const name of listDir(join(repoRoot, "agents")).filter((n) => n.endsWith(".md"))) {
    const artifact = `agents/${name}`;
    const text = readFileSync(join(repoRoot, artifact), "utf-8");
    const problems: string[] = [];
    const desc = frontmatterDescription(text);
    if (desc === null) problems.push("no frontmatter description");
    else if (desc === "") problems.push("empty description");
    const dead = deadRepoPaths(text, repoRoot);
    if (dead.length) problems.push(deadNote(dead));
    out.push(result("agent", repoRoot, artifact, problems, dead, "description present; all backticked paths exist"));
  }

  // Skill descriptions — only the frontmatter description is always loaded.
  const skillsDir = join(repoRoot, "skills");
  for (const category of listDir(skillsDir)) {
    const catDir = join(skillsDir, category);
    if (!statSync(catDir).isDirectory()) continue;
    for (const skill of listDir(catDir)) {
      const skillMd = join(catDir, skill, "SKILL.md");
      if (!existsSync(skillMd)) continue;
      const artifact = `skills/${category}/${skill}/SKILL.md`;
      const desc = frontmatterDescription(readFileSync(skillMd, "utf-8"));
      const problems: string[] = [];
      let dead: string[] = [];
      if (desc === null) problems.push("no frontmatter description");
      else if (desc === "") problems.push("empty description");
      else {
        if (desc.length > SKILL_DESCRIPTION_MAX_CHARS)
          problems.push(`description is ${desc.length} characters (limit ${SKILL_DESCRIPTION_MAX_CHARS})`);
        dead = deadRepoPaths(desc, repoRoot);
        if (dead.length) problems.push(deadNote(dead));
      }
      out.push(
        result("skill-description", repoRoot, artifact, problems, dead, `description ok (${desc?.length ?? 0} chars)`),
      );
    }
  }
  return out;
}
