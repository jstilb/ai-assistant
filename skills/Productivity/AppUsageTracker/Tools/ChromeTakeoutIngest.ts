#!/usr/bin/env bun
/**
 * ChromeTakeoutIngest.ts — read Takeout's Chrome/History.json (cross-device
 * Chrome history, including phone visits invisible to Mac SQLite) and insert
 * each entry into chrome_visits with source='takeout'.
 *
 * Schema mismatch vs Mac SQLite path (ChromeIngest.ts):
 *  - time_usec in History.json is microseconds since UNIX epoch (not Chrome
 *    epoch). Direct division to seconds, then TIMESTAMP.
 *  - duration is not in the export — we insert visit_duration_sec=0 and let
 *    MetricCalc's CHROME_VISIT_DURATION_FALLBACK_SEC handle minute estimation.
 *  - page_transition_qualifier is a string ("LINK","CLIENT_REDIRECT", etc.),
 *    not the Chrome SQLite transition bitfield. We store 0 here; transition
 *    isn't load-bearing downstream.
 *  - All entries carry the same client_id (account-level identifier), so we
 *    can't distinguish phone vs Mac at the row level. source='takeout' is a
 *    single bucket — the ChromeClassifier classifies (domain, source) pairs
 *    independently, so reddit.com on source='mac' and source='takeout' both
 *    end up classified.
 *
 * Scans takeout-inbox/ for .zip + .json files matching Chrome/History.json,
 * extracting zips on demand (same youtube-takeout-extracted/ scratch dir).
 */

import { defaultKayaHome } from "../../../../lib/core/KayaHome.ts";
import { type Stats, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { Db, logFailure } from "./Db.ts";
import { alreadyIngested, recordIngested, sha256Of } from "./IngestLedger.ts";

export const TAKEOUT_INBOX = `${defaultKayaHome()}/MEMORY/AppUsage/youtube-takeout-inbox`;
export const TAKEOUT_EXTRACTED = `${defaultKayaHome()}/MEMORY/AppUsage/youtube-takeout-extracted`;

interface TakeoutHistoryEntry {
  url?: unknown;
  title?: unknown;
  time_usec?: unknown;
  client_id?: unknown;
}

interface TakeoutHistoryFile {
  "Browser History"?: TakeoutHistoryEntry[] | null;
}

export interface ParsedTakeoutVisit {
  url: string;
  domain: string;
  title: string | null;
  timeUsec: number;
  clientId: string | null;
}

export interface ChromeTakeoutSummary {
  source_files: string[];
  entries_read: number;
  entries_skipped: number;
  rows_inserted: number;
  /** Files skipped because their exact content was ingested on an earlier
   *  run (see IngestLedger.ts). */
  files_unchanged?: number;
  skipped?: string;
  /**
   * Files that failed during this run (parse error / unreadable, or the
   * per-file ingest threw) — populated by ingestAll() so a partial failure
   * shows up in the aggregate summary instead of being silently absorbed as
   * a normal 0-row file. Always present (empty array = nothing failed) so
   * callers don't need an existence check.
   */
  failed_files: { path: string; error: string }[];
}

function extractDomain(url: string): string | null {
  try {
    const u = new URL(url);
    if (!u.hostname) return null;
    let host = u.hostname.toLowerCase();
    if (host.startsWith("www.")) host = host.slice(4);
    return host;
  } catch {
    // invalid URL (new URL throws TypeError): treat as no host
    return null;
  }
}

/** Parse a Takeout Chrome History JSON object. Tolerates missing / null
 *  `Browser History` and silently skips malformed entries. */
export function parseChromeTakeoutHistory(parsed: unknown): ParsedTakeoutVisit[] {
  if (!parsed || typeof parsed !== "object") return [];
  const file = parsed as TakeoutHistoryFile;
  const raw = file["Browser History"];
  if (!Array.isArray(raw)) return [];

  const out: ParsedTakeoutVisit[] = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const url = typeof e.url === "string" ? e.url : "";
    if (!url) continue;
    const timeUsec =
      typeof e.time_usec === "number" ? e.time_usec : typeof e.time_usec === "string" ? Number(e.time_usec) : 0;
    if (!Number.isFinite(timeUsec) || timeUsec <= 0) continue;
    const domain = extractDomain(url);
    if (!domain) continue;
    const title = typeof e.title === "string" && e.title.length > 0 ? e.title : null;
    const clientId = typeof e.client_id === "string" && e.client_id.length > 0 ? e.client_id : null;
    out.push({ url, domain, title, timeUsec, clientId });
  }
  return out;
}

