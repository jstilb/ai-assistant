/**
 * RebuildDb.test.ts — the rebuild keeps every row, writes fresh indexes,
 * refuses to swap while another process holds the file, and keeps the old
 * file as a backup when it swaps.
 */
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Db } from "../Tools/Db.ts";
import { rebuildDb } from "../Tools/RebuildDb.ts";

let dir: string;
let path: string;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "aw-rebuild-"));
  path = join(dir, "events.db");
  const db = await Db.open(path);
  await db.initSchema();
  await db.run(`INSERT INTO events (id, device, bucket, watcher, ts_start, duration_sec)
                SELECT 'e' || i, 'mac', 'b', 'w', TIMESTAMP '2026-12-01' + INTERVAL (i) SECOND, 1
                  FROM range(5000) t(i)`);
  // Churn: replaced rows are what bloats the live file.
  for (let k = 0; k < 3; k++) {
    await db.run(`INSERT OR REPLACE INTO events SELECT id, device, bucket, watcher, app, title, url, audible, ts_start, duration_sec + 1, raw_json FROM events`);
  }
  await db.run(`INSERT INTO daily_metrics (date, tier1_minutes, tier2_lowvalue_minutes, total_lowvalue_minutes, computed_at)
                VALUES (DATE '2026-12-01', 1, 2, 3, NOW())`);
  db.close();
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("rebuild without --swap: new file has the same rows; the source is untouched", async () => {
  const r = await rebuildDb(path);
  expect(r.swapped).toBe(false);
  expect(r.counts.events).toEqual({ source: 5000, rebuilt: 5000 });
  expect(r.counts.daily_metrics).toEqual({ source: 1, rebuilt: 1 });
  expect(existsSync(r.rebuilt)).toBe(true);
  expect(existsSync(path)).toBe(true);
});

test("rebuild --swap: the live path holds the rebuilt file and the old one is kept", async () => {
  const r = await rebuildDb(path, { swap: true });
  expect(r.swapped).toBe(true);
  expect(r.backup && existsSync(r.backup)).toBe(true);
  const db = await Db.open(path);
  const n = await db.queryRow<{ n: bigint }>(`SELECT COUNT(*) AS n FROM events`);
  const d = await db.queryRow<{ v: number }>(`SELECT duration_sec AS v FROM events WHERE id = 'e7'`);
  // A write to an existing row works on the rebuilt file.
  await db.run(`INSERT OR REPLACE INTO events SELECT id, device, bucket, watcher, app, title, url, audible, ts_start, 9, raw_json FROM events WHERE id = 'e7'`);
  db.close();
  expect(Number(n?.n)).toBe(5000);
  expect(d?.v).toBe(4);
});

test("rebuild --swap refuses while another process holds events.db", async () => {
  const holder = Bun.spawn({
    cmd: [
      process.execPath,
      "-e",
      `const { Db } = await import(${JSON.stringify(join(import.meta.dir, "..", "Tools", "Db.ts"))}); const db = await Db.open(${JSON.stringify(path)}); console.log("HELD"); await Bun.sleep(20000); db.close();`,
    ],
    stdout: "pipe",
  });
  try {
    const reader = holder.stdout.getReader();
    let out = "";
    while (!out.includes("HELD")) {
      const { value, done } = await reader.read();
      if (done) break;
      out += new TextDecoder().decode(value);
    }
    await expect(rebuildDb(path, { swap: true })).rejects.toThrow();
    expect(existsSync(path)).toBe(true);
  } finally {
    holder.kill("SIGKILL");
    await holder.exited;
  }
}, 30_000);
