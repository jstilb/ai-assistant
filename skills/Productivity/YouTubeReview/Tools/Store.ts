/**
 * Store.ts — where YouTubeReview keeps its state and the files Jm reviews.
 *
 * Root: MEMORY/LEARNING/YOUTUBE/ (override: YOUTUBE_REVIEW_DIR, for tests)
 *   ledger.json                   one record per playlist video (what was done)
 *   REVIEW.md                     the review queue: every Kaya lesson still waiting for Jm
 *   <YYYY-MM>/<date>_<videoId>.md one learning note per video (summary + lessons)
 *   cache/transcripts/<id>.json   transcripts (gitignored: MEMORY/**\/cache/)
 *
 * The ledger is the only state. REVIEW.md and the notes are rendered from it,
 * so they can always be rebuilt.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { memPath } from "../../../../lib/core/MemoryPaths.ts";
import type { Transcript, TranscriptSegment } from "./Transcript.ts";

export function reviewRoot(): string {
  return process.env.YOUTUBE_REVIEW_DIR ?? memPath("LEARNING", "YOUTUBE");
}

export const paths = {
  ledger: () => join(reviewRoot(), "ledger.json"),
  review: () => join(reviewRoot(), "REVIEW.md"),
  transcript: (videoId: string) => join(reviewRoot(), "cache", "transcripts", `${videoId}.json`),
  note: (videoId: string, isoDate: string) => join(reviewRoot(), isoDate.slice(0, 7), `${isoDate.slice(0, 10)}_${videoId}.md`),
};

// ---------------------------------------------------------------------------
// Ledger schema
// ---------------------------------------------------------------------------

export const Decision = z.enum(["pending", "accepted", "rejected", "later"]);
export type Decision = z.infer<typeof Decision>;

export const LessonRecord = z.object({
  id: z.string(),
  title: z.string(),
  lesson: z.string(),
  change: z.string(),
  area: z.string(),
  priority: z.enum(["high", "medium", "low"]),
  quote: z.string(),
  quoteVerified: z.boolean(),
  /** Seconds into the video where the quote starts, when found. */
  quoteAtSec: z.number().nullable(),
  decision: Decision,
  decidedAt: z.string().nullable(),
  decisionNote: z.string().nullable(),
  taskId: z.string().nullable(),
});
export type LessonRecord = z.infer<typeof LessonRecord>;

export const VideoRecord = z.object({
  videoId: z.string(),
  title: z.string(),
  channel: z.string(),
  addedAt: z.string(),
  firstSeenAt: z.string(),
  /** False once the video left the playlist (kept: its lessons may still be in review). */
  inPlaylist: z.boolean(),
  transcript: z.object({
    status: z.enum(["none-yet", "ok", "no-captions", "error"]),
    lang: z.string().nullable(),
    kind: z.string().nullable(),
    words: z.number().nullable(),
    error: z.string().nullable(),
    attempts: z.number(),
    at: z.string().nullable(),
  }),
  kaya: z.object({
    status: z.enum(["none-yet", "done", "error"]),
    verdict: z.enum(["lessons", "none"]).nullable(),
    summary: z.string().nullable(),
    noneReason: z.string().nullable(),
    error: z.string().nullable(),
    attempts: z.number(),
    at: z.string().nullable(),
    note: z.string().nullable(),
    lessons: z.array(LessonRecord),
  }),
});
export type VideoRecord = z.infer<typeof VideoRecord>;

export const Ledger = z.object({
  version: z.literal(1),
  playlist: z.object({ id: z.string(), title: z.string() }).nullable(),
  lastSyncAt: z.string().nullable(),
  videos: z.record(z.string(), VideoRecord),
});
export type Ledger = z.infer<typeof Ledger>;

export function emptyLedger(): Ledger {
  return { version: 1, playlist: null, lastSyncAt: null, videos: {} };
}

export function newVideoRecord(v: { videoId: string; title: string; channel: string; addedAt: string }, now: string): VideoRecord {
  return {
    ...v,
    firstSeenAt: now,
    inPlaylist: true,
    transcript: { status: "none-yet", lang: null, kind: null, words: null, error: null, attempts: 0, at: null },
    kaya: { status: "none-yet", verdict: null, summary: null, noneReason: null, error: null, attempts: 0, at: null, note: null, lessons: [] },
  };
}

