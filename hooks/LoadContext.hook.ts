#!/usr/bin/env bun
/**
 * LoadContext.hook.ts - Session-start date/time stamp (SessionStart)
 *
 * PURPOSE:
 * Emits the current date/time as a <system-reminder> so the session never
 * guesses the date. Boot context (identity, rules) lives in CLAUDE.md and is loaded
 * natively by Claude Code; this hook does NOT read SKILL.md, steering rules,
 * or CLAUDE.md. (The per-prompt ContextManager injection was removed.)
 *
 * TRIGGER: SessionStart (skipped for subagent sessions)
 *
 * INPUT:
 * - Environment: KAYA_DIR, TIME_ZONE, CLAUDE_PROJECT_DIR / CLAUDE_AGENT_TYPE
 *   (subagent detection)
 *
 * OUTPUT:
 * - stdout: <system-reminder> with the current date/time
 * - stdout: EventScout follow-up question (interactive sessions only)
 * - stderr: Status messages and errors
 * - exit(0): Always — every error path fails open so the session still starts
 *
 * ERROR HANDLING:
 * - Date command failure: Falls back to ISO timestamp
 * - All errors fail-open: Hook NEVER blocks session initialization
 *
 * PERFORMANCE:
 * - Blocking: Yes (SessionStart)
 * - Typical execution: <50ms
 * - Skipped for subagents: Yes
 */

import { getKayaDir } from "./lib/paths.ts";

async function getCurrentDate(): Promise<string> {
  try {
    const proc = Bun.spawn(["date", "+%Y-%m-%d %H:%M:%S %Z"], {
      stdout: "pipe",
      env: { ...process.env, TZ: process.env.TIME_ZONE || "America/Los_Angeles" },
    });
    const output = await new Response(proc.stdout).text();
    return output.trim();
  } catch (error) {
    console.error("Failed to get current date:", error);
    return new Date().toISOString();
  }
}

async function main() {
  try {
    // Check if this is a subagent session - if so, exit silently
    const claudeProjectDir = process.env.CLAUDE_PROJECT_DIR || "";
    const isSubagent = claudeProjectDir.includes("/.claude/Agents/") || process.env.CLAUDE_AGENT_TYPE !== undefined;

    if (isSubagent) {
      // Subagent sessions don't need Kaya context loading
      console.error("🤖 Subagent session - skipping Kaya context loading");
      process.exit(0);
    }

    const kayaDir = getKayaDir();

    // Get current date/time to prevent confusion about dates
    const currentDate = await getCurrentDate();
    console.error(`📅 Current Date: ${currentDate}`);

    // Boot context (identity, rules) lives in CLAUDE.md and is
    // loaded natively by Claude Code on every session. ContextManager (per-prompt
    // injection) was removed, so this hook only injects the current date/time.
    const message = `<system-reminder>\n📅 CURRENT DATE/TIME: ${currentDate}\n</system-reminder>`;

    // Write to stdout (will be captured by Claude Code)
    console.log(message);

    // EventScout G3 (2026-11-08): after a calendar hold's date, ask Jm once how it
    // went. Interactive sessions only: a bg job (CLAUDE_JOB_DIR) or a headless
    // `claude -p` (entrypoint sdk-*) must not see or consume the question.
    const headless = (process.env.CLAUDE_CODE_ENTRYPOINT ?? "").startsWith("sdk-");
    if (!process.env.CLAUDE_JOB_DIR && !headless) {
      try {
        const { followUpContext, followUpPaths } = await import(
          "../skills/Productivity/EventScout/Tools/FollowUp.ts"
        );
        const block = followUpContext(new Date(), followUpPaths(kayaDir));
        if (block) console.log(block);
      } catch (e) {
        console.error(`[LoadContext] EventScout follow-up skipped: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    console.error("✅ Kaya context injected into session");
    process.exit(0);
  } catch (error) {
    console.error("⚠️ Error in LoadContext hook (non-fatal):", error);
    console.error("💡 Session will continue - you can manually load context if needed");
    // Always exit 0 - context loading failure should not block session initialization
    process.exit(0);
  }
}

if (import.meta.main) {
  main();
}
