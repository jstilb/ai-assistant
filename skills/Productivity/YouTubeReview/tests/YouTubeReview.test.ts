/**
 * YouTubeReview tests — hermetic: playlist, transcripts, the model and the
 * task sink are all stubs; files go to a temp YOUTUBE_REVIEW_DIR.
 */

import { afterEach, beforeEach, expect, test } from "bun:test";
import { defined } from "../../../../lib/test/defined.ts";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseExtraction, buildUserPrompt, MAX_TRANSCRIPT_CHARS, type Extraction } from "../Tools/ExtractLessons.ts";
import { loadLedger, locateQuote, paths } from "../Tools/Store.ts";
import {
  chooseTrack,
  fetchTranscript,
  json3ToSegments,
  NoTranscriptError,
  RateLimitedError,
  type Transcript,
} from "../Tools/Transcript.ts";
import { decide, feed, status, sync, type SyncDeps, type TaskSink } from "../Tools/YouTubeReview.ts";

let dir: string;
const prevDir = process.env.YOUTUBE_REVIEW_DIR;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ytreview-"));
  process.env.YOUTUBE_REVIEW_DIR = dir;
});
afterEach(() => {
  if (prevDir === undefined) delete process.env.YOUTUBE_REVIEW_DIR;
  else process.env.YOUTUBE_REVIEW_DIR = prevDir;
});

// ---------------------------------------------------------------------------
// Transcript
// ---------------------------------------------------------------------------

test("chooseTrack: manual English beats auto; translated auto tracks are never picked", () => {
  const url = (u: string) => [{ ext: "vtt", url: `${u}.vtt` }, { ext: "json3", url: `${u}.json3` }];
  expect(chooseTrack({ subtitles: { "en-US": url("m") }, automatic_captions: { en: url("a") } })).toEqual({ lang: "en-US", kind: "manual", url: "m.json3" });
  expect(chooseTrack({ automatic_captions: { fr: url("fr"), "en-orig": url("o"), en: url("a") } })).toEqual({ lang: "en-orig", kind: "auto", url: "o.json3" });
  expect(chooseTrack({ language: "es", automatic_captions: { "es-orig": url("es"), fr: url("fr") } })).toEqual({ lang: "es-orig", kind: "auto", url: "es.json3" });
  expect(chooseTrack({ language: "de", automatic_captions: { fr: url("fr") } })).toBeNull();
});

test("json3ToSegments drops cue noise and keeps start times", () => {
  const segs = json3ToSegments({
    events: [{ tStartMs: 0, segs: [{ utf8: "[Music]" }] }, { tStartMs: 1500, segs: [{ utf8: "hello " }, { utf8: "world\n" }] }, { tStartMs: 3000 }],
  });
  expect(segs).toEqual([{ ms: 1500, text: "hello world" }]);
});

test("fetchTranscript: planted transcript wins and YouTube is never asked", async () => {
  writeFileSync(join(dir, "abcdefghijk.txt"), "planted   words here");
  const t = await fetchTranscript("abcdefghijk", {
    transcriptsDir: dir,
    dumpMeta: () => {
      throw new Error("must not call YouTube");
    },
  });
  expect(t.kind).toBe("planted");
  expect(t.text).toBe("planted words here");
});

test("fetchTranscript: backs off on 429, then succeeds; gives up loud after the last delay", async () => {
  const meta = JSON.stringify({ automatic_captions: { en: [{ ext: "json3", url: "u" }] } });
  const slept: number[] = [];
  let calls = 0;
  const t = await fetchTranscript("v1", {
    dumpMeta: () => meta,
    http: async () => (++calls === 1 ? { status: 429, body: "" } : { status: 200, body: JSON.stringify({ events: [{ tStartMs: 0, segs: [{ utf8: "ok text" }] }] }) }),
    sleep: async (ms) => void slept.push(ms),
    backoffMs: [10, 20],
  });
  expect(t.text).toBe("ok text");
  expect(slept).toEqual([10]);

  await expect(
    fetchTranscript("v2", { dumpMeta: () => meta, http: async () => ({ status: 429, body: "" }), sleep: async () => {}, backoffMs: [1, 1] }),
  ).rejects.toBeInstanceOf(RateLimitedError);
});

test("fetchTranscript: no captions → NoTranscriptError", async () => {
  await expect(fetchTranscript("v3", { dumpMeta: () => JSON.stringify({}) })).rejects.toBeInstanceOf(NoTranscriptError);
});

// ---------------------------------------------------------------------------
// Quote check
// ---------------------------------------------------------------------------

