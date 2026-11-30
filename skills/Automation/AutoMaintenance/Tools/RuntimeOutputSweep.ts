/**
 * RuntimeOutputSweep — commit job-written output in the Kaya repo, by pathspec.
 *
 * WHY: the whole-tree autocommit is gone (memory
 * `project_kaya_repo_autocommit_and_events_db.md`). Job output (daily reports,
 * AUTOGEN blocks, MEMORY/entries archival) piles up uncommitted in the main
 * checkout, and `bin/merge-to-main.sh` then refuses merges that touch those
 * paths ("Local changes overlap merge path"). Two manual sweeps fixed it
 * (c24cbe0bd 2026-09-21, cffacbb1e 2026-10-26). Context audit 2026-11-29,
 * decision 6 (Jm: "go"): the weekly maintenance run commits this output.
 *
 * RULES:
 * - Only the paths in RUNTIME_PATHSPECS. Never `git add -A` over the whole
 *   tree: files of unknown owners (eval results, scratch files, another
 *   session's new test) stay out on purpose.
 * - Only on branch `main`; skip when the index is locked or a merge, rebase
 *   or cherry-pick is in progress.
 * - `git commit --only` so that changes another process staged stay staged.
 * - No push. Sessions push `main` after their merges.
 */

import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { execFileSync } from "node:child_process";

/** Paths that only jobs write (the two manual sweeps, plus the AUTOGEN docs). */
export const RUNTIME_PATHSPECS: readonly string[] = [
  "MEMORY/AutoMaintenance",
  "MEMORY/AUTOINFO/daily",
  "MEMORY/KNOWLEDGE",
  "MEMORY/TASKS",
  "MEMORY/LEARNING",
  "MEMORY/entries",
  "MEMORY/archive",
  "USER/TELOS/STATUS.md",
  "USER/UserContext.md",
  "context",
  "skills/System/PublicSync/State/sync-state.json",
  "skills/Productivity/LucidTasks/Data/reviews",
];

export type SweepResult =
  | { kind: "committed"; sha: string; files: string[] }
  | { kind: "dry-run"; files: string[] }
  | { kind: "clean" }
  | { kind: "skipped"; reason: string };

/** True when `file` is `spec` or lies below the directory `spec`. */
export function underSpec(file: string, spec: string): boolean {
  return file === spec || file.startsWith(`${spec}/`);
}

export function sweepRuntimeOutput(
  repoRoot: string,
  opts: { dryRun?: boolean; date?: string; pathspecs?: readonly string[] } = {},
): SweepResult {
  const git = (...args: string[]): string =>
    execFileSync("git", args, { cwd: repoRoot, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });

  const rawGitDir = git("rev-parse", "--git-dir").trim();
  const gitDir = isAbsolute(rawGitDir) ? rawGitDir : join(repoRoot, rawGitDir);
  if (existsSync(join(gitDir, "index.lock"))) return { kind: "skipped", reason: "index.lock exists" };
  for (const marker of ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"]) {
    if (existsSync(join(gitDir, marker))) return { kind: "skipped", reason: `${marker} in progress` };
  }
  let branch: string;
  try {
    branch = git("symbolic-ref", "--short", "-q", "HEAD").trim();
  } catch {
    return { kind: "skipped", reason: "detached HEAD" };
  }
  if (branch !== "main") return { kind: "skipped", reason: `branch is ${branch}, not main` };

  const specs = (opts.pathspecs ?? RUNTIME_PATHSPECS).filter(
    (p) => existsSync(join(repoRoot, p)) || git("ls-files", "--", p).trim() !== "",
  );
  if (specs.length === 0) return { kind: "clean" };

  if (opts.dryRun) {
    const files = git("status", "--porcelain", "-uall", "--", ...specs)
      .split("\n")
      .filter(Boolean)
      .map((ln) => ln.slice(3));
    return files.length === 0 ? { kind: "clean" } : { kind: "dry-run", files };
  }

  git("add", "-A", "--", ...specs);
  const staged = git("diff", "--cached", "--name-only", "--", ...specs).split("\n").filter(Boolean);
  if (staged.length === 0) return { kind: "clean" };
  const changedSpecs = specs.filter((s) => staged.some((f) => underSpec(f, s)));
  const date = opts.date ?? new Date().toISOString().slice(0, 10);
  git(
    "commit",
    "--only",
    "-q",
    "-m",
    `chore: weekly sweep of job output (${date}, ${staged.length} files)`,
    "-m",
    "Paths: RUNTIME_PATHSPECS in skills/Automation/AutoMaintenance/Tools/RuntimeOutputSweep.ts (context audit 2026-11-29, decision 6).",
    "--",
    ...changedSpecs,
  );
  return { kind: "committed", sha: git("rev-parse", "--short", "HEAD").trim(), files: staged };
}

/** One report line for the weekly report. */
export function describeSweep(r: SweepResult): string {
  switch (r.kind) {
    case "committed":
      return `Job output committed: ${r.files.length} files in ${r.sha}.`;
    case "dry-run":
      return `Job output to commit (dry run): ${r.files.length} files.`;
    case "clean":
      return "Job output: nothing to commit.";
    case "skipped":
      return `Job output sweep skipped: ${r.reason}.`;
  }
}
