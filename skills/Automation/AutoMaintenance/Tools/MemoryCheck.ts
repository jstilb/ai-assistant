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
 *
 * NEEDS-JM lines (audit 2026-09-11 RC-6, task t-mx2dcvgy-yphy64): asks for Jm
 * written into memory outlive their answer (5 of 31 were already done in
 * September, 8 were older than 48 days, 2 past their deadline). The weekly
 * report lists every open NEEDS-JM line in the live memory files that is older
 * than 48 days or past a deadline written on the line, so each one gets
 * verified and closed or dropped. A line's age is the oldest of: the date in
 * its file name (`_YYYYMMDD`), the date in the file name it links to (index
 * lines) and the date git blame gives the line. Struck-through (`~~NEEDS JM~~`)
 * and quoted ("... NEEDS JM ...") mentions are not open asks and are skipped,
 * and so are feedback_*.md files (rules about asks, not asks). The report
 * groups lines by file, since one ask often sits in the description, the body
 * and an index line, and gives file:line only — never the line's text, because
 * the weekly report is a tracked file in the Kaya repo.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

export const INDEX_WARN_BYTES = 20_000;
export const INDEX_LOAD_LIMIT_BYTES = 24_400;
export const INDEX_LINE_LIMIT = 150;
export const NEEDS_JM_MAX_AGE_DAYS = 48;

export interface NeedsJmLine {
  file: string;
  line: number;
  text: string;
  /** YYYY-MM-DD the ask dates from (oldest known date), or null when none is known. */
  since: string | null;
  ageDays: number | null;
  /** YYYY-MM-DD deadline written on the line ("before/by/due/deadline <date>"), or null. */
  deadline: string | null;
  overdue: boolean;
}

export interface MemoryCheckResult {
  indexBytes: number;
  liveFiles: number;
  longIndexLines: number;
  brokenLinks: { index: string; target: string }[];
  unindexed: string[];
  /** `git status --porcelain` lines; null when the folder is not a git repository. */
  uncommitted: string[] | null;
  strayFolders: { path: string; files: number }[];
  /** Every open NEEDS-JM line in the live memory files (top level, not archive/). */
  needsJm: NeedsJmLine[];
}

const LINK = /\]\(([^)\s]+\.md)\)/g;

/**
 * The ask marker: "NEEDS JM" (any separator) or "needs Jm" with a capital J.
 * The lowercase `needs-jm` is the LucidTasks disposition value, not an ask.
 */
