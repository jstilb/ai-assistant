/**
 * AWPoller.test.ts — verifies AWPoller against a mock AW REST server.
 *
 * Spins up Bun.serve() on a random port returning the fixture in
 * `tests/fixtures/sample-aw-events.json`, then calls pollDevice() directly
 * (no subprocess) and asserts events landed in DuckDB.
 */

import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "bun";

// KAYA_HOME isolation — set BEFORE any import that reads it. The
// "cursor-poison guard" test below deliberately triggers pollDevice's real
// logFailure("AWPoller", ...) call, which routes through FailureLog's
// hermetic-write guard (assertNotLiveHomeUnderTest) and throws if KAYA_HOME
// still resolves to the live ~/.claude home under NODE_ENV=test. Pinning it
// to a mkdtemp dir here (same idiom as PipelineDB.test.ts) sandboxes that
// write instead of hitting the live failure-log.jsonl.
const KAYA_HOME_TMP = mkdtempSync(join(tmpdir(), "aw-poller-kayahome-"));
process.env.KAYA_HOME = KAYA_HOME_TMP;

import { Db } from "../Tools/Db.ts";
import { pollDevice } from "../Tools/AWPoller.ts";
import { defined } from "../../../../lib/test/defined.ts";

const TMP = mkdtempSync(join(tmpdir(), "aw-poller-test-"));
const DB_PATH = join(TMP, "events.db");
const FIXTURE = JSON.parse(readFileSync(join(import.meta.dir, "fixtures", "sample-aw-events.json"), "utf8")) as {
  buckets: Record<string, unknown>;
  events: Record<string, unknown[]>;
};

let server: Server<undefined>;
let db: Db;
let mockUrl: string;

beforeAll(async () => {
  server = Bun.serve({
    port: 0, // random
    hostname: "127.0.0.1",
    fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === "/api/0/info") {
        return Response.json({ hostname: "test-host", version: "v0.13.x" });
      }
      if (u.pathname === "/api/0/buckets/") {
        return Response.json(FIXTURE.buckets);
      }
      const m = u.pathname.match(/^\/api\/0\/buckets\/([^/]+)\/events$/);
      if (m) {
        const bucketId = decodeURIComponent(defined(m[1]));
        const events = FIXTURE.events[bucketId] ?? [];
        return Response.json(events);
      }
      return new Response("not found", { status: 404 });
    },
  });
  mockUrl = `http://127.0.0.1:${server.port}`;
  db = await Db.open(DB_PATH);
  await db.initSchema();
});

afterAll(() => {
  if (db) db.close();
  if (server) server.stop();
  rmSync(TMP, { recursive: true, force: true });
  rmSync(KAYA_HOME_TMP, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.run("DELETE FROM events");
  await db.run("DELETE FROM sync_state");
});

test("pollDevice ingests all events from mock server", async () => {
  const result = await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);
  expect(result.ok).toBe(true);
  expect(result.buckets).toBe(4);
  // Fixture totals: 2 (window) + 3 (afk) + 3 (android) + 2 (web) = 10 events
  expect(result.events_inserted).toBe(10);

  const count = await db.queryRow<{ n: number | bigint }>(`SELECT COUNT(*) AS n FROM events`);
  expect(Number(count!.n)).toBe(10);
});

test("dry-run does not write events", async () => {
  const result = await pollDevice({ name: "phone", baseUrl: mockUrl }, db, true);
  expect(result.ok).toBe(true);
  expect(result.events_fetched).toBe(10);
  expect(result.events_inserted).toBe(0);

  const count = await db.queryRow<{ n: number | bigint }>(`SELECT COUNT(*) AS n FROM events`);
  expect(Number(count!.n)).toBe(0);
});

test("re-poll is idempotent (upsert on the id PK)", async () => {
  await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);
  await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);

  const count = await db.queryRow<{ n: number | bigint }>(`SELECT COUNT(*) AS n FROM events`);
  expect(Number(count!.n)).toBe(10); // not 20
});

test("placeholder Tailscale IP is skipped (not an error)", async () => {
  const result = await pollDevice({ name: "phone", baseUrl: "http://100.0.0.0:5600" }, db, false);
  expect(result.ok).toBe(true);
  expect(result.skipped).toBeDefined();
  expect(result.events_inserted).toBe(0);
});

test("event PK encodes device:bucket:event_id (cross-device unique)", async () => {
  await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);

  const ids = await db.queryAll<{ id: string }>(`SELECT id FROM events ORDER BY id`);
  expect(ids[0]?.id.startsWith("phone:")).toBe(true);
  // Spot check unique id format: "phone:<bucketId>:<eventId>"
  const sample = ids.find((r) => r.id.includes("aw-watcher-window_test-host"));
  expect(sample).toBeDefined();
});

