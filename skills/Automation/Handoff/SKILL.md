---
name: Handoff
description: Move long work to a fresh session at 40-50% context — save the work, write a handoff file, start the next background session, then stop. USE WHEN handoff, hand off, context budget, ContextBudgetGuard note, continue in a new session, fresh session, session at 40 percent, context at 50 percent.
---

# Handoff

Sessions run on the 1M context window with compaction off. Quality drops long before the wall, so long work continues in a fresh session at 40-50% of the window. Jm (2026-10-27): "once it reaches 40% it should spawn a new session to continue work (this should be the norm)."

**Trigger:** the `ContextBudgetGuard` hook note (`hooks/ContextBudgetGuard.hook.ts`): one note at 400K tokens, then a note on every tool batch from 500K. Also run it when Jm asks for a handoff (Kaya, 2026-10-27).

**Rule:** a session past 50% starts no new work. It runs the steps below, reports, and stops. If Jm is live in the session, the flow is the same: Jm opens the next session with `claude attach <name>` (Kaya, 2026-10-27).

**A finished phase is not a stop.** If the work reached its "done when" but the plan has more (a later phase, batch or slice, a "Not in v1" list, a "next ="), hand off to the next item with the same steps, at any context level (Kaya, 2026-11-08). A gate that waits on Jm is not a stop either: put the question with a default in the report (never "wait": the default is the best public or stand-in input, EndStateLoop SKILL "Only Jm stops a plan"; Jm, 2026-12-08: "these aren't blockers. they shouldn't spiral without them"), and hand off to the work that does not need him (Kaya, 2026-11-08). Only Jm stops a plan (`~/.claude/CLAUDE.md`, "Only Jm stops a plan"; Jm, 2026-11-08: "we shouldn't stop arbitrarily").

## Steps

1. **Reach a clean point.** Finish or revert the current edit. Leave tests in a known state: green, or red with the reason written in the handoff. If subagents still run, wait for their results; a result that arrives after this session stops is lost (Kaya, 2026-10-27).

2. **Save the work.** In a worktree: commit, then `git push -u origin <branch>` if the repo has a remote (Kaya, 2026-10-27). Do not merge unless the task already reached its merge step (Kaya: `bin/merge-to-main.sh`).
   - **Free the memory** (Jm, 2026-11-08: the loops must clean up "work memory that is no longer needed"; the Mac has 16 GB for all loops). Stop every process this session started that the next session does not need: dev servers, renders, test runners, headless browsers, Android emulators, Gradle daemons (`./gradlew --stop`), background waits (`until … sleep`). Then check that none remain: `ps -axo pid,ppid,etime,command | grep -E '<worktree path>|<project path>'`. Orphans outlive their session: four `npm exec wrangler dev` on 2026-10-27; an `until grep … sleep 5` wait for 25 h on 2026-11-07.
   - **End your own background tasks and timers** before the report: `TaskStop` each background wait, `CronDelete` each session timer (`CronList`). A session with a wait or a timer in flight shows `busy` to its successor, so the successor cannot stop it, and when the wait ends or the timer fires it acts beside the successor (2026-11-17: endstate-setup-6 with an old board wait; edition-orch-8 with a session timer). A task that is real work the next session relies on (e.g. a detached run of a unit) stays: name it, its pid and its end in the handoff (Kaya, 2026-11-17).
   - **Move work out of the job folder.** `claude stop` deletes `$CLAUDE_JOB_DIR` (`~/.claude/jobs/<id>/`) and its `tmp`. Move each file that the next session needs (helpers, data, clones) to the worktree or the project folder, and write the new path in the handoff (Kaya, 2026-11-08).

3. **Write the handoff file** with the template below. Write it for a reader with no context: absolute paths, branch names, exact commands (Kaya, 2026-10-27).
   - If the project already keeps one (example: Intake `tracker/HANDOFF.md`), update that file and commit it.
   - Otherwise write `~/.kaya/handoffs/<YYYY-MM-DD>-<name>.md`. That folder is outside every repo, so a worktree cleanup cannot delete it (Kaya, 2026-10-27).

4. **Start the next session** from the directory where the work lives (the worktree, or the project root; Kaya, 2026-10-27):

   ```bash
   ~/.claude/bin/claude-handoff-spawn.sh <name>-<n+1> <handoff-file> <workdir>
   ```

   - The script drops this session's nesting vars and keeps the auth vars, then runs `claude --bg -n <name>-<n+1>` with a prompt that points at the handoff file.
   - Name the chain `<name>-2`, `<name>-3`, … so `claude agents` shows the order (Kaya, 2026-10-27).
   - The new session gets the same settings (1M model, same hooks), so it hands off again at 40%.
   - **A project on the project standard** (an `AGENTS.md` in its folder): `<workdir>` is the project folder, never `~/.claude`, so that `AGENTS.md` loads. Put state in the handoff (Kaya, 2026-11-08). Change `AGENTS.md` at a product review (`skills/Development/ProjectStandard/SKILL.md`), and also at once, in the same session, when Jm's new words change its intent, status or current bet (Kaya recommendation, approved by Jm 2026-12-08: "yes to all 7"; after Jm's words: "there are obvious solutions that i have provided several times. why have they not been done?").

