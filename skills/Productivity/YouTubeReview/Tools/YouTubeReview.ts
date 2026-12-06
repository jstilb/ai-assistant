#!/usr/bin/env bun
/**
 * YouTubeReview.ts — Jm's YouTube "Review Videos" playlist → Kaya lessons for review
 * (+ a video/transcript feed for the Learn app's R26 pipeline).
 *
 *   sync    [--playlist "<title>"] [--limit N] [--transcripts-dir <dir>] [--redo <videoId>] [--no-task]
 *           Read the playlist (read only), fetch new transcripts, extract Kaya
 *           lessons, write notes + REVIEW.md, and keep one "review these" task
 *           in "Kaya — Needs Jm" while lessons wait.
 *   status  Counts. Local reads only.
 *   review  [--json]  The lessons waiting for Jm, high priority first.
 *   decide  <lessonId> accept|reject|later [--note "<why>"] [--no-task]
 *           accept → a LucidTasks task in project Kaya to make the change.
 *   feed    [--since <ISO>] [--json]  Playlist videos with their transcript
 *           file, for other consumers (Learn's R26 unit). Local reads only.
 *
 * Never changes the playlist. Never deletes a lesson or a decision.
 */

// cross-skill-allowed: reuse YouTubeCuration's one YouTube OAuth + playlist client (read-only calls)
import { getYouTubeAccessToken } from "../../YouTubeCuration/Tools/YouTubeAuth.ts";
// cross-skill-allowed: reuse YouTubeCuration's one YouTube OAuth + playlist client (read-only calls)
import { findPlaylistByTitle, listPlaylistItemDetails, type PlaylistItemDetail } from "../../YouTubeCuration/Tools/PlaylistClient.ts";
import { extractLessons, type Extraction } from "./ExtractLessons.ts";
import {
  type Ledger,
  type LessonRecord,
  type VideoRecord,
  loadLedger,
  loadTranscript,
  locateQuote,
  newVideoRecord,
  paths,
  saveLedger,
  saveTranscript,
  videoUrl,
  writeNote,
  writeReview,
} from "./Store.ts";
import { NoTranscriptError, fetchTranscript, type Transcript, type TranscriptDeps } from "./Transcript.ts";

export const DEFAULT_PLAYLIST_TITLE = "Review Videos";
export const REVIEW_TASK_TITLE = "Review Kaya lessons from your YouTube Review playlist";
const MAX_ATTEMPTS = 3;
const GAP_BETWEEN_VIDEOS_MS = 4_000;

// ---------------------------------------------------------------------------
// Seams (tests inject all of these)
// ---------------------------------------------------------------------------

export interface TaskSink {
  /** Create (or find, by title) the one open review task; set its description. Returns its id. */
  upsertReviewTask(description: string): string;
  /** A task for an accepted lesson. Returns its id. */
  createChangeTask(title: string, description: string): string;
}

export interface SyncDeps {
  listPlaylist?: (title: string) => Promise<{ playlist: { id: string; title: string }; items: PlaylistItemDetail[] }>;
  fetchTranscript?: (videoId: string) => Promise<Transcript>;
  extract?: (input: { title: string; channel: string; description: string; transcript: string }) => Promise<Extraction>;
  tasks?: TaskSink | null;
  sleep?: (ms: number) => Promise<void>;
  now?: () => string;
  log?: (line: string) => void;
}

async function defaultListPlaylist(title: string) {
  await getYouTubeAccessToken(); // fail loud early with the re-consent pointer
  const playlist = await findPlaylistByTitle(title);
  if (!playlist) throw new Error(`No playlist titled "${title}" on Jm's YouTube account (use --playlist "<exact title>").`);
  return { playlist, items: await listPlaylistItemDetails(playlist.id) };
}