const STAGE_COLUMNS = [
  ["ord", "BIGINT"],
  ["id", "VARCHAR"],
  ["url", "VARCHAR"],
  ["domain", "VARCHAR"],
  ["title", "VARCHAR"],
  ["secs", "DOUBLE"],
  ["cid", "VARCHAR"],
] as const;

// One upsert for the whole file from the staged rows (Db.stageRows).
// - Upsert, not INSERT OR REPLACE: a replace deletes and re-inserts the row in
//   every index (PK, visit_time, domain) and is what bloated events.db. Every
//   new export repeats the whole older history, so most rows conflict. The id
//   fixes visit_time and the url fixes domain, so only title and client id can
//   change; updating just those is in place and touches no index.
// - One row per id (the last one in the file wins, as the old per-row
//   REPLACE did): DuckDB refuses to update the same row twice in one statement.
// - visit_time: to_timestamp returns TIMESTAMPTZ; "AT TIME ZONE 'UTC'" keeps
//   UTC clock components (the rest of the system reads visit_time as UTC).
const UPSERT_STAGED_VISITS_SQL = `INSERT INTO chrome_visits
   (id, source, url, domain, title, visit_time, visit_duration_sec, transition, from_visit_id, originator_cache_guid)
 SELECT id, 'takeout', url, domain, title,
        (to_timestamp(secs) AT TIME ZONE 'UTC')::TIMESTAMP,
        0, 0, 0, cid
   FROM takeout_visits_stage
 QUALIFY row_number() OVER (PARTITION BY id ORDER BY ord DESC) = 1
 ON CONFLICT (id) DO UPDATE SET
   title = excluded.title,
   originator_cache_guid = excluded.originator_cache_guid`;

export async function ingestChromeTakeoutFile(db: Db, path: string): Promise<ChromeTakeoutSummary> {
  const summary: ChromeTakeoutSummary = {
    source_files: [path],
    entries_read: 0,
    entries_skipped: 0,
    rows_inserted: 0,
    failed_files: [],
  };
  await db.initSchema();
  let raw: unknown;
  let sha: string;
  try {
    const text = readFileSync(path, "utf8");
    sha = sha256Of(text);
    if (await alreadyIngested(db, "ChromeTakeoutIngest", sha)) {
      return { ...summary, source_files: [], files_unchanged: 1 };
    }
    raw = JSON.parse(text);
  } catch (err) {
    await logFailure("ChromeTakeoutIngest", err, { path });
    summary.skipped = `parse error in ${path}`;
    return summary;
  }
  const rows = parseChromeTakeoutHistory(raw);
  summary.entries_read = rows.length;

  // Bulk path: stage every row with the appender, then one upsert, in one
  // transaction. If it throws, nothing from this file is committed,
  // summary.rows_inserted is never set, and the caller (ingestAll) records
  // the file as failed and continues to the next one.
  await db.stageRows(
    "takeout_visits_stage",
    STAGE_COLUMNS,
    rows.map((r, ord) => [ord, `takeout:${r.timeUsec}`, r.url, r.domain, r.title, r.timeUsec / 1_000_000, r.clientId ?? ""]),
  );
  try {
    await db.transaction(async () => {
      await db.run(UPSERT_STAGED_VISITS_SQL);
    });
  } finally {
    await db.run(`DROP TABLE IF EXISTS takeout_visits_stage`);
  }
  await recordIngested(db, "ChromeTakeoutIngest", sha, path, rows.length);
  summary.rows_inserted = rows.length;
  return summary;
}

function ensureExtracted(zipPath: string): string {
  const target = join(TAKEOUT_EXTRACTED, basename(zipPath, ".zip"));
  if (existsSync(target)) return target;
  mkdirSync(target, { recursive: true });
  const proc = Bun.spawnSync({ cmd: ["unzip", "-q", "-o", zipPath, "-d", target], stderr: "pipe" });
  if (proc.exitCode !== 0) {
    throw new Error(`unzip failed for ${zipPath}: ${proc.stderr.toString().slice(0, 500)}`);
  }
  return target;
}

