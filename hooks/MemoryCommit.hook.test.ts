import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { memoryTarget, newLongLines, commitMemoryFile } from "./MemoryCommit.hook.ts";

const HOOK = join(import.meta.dir, "MemoryCommit.hook.ts");
let mem = "";
const git = (...args: string[]): string =>
  execFileSync("git", args, { cwd: mem, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
const runHook = (filePath: string) =>
  spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ session_id: "abcdef1234", tool_name: "Write", tool_input: { file_path: filePath } }),
    env: { ...process.env, KAYA_MEMORY_DIR: mem },
    encoding: "utf8",
  });

beforeEach(() => {
  mem = mkdtempSync(join(tmpdir(), "memory-commit-"));
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "Memory Test");
  writeFileSync(join(mem, "MEMORY.md"), `# Auto Memory\n- [old long ${"x".repeat(160)}](a.md)\n`);
  git("add", "-A");
  git("commit", "-q", "-m", "init");
});

afterEach(() => {
  rmSync(mem, { recursive: true, force: true });
});

describe("memoryTarget", () => {
  it("accepts .md files inside the memory dir only", () => {
    expect(memoryTarget("/m/feedback_x.md", "/m")).toBe("feedback_x.md");
    expect(memoryTarget("/m/archive/old.md", "/m")).toBe("archive/old.md");
    expect(memoryTarget("/m/notes.txt", "/m")).toBeNull();
    expect(memoryTarget("/other/x.md", "/m")).toBeNull();
    expect(memoryTarget("/m/.git/COMMIT_EDITMSG.md", "/m")).toBeNull();
  });
});

describe("newLongLines", () => {
  it("reports only long lines that are not in the previous text", () => {
    const before = `a\n${"y".repeat(151)}`;
    const after = `a\n${"y".repeat(151)}\n${"z".repeat(151)}\n${"é".repeat(150)}`;
    expect(newLongLines(after, before)).toEqual([{ line: 3, length: 151 }]);
  });
});

describe("hook", () => {
  it("commits the written memory file only; another open file stays uncommitted", () => {
    writeFileSync(join(mem, "feedback_new.md"), "fact\n");
    writeFileSync(join(mem, "project_other.md"), "another session\n");
    const r = runHook(join(mem, "feedback_new.md"));
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
    expect(git("show", "--name-only", "--format=%s", "HEAD").trim()).toBe(
      "auto: feedback_new.md (session abcdef12)\n\nfeedback_new.md",
    );
    expect(git("status", "--porcelain")).toContain("?? project_other.md");
  });

  it("warns about a new long MEMORY.md line, not the old one, and still commits", () => {
    const text = `# Auto Memory\n- [old long ${"x".repeat(160)}](a.md)\n- [new long ${"w".repeat(150)}](b.md)\n`;
    writeFileSync(join(mem, "MEMORY.md"), text);
    const r = runHook(join(mem, "MEMORY.md"));
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
    expect(out.hookSpecificOutput.hookEventName).toBe("PostToolUse");
    expect(out.hookSpecificOutput.additionalContext).toContain("added 1 index line(s)");
    expect(out.hookSpecificOutput.additionalContext).toContain("line 3:");
    expect(git("log", "-1", "--format=%s").trim()).toBe("auto: MEMORY.md (session abcdef12)");
  });

  it("does nothing for a file outside the memory dir", () => {
    const head = git("rev-parse", "HEAD");
    const r = runHook(join(tmpdir(), "elsewhere.md"));
    expect(r.status).toBe(0);
    expect(git("rev-parse", "HEAD")).toBe(head);
  });

  it("skips when the index is locked", () => {
    writeFileSync(join(mem, "feedback_new.md"), "fact\n");
    writeFileSync(join(mem, ".git", "index.lock"), "");
    expect(commitMemoryFile(mem, "feedback_new.md", "s")).toBe("locked");
  });

  it("reports unchanged when the file has no change", () => {
    expect(commitMemoryFile(mem, "MEMORY.md", "s")).toBe("unchanged");
  });
});