test("locateQuote finds the words despite case/punctuation and returns the segment time", () => {
  const segs = [
    { ms: 0, text: "so today we talk about agents" },
    { ms: 61_000, text: "the key idea is to give the agent" },
    { ms: 65_000, text: "a feedback loop it can run itself" },
  ];
  expect(locateQuote("The key idea is: give the agent a feedback loop", segs)).toEqual({ found: false, atSec: null });
  expect(locateQuote("The key idea is to give the agent a FEEDBACK loop!", segs)).toEqual({ found: true, atSec: 61 });
  expect(locateQuote("a made up quote that is not there", segs).found).toBe(false);
});

// ---------------------------------------------------------------------------
// Extraction parsing / prompt
// ---------------------------------------------------------------------------

test("parseExtraction: 'lessons' with an empty list becomes 'none'; bad shape throws", () => {
  expect(parseExtraction({ summary: "s", verdict: "lessons", noneReason: "", lessons: [] }).verdict).toBe("none");
  expect(() => parseExtraction({ verdict: "x" })).toThrow();
});

test("buildUserPrompt cuts very long transcripts", () => {
  const p = buildUserPrompt({ title: "t", channel: "c", description: "", transcript: "x".repeat(MAX_TRANSCRIPT_CHARS + 50), skillIndex: "", telosBrief: "" });
  expect(p).toContain("[…transcript cut]");
});

// ---------------------------------------------------------------------------
// sync → review → decide
// ---------------------------------------------------------------------------

function transcriptOf(videoId: string, text: string): Transcript {
  return { videoId, lang: "en", kind: "auto", segments: [{ ms: 30_000, text }], text };
}

function fakeDeps(over: Partial<SyncDeps> = {}) {
  const tasks: { review: string[]; change: { title: string; description: string }[] } = { review: [], change: [] };
  const sink: TaskSink = {
    upsertReviewTask: (d) => {
      tasks.review.push(d);
      return "t-review";
    },
    createChangeTask: (title, description) => {
      tasks.change.push({ title, description });
      return `t-change-${tasks.change.length}`;
    },
  };
  let extractCalls = 0;
  const deps: SyncDeps = {
    listPlaylist: async () => ({
      playlist: { id: "PL1", title: "Review Videos" },
      items: [
        { videoId: "aaaaaaaaaaa", title: "Agent workflows", channel: "AI Eng", addedAt: "2026-04-24T00:00:00Z", description: "" },
        { videoId: "bbbbbbbbbbb", title: "Interior design", channel: "Speeed", addedAt: "2026-03-15T00:00:00Z", description: "" },
        { videoId: "ccccccccccc", title: "Silent film", channel: "X", addedAt: "2026-05-01T00:00:00Z", description: "" },
      ],
    }),
    fetchTranscript: async (id) => {
      if (id === "ccccccccccc") throw new NoTranscriptError("no captions");
      return transcriptOf(id, id === "aaaaaaaaaaa" ? "always give the coding agent a way to run the tests itself before it reports done" : "buy a rug");
    },
    extract: async (input): Promise<Extraction> => {
      extractCalls++;
      if (input.title === "Interior design") return { summary: "Rooms.", verdict: "none", noneReason: "Nothing about Kaya.", lessons: [] };
      return {
        summary: "Feedback loops for agents.",
        verdict: "lessons",
        noneReason: "",
        lessons: [
          { title: "Agents run their own tests", lesson: "L", change: "Make the executor run tests", area: "Automation/AutonomousWork", priority: "high", quote: "give the coding agent a way to run the tests itself" },
          { title: "Invented", lesson: "L2", change: "C2", area: "hooks", priority: "low", quote: "this sentence was never said in the video" },
        ],
      };
    },
    tasks: sink,
    sleep: async () => {},
    now: () => "2026-11-17T20:00:00.000Z",
    log: () => {},
    ...over,
  };
  return { deps, tasks, extractCalls: () => extractCalls };
}

