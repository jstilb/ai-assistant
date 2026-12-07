#!/usr/bin/env bun
/**
 * RebuildDb.ts — rebuild events.db into a fresh file: every table and index
 * written new, row counts checked, then (with --swap) put in place of the
 * live file with the old one kept as a backup.
 *
 * WHY: DuckDB never gives back space from replaced rows, and the old nightly
 * re-wrote the same rows every night (INSERT OR REPLACE), so events.db grew
 * to 8.9 GB for ~1.1M rows (~300 MB rebuilt) and a damaged index
 * (idx_events_device_ts) crashed AWPoller nightly. A rebuild drops both
 * problems: fresh indexes, a compact file. Measured 2026-12-05: 9.5 s.
 *
 * Safe by construction:
 *   - the source is attached READ_ONLY; the rebuild goes to a new file;
 *   - every table's row count in the new file must equal the source's, or
 *     the tool stops before any swap;
 *   - --swap first takes the source's write lock (fails if a pipeline step,
 *     PhoneAutoPoll or the dashboard has it open), then renames the source to
 *     <source>.pre-rebuild-<stamp> (kept; nothing is deleted) and moves the
 *     new file in, then counts again on the swapped file.
 *
 * Usage:
 *   bun Tools/RebuildDb.ts                 # rebuild to <db>.rebuild-<stamp>, check counts
 *   bun Tools/RebuildDb.ts --swap          # ...and swap it in (backup kept)
 *   bun Tools/RebuildDb.ts --source=/path/events.db [--json]
 * Undo a swap: mv <db>.pre-rebuild-<stamp> <db>
 */

import { DuckDBInstance } from "@duckdb/node-api";
import { existsSync, renameSync, statSync } from "node:fs";
import { CONFIG } from "../Config.ts";
import { Db } from "./Db.ts";

export interface RebuildResult {
  source: string;
  rebuilt: string;
  backup: string | null;
  swapped: boolean;
  sourceBytes: number;
  rebuiltBytes: number;
  counts: Record<string, { source: number; rebuilt: number }>;
  copyMs: number;
}

function stamp(): string {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "");
}

function sqlString(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

async function tableCounts(path: string): Promise<Record<string, number>> {
  const inst = await DuckDBInstance.create(path, { access_mode: "READ_ONLY" });
  const conn = await inst.connect();
  try {
    const tables = (
      await conn.runAndReadAll(`SELECT table_name FROM duckdb_tables() WHERE schema_name = 'main' ORDER BY 1`)
    ).getRowObjects() as Array<{ table_name: string }>;
    const out: Record<string, number> = {};
    for (const { table_name } of tables) {
      const r = (await conn.runAndReadAll(`SELECT COUNT(*) AS n FROM "${table_name.replace(/"/g, '""')}"`)).getRowObjects();
      out[table_name] = Number((r[0] as { n: bigint }).n);
    }
    return out;
  } finally {
    conn.disconnectSync();
    inst.closeSync();
  }
}

function compare(
  src: Record<string, number>,
  dst: Record<string, number>,
): { counts: RebuildResult["counts"]; mismatches: string[] } {
  const counts: RebuildResult["counts"] = {};
  const mismatches: string[] = [];
  for (const [t, n] of Object.entries(src)) {
    const m = dst[t] ?? -1;
    counts[t] = { source: n, rebuilt: m };
    if (m !== n) mismatches.push(`${t}: source ${n}, rebuilt ${m}`);
  }
  return { counts, mismatches };
}

export async function rebuildDb(source: string, opts: { out?: string; swap?: boolean } = {}): Promise<RebuildResult> {
  if (!existsSync(source)) throw new Error(`no database at ${source}`);
  const out = opts.out ?? `${source}.rebuild-${stamp()}`;
  if (existsSync(out)) throw new Error(`refusing to overwrite ${out}`);

  // 1. Copy into a fresh file. In-memory host; source attached read-only.
  const t0 = Date.now();
  const host = await DuckDBInstance.create(":memory:");
  const conn = await host.connect();
  try {
    await conn.run(`ATTACH ${sqlString(source)} AS src (READ_ONLY)`);
    await conn.run(`ATTACH ${sqlString(out)} AS dst`);
    await conn.run(`COPY FROM DATABASE src TO dst`);
    await conn.run(`DETACH dst`);
    await conn.run(`DETACH src`);
  } finally {
    conn.disconnectSync();
    host.closeSync();
  }
  const copyMs = Date.now() - t0;

  // 2. Bring the new file to the current schema (migrations, e.g. v4 drops
  //    the events secondary indexes) through the normal path.
  const fresh = await Db.open(out);
  try {
    await fresh.initSchema();
  } finally {
    fresh.close();
  }

  // 3. Every table's row count must match before anything is swapped.
  const srcCounts = await tableCounts(source);
  const { counts, mismatches } = compare(srcCounts, await tableCounts(out));
  if (mismatches.length > 0) {
    throw new Error(`row counts differ, not swapping (rebuilt file left at ${out}): ${mismatches.join("; ")}`);
  }

  const result: RebuildResult = {
    source,
    rebuilt: out,
    backup: null,
    swapped: false,
    sourceBytes: statSync(source).size,
    rebuiltBytes: statSync(out).size,
    counts,
    copyMs,
  };
  if (!opts.swap) return result;

  // 4. Swap. Taking the write lock proves no other process has the file open
  //    (DuckDB's lock is exclusive); it is released just before the renames.
  const lockCheck = await Db.open(source).catch((err: unknown) => {
    throw new Error(`events.db is in use, not swapping (rebuilt file left at ${out}): ${String(err)}`);
  });
  const finalCounts = await (async () => {
    try {
      return await tableCounts(out);
    } finally {
      lockCheck.close();
    }
  })();
  const recheck = compare(await tableCounts(source), finalCounts);
  if (recheck.mismatches.length > 0) {
    throw new Error(`source changed during the rebuild, not swapping: ${recheck.mismatches.join("; ")}`);
  }
  const backup = `${source}.pre-rebuild-${stamp()}`;
  renameSync(source, backup);
  if (existsSync(`${source}.wal`)) renameSync(`${source}.wal`, `${backup}.wal`);
  renameSync(out, source);
  const after = compare(srcCounts, await tableCounts(source));
  if (after.mismatches.length > 0) {
    throw new Error(`counts differ after the swap; restore with: mv ${backup} ${source} (${after.mismatches.join("; ")})`);
  }
  return { ...result, rebuilt: source, backup, swapped: true };
}

async function main(argv: string[]): Promise<void> {
  const source = argv.find((a) => a.startsWith("--source="))?.slice("--source=".length) ?? CONFIG.dbPath;
  const r = await rebuildDb(source, { swap: argv.includes("--swap") });
  if (argv.includes("--json")) {
    console.log(JSON.stringify(r, null, 2));
    return;
  }
  const mb = (b: number) => `${(b / 1e6).toFixed(0)} MB`;
  console.log(`Rebuilt ${r.source} in ${(r.copyMs / 1000).toFixed(1)} s: ${mb(r.sourceBytes)} -> ${mb(r.rebuiltBytes)}`);
  for (const [t, c] of Object.entries(r.counts)) console.log(`  ${t}: ${c.source} rows (rebuilt ${c.rebuilt})`);
  console.log(
    r.swapped
      ? `Swapped in. Old file kept at ${r.backup} (undo: mv '${r.backup}' '${r.source}')`
      : `Not swapped. New file: ${r.rebuilt} (run with --swap to put it in place)`,
  );
}

if (import.meta.main)
  main(process.argv.slice(2)).catch((err) => {
    console.error(`[RebuildDb] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