5. **Check the start.** `claude agents` lists the new session, and `claude logs <id>` shows that it read the handoff. If it did not start, find the cause and retry with the known fallback (for example, spawn with cwd `~/.claude` when the project folder is not trusted), and keep one background retry; then tell Jm the error and what you did. A failed spawn never ends a chain: only Jm stops a plan (Kaya recommendation, approved by Jm 2026-12-08: "all of this is approved. make all changes as you recommend").

6. **Release the worktree.** If this session entered a worktree, call `ExitWorktree` with `action: "keep"`. Then a later `claude rm` of this session cannot delete the worktree that the next session works in (Kaya, 2026-10-27).

7. **Report and stop.** Give Jm the handoff file path, the branch or PR, the new session name and id, and the command `claude attach <id>`. Then stop (Kaya, 2026-10-27).

## Handoff template

```markdown
# Handoff: <name> (session <n> → <n+1>), <YYYY-MM-DD HH:MM>

## Task
What Jm asked, in Jm's words, and the source (LucidTasks id, spec path, PR, conversation).

## Done when
The finish line and how to verify it.
After it: the plan's next item (phase, batch, "Not in v1"), or "whole plan done (evidence)", or "stopped by Jm (his words, date)".

## State
Worktree: <absolute path> · Branch: <branch> · PR: <url or none>
| Unit | Status | Evidence (file:line, test output, commit) |

## In progress
What was in flight and exactly where it stopped.

## Next steps
1. Ordered, concrete steps with commands.

## Open decisions
What waits on Jm, and any default taken with the reason.

## Rules
Jm's working rules for this task: scope limits, merge/push rules, things not to touch.

## Lessons
Traps hit and approaches that failed (with the reason), so the next session does not retry them.
```

## When you are the next session

1. Read the handoff file first (Kaya, 2026-10-27).
2. If the handoff names a worktree and your cwd is not that worktree, call `EnterWorktree` with its `path` (Kaya, 2026-10-27).
3. Check the state before new work: `git log --oneline -5`, `git status`, and the tests the handoff names. If the state differs from the handoff, trust the repo and note the difference (Kaya, 2026-10-27). Also check `<project>/data/endstate/STEER.md` (or `<project>/endstate/STEER.md`) if present before starting new unit work (Kaya, approved by Jm 2026-12-14: "yes, 3 hrs is great, and these 4 loops for now").
4. **Stop the previous session.** (Jm, 2026-11-08: "cleaning up work memory that is no longer needed") After its report it stays alive, idle, and holds ~300-450 MB plus its MCP servers. The spawn prompt names its id; else find `<name>-<n>` in `claude agents --json`.
   - First copy each file that the handoff names under `~/.claude/jobs/<previous id>/` to your worktree or the project folder: the stop deletes that folder (Kaya, 2026-11-08).
   - If `claude agents --json` shows it `idle`, run `claude stop <previous id>`. Its conversation stays; `claude attach <id>` resumes it. If it is `busy`, read `~/.claude/jobs/<previous id>/state.json`: if `state` is `done` and `inFlight` holds only a wait or a timer (`session_cron`, or a `local_bash` that the handoff does not name as work), stop it now; else (real work that the handoff names, e.g. a detached run of a unit) stop it when that work ends, and try again at your next context check (Kaya, 2026-11-17).
   - Never stop a session of another chain, or one that waits on Jm (`blocked`; Kaya, 2026-11-08).
5. **Remove the previous session's worktree** if you work in a different one. Each chain session that starts its own worktree leaves the old one behind; on 2026-10-29 that was ~130 worktrees (Kaya and Intake), ~30 GB, and a 98%-full disk. Remove it only when all of these hold:
   - its branch is merged (Kaya: `git merge-base --is-ancestor <branch> main`) or pushed (`git -C <path> rev-parse HEAD` equals `origin/<branch>`);
   - neither the handoff nor a watcher still uses it (`lsof -d cwd -Fn | grep <path>` is empty).

   Then run `git worktree remove <path>` without `--force`: git refuses a tree with changes, and the branch stays. If git refuses, leave the tree and name it in your report (Kaya, 2026-10-29: ~130 worktrees, a 98%-full disk).
6. Continue from **Next steps**. Keep the same rules (Kaya, 2026-10-27). At the next guard note, run this skill again with `<n+1>`.