export async function lucidTaskSink(): Promise<TaskSink> {
  // cross-skill-allowed: the review task + accepted-change tasks live in LucidTasks
  const { getTaskDB } = await import("../../LucidTasks/Tools/TaskDB.ts");
  const db = getTaskDB();
  const project = (name: string) => {
    const p = db.getProjectByName(name);
    if (!p) throw new Error(`LucidTasks project "${name}" not found`);
    return p.id;
  };
  return {
    upsertReviewTask(description) {
      const t = db.createTask({ title: REVIEW_TASK_TITLE, description, project_id: project("Kaya — Needs Jm"), priority: 3 });
      db.updateTask(t.id, { description }, "agent:youtube-review");
      return t.id;
    },
    createChangeTask(title, description) {
      return db.createTask({ title, description, project_id: project("Kaya"), priority: 3 }).id;
    },
  };
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

export interface SyncOptions {
  playlistTitle?: string;
  limit?: number;
  redo?: string | null;
  transcriptsDir?: string;
}

export interface SyncReport {
  playlist: string;
  inPlaylist: number;
  newVideos: number;
  read: number;
  lessonsAdded: number;
  nothingForKaya: number;
  failed: { videoId: string; title: string; error: string }[];
  skippedByLimit: number;
  pending: number;
  reviewFile: string;
  reviewTaskId: string | null;
}

function pendingLessons(ledger: Ledger): { v: VideoRecord; l: LessonRecord }[] {
  return Object.values(ledger.videos).flatMap((v) => v.kaya.lessons.filter((l) => l.decision === "pending").map((l) => ({ v, l })));
}

function reviewTaskDescription(ledger: Ledger): string {
  const pending = pendingLessons(ledger);
  const high = pending.filter((p) => p.l.priority === "high").length;
  return [
    `WHAT: ${pending.length} lesson(s) for Kaya (${high} high priority) pulled from videos in Jm's YouTube "Review Videos" playlist wait for review. Each proposes one change to Kaya.`,
    `HOW: say "review my YouTube lessons" to Kaya (it walks through them), or read ${paths.review()} and run: bun ~/.claude/skills/Productivity/YouTubeReview/Tools/YouTubeReview.ts decide <id> accept|reject|later [--note "..."]. Accept creates a Kaya task for the change.`,
    `DONE WHEN: REVIEW.md shows 0 lessons to review.`,
    `Context: ${paths.review()} · skill ~/.claude/skills/Productivity/YouTubeReview/SKILL.md`,
  ].join("\n");
}

export async function sync(opts: SyncOptions = {}, deps: SyncDeps = {}): Promise<SyncReport> {
  const now = deps.now ?? (() => new Date().toISOString());
  const log = deps.log ?? ((l: string) => console.error(l));
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const transcriptDeps: TranscriptDeps = { transcriptsDir: opts.transcriptsDir };
  const getTranscript = deps.fetchTranscript ?? ((id: string) => fetchTranscript(id, transcriptDeps));
  const extract = deps.extract ?? ((input) => extractLessons(input));
  const limit = opts.limit ?? 15;

  const ledger = loadLedger();
  const { playlist, items } = await (deps.listPlaylist ?? defaultListPlaylist)(opts.playlistTitle ?? DEFAULT_PLAYLIST_TITLE);
  ledger.playlist = playlist;

  // 1. Mirror playlist membership (new videos in; videos that left are kept, marked).
  const ids = new Set(items.map((i) => i.videoId));
  let newVideos = 0;
  for (const item of items) {
    const rec = ledger.videos[item.videoId];
    if (!rec) {
      ledger.videos[item.videoId] = newVideoRecord(item, now());
      newVideos++;
    } else {
      rec.inPlaylist = true;
      rec.title = item.title;
    }
  }
  for (const rec of Object.values(ledger.videos)) if (!ids.has(rec.videoId)) rec.inPlaylist = false;
  const descriptions = new Map(items.map((i) => [i.videoId, i.description]));

  // 2. --redo: clear one video's extraction, only while none of its lessons has a decision.
  if (opts.redo) {
    const rec = ledger.videos[opts.redo];
    if (!rec) throw new Error(`--redo: ${opts.redo} is not in the ledger`);
    if (rec.kaya.lessons.some((l) => l.decision !== "pending")) {
      throw new Error(`--redo: ${opts.redo} already has decided lessons; refusing to replace them`);
    }
    rec.kaya = newVideoRecord(rec, now()).kaya;
  }

  // 3. Work list: in the playlist, not done, not out of attempts, oldest first.
  const work = Object.values(ledger.videos)
    .filter((v) => v.inPlaylist && v.kaya.status !== "done" && v.transcript.status !== "no-captions")
    .filter((v) => v.kaya.attempts < MAX_ATTEMPTS && v.transcript.attempts < MAX_ATTEMPTS)
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  const batch = work.slice(0, limit);

  const report: SyncReport = {
    playlist: playlist.title,
    inPlaylist: items.length,
    newVideos,
    read: 0,
    lessonsAdded: 0,
    nothingForKaya: 0,
    failed: [],
    skippedByLimit: work.length - batch.length,
    pending: 0,
    reviewFile: paths.review(),
    reviewTaskId: null,
  };

  for (const [i, v] of batch.entries()) {
    log(`[${i + 1}/${batch.length}] ${v.title}`);
    // 3a. transcript (cached after the first success)
    let transcript = loadTranscript(v.videoId);
    if (!transcript) {
      if (i > 0) await sleep(GAP_BETWEEN_VIDEOS_MS);
      v.transcript.attempts++;
      v.transcript.at = now();
      try {
        transcript = await getTranscript(v.videoId);
        saveTranscript(transcript);
        v.transcript = { ...v.transcript, status: "ok", lang: transcript.lang, kind: transcript.kind, words: transcript.text.split(" ").length, error: null };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        v.transcript = { ...v.transcript, status: err instanceof NoTranscriptError ? "no-captions" : "error", error: msg };
        report.failed.push({ videoId: v.videoId, title: v.title, error: msg });
        log(`   transcript: ${msg}`);
        saveLedger(ledger);
        continue;
      }
    } else if (v.transcript.status !== "ok") {
      v.transcript = { ...v.transcript, status: "ok", lang: transcript.lang, kind: transcript.kind, words: transcript.text.split(" ").length, error: null };
    }

    // 3b. lessons for Kaya
    v.kaya.attempts++;
    v.kaya.at = now();
    try {
      const ex = await extract({ title: v.title, channel: v.channel, description: descriptions.get(v.videoId) ?? "", transcript: transcript.text });
      v.kaya.status = "done";
      v.kaya.error = null;
      v.kaya.verdict = ex.verdict;
      v.kaya.summary = ex.summary;
      v.kaya.noneReason = ex.verdict === "none" ? ex.noneReason : null;
      v.kaya.lessons = ex.lessons.map((l, n) => {
        const where = locateQuote(l.quote, transcript.segments);
        return {
          id: `yt-${v.videoId}-${n + 1}`,
          ...l,
          quoteVerified: where.found,
          quoteAtSec: where.atSec,
          decision: "pending" as const,
          decidedAt: null,
          decisionNote: null,
          taskId: null,
        };
      });
      v.kaya.note = writeNote(v);
      report.read++;
      report.lessonsAdded += v.kaya.lessons.length;
      if (ex.verdict === "none") report.nothingForKaya++;
      log(`   ${ex.verdict === "none" ? "nothing for Kaya" : `${v.kaya.lessons.length} lesson(s)`}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      v.kaya.status = "error";
      v.kaya.error = msg.slice(0, 500);
      report.failed.push({ videoId: v.videoId, title: v.title, error: msg });
      log(`   extraction failed: ${msg}`);
    }
    saveLedger(ledger);
  }

  ledger.lastSyncAt = now();
  saveLedger(ledger);
  writeReview(ledger, now());
  report.pending = pendingLessons(ledger).length;

  const tasks = deps.tasks === undefined ? await lucidTaskSink() : deps.tasks;
  if (tasks && report.pending > 0) report.reviewTaskId = tasks.upsertReviewTask(reviewTaskDescription(ledger));
  return report;
}

// ---------------------------------------------------------------------------
// Decide
// ---------------------------------------------------------------------------

export function findLesson(ledger: Ledger, lessonId: string): { v: VideoRecord; l: LessonRecord } {
  for (const v of Object.values(ledger.videos)) {
    const l = v.kaya.lessons.find((x) => x.id === lessonId);
    if (l) return { v, l };
  }
  throw new Error(`No lesson with id ${lessonId} (see: YouTubeReview.ts review)`);
}

export function changeTaskDescription(v: VideoRecord, l: LessonRecord, note: string | null): string {
  return [
    `WHAT: ${l.change}`,
    `WHY: ${l.lesson}${note ? ` Jm's note at review: ${note}` : ""}`,
    `SOURCE: "${v.title}" (${v.channel}) ${videoUrl(v.videoId, l.quoteAtSec)} — evidence: "${l.quote}"${l.quoteVerified ? "" : " (quote not found in the transcript; check the video)"}`,
    `AREA: ${l.area}`,
    `DONE WHEN: the change above is live in Kaya, or a short note says why Kaya already covers it.`,
    `Context: lesson ${l.id} in ${v.kaya.note ?? paths.review()}`,
  ].join("\n");
}

export async function decide(
  lessonId: string,
  decision: "accept" | "reject" | "later",
  opts: { note?: string | null } = {},
  deps: { tasks?: TaskSink | null; now?: () => string } = {},
): Promise<{ lesson: LessonRecord; taskId: string | null }> {
  const now = deps.now ?? (() => new Date().toISOString());
  const ledger = loadLedger();
  const { v, l } = findLesson(ledger, lessonId);
  if (l.decision === "accepted" && l.taskId) throw new Error(`${lessonId} is already accepted (task ${l.taskId})`);
  l.decision = decision === "accept" ? "accepted" : decision === "reject" ? "rejected" : "later";
  l.decidedAt = now();
  l.decisionNote = opts.note ?? null;
  const tasks = deps.tasks === undefined ? await lucidTaskSink() : deps.tasks;
  if (decision === "accept") {
    if (tasks) l.taskId = tasks.createChangeTask(`Kaya change from YouTube: ${l.title}`, changeTaskDescription(v, l, l.decisionNote));
  }
  saveLedger(ledger);
  v.kaya.note = writeNote(v);
  saveLedger(ledger);
  writeReview(ledger, now());
  if (tasks && pendingLessons(ledger).length > 0) tasks.upsertReviewTask(reviewTaskDescription(ledger));
  return { lesson: l, taskId: l.taskId };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export function status(ledger: Ledger = loadLedger()) {
  const videos = Object.values(ledger.videos);
  const lessons = videos.flatMap((v) => v.kaya.lessons);
  const count = (d: LessonRecord["decision"]) => lessons.filter((l) => l.decision === d).length;
  return {
    playlist: ledger.playlist?.title ?? null,
    lastSyncAt: ledger.lastSyncAt,
    videos: videos.filter((v) => v.inPlaylist).length,
    read: videos.filter((v) => v.kaya.status === "done").length,
    nothingForKaya: videos.filter((v) => v.kaya.verdict === "none").length,
    notReadYet: videos.filter((v) => v.inPlaylist && v.kaya.status !== "done").length,
    lessons: { total: lessons.length, pending: count("pending"), later: count("later"), accepted: count("accepted"), rejected: count("rejected") },
    reviewFile: paths.review(),
  };
}

export function feed(since: string | null, ledger: Ledger = loadLedger()) {
  return Object.values(ledger.videos)
    .filter((v) => v.inPlaylist && (!since || v.addedAt >= since))
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt))
    .map((v) => ({
      videoId: v.videoId,
      title: v.title,
      channel: v.channel,
      url: videoUrl(v.videoId),
      addedAt: v.addedAt,
      transcriptStatus: v.transcript.status,
      transcriptFile: v.transcript.status === "ok" ? paths.transcript(v.videoId) : null,
      summary: v.kaya.summary,
    }));
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function flag(args: string[], name: string): string | null {
  const i = args.indexOf(name);
  return i === -1 ? null : (args[i + 1] ?? null);
}

async function main(argv: string[]): Promise<number> {
  const [cmd = "status", ...args] = argv;
  if (cmd === "sync") {
    const report = await sync(
      {
        playlistTitle: flag(args, "--playlist") ?? undefined,
        limit: flag(args, "--limit") ? Number(flag(args, "--limit")) : undefined,
        redo: flag(args, "--redo"),
        transcriptsDir: flag(args, "--transcripts-dir") ?? undefined,
      },
      args.includes("--no-task") ? { tasks: null } : {},
    );
    console.log(JSON.stringify(report, null, 2));
    return report.failed.length > 0 && report.read === 0 && report.failed.length === report.inPlaylist ? 1 : 0;
  }
  if (cmd === "status") {
    console.log(JSON.stringify(status(), null, 2));
    return 0;
  }
  if (cmd === "review") {
    const ledger = loadLedger();
    const pending = pendingLessons(ledger).concat(
      Object.values(ledger.videos).flatMap((v) => v.kaya.lessons.filter((l) => l.decision === "later").map((l) => ({ v, l }))),
    );
    const order = { high: 0, medium: 1, low: 2 } as const;
    pending.sort((a, b) => order[a.l.priority] - order[b.l.priority]);
    if (args.includes("--json")) {
      console.log(JSON.stringify(pending.map(({ v, l }) => ({ ...l, video: { id: v.videoId, title: v.title, channel: v.channel, url: videoUrl(v.videoId, l.quoteAtSec) } })), null, 2));
      return 0;
    }
    if (pending.length === 0) {
      console.log("Nothing to review.");
      return 0;
    }
    for (const { v, l } of pending) {
      console.log(`[${l.id}] (${l.priority}${l.decision === "later" ? ", later" : ""}) ${l.title}`);
      console.log(`  from: ${v.title} — ${v.channel}`);
      console.log(`  lesson: ${l.lesson}`);
      console.log(`  change: ${l.change}`);
      console.log(`  area: ${l.area}`);
      console.log(`  evidence: "${l.quote}" ${l.quoteVerified ? videoUrl(v.videoId, l.quoteAtSec) : "(quote NOT found in transcript)"}`);
      console.log("");
    }
    return 0;
  }
  if (cmd === "decide") {
    const [lessonId, d] = args;
    if (!lessonId || !d || !["accept", "reject", "later"].includes(d)) {
      console.error('Usage: YouTubeReview.ts decide <lessonId> accept|reject|later [--note "..."]');
      return 2;
    }
    const res = await decide(lessonId, d as "accept" | "reject" | "later", { note: flag(args, "--note") }, args.includes("--no-task") ? { tasks: null } : {});
    console.log(JSON.stringify({ id: res.lesson.id, decision: res.lesson.decision, taskId: res.taskId }, null, 2));
    return 0;
  }
  if (cmd === "feed") {
    const rows = feed(flag(args, "--since"));
    if (args.includes("--json")) console.log(JSON.stringify(rows, null, 2));
    else for (const r of rows) console.log(`${r.addedAt.slice(0, 10)}  ${r.transcriptStatus.padEnd(11)} ${r.url}  ${r.title}`);
    return 0;
  }
  console.error("Usage: YouTubeReview.ts sync|status|review|decide|feed (see the file header)");
  return 2;
}

if (import.meta.main) {
  try {
    process.exit(await main(process.argv.slice(2)));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
