#!/usr/bin/env bun
/**
 * Transcript.ts — one video's transcript, free and rate-limit aware.
 *
 * How: `yt-dlp --dump-json --skip-download` lists the caption tracks (one
 * request), we pick ONE track (manual English first, then English auto
 * captions, then the video's own language), and fetch only that track as
 * json3 (one more request). Asking yt-dlp for many caption languages at once
 * is what earns HTTP 429s (seen live 2026-11-17 by Kaya and by Learn's
 * examiner), so this never does that.
 *
 * Back-off: a 429 (from yt-dlp or the caption fetch) waits 15 s, then 45 s,
 * then fails loud for this video. The caller moves on and retries the video
 * on the next sync.
 *
 * Seam: `transcriptsDir` — if `<dir>/<videoId>.txt` exists, that text is the
 * transcript and YouTube is never asked. Planted transcripts for tests and for
 * Learn's R26 exam go through this seam.
 *
 * CLI: bun Transcript.ts <videoId>   → prints the plain transcript
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface TranscriptSegment {
  /** Start of the segment in milliseconds. */
  ms: number;
  text: string;
}

export interface Transcript {
  videoId: string;
  lang: string;
  kind: "manual" | "auto" | "planted";
  segments: TranscriptSegment[];
  text: string;
}

export class NoTranscriptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoTranscriptError";
  }
}

export class RateLimitedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitedError";
  }
}

// ---------------------------------------------------------------------------
// Pure parts
// ---------------------------------------------------------------------------

interface TrackFormat {
  ext?: string;
  url?: string;
}
export interface VideoMeta {
  language?: string | null;
  subtitles?: Record<string, TrackFormat[]>;
  automatic_captions?: Record<string, TrackFormat[]>;
}

export interface ChosenTrack {
  lang: string;
  kind: "manual" | "auto";
  url: string;
}

function json3Url(formats: TrackFormat[] | undefined): string | null {
  return formats?.find((f) => f.ext === "json3" && f.url)?.url ?? null;
}

/**
 * Picks one caption track. Order: manual English (en, en-US, en-GB, any en-*),
 * auto English original (en-orig, en), manual in the video's language, auto
 * original in the video's language. Translated auto tracks (e.g. "fr" made
 * from English) are never chosen. Returns null when no usable track exists.
 */
export function chooseTrack(meta: VideoMeta): ChosenTrack | null {
  const manual = meta.subtitles ?? {};
  const auto = meta.automatic_captions ?? {};
  const manualKeys = Object.keys(manual).filter((k) => k !== "live_chat");

  const englishManual = ["en", "en-US", "en-GB", ...manualKeys.filter((k) => /^en(-|$)/.test(k))];
  for (const lang of englishManual) {
    const url = json3Url(manual[lang]);
    if (url) return { lang, kind: "manual", url };
  }
  for (const lang of ["en-orig", "en"]) {
    const url = json3Url(auto[lang]);
    if (url) return { lang, kind: "auto", url };
  }
  const own = (meta.language ?? "").split("-")[0];
  if (own) {
    for (const lang of manualKeys.filter((k) => k.split("-")[0] === own)) {
      const url = json3Url(manual[lang]);
      if (url) return { lang, kind: "manual", url };
    }
    for (const lang of [`${own}-orig`, own]) {
      const url = json3Url(auto[lang]);
      if (url) return { lang, kind: "auto", url };
    }
  }
  return null;
}

interface Json3 {
  events?: { tStartMs?: number; segs?: { utf8?: string }[] }[];
}