test("sync: reads new videos, writes notes + REVIEW.md, verifies quotes, surfaces one review task", async () => {
  const { deps, tasks } = fakeDeps();
  const r = await sync({}, deps);
  expect(r.inPlaylist).toBe(3);
  expect(r.newVideos).toBe(3);
  expect(r.read).toBe(2);
  expect(r.lessonsAdded).toBe(2);
  expect(r.nothingForKaya).toBe(1);
  expect(r.failed.map((f) => f.videoId)).toEqual(["ccccccccccc"]);
  expect(r.pending).toBe(2);
  expect(r.reviewTaskId).toBe("t-review");
  expect(tasks.review[0]).toContain("2 lesson(s) for Kaya (1 high priority)");

  const ledger = loadLedger();
  const lessons = defined(ledger.videos.aaaaaaaaaaa).kaya.lessons;
  expect(lessons.map((l) => [l.id, l.quoteVerified, l.quoteAtSec])).toEqual([
    ["yt-aaaaaaaaaaa-1", true, 30],
    ["yt-aaaaaaaaaaa-2", false, null],
  ]);
  expect(defined(ledger.videos.ccccccccccc).transcript.status).toBe("no-captions");

  const review = readFileSync(paths.review(), "utf8");
  expect(review).toContain("2 lessons to review");
  expect(review.indexOf("Agents run their own tests")).toBeLessThan(review.indexOf("Invented")); // high first
  expect(review).toContain("quote not found in the transcript");
  expect(review).toContain("## Videos with nothing for Kaya");
  expect(review).toContain("no captions on YouTube");
  expect(existsSync(defined(defined(ledger.videos.aaaaaaaaaaa).kaya.note))).toBe(true);
  expect(readFileSync(defined(defined(ledger.videos.aaaaaaaaaaa).kaya.note), "utf8")).toContain("review_status: pending");
});

test("sync is idempotent: a second run reads nothing again and adds nothing", async () => {
  const first = fakeDeps();
  await sync({}, first.deps);
  const second = fakeDeps();
  const r = await sync({}, second.deps);
  expect(r.newVideos).toBe(0);
  expect(r.read).toBe(0);
  expect(r.lessonsAdded).toBe(0);
  expect(second.extractCalls()).toBe(0);
  expect(r.pending).toBe(2);
});

test("sync --limit processes oldest first and reports the rest", async () => {
  const { deps } = fakeDeps();
  const r = await sync({ limit: 1 }, deps);
  expect(r.read).toBe(1);
  expect(r.skippedByLimit).toBe(2); // b (oldest) read; a and c wait for the next sync
  expect(loadLedger().videos.bbbbbbbbbbb!.kaya.status).toBe("done");
});

test("decide accept makes a Kaya change task with context; reject/later just record; redo refuses after a decision", async () => {
  const f = fakeDeps();
  await sync({}, f.deps);
  const acc = await decide("yt-aaaaaaaaaaa-1", "accept", { note: "yes, for the executor" }, { tasks: f.deps.tasks, now: () => "2026-11-18T00:00:00Z" });
  expect(acc.taskId).toBe("t-change-1");
  expect(defined(f.tasks.change[0]).title).toBe("Kaya change from YouTube: Agents run their own tests");
  expect(defined(f.tasks.change[0]).description).toContain("WHAT: Make the executor run tests");
  expect(defined(f.tasks.change[0]).description).toContain("https://www.youtube.com/watch?v=aaaaaaaaaaa&t=30s");
  expect(defined(f.tasks.change[0]).description).toContain("yes, for the executor");

  await decide("yt-aaaaaaaaaaa-2", "reject", {}, { tasks: f.deps.tasks });
  expect(f.tasks.change).toHaveLength(1);
  const s = status();
  expect(s.lessons).toEqual({ total: 2, pending: 0, later: 0, accepted: 1, rejected: 1 });
  const review = readFileSync(paths.review(), "utf8");
  expect(review).toContain("Nothing to review");
  expect(review).toContain("accepted → task t-change-1");

  await expect(sync({ redo: "aaaaaaaaaaa" }, fakeDeps().deps)).rejects.toThrow(/decided lessons/);
  await expect(decide("nope", "accept", {}, { tasks: null })).rejects.toThrow(/No lesson/);
});

test("feed lists playlist videos with their transcript file", async () => {
  await sync({}, fakeDeps().deps);
  const rows = feed(null);
  expect(rows.map((r) => [r.videoId, r.transcriptStatus])).toEqual([
    ["bbbbbbbbbbb", "ok"],
    ["aaaaaaaaaaa", "ok"],
    ["ccccccccccc", "no-captions"],
  ]);
  expect(existsSync(defined(defined(rows[0]).transcriptFile))).toBe(true);
  expect(feed("2026-04-01T00:00:00Z").map((r) => r.videoId)).toEqual(["aaaaaaaaaaa", "ccccccccccc"]);
});

test("a video that leaves the playlist keeps its lessons and drops out of the feed", async () => {
  await sync({}, fakeDeps().deps);
  const f = fakeDeps({
    listPlaylist: async () => ({ playlist: { id: "PL1", title: "Review Videos" }, items: [] }),
  });
  await sync({}, f.deps);
  const ledger = loadLedger();
  expect(defined(ledger.videos.aaaaaaaaaaa).inPlaylist).toBe(false);
  expect(defined(ledger.videos.aaaaaaaaaaa).kaya.lessons).toHaveLength(2);
  expect(feed(null)).toEqual([]);
});