const NEEDS_JM = /NEEDS[ _-]?JM|[Nn]eeds[ _-]Jm\b/;
const DAY_MS = 86_400_000;

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** `_YYYYMMDD` (or `_YYYY-MM-DD`) date in a memory file name, or null. */
export function fileNameDate(name: string): string | null {
  const m = name.match(/_(\d{4})-?(\d{2})-?(\d{2})(?:\.md)?$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** True when the line holds at least one NEEDS-JM mention that is an open ask. */
export function isOpenNeedsJm(line: string): boolean {
  // Frontmatter descriptions are often wrapped in quotes as a whole.
  const body = line.replace(/^description:\s*(["'])(.*)\1\s*$/, "$2");
  for (const m of body.matchAll(new RegExp(NEEDS_JM.source, "g"))) {
    const before = body.slice(0, m.index);
    const struck = (before.match(/~~/g)?.length ?? 0) % 2 === 1;
    const quoted = (before.match(/"/g)?.length ?? 0) % 2 === 1;
    if (!struck && !quoted) return true;
  }
  return false;
}

/**
 * Deadline written on the line after "before / by / due / deadline", as
 * YYYY-MM-DD. Accepts YYYY-MM-DD, MM-DD and M/D; a date with no year takes the
 * year of `since` (or the next year when that would put it before `since`).
 */
export function lineDeadline(line: string, since: string | null): string | null {
  const m = line.match(
    /\b(?:before|by|due|deadline:?)\s+(?:the\s+)?(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})[/-](\d{1,2}))\b/i,
  );
  if (!m) return null;
  if (m[1]) return `${m[1]}-${m[2]}-${m[3]}`;
  const mm = Number(m[4]);
  const dd = Number(m[5]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const pad = (n: number): string => String(n).padStart(2, "0");
  const baseYear = since ? Number(since.slice(0, 4)) : new Date().getUTCFullYear();
  let date = `${baseYear}-${pad(mm)}-${pad(dd)}`;
  if (since && date < since) date = `${baseYear + 1}-${pad(mm)}-${pad(dd)}`;
  return date;
}

/** Line number (1-based) → YYYY-MM-DD the line was last changed, from git blame. Empty when unknown. */
function blameDates(memoryDir: string, file: string): Map<number, string> {
  const out = new Map<number, string>();
  const r = spawnSync("git", ["blame", "--line-porcelain", "--", file], {
    cwd: memoryDir,
    timeout: 10_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.status !== 0) return out;
  let line = 0;
  let committed = false;
  for (const row of (r.stdout?.toString() ?? "").split("\n")) {
    const head = row.match(/^([0-9a-f]{40}) \d+ (\d+)/);
    if (head) {
      line = Number(head[2]);
      committed = !/^0+$/.test(head[1] ?? "");
    }
    const t = row.match(/^author-time (\d+)/);
    if (t && line > 0 && committed) out.set(line, isoDay(new Date(Number(t[1]) * 1000)));
  }
  return out;
}

/** Every open NEEDS-JM line in `files` (names in memoryDir). */
export function findNeedsJm(memoryDir: string, files: string[], now: Date, useGit: boolean): NeedsJmLine[] {
  const found: NeedsJmLine[] = [];
  const today = isoDay(now);
  for (const file of files) {
    const lines = readFileSync(join(memoryDir, file), "utf-8").split("\n");
    const hits = lines.map((text, i) => ({ text, n: i + 1 })).filter((l) => isOpenNeedsJm(l.text));
    if (hits.length === 0) continue;
    const blame = useGit ? blameDates(memoryDir, file) : new Map<number, string>();
    for (const { text, n } of hits) {
      const dates = [fileNameDate(file), blame.get(n) ?? null];
      for (const link of text.matchAll(LINK)) dates.push(fileNameDate(link[1] ?? ""));
      const known = dates.filter((d): d is string => d !== null).sort();
      const since = known[0] ?? null;
      const ageDays = since ? Math.floor((Date.parse(today) - Date.parse(since)) / DAY_MS) : null;
      const deadline = lineDeadline(text, since);
      found.push({
        file,
        line: n,
        text: text.trim(),
        since,
        ageDays,
        deadline,
        overdue: deadline !== null && deadline < today,
      });
    }
  }
  return found;
}

export function checkMemory(opts: { memoryDir: string; projectsDir: string; now?: Date }): MemoryCheckResult {
  const { memoryDir, projectsDir } = opts;
  const now = opts.now ?? new Date();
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
    needsJm: findNeedsJm(
      memoryDir,
      live.filter((n) => !n.startsWith("feedback_")),
      now,
      uncommitted !== null,
    ),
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
  lines.push(
    `- Index lines longer than ${INDEX_LINE_LIMIT} characters: ${r.longIndexLines}. Live files: ${r.liveFiles}.`,
  );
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
  const due = r.needsJm.filter((n) => n.overdue || (n.ageDays !== null && n.ageDays > NEEDS_JM_MAX_AGE_DAYS));
  const byFile = new Map<string, NeedsJmLine[]>();
  for (const n of due) byFile.set(n.file, [...(byFile.get(n.file) ?? []), n]);
  if (due.length === 0) {
    lines.push(
      `- NEEDS-JM lines older than ${NEEDS_JM_MAX_AGE_DAYS} days or past their deadline: 0 (of ${r.needsJm.length} open).`,
    );
  } else {
    lines.push(
      `- ATTENTION: ${due.length} of ${r.needsJm.length} open NEEDS-JM line(s), in ${byFile.size} file(s), are older than ${NEEDS_JM_MAX_AGE_DAYS} days or past their deadline. Check each: done → drop the ask; still open → move it to LucidTasks; dead → delete it.`,
    );
    const groups = [...byFile.entries()].map(([file, ns]) => {
      const oldest = Math.max(...ns.map((n) => n.ageDays ?? 0));
      const since =
        ns
          .map((n) => n.since)
          .filter((d): d is string => d !== null)
          .sort()[0] ?? null;
      const passed = [...new Set(ns.filter((n) => n.overdue).map((n) => n.deadline))].sort();
      return { file, ns, oldest, since, passed };
    });
    groups.sort((a, b) => b.oldest - a.oldest || a.file.localeCompare(b.file));
    for (const g of groups) {
      const when = [
        g.passed.length > 0 ? `deadline ${g.passed.join(", ")} passed` : null,
        g.since ? `${g.oldest} days old (since ${g.since})` : null,
      ]
        .filter(Boolean)
        .join("; ");
      // File and line numbers only: the weekly report is a tracked file, and
      // memory text (contacts, money, health) must not be copied into it.
      lines.push(`  - ${g.file}:${g.ns.map((n) => n.line).join(",")} — ${when}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
