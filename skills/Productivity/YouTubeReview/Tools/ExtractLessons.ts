/**
 * ExtractLessons.ts — one video's transcript → the lessons it holds for Kaya.
 *
 * "For kaya it should extract key lessons and add them to learnings that
 * should be reviewed with me so changes to Kaya can be made." (Jm, 2026-11-10)
 *
 * One schema-constrained model call per video. The model sees: what Kaya is,
 * the index of Kaya's skills (so a proposed change names a real place), Jm's
 * current challenges (Kaya exists to serve them), and the transcript. "None"
 * is a valid and common answer: a lesson must be one Kaya could act on.
 * Judgment is the model's; the only code check after it is that each lesson's
 * evidence quote really is in the transcript (Store.locateQuote).
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getKayaHome } from "../../../../lib/core/KayaHome.ts";
import { inference, type InferenceOptions, type InferenceResult } from "../../../../lib/core/Inference.ts";

export const MAX_TRANSCRIPT_CHARS = 160_000;
export const MAX_LESSONS = 5;

export const LESSONS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "verdict", "noneReason", "lessons"],
  properties: {
    summary: {
      type: "string",
      description: "2-4 plain sentences: what the video actually argues or teaches.",
    },
    verdict: { type: "string", enum: ["lessons", "none"] },
    noneReason: {
      type: "string",
      description: "When verdict is none: one sentence on why nothing here should change Kaya. Empty string otherwise.",
    },
    lessons: {
      type: "array",
      maxItems: MAX_LESSONS,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "lesson", "change", "area", "priority", "quote"],
        properties: {
          title: { type: "string", description: "Short headline, under 12 words." },
          lesson: { type: "string", description: "The insight from the video, in 1-3 plain sentences." },
          change: {
            type: "string",
            description:
              "The concrete change to Kaya it suggests: what to build, change or remove, and where (a skill, hook, tool, workflow, prompt, or habit of how Kaya works with Jm). 1-3 sentences. Say what Kaya does today if you know it.",
          },
          area: { type: "string", description: "The Kaya area it touches, e.g. a skill name from the index, 'hooks', 'memory', 'agents', 'CLAUDE.md'." },
          priority: { type: "string", enum: ["high", "medium", "low"] },
          quote: {
            type: "string",
            description: "A short VERBATIM quote (8-30 words) copied exactly from the transcript that the lesson rests on.",
          },
        },
      },
    },
  },
} as const;

export interface ExtractedLesson {
  title: string;
  lesson: string;
  change: string;
  area: string;
  priority: "high" | "medium" | "low";
  quote: string;
}

export interface Extraction {
  summary: string;
  verdict: "lessons" | "none";
  noneReason: string;
  lessons: ExtractedLesson[];
}

const SYSTEM_PROMPT = `You read a YouTube video that Jm saved to his "Review Videos" playlist and pull out the lessons it holds for Kaya.

Kaya is Jm's personal AI system: a Claude Code setup in ~/.claude with skills (TypeScript tools + markdown workflows), hooks, memory files, launchd crons, headless agents (an autonomous executor, end-state loops that build his projects such as the Learn app), a task system (LucidTasks), a life-tracking system (LifeOS), Telegram/voice capture, and many integrations. Kaya exists to help Jm live by his goals (TELOS) — so a lesson can be about how Kaya is built (agents, prompts, evals, reliability, architecture, coding workflow) or about how Kaya helps Jm (habits, attention, social life, learning, planning).

Rules:
- A lesson is something Kaya could actually change because of this video. Name the change concretely and where it would go (use the skill index; say "new skill" if nothing fits). If you know what Kaya does today, say it, so Jm can judge the gap.
- Don't invent gaps. "Kaya already does this" is not a lesson. Generic advice ("write good tests") is not a lesson unless the video gives a specific technique Kaya lacks.
- "none" is a valid answer and is often right: a video about something unrelated to how Kaya works or how it serves Jm gets verdict "none" with a one-sentence reason, and an empty lessons list.
- At most ${MAX_LESSONS} lessons, best first. Fewer, sharper lessons beat many weak ones.
- priority: high = a real, specific improvement Jm would likely want soon; medium = good idea, more effort or less certain; low = worth noting.
- Every lesson needs a quote copied EXACTLY (same words, same order) from the transcript, 8-30 words. Auto captions have no punctuation; copy the words as they appear.
- Plain words. No hype.`;

/** A compact index of Kaya's skills: "Category/Skill — first line of its description". */
export function buildSkillIndex(kayaHome: string = getKayaHome()): string {
  const root = join(kayaHome, "skills");
  if (!existsSync(root)) return "(skill index unavailable)";
  const lines: string[] = [];
  for (const cat of readdirSync(root, { withFileTypes: true })) {
    if (!cat.isDirectory() || cat.name.startsWith(".")) continue;
    for (const sk of readdirSync(join(root, cat.name), { withFileTypes: true })) {
      if (!sk.isDirectory()) continue;
      const file = join(root, cat.name, sk.name, "SKILL.md");
      if (!existsSync(file)) continue;
      const m = /^description:\s*(.+)$/m.exec(readFileSync(file, "utf8").slice(0, 3000));
      const desc = (m?.[1] ?? "").replace(/USE WHEN.*$/i, "").trim().slice(0, 160);
      lines.push(`- ${cat.name}/${sk.name} — ${desc}`);
    }
  }
  return lines.join("\n");
}