function atomicWrite(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

/** Missing file → empty ledger. A broken file fails loud (never silently reset: decisions live here). */
export function loadLedger(): Ledger {
  const p = paths.ledger();
  if (!existsSync(p)) return emptyLedger();
  return Ledger.parse(JSON.parse(readFileSync(p, "utf8")));
}

export function saveLedger(ledger: Ledger): void {
  atomicWrite(paths.ledger(), `${JSON.stringify(Ledger.parse(ledger), null, 2)}\n`);
}

export function saveTranscript(t: Transcript): void {
  atomicWrite(paths.transcript(t.videoId), JSON.stringify(t));
}

export function loadTranscript(videoId: string): Transcript | null {
  const p = paths.transcript(videoId);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as Transcript;
}

// ---------------------------------------------------------------------------
// Quote check: the model's evidence must be in the transcript
// ---------------------------------------------------------------------------

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Finds the quote in the transcript (case, punctuation and spacing ignored).
 * Returns found=false when the words are not there in that order: the review
 * shows such a lesson as "quote not found", so a made-up quote is visible.
 */
export function locateQuote(quote: string, segments: TranscriptSegment[]): { found: boolean; atSec: number | null } {
  const q = norm(quote);
  if (q.split(" ").length < 4) return { found: false, atSec: null };
  let full = "";
  const starts: { offset: number; ms: number }[] = [];
  for (const seg of segments) {
    const n = norm(seg.text);
    if (!n) continue;
    if (full) full += " ";
    starts.push({ offset: full.length, ms: seg.ms });
    full += n;
  }
  const idx = full.indexOf(q);
  if (idx === -1) return { found: false, atSec: null };
  let ms = 0;
  for (const s of starts) {
    if (s.offset <= idx) ms = s.ms;
    else break;
  }
  return { found: true, atSec: Math.floor(ms / 1000) };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function videoUrl(videoId: string, atSec?: number | null): string {
  return `https://www.youtube.com/watch?v=${videoId}${atSec ? `&t=${atSec}s` : ""}`;
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function lessonBlock(l: LessonRecord, videoId: string): string {
  const evidence = l.quoteVerified
    ? `> "${oneLine(l.quote)}" — [at ${fmtTime(l.quoteAtSec)}](${videoUrl(videoId, l.quoteAtSec)})`
    : `> "${oneLine(l.quote)}" — ⚠ quote not found in the transcript; check the video before acting`;
  const status =
    l.decision === "pending"
      ? "waiting for review"
      : `${l.decision}${l.decidedAt ? ` ${l.decidedAt.slice(0, 10)}` : ""}${l.taskId ? ` → task ${l.taskId}` : ""}${l.decisionNote ? ` — ${oneLine(l.decisionNote)}` : ""}`;
  return [
    `### ${l.title}`,
    "",
    `- **Id:** \`${l.id}\` · **Priority:** ${l.priority} · **Area:** ${l.area} · **Status:** ${status}`,
    `- **Lesson:** ${oneLine(l.lesson)}`,
    `- **Change to Kaya:** ${oneLine(l.change)}`,
    "",
    evidence,
    "",
  ].join("\n");
}

function fmtTime(sec: number | null): string {
  if (sec === null) return "0:00";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** The per-video learning note (MEMORY/LEARNING convention: frontmatter + summary). */
export function renderNote(v: VideoRecord): string {
  const pending = v.kaya.lessons.filter((l) => l.decision === "pending").length;
  const fm = [
    "---",
    "capture_type: LEARNING",
    "category: YOUTUBE",
    `timestamp: ${v.kaya.at ?? ""}`,
    `video_id: ${v.videoId}`,
    `video_title: ${JSON.stringify(v.title)}`,
    `channel: ${JSON.stringify(v.channel)}`,
    `source: YouTube playlist "Review Videos"`,
    `review_status: ${v.kaya.verdict === "none" ? "nothing-for-kaya" : pending ? "pending" : "reviewed"}`,
    "tags: [youtube-review, kaya-lessons]",
    "---",
    "",
  ];
  const body = [
    `# ${v.title}`,
    "",
    `**Video:** [${v.title}](${videoUrl(v.videoId)}) — ${v.channel}`,
    `**Added to the playlist:** ${v.addedAt.slice(0, 10)} · **Read:** ${(v.kaya.at ?? "").slice(0, 10)} · **Transcript:** ${v.transcript.words ?? "?"} words (${v.transcript.kind ?? "?"} captions)`,
    "",
    "## What the video says",
    "",
    oneLine(v.kaya.summary ?? ""),
    "",
  ];
  if (v.kaya.verdict === "none") {
    body.push("## Lessons for Kaya", "", `None. ${oneLine(v.kaya.noneReason ?? "")}`, "");
  } else {
    body.push("## Lessons for Kaya", "", ...v.kaya.lessons.map((l) => lessonBlock(l, v.videoId)));
  }
  body.push("---", "", "*Written by YouTubeReview (skills/Productivity/YouTubeReview). Review: `bun ~/.claude/skills/Productivity/YouTubeReview/Tools/YouTubeReview.ts review`*", "");
  return [...fm, ...body].join("\n");
}

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

/** REVIEW.md: every lesson still waiting, high priority first, plus a short record of what was decided. */
export function renderReview(ledger: Ledger, now: string): string {
  const videos = Object.values(ledger.videos);
  const pending = videos
    .flatMap((v) => v.kaya.lessons.filter((l) => l.decision === "pending" || l.decision === "later").map((l) => ({ v, l })))
    .sort((a, b) => PRIORITY_ORDER[a.l.priority] - PRIORITY_ORDER[b.l.priority] || a.v.addedAt.localeCompare(b.v.addedAt));
  const decided = videos
    .flatMap((v) => v.kaya.lessons.filter((l) => l.decision === "accepted" || l.decision === "rejected").map((l) => ({ v, l })))
    .sort((a, b) => (b.l.decidedAt ?? "").localeCompare(a.l.decidedAt ?? ""));
  const none = videos.filter((v) => v.kaya.verdict === "none");
  const waiting = videos.filter((v) => v.kaya.status !== "done");

  const out: string[] = [
    "---",
    "capture_type: LEARNING_REVIEW",
    "category: YOUTUBE",
    `updated: ${now}`,
    `pending: ${pending.length}`,
    "---",
    "",
    "# Kaya lessons from your YouTube Review playlist",
    "",
    pending.length
      ? `${pending.length} lesson${pending.length === 1 ? "" : "s"} to review. For each one: accept (Kaya makes a task to change itself), reject, or later.`
      : "Nothing to review. New videos in the playlist show up here after the next sync.",
    "",
    "Decide in chat (\"review my YouTube lessons\") or run:",
    "`bun ~/.claude/skills/Productivity/YouTubeReview/Tools/YouTubeReview.ts decide <id> accept|reject|later [--note \"...\"]`",
    "",
  ];
  if (pending.length) {
    out.push("## To review", "");
    for (const { v, l } of pending) {
      out.push(lessonBlock(l, v.videoId).replace(/^### (.*)$/m, `### ${l.title}\n\nFrom [${oneLine(v.title)}](${videoUrl(v.videoId)}) — ${v.channel}`));
    }
  }
  if (decided.length) {
    out.push("## Decided", "");
    for (const { v, l } of decided) {
      out.push(`- \`${l.id}\` ${l.decision}${l.taskId ? ` → task ${l.taskId}` : ""}: ${l.title} (${oneLine(v.title)})`);
    }
    out.push("");
  }
  if (none.length) {
    out.push("## Videos with nothing for Kaya", "");
    for (const v of none) out.push(`- [${oneLine(v.title)}](${videoUrl(v.videoId)}): ${oneLine(v.kaya.noneReason ?? "")}`);
    out.push("");
  }
  if (waiting.length) {
    out.push("## Not read yet", "");
    for (const v of waiting) {
      const why =
        v.transcript.status === "no-captions"
          ? "no captions on YouTube"
          : v.transcript.status === "error"
            ? `transcript failed (${v.transcript.error ?? "?"}); retried next sync`
            : v.kaya.status === "error"
              ? `reading failed (${v.kaya.error ?? "?"}); retried next sync`
              : "waiting for the next sync";
      out.push(`- [${oneLine(v.title)}](${videoUrl(v.videoId)}): ${why}`);
    }
    out.push("");
  }
  return out.join("\n");
}

export function writeNote(v: VideoRecord): string {
  const p = paths.note(v.videoId, v.kaya.at ?? new Date().toISOString());
  atomicWrite(p, renderNote(v));
  return p;
}

export function writeReview(ledger: Ledger, now: string): string {
  atomicWrite(paths.review(), renderReview(ledger, now));
  return paths.review();
}
