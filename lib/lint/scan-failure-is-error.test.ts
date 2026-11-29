/**
 * A full-tree lint rule whose scan cannot run (grep fails, git fails) must report an ERROR, and
 * lib/lint/run-all.ts must exit nonzero. Before, the rules turned a failed grep into a warning
 * ("scan skipped") and run-all exited 0, so a broken scan looked clean (K23).
 *
 * Staged-mode rules keep their warn-and-do-not-block contract (git-failure-visible.test.ts):
 * those run at commit time, where a missing repo must not block the commit.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkNoInlineKayaHome } from "./no-inline-kaya-home.ts";
import { checkNoInlineSecretsFile } from "./no-inline-secrets-file.ts";
import { checkNoRawAppend } from "./no-raw-append.ts";
import { checkNoRawStdin } from "./no-raw-stdin.ts";

const REPO_ROOT = join(import.meta.dir, "..", "..");

let tmp: string;
let fakeBin: string;
let lockedRoot: string;

beforeAll(() => {
  tmp = mkdtempSync(join(tmpdir(), "lint-scan-failure-"));
  // A grep that always fails the way a real grep error does (exit 2, message on stderr).
  fakeBin = join(tmp, "fakebin");
  mkdirSync(fakeBin);
  writeFileSync(join(fakeBin, "grep"), '#!/bin/sh\necho "grep: simulated failure" >&2\nexit 2\n');
  chmodSync(join(fakeBin, "grep"), 0o755);
  // A tree whose skills/ dir cannot be read: real grep exits 2 on it.
  lockedRoot = join(tmp, "locked");
  mkdirSync(join(lockedRoot, "skills", "X"), { recursive: true });
  writeFileSync(join(lockedRoot, "skills", "X", "a.ts"), "export {};\n");
  chmodSync(join(lockedRoot, "skills"), 0o000);
});

afterAll(() => {
  chmodSync(join(lockedRoot, "skills"), 0o755);
  rmSync(tmp, { recursive: true, force: true });
});

describe("a full-tree scan that did not run is an error", () => {
  test("no-inline-kaya-home: grep on a missing root", async () => {
    const r = await checkNoInlineKayaHome(join(tmp, "missing"));
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors.join("\n")).toContain("no-inline-kaya-home: grep failed, scan skipped");
  });

  test("no-inline-kaya-home: grep on an unreadable dir", async () => {
    const r = await checkNoInlineKayaHome(lockedRoot);
    expect(r.errors.join("\n")).toContain("grep failed, scan skipped");
  });

  test("no-inline-secrets-file: grep on an unreadable scan root", async () => {
    const r = await checkNoInlineSecretsFile(lockedRoot);
    expect(r.errors).toEqual([expect.stringContaining("no-inline-secrets-file: grep failed in skills/, scan skipped")]);
    expect(r.warnings).toEqual([]);
  });

  test("no-raw-stdin: grep on a missing root (its hits are warnings, its failure is not)", async () => {
    const r = await checkNoRawStdin(join(tmp, "missing"));
    expect(r.errors.join("\n")).toContain("no-raw-stdin: grep failed, scan skipped");
  });

  test("no-raw-append: git ls-files outside a repository", async () => {
    const r = await checkNoRawAppend(lockedRoot);
    expect(r.errors).toEqual([expect.stringContaining("no-raw-append: git ls-files failed, scan skipped")]);
  });
});

describe("run-all.ts", () => {
  test("exits nonzero and names the grep failures when grep fails", () => {
    const r = spawnSync(process.execPath, [join(REPO_ROOT, "lib", "lint", "run-all.ts")], {
      cwd: REPO_ROOT,
      encoding: "utf-8",
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH ?? ""}` },
      timeout: 60_000,
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("ERROR: [no-inline-kaya-home] no-inline-kaya-home: grep failed, scan skipped");
    expect(r.stderr).toContain("ERROR: [no-inline-secrets-file] no-inline-secrets-file: grep failed");
    expect(r.stderr).toContain("ERROR: [no-raw-stdin] no-raw-stdin: grep failed, scan skipped");
    expect(r.stdout).not.toContain("All checks passed");
  }, 60_000);
});