test("cursor-poison guard: future cursor is reset to MAX(events.ts_start)", async () => {
  // Seed events + a normal cursor first.
  await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);

  // Now poison the cursor for one bucket to a year in the future, mimicking
  // the TZ-drift incident's end state.
  await db.run(
    `UPDATE sync_state SET last_event_ts = '2099-01-01 00:00:00'::TIMESTAMP
      WHERE device = 'phone' AND bucket = 'aw-watcher-window_test-host'`,
  );

  // Poll again. The guard should detect the future cursor, reset it to the
  // newest event we have for that bucket, then proceed.
  await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);

  const after = await db.queryRow<{ iso: string | null }>(
    `SELECT strftime(last_event_ts, '%Y-%m-%dT%H:%M:%S.%fZ') AS iso
       FROM sync_state
      WHERE device = 'phone' AND bucket = 'aw-watcher-window_test-host'`,
  );
  // Reset target = MAX(events.ts_start) for this bucket. We don't pin the
  // exact value (depends on fixture) — just assert it isn't the 2099 poison.
  expect(after?.iso).not.toBeNull();
  expect(after!.iso!.startsWith("2099-")).toBe(false);
});

test("stale bucket skip: server-side bucket idle > 7 days is not polled", async () => {
  // Spin a one-off mock server returning one fresh + one stale bucket.
  const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000).toISOString();
  const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
  let eventsEndpointHits = 0;

  const localServer = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === "/api/0/info") return Response.json({ hostname: "x", version: "v0.13" });
      if (u.pathname === "/api/0/buckets/") {
        return Response.json({
          "aw-watcher-fresh": {
            id: "aw-watcher-fresh",
            type: "currentwindow",
            client: "x",
            hostname: "x",
            last_updated: oneHourAgo,
          },
          "aw-watcher-stale": {
            id: "aw-watcher-stale",
            type: "currentwindow",
            client: "x",
            hostname: "x",
            last_updated: eightDaysAgo,
          },
        });
      }
      if (u.pathname.startsWith("/api/0/buckets/")) {
        eventsEndpointHits++;
        const bucket = decodeURIComponent(defined(u.pathname.split("/")[4]));
        // Either bucket: return one event so we can tell what was actually polled.
        if (bucket === "aw-watcher-fresh") {
          return Response.json([{ id: 1, timestamp: oneHourAgo, duration: 60, data: { app: "x" } }]);
        }
        return Response.json([]);
      }
      return new Response("not found", { status: 404 });
    },
  });

  try {
    const localDb = await Db.open(join(TMP, "stale-test.db"));
    await localDb.initSchema();
    const r = await pollDevice({ name: "phone", baseUrl: `http://127.0.0.1:${localServer.port}` }, localDb, false);
    expect(r.ok).toBe(true);
    // The stale bucket should not have triggered an events fetch.
    expect(eventsEndpointHits).toBe(1);
    expect(r.events_inserted).toBe(1);
    localDb.close();
  } finally {
    localServer.stop();
  }
});

test("cursor is stable across empty polls — no TZ drift on round-trip", async () => {
  // Regression for the 2026-05-14 incident where DuckDB TIMESTAMP →
  // DuckDBTimestampValue → `new Date(...)` treated the naive value as LOCAL,
  // adding the host TZ offset on every poll. Within a few days of empty
  // polls cursors drifted months into the future and pollers stopped seeing
  // any events. The fix is to read the cursor as a UTC ISO string via
  // strftime and to UPDATE only last_sync_ok on empty polls.

  // First poll lands events; cursor should be set to the newest fixture ts.
  await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);

  const initial = await db.queryRow<{ iso: string | null }>(
    `SELECT strftime(MAX(last_event_ts), '%Y-%m-%dT%H:%M:%S.%fZ') AS iso
       FROM sync_state WHERE device = 'phone' AND bucket != '_poll_'`,
  );
  expect(initial?.iso).not.toBeNull();
  const initialCursor = initial!.iso!;

  // Now poll 5 more times. The mock returns the same fixture each time
  // (it doesn't filter by ?start=), so events are re-inserted via PK REPLACE
  // — but the cursor must not advance past the fixture's newest event.
  // If the TZ round-trip bug ever reappears, the cursor would silently shift
  // by the host's TZ offset each loop and this assertion would fail.
  for (let i = 0; i < 5; i++) {
    await pollDevice({ name: "phone", baseUrl: mockUrl }, db, false);
  }

  const after = await db.queryRow<{ iso: string | null }>(
    `SELECT strftime(MAX(last_event_ts), '%Y-%m-%dT%H:%M:%S.%fZ') AS iso
       FROM sync_state WHERE device = 'phone' AND bucket != '_poll_'`,
  );
  expect(after?.iso).toBe(initialCursor);
});

