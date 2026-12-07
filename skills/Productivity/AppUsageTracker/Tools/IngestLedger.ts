/**
 * IngestLedger.ts — remembers which Takeout files a tool has already ingested,
 * by content hash, in the `ingested_files` table.
 *
 * WHY: the Takeout inbox keeps every export forever, and ChromeTakeoutIngest +
 * YouTubeIngest used to re-parse and re-write every file every night. On the
 * 8.9 GB events.db that took 270-900 s per step and hit the nightly budgets
 * (rc 124, 11-14..12-04). A file whose bytes were ingested before cannot add
 * anything, so it is skipped. Keyed by content, not path: the inbox holds
 * byte-identical "(1).zip" duplicates, and a re-extracted file keeps its hash.
 */

import { readFileSync } from "node:fs";
import type { Db } from "./Db.ts";

export type LedgerTool = "ChromeTakeoutIngest" | "YouTubeIngest";

export function sha256Of(content: string | Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(content).digest("hex");
}

export function sha256File(path: string): string {
  return sha256Of(readFileSync(path));
}

export async function alreadyIngested(db: Db, tool: LedgerTool, sha256: string): Promise<boolean> {
  const row = await db.queryRow<{ n: number | bigint }>(
    `SELECT COUNT(*) AS n FROM ingested_files WHERE tool = $tool AND sha256 = $sha`,
    { tool, sha: sha256 },
  );
  return Number(row?.n ?? 0) > 0;
}

/** Record a file only AFTER its rows are committed: a run that dies mid-file
 *  leaves no ledger row, so the next run ingests the file again. */
export async function recordIngested(
  db: Db,
  tool: LedgerTool,
  sha256: string,
  path: string,
  rows: number,
): Promise<void> {
  await db.run(
    `INSERT INTO ingested_files (tool, sha256, path, rows, ingested_at)
     VALUES ($tool, $sha, $path, $rows, NOW())
     ON CONFLICT (tool, sha256) DO NOTHING`,
    { tool, sha: sha256, path, rows },
  );
}
