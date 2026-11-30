#!/usr/bin/env bun
/**
 * MemoryCommit.hook.ts - PostToolUse hook for Write, Edit and MultiEdit
 *
 * PURPOSE:
 * The auto-memory store (getAutoMemoryDir(), ~/.kaya/memory) is a private local
 * git repository with no remote: the undo net for memory files. From 2026-09-30
 * to 2026-11-29 it got no commit; 43 tracked files changed and 122 files had no
 * commit (context audit 2026-11-29, finding 1). This hook commits each written
 * memory file at once. It also tells the model when the write added a
 * MEMORY.md line longer than 150 characters (finding 3: index lines that carry
 * status grow long again; the index loads into every session).
 *
 * TRIGGER: PostToolUse (matcher: Write|Edit|MultiEdit)
 *
 * INPUT:
 * - tool_input.file_path: the file that was written or edited
 * - session_id (for the commit message)
 *
 * BEHAVIOR:
 * - Acts only on a `.md` file inside the memory directory (not below `.git`).
 * - Commits only that file (`git commit --only -- <file>`), so the open files
 *   of other sessions stay out.
 * - Skips when the index is locked (another commit runs). The file's next
 *   write commits it; the weekly memory check lists files with no commit.
 * - Never blocks: always exit 0; errors go to stderr.
 *
 * OUTPUT:
 * - stdout { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext } }
 *   only when the write added a MEMORY.md line longer than 150 characters.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, isAbsolute } from "node:path";
import { readObservabilityHookInputSync } from "../lib/hook-utils.ts";
import { getAutoMemoryDir } from "../lib/core/KayaHome.ts";

export const INDEX_LINE_LIMIT = 150;

interface HookInput {
  session_id?: string;
  tool_name?: string;
  tool_input?: { file_path?: string } | string;
}

/** The written file's path relative to the memory dir, or null when the hook must not act. */
export function memoryTarget(filePath: string, memoryDir: string): string | null {
  const rel = relative(memoryDir, filePath);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
  if (rel === ".git" || rel.startsWith(".git/")) return null;
  return rel.endsWith(".md") ? rel : null;
}

/** Lines of `text` longer than `limit` characters that are not in `before`. Line numbers are 1-based. */
export function newLongLines(
  text: string,
  before: string,
  limit: number = INDEX_LINE_LIMIT,
): { line: number; length: number }[] {
  const old = new Set(before.split("\n"));
  const out: { line: number; length: number }[] = [];
  text.split("\n").forEach((ln, i) => {
    const length = [...ln].length;
    if (length > limit && !old.has(ln)) out.push({ line: i + 1, length });
  });
  return out;
}

function git(memoryDir: string, args: string[]): { ok: boolean; out: string; err: string } {
  const r = spawnSync("git", args, { cwd: memoryDir, timeout: 5000, stdio: ["ignore", "pipe", "pipe"] });
  return { ok: r.status === 0, out: r.stdout?.toString() ?? "", err: r.stderr?.toString().trim() ?? "" };
}

export type CommitResult = "committed" | "unchanged" | "no-repo" | "locked" | `failed: ${string}`;

/** Commit one memory file, and only that file. */
export function commitMemoryFile(memoryDir: string, rel: string, sessionId: string): CommitResult {
  if (!existsSync(join(memoryDir, ".git"))) return "no-repo";
  if (existsSync(join(memoryDir, ".git", "index.lock"))) return "locked";
  const add = git(memoryDir, ["add", "--", rel]);
  if (!add.ok) return add.err.includes("index.lock") ? "locked" : `failed: add: ${add.err}`;
  if (git(memoryDir, ["diff", "--cached", "--quiet", "--", rel]).ok) return "unchanged";
  const msg = `auto: ${rel}${sessionId ? ` (session ${sessionId.slice(0, 8)})` : ""}`;
  const commit = git(memoryDir, ["commit", "--only", "-q", "-m", msg, "--", rel]);
  if (!commit.ok) return commit.err.includes("index.lock") ? "locked" : `failed: commit: ${commit.err}`;
  return "committed";
}

function main(): void {
  try {
    const input = readObservabilityHookInputSync<HookInput>();
    if (!input) return;
    const toolInput =
      typeof input.tool_input === "string"
        ? (JSON.parse(input.tool_input) as { file_path?: string })
        : input.tool_input;
    const filePath = toolInput?.file_path;
    if (!filePath) return;

    const memoryDir = getAutoMemoryDir();
    const rel = memoryTarget(filePath, memoryDir);
    if (!rel) return;

    // Before the commit: HEAD still holds the previous MEMORY.md.
    let note = "";
    if (rel === "MEMORY.md" && existsSync(filePath)) {
      const before = git(memoryDir, ["show", "HEAD:MEMORY.md"]).out;
      const long = newLongLines(readFileSync(filePath, "utf-8"), before);
      if (long.length > 0) {
        const where = long.map((l) => `line ${l.line}: ${l.length} chars`).join(", ");
        note =
          `MEMORY.md: this write added ${long.length} index line(s) longer than ${INDEX_LINE_LIMIT} characters (${where}). ` +
          "An index line is a pointer: keep it about 120 characters and move status and history into the file.";
      }
    }

    const result = commitMemoryFile(memoryDir, rel, input.session_id ?? "");
    if (result.startsWith("failed")) process.stderr.write(`[MemoryCommit] ${rel}: ${result}\n`);

    if (note) {
      process.stdout.write(
        JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: note } }) + "\n",
      );
    }
  } catch (err) {
    // Hooks must never block: report on stderr and exit 0.
    process.stderr.write(`[MemoryCommit] failed: ${err instanceof Error ? err.message : String(err)}\n`);
  }
}

if (import.meta.main) {
  main();
}