test("re-poll updates a grown event in place (aw-server heartbeat merge)", async () => {
  // aw-server merges heartbeats into the newest event, so the same id comes
  // back with a longer duration. The upsert must keep one row and take the
  // new duration — without a delete + re-insert in the indexes.
  const id = 7;
  const timestamp = "2026-12-04T06:44:11.806000+00:00";
  let duration = 10;
  const local = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req) {
      const u = new URL(req.url);
      if (u.pathname === "/api/0/buckets/") {
        return Response.json({ "aw-watcher-web-chrome": { id: "aw-watcher-web-chrome", type: "web.tab.current" } });
      }
      return Response.json([{ id, timestamp, duration, data: { url: "https://example.com", title: "t" } }]);
    },
  });
  try {
    const dev = { name: "mac" as const, baseUrl: `http://127.0.0.1:${local.port}` };
    await pollDevice(dev, db, false);
    duration = 11730.3;
    await pollDevice(dev, db, false);
    const rows = await db.queryAll<{ duration_sec: number }>(`SELECT duration_sec FROM events WHERE device = 'mac'`);
    expect(rows.length).toBe(1);
    expect(rows[0]?.duration_sec).toBe(11730.3);
  } finally {
    local.stop();
  }
});

test("schema: events carries no secondary index (only the PK)", async () => {
  // idx_events_device_ts lost entries and crashed the next write to the
  // row; the planner never used either index. initSchema must leave none.
  const idx = await db.queryAll<{ index_name: string }>(
    `SELECT index_name FROM duckdb_indexes() WHERE table_name = 'events'`,
  );
  expect(idx).toEqual([]);
});

test("initSchema drops the retired events indexes even if old code re-created them", async () => {
  const dir = mkdtempSync(join(tmpdir(), "aw-poller-v3-"));
  const path = join(dir, "events.db");
  try {
    const old = await Db.open(path);
    await old.initSchema();
    await old.run(`CREATE INDEX idx_events_device_ts ON events(device, ts_start)`);
    await old.run(`CREATE INDEX idx_events_app ON events(app)`);
    old.close();

    const reopened = await Db.open(path);
    await reopened.initSchema();
    const idx = await reopened.queryAll(`SELECT index_name FROM duckdb_indexes() WHERE table_name = 'events'`);
    reopened.close();
    expect(idx).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- CLI exit code: a device fetch failure must fail the process ---

const AW_POLLER = join(import.meta.dir, "..", "Tools", "AWPoller.ts");

// Async spawn, not spawnSync: the mock servers run in this process, and a
// blocked event loop would leave them unable to answer.
async function runPollerCli(macUrl: string, extraEnv: Record<string, string> = {}) {
  const home = mkdtempSync(join(tmpdir(), "aw-poller-cli-"));
  try {
    const proc = Bun.spawn({
      cmd: [process.execPath, "run", AW_POLLER, "--device=mac"],
      env: { ...process.env, HOME: home, KAYA_HOME: home, AW_MAC_URL: macUrl, ...extraEnv },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { code, out: out + err };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test("CLI exits non-zero when aw-server is down (connection refused)", async () => {
  // Grab a free port, then close it so nothing listens there.
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") });
  const port = probe.port;
  probe.stop(true);
  const r = await runPollerCli(`http://127.0.0.1:${port}`);
  expect(r.out).toContain("[ERR] mac");
  expect(r.code).not.toBe(0);
});

test("CLI exits non-zero when aw-server does not answer before the timeout", async () => {
  const hung = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: () => new Promise<Response>(() => {}), // never answers
  });
  try {
    const r = await runPollerCli(`http://127.0.0.1:${hung.port}`, { AW_FETCH_TIMEOUT_MS: "300" });
    expect(r.out).toContain("[ERR] mac: timed out after 300 ms");
    expect(r.code).not.toBe(0);
  } finally {
    hung.stop(true);
  }
});

test("CLI exits 0 when the Mac poll succeeds", async () => {
  const r = await runPollerCli(mockUrl);
  expect(r.out).toContain("[OK] mac");
  expect(r.code).toBe(0);
});