/** json3 caption body → segments with start times; drops "[Music]"-style cues and empty lines. */
export function json3ToSegments(body: Json3): TranscriptSegment[] {
  const out: TranscriptSegment[] = [];
  for (const ev of body.events ?? []) {
    if (!ev.segs) continue;
    const text = ev.segs
      .map((s) => s.utf8 ?? "")
      .join("")
      .replace(/\[(music|applause|laughter|inaudible)\]/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    out.push({ ms: ev.tStartMs ?? 0, text });
  }
  return out;
}

export function segmentsToText(segments: TranscriptSegment[]): string {
  return segments.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

export interface TranscriptDeps {
  /** Runs yt-dlp metadata for one video; returns stdout or throws. */
  dumpMeta?: (videoId: string) => string;
  /** Fetches a caption URL; returns status + body. */
  http?: (url: string) => Promise<{ status: number; body: string }>;
  sleep?: (ms: number) => Promise<void>;
  /** Planted transcripts: `<dir>/<videoId>.txt` wins over YouTube. */
  transcriptsDir?: string;
  backoffMs?: number[];
}

export const DEFAULT_BACKOFF_MS = [15_000, 45_000];
const YTDLP = existsSync("/opt/homebrew/bin/yt-dlp") ? "/opt/homebrew/bin/yt-dlp" : "yt-dlp";

function defaultDumpMeta(videoId: string): string {
  const res = spawnSync(
    YTDLP,
    ["--skip-download", "--dump-json", "--no-warnings", "--no-playlist", `https://www.youtube.com/watch?v=${videoId}`],
    { encoding: "utf8", timeout: 120_000, maxBuffer: 64 * 1024 * 1024 },
  );
  if (res.error) throw new Error(`yt-dlp failed to start: ${res.error.message}`);
  if (res.status !== 0) {
    const err = (res.stderr || "").trim().split("\n").slice(-1)[0] ?? "";
    if (/429|too many requests/i.test(err)) throw new RateLimitedError(`yt-dlp: ${err}`);
    throw new Error(`yt-dlp exit ${res.status}: ${err}`);
  }
  return res.stdout;
}

async function defaultHttp(url: string): Promise<{ status: number; body: string }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  return { status: res.status, body: await res.text() };
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function withBackoff<T>(label: string, fn: () => Promise<T>, deps: TranscriptDeps): Promise<T> {
  const delays = deps.backoffMs ?? DEFAULT_BACKOFF_MS;
  const sleep = deps.sleep ?? defaultSleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const delay = delays[attempt];
      if (!(err instanceof RateLimitedError) || delay === undefined) {
        if (err instanceof RateLimitedError) {
          throw new RateLimitedError(`${label}: still rate-limited after ${attempt + 1} tries (${err.message})`);
        }
        throw err;
      }
      await sleep(delay);
    }
  }
}

export async function fetchTranscript(videoId: string, deps: TranscriptDeps = {}): Promise<Transcript> {
  if (deps.transcriptsDir) {
    const planted = join(deps.transcriptsDir, `${videoId}.txt`);
    if (existsSync(planted)) {
      const text = readFileSync(planted, "utf8").replace(/\s+/g, " ").trim();
      return { videoId, lang: "planted", kind: "planted", segments: [{ ms: 0, text }], text };
    }
  }

  const dumpMeta = deps.dumpMeta ?? defaultDumpMeta;
  const http = deps.http ?? defaultHttp;

  const meta = await withBackoff(`metadata ${videoId}`, async () => JSON.parse(dumpMeta(videoId)) as VideoMeta, deps);
  const track = chooseTrack(meta);
  if (!track) throw new NoTranscriptError(`${videoId}: no English or original-language captions`);

  const body = await withBackoff(
    `captions ${videoId}`,
    async () => {
      const res = await http(track.url);
      if (res.status === 429) throw new RateLimitedError(`caption fetch HTTP 429`);
      if (res.status < 200 || res.status >= 300) throw new Error(`caption fetch HTTP ${res.status}`);
      return res.body;
    },
    deps,
  );

  const segments = json3ToSegments(JSON.parse(body) as Json3);
  if (segments.length === 0) throw new NoTranscriptError(`${videoId}: caption track ${track.lang} is empty`);
  return { videoId, lang: track.lang, kind: track.kind, segments, text: segmentsToText(segments) };
}

if (import.meta.main) {
  const id = process.argv[2];
  if (!id) {
    console.error("Usage: bun Transcript.ts <videoId>");
    process.exit(2);
  }
  try {
    const t = await fetchTranscript(id);
    console.log(t.text);
    console.error(`(${t.lang}, ${t.kind}, ${t.text.split(" ").length} words)`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