/** Jm's current challenges, from TELOS (Kaya serves these). Short on purpose. */
export function buildTelosBrief(kayaHome: string = getKayaHome()): string {
  const file = join(kayaHome, "USER", "TELOS", "CHALLENGES.md");
  if (!existsSync(file)) return "";
  const lines = readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => /^#{2,3}\s+C\d/.test(l))
    .map((l) => l.replace(/^#+\s*/, "- "));
  return lines.slice(0, 12).join("\n");
}

export function buildUserPrompt(input: {
  title: string;
  channel: string;
  description: string;
  transcript: string;
  skillIndex: string;
  telosBrief: string;
}): string {
  const t = input.transcript.length > MAX_TRANSCRIPT_CHARS ? `${input.transcript.slice(0, MAX_TRANSCRIPT_CHARS)} […transcript cut]` : input.transcript;
  return [
    `VIDEO: ${input.title}`,
    `CHANNEL: ${input.channel}`,
    input.description ? `DESCRIPTION (from the uploader): ${input.description.slice(0, 1500)}` : "",
    "",
    "KAYA SKILL INDEX:",
    input.skillIndex,
    "",
    input.telosBrief ? `JM'S CURRENT CHALLENGES (TELOS):\n${input.telosBrief}\n` : "",
    "TRANSCRIPT:",
    t,
  ].join("\n");
}

export type InferenceFn = (opts: InferenceOptions) => Promise<InferenceResult>;

export function parseExtraction(raw: unknown): Extraction {
  const r = raw as Partial<Extraction> | null;
  if (!r || typeof r.summary !== "string" || (r.verdict !== "lessons" && r.verdict !== "none") || !Array.isArray(r.lessons)) {
    throw new Error(`ExtractLessons: model output has the wrong shape: ${JSON.stringify(raw).slice(0, 300)}`);
  }
  const lessons = r.lessons
    .filter((l): l is ExtractedLesson => !!l && typeof l.title === "string" && typeof l.change === "string" && typeof l.quote === "string")
    .slice(0, MAX_LESSONS)
    .map((l) => ({ ...l, priority: (["high", "medium", "low"].includes(l.priority) ? l.priority : "medium") as ExtractedLesson["priority"] }));
  // A "lessons" verdict with no lessons is a "none" — keep the record honest.
  const verdict = r.verdict === "lessons" && lessons.length === 0 ? "none" : r.verdict;
  return {
    summary: r.summary,
    verdict,
    noneReason: verdict === "none" ? (r.noneReason || "The model found nothing Kaya should change.") : "",
    lessons: verdict === "none" ? [] : lessons,
  };
}

export async function extractLessons(
  input: { title: string; channel: string; description: string; transcript: string },
  deps: { inferenceFn?: InferenceFn; skillIndex?: string; telosBrief?: string; level?: InferenceOptions["level"] } = {},
): Promise<Extraction> {
  const inferenceFn = deps.inferenceFn ?? inference;
  const result = await inferenceFn({
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: buildUserPrompt({
      ...input,
      skillIndex: deps.skillIndex ?? buildSkillIndex(),
      telosBrief: deps.telosBrief ?? buildTelosBrief(),
    }),
    level: deps.level ?? "smart",
    schema: LESSONS_SCHEMA as unknown as Record<string, unknown>,
    timeout: 360_000,
    retries: 1,
  });
  if (!result.success || result.parsed === undefined || result.parsed === null) {
    throw new Error(`ExtractLessons: inference failed — ${result.error ?? "no structured output"}`);
  }
  return parseExtraction(result.parsed);
}
