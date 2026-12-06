---
name: YouTubeReview
description: Turns Jm's YouTube "Review Videos" playlist into Kaya lessons he reviews (accept → a Kaya task to make the change), and feeds the same videos + transcripts to the Learn app. USE WHEN review my YouTube lessons, youtube review playlist, review videos playlist, lessons from youtube, sync youtube review, what did kaya learn from my videos.
---

# YouTubeReview

Jm's words (LucidTasks t-mwbbehxz-ud1ehm, 2026-11-10): "Incorporate YouTube Review playlist into learn application and Kaya. For learn, it should extract relevant insights from video and create appropriate reviews and/or update lesson plans. For kaya it should extract key lessons and add them to learnings that should be reviewed with me so changes to Kaya can be made."

This skill is the **Kaya half** and the **shared reader**. The Learn half (a video becomes a gated lesson update or review practice in the Learn app) is Learn board row **R26** (Jm: "approve r26", Learn FEEDBACK F-020), built by Learn's own loop in `/Users/[user]/Projects/learn`. Do not build lesson writes here; give R26 the feed below.

## What it does

1. **Reads the playlist** — "Review Videos" on Jm's account, read only (YouTube Data API through `YouTubeCuration/Tools/PlaylistClient.ts`, Kaya's existing OAuth). It never adds, removes or reorders anything in the playlist.
2. **Gets each new video's transcript** — free: `yt-dlp --dump-json` lists caption tracks, ONE track is fetched (manual English, then English auto captions, then the video's own language). HTTP 429 → wait 15 s, then 45 s, then fail loud for that video and retry it on the next sync. Cached in `MEMORY/LEARNING/YOUTUBE/cache/transcripts/` (gitignored).
3. **Extracts lessons for Kaya** — one Opus call per video (`Tools/ExtractLessons.ts`) with Kaya's skill index and Jm's TELOS challenges. "Nothing for Kaya" is a valid answer. Each lesson = title, the insight, the concrete change to Kaya, the area, priority, and a verbatim quote. Code then checks that the quote is really in the transcript and links its timestamp; a quote that is not found is shown as such in the review.
4. **Writes learnings** — one note per video in `MEMORY/LEARNING/YOUTUBE/<YYYY-MM>/<date>_<videoId>.md` (frontmatter `review_status: pending|reviewed|nothing-for-kaya`) and the queue `MEMORY/LEARNING/YOUTUBE/REVIEW.md` (high priority first).
5. **Surfaces the review** — while lessons wait, ONE task "Review Kaya lessons from your YouTube Review playlist" sits in LucidTasks project "Kaya — Needs Jm" (deduplicated by title; its description carries the count, the file and the command).
6. **Turns decisions into change** — `accept` creates a task in project Kaya: "Kaya change from YouTube: <title>" with WHAT / WHY / SOURCE (video link at the quote) / DONE WHEN. `reject` and `later` only record.

A video is read once. Re-runs add nothing twice (the ledger `MEMORY/LEARNING/YOUTUBE/ledger.json` is the only state; notes and REVIEW.md are rendered from it).

## Commands

```bash
T=~/.claude/skills/Productivity/YouTubeReview/Tools/YouTubeReview.ts
bun $T sync                         # read new playlist videos → lessons → REVIEW.md (+ review task)
bun $T sync --limit 3               # cap model calls this run (oldest first; the rest wait)
bun $T sync --redo <videoId>        # read one video again (refused once any of its lessons has a decision)
bun $T sync --playlist "<title>"    # another playlist
bun $T sync --transcripts-dir <dir> # planted transcripts: <dir>/<videoId>.txt wins over YouTube (tests, R26 exam)
bun $T status                       # counts; local reads only
bun $T review [--json]              # lessons waiting, high priority first
bun $T decide <lessonId> accept|reject|later [--note "<Jm's words>"]
bun $T feed [--since <ISO>] [--json]  # playlist videos + transcript file paths (for Learn R26)
```

`--no-task` on `sync`/`decide` skips LucidTasks writes.

## Reviewing with Jm ("review my YouTube lessons")

1. `bun $T review` (run `sync` first if `status` shows `notReadYet` > 0 or the last sync is old).
2. Walk Jm through the lessons **one at a time, high priority first**: the lesson, the proposed change, what Kaya does today if you know it, and the video link at the quote. Give your recommendation (accept / reject / later) with one line of why. Check the claim against the repo before recommending accept — the model may not know Kaya already does it.
3. Record each answer with `decide`, passing Jm's own words as `--note`.
4. When all are decided, close the review task with an outcome (`tasks done <id> --outcome "…" --link ~/.claude/MEMORY/LEARNING/YOUTUBE/REVIEW.md`).

## For the Learn app (row R26)

`bun $T feed --json` gives, per playlist video: id, title, channel, url, addedAt, `transcriptStatus`, `transcriptFile` (JSON: `{videoId, lang, kind, segments:[{ms,text}], text}`). `sync` fills the transcript cache; a consumer that needs transcripts without Kaya's model calls can call `fetchTranscript()` from `Tools/Transcript.ts` directly (same back-off and planted-transcript seam). Learn's exam rule for R26: `/Users/[user]/Projects/learn/data/endstate/exam/rules/R26-L13.md`.

## Not here

- No schedule: `sync` runs on demand (a daily cron is Jm's call).
- No playlist writes, ever (see YouTubeCuration for playlist curation).
- No Learn lesson writes (R26 owns them, through Learn's gated way in).

## Files

| File | What |
|---|---|
| `Tools/YouTubeReview.ts` | CLI + `sync` / `decide` / `status` / `feed` |
| `Tools/Transcript.ts` | track choice, json3 parse, 429 back-off, planted seam |
| `Tools/ExtractLessons.ts` | prompt, schema, skill index, TELOS brief |
| `Tools/Store.ts` | ledger schema, quote check, note + REVIEW.md rendering |
| `tests/YouTubeReview.test.ts` | hermetic tests (no network, no model, temp dir) |
