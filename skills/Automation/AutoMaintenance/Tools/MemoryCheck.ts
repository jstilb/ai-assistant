/**
 * MemoryCheck — weekly health check of the auto-memory store (getAutoMemoryDir()).
 *
 * WHY: the September cleanup of the memory index held for two months, then the
 * index grew long again, 122 files had no commit, and headless agents wrote to
 * an old default memory folder below ~/.claude/projects/ (context audit
 * 2026-11-29, findings 1, 2, 3 and 6). This check makes each of those visible
 * once a week in the AutoMaintenance weekly report. It reads only; it changes
 * nothing.
 *
 * Checks: MEMORY.md size (load limit 24.4 KB, memory index_tooling_traps.md),
 * MEMORY.md lines longer than 150 characters, index links to missing files,
 * live files that no index links, files with no commit, and memory folders
 * below ~/.claude/projects/ that hold files.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

export const INDEX_WARN_BYTES = 20_000;
export const INDEX_LOAD_LIMIT_BYTES = 24_400;
export const INDEX_LINE_LIMIT = 150;

export interface MemoryCheckResult {
  indexBytes: number;
  liveFiles: number;
  longIndexLines: number;
  brokenLinks: { index: string; target: string }[];
  unindexed: string[];
  /** `git status --porcelain` lines; null when the folder is not a git repository. */
  uncommitted: string[] | null;
  strayFolders: { path: string; files: number }[];
}

const LINK = /\]\(([^)\s]+\.md)\)/g;

export function checkMemory(opts: { memoryDir: string; projectsDir: string }): MemoryCheckResult {
  const { memoryDir, projectsDir } = opts;
  const indexPath = join(memoryDir, "MEMORY.md");
  const indexText = existsSync(indexPath) ? readFileSync(indexPath, "utf-8") : "";
  const live = readdirSync(memoryDir)
    .filter((n) => n.endsWith(".md") && statSync(join(memoryDir, n)).isFile())
    .sort();
  const indexes = ["MEMORY.md", ...live.filter((n) => n.startsWith("index_"))].filter((n) =>
    existsSync(join(memoryDir, n)),
  );

  const linked = new Set<string>();
  const brokenLinks: { index: string; target: string }[] = [];
  for (const index of indexes) {
    for (const m of readFileSync(join(memoryDir, index), "utf-8").matchAll(LINK)) {
      const target = m[1];
      if (!target) continue;
      linked.add(target);
      if (!existsSync(join(memoryDir, target))) brokenLinks.push({ index, target });
    }
  }

  let uncommitted: string[] | null = null;
  if (existsSync(join(memoryDir, ".git"))) {
    const r = spawnSync("git", ["status", "--porcelain", "-uall"], {
      cwd: memoryDir,
      timeout: 10_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    uncommitted = r.status === 0 ? (r.stdout?.toString() ?? "").split("\n").filter(Boolean) : null;
  }

  const strayFolders: { path: string; files: number }[] = [];
  if (existsSync(projectsDir)) {
    for (const slug of readdirSync(projectsDir)) {
      const dir = join(projectsDir, slug, "memory");
      if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
      const files = readdirSync(dir).filter((n) => !n.startsWith(".")).length;
      if (files > 0) strayFolders.push({ path: dir, files });
    }
  }

  return {
    indexBytes: Buffer.byteLength(indexText, "utf-8"),
    liveFiles: live.length,
    longIndexLines: indexText.split("\n").filter((ln) => [...ln].length > INDEX_LINE_LIMIT).length,
    brokenLinks,
    unindexed: live.filter((n) => n !== "MEMORY.md" && !linked.has(n)),
    uncommitted,
    strayFolders,
  };
}

/** First `max` names, then "+ N more". */
function names(list: string[], max = 20): string {
  return list.length <= max ? list.join(", ") : `${list.slice(0, max).join(", ")} + ${list.length - max} more`;
}

/** Markdown section for the weekly report. Lines that need work start with "ATTENTION". */
export function memoryCheckReport(r: MemoryCheckResult): string {
  const kb = (b: number): string => `${(b / 1000).toFixed(1)} KB`;
  const lines = ["## Memory check", ""];
  const sizeNote =
    r.indexBytes > INDEX_WARN_BYTES
      ? `ATTENTION: MEMORY.md is ${kb(r.indexBytes)} (warn at ${kb(INDEX_WARN_BYTES)}; load limit ${kb(INDEX_LOAD_LIMIT_BYTES)}).`
      : `MEMORY.md: ${kb(r.indexBytes)} (load limit ${kb(INDEX_LOAD_LIMIT_BYTES)}).`;
  lines.push(`- ${sizeNote}`);
  lines.push(`- Index lines longer than ${INDEX_LINE_LIMIT} characters: ${r.longIndexLines}. Live files: ${r.liveFiles}.`);
  lines.push(
    r.brokenLinks.length > 0
      ? `- ATTENTION: ${r.brokenLinks.length} index link(s) to a missing file: ${r.brokenLinks.map((b) => `${b.index} → ${b.target}`).join(", ")}.`
      : "- Broken index links: 0.",
  );
  lines.push(
    r.unindexed.length > 0
      ? `- ATTENTION: ${r.unindexed.length} live file(s) in no index: ${names(r.unindexed)}.`
      : "- Live files in no index: 0.",
  );
  if (r.uncommitted === null) lines.push("- ATTENTION: the memory folder is not a git repository (no undo net).");
  else
    lines.push(
      r.uncommitted.length > 0
        ? `- ATTENTION: ${r.uncommitted.length} file(s) with no commit: ${names(r.uncommitted.map((s) => s.slice(3)))}.`
        : "- Files with no commit: 0.",
    );
  lines.push(
    r.strayFolders.length > 0
      ? `- ATTENTION: memory folder(s) below ~/.claude/projects/ hold files (a session or agent did not use the live memory folder): ${r.strayFolders.map((f) => `${f.path} (${f.files})`).join(", ")}.`
      : "- Memory folders below ~/.claude/projects/ with files: 0.",
  );
  return `${lines.join("\n")}\n`;
}