function findHistoryJsonUnder(dir: string): string[] {
  const out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    const full = join(dir, name);
    let st: Stats;
    try {
      st = statSync(full);
    } catch {
      // entry vanished or is unreadable between readdir and stat: skip it
      continue;
    }
    if (st.isDirectory()) {
      out.push(...findHistoryJsonUnder(full));
    } else if (name === "History.json") {
      out.push(full);
    }
  }
  return out;
}

function discoverHistoryPaths(): string[] {
  if (!existsSync(TAKEOUT_INBOX)) return [];
  const out: string[] = [];
  for (const name of readdirSync(TAKEOUT_INBOX)) {
    const full = join(TAKEOUT_INBOX, name);
    let st: Stats;
    try {
      st = statSync(full);
    } catch {
      // entry vanished or is unreadable between readdir and stat: skip it
      continue;
    }
    if (st.isDirectory()) {
      out.push(...findHistoryJsonUnder(full));
    } else if (name.toLowerCase().endsWith(".zip")) {
      out.push(...findHistoryJsonUnder(ensureExtracted(full)));
    }
  }
  return out;
}

/**
 * Ingest every discovered Takeout History.json. `paths` and `ingestFileFn`
 * are injectable (default: real discovery / real per-file ingest) purely for
 * testability — see ChromeTakeoutIngest.test.ts.
 *
 * Per-file isolation (L1 item 4): a crash/throw on file N of M must NOT
 * silently skip files N+1..M. Each file's ingest is individually try/catch'd
 * — a throw is breadcrumbed (logFailure) and recorded in `failed_files`, and
 * the loop continues. A file that returns a `.skipped` result (parse error /
 * unreadable — already breadcrumbed inside ingestChromeTakeoutFile) is ALSO
 * recorded in `failed_files` rather than silently counted as a normal 0-row
 * file, so a partial failure always shows up in the aggregate summary
 * (main() below turns a non-empty `failed_files` into a non-zero exit code —
 * "fail visibly", not silently).
 */
export async function ingestAll(
  db: Db,
  paths: string[] = discoverHistoryPaths(),
  ingestFileFn: (db: Db, path: string) => Promise<ChromeTakeoutSummary> = ingestChromeTakeoutFile,
): Promise<ChromeTakeoutSummary> {
  const summary: ChromeTakeoutSummary = {
    source_files: [],
    entries_read: 0,
    entries_skipped: 0,
    rows_inserted: 0,
    files_unchanged: 0,
    failed_files: [],
  };
  await db.initSchema();
  if (paths.length === 0) {
    return { ...summary, skipped: `no Chrome/History.json under ${TAKEOUT_INBOX}` };
  }
  for (const p of paths) {
    try {
      const sub = await ingestFileFn(db, p);
      if (sub.skipped) {
        summary.failed_files.push({ path: p, error: sub.skipped });
        continue;
      }
      summary.source_files.push(...sub.source_files);
      summary.entries_read += sub.entries_read;
      summary.entries_skipped += sub.entries_skipped;
      summary.rows_inserted += sub.rows_inserted;
      summary.files_unchanged = (summary.files_unchanged ?? 0) + (sub.files_unchanged ?? 0);
    } catch (err) {
      await logFailure("ChromeTakeoutIngest", err, { path: p });
      summary.failed_files.push({ path: p, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return summary;
}

async function main(): Promise<void> {
  const db = await Db.open();
  try {
    const summary = await ingestAll(db);
    if (summary.skipped) {
      console.log(`[SKIP] ChromeTakeoutIngest: ${summary.skipped}`);
    } else {
      console.log(
        `ChromeTakeoutIngest: ${summary.rows_inserted}/${summary.entries_read} visits from ${summary.source_files.length} file(s); ${summary.files_unchanged ?? 0} unchanged file(s) skipped`,
      );
    }
    if (summary.failed_files.length > 0) {
      console.error(
        `[DEGRADED] ChromeTakeoutIngest: ${summary.failed_files.length} file(s) failed: ` +
          summary.failed_files.map((f) => `${f.path} (${f.error})`).join("; "),
      );
      // Mark the run degraded without cutting the finally block short —
      // process.exitCode lets the event loop drain (db.close() below still
      // runs) and the process exits with this code once main() returns.
      process.exitCode = 1;
    }
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`[ChromeTakeoutIngest] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
