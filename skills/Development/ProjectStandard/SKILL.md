---
name: ProjectStandard
description: The project standard. Each project gets one auto-loaded AGENTS.md (intent, bar, current bet, limits) and a FEEDBACK.md inbox for Jm's words; a product review keeps both current. USE WHEN new project, start a project, set up a project, Jm feedback about a project, capture project feedback, product review, project status, status of my projects, move a project to the standard, the AGENTS file for a project.
---

# ProjectStandard

A **project** is a product Kaya builds for Jm over many sessions, usually a folder in `~/projects/`. This standard is the floor that every project shares. It says WHAT each project makes clear, never HOW to build. A project may add any files and methods it wants.

**Version: v4** (2026-12-08) · Owner: Kaya · **Review: 2026-12-08** (keep, cut, or change; see "Upkeep")

## Why it exists, and its limits

Jm, 2026-11-08 (verbatim): "if we are going to include this (and we don't need to), we should have clear reasons for doing so and a clear path to ensure our vision is implemented correctly." After the analysis: "proceed with your recommendation".

The problems it targets:
1. **Sessions forget.** Intent that is not in a file loaded at session start gets lost, and agents drift toward what they can measure (10-31 audit: three loops optimised proxy metrics).
2. **Jm's words did not reliably reach the project.** He said things in other sessions and had to repeat them (11-01; 11-02: "is that still happening? or has it been ignored?").
3. **Each new project re-learned the same lessons** from a hand-written brief.

The limits, from research (every rule below follows from them):
- **Only facts an agent cannot infer.** Context files raise cost by over 20% and do not generally raise task success; they help with non-standard facts (Gloaguen et al., 2026, arXiv 2602.11988). So `AGENTS.md` holds Jm's intent, bar, current bet and limits. No repo overview and no stack notes (Kaya, 2026-11-08).
- **In the path, or dead.** `AgentProjectSetup` (23 files, 89 tests) had zero uses in 5 weeks and was deleted on 2026-02-26. So the standard acts only at points that every session already passes (Kaya, 2026-11-08).
- **No gates.** A mandated checklist with no real use changed nothing (Ontario, 2014). Nothing here blocks work. Reports are loud; work goes on (Kaya, 2026-11-08).
- **The product, not the process.** "The process is not the thing" (Bezos, 2016). Judge a project by its real product, never by how well it follows this file (Kaya, 2026-11-08).

## The files

Copy the starters in `Templates/` once. After that, the project owns its copies (Kaya, 2026-11-08).

| File | Holds | Written by | Read by |
|---|---|---|---|
| `AGENTS.md` (aim: about 1,500 tokens) | intent in Jm's words, how the real product is judged, current bet, limits, status | the first session; rewritten at each product review | every session, automatically (Codex reads it natively; Claude Code reads it through `CLAUDE.md`) |
| `CLAUDE.md` | the one line `@AGENTS.md` | the first session | Claude Code |
| `FEEDBACK.md` | Jm's words about the project that wait for a decision, verbatim. Open items only | any session that hears Jm (capture) | every session, at its start |
| `FEEDBACK-HISTORY.md` | decided items, newest first: Jm's words, the decision, the outcome | the session that decides an item; the product review (outcomes) | no session at its start; search it by number or by words |

- **State** (what happened, what is next) goes in the handoff, not in `AGENTS.md`. **History** goes to git (Kaya, 2026-11-08). **Decided actions that need a person** go to LucidTasks (Jm, 2026-09-19: "these things should have tasks created in lucidtasks").
- **Public repos:** `AGENTS.md`, `FEEDBACK.md` and `FEEDBACK-HISTORY.md` hold Jm's words. In a public repo, add all three to `.gitignore`. In a private repo, commit them. (Kaya's default, approved by Jm on 2026-11-08.)
- **Why a history file, and not git alone** (v3): git keeps only committed states, and a feedback file can stay uncommitted for days (2026-11-25: 3 of 3 live files). An item that is captured and decided between two commits would leave no trace. `Outcome` is also written after the decision. So a decided item moves to `FEEDBACK-HISTORY.md`, and git versions that file too (Kaya, 2026-11-25: from Jm's question, "shoudl their be a feedback history?").
- **Comply or explain:** any section may say `n/a: <specific reason>`. "Not needed" is not a reason. These reasons are input for the review of this standard (Kaya, 2026-11-08).

## The five points where the standard acts

```
project starts ─► each session starts ─► Jm speaks (any session) ─► product review ─► project ends
```

1. **Project starts.** The first session copies the starters (`AGENTS.md`, `CLAUDE.md`, `FEEDBACK.md`; `FEEDBACK-HISTORY.md` at the first decision) and fills `AGENTS.md` from Jm's words (verbatim, dated, with source). For the ambitious version, apply memory `feedback_ambitious_version_beyond_parity`: start from the best possible experience; measure a change in the person, not a grade of an artifact; name what no product does today (Kaya, 2026-11-08: from memory `feedback_ambitious_version_beyond_parity`; Jm's words do not say this).
2. **Each session starts.** For a project on the standard, start the session IN the project folder, so that `AGENTS.md` loads. (A project not yet on the standard keeps its current workflow until its next product review.) For handoff chains, pass the project folder as the `<workdir>` of `claude-handoff-spawn.sh`, never `~/.claude`. Global `CLAUDE.md`, skills and hooks still load there (probe, 2026-11-08). Read `FEEDBACK.md` (it holds only the items that wait). Jm's newer words win over older text. If an open item conflicts with the current bet and cannot wait for the review, follow Jm's words and record the decision on the item (Kaya, 2026-11-08).
3. **Jm speaks, in any session.** The capture rule (global `CLAUDE.md`, section "Projects"):
   - Feedback is Jm's own message in the current session. Quotes of Jm in files and handoffs are not new feedback (Kaya, 2026-11-08).
   - Append his words verbatim to the project's `FEEDBACK.md` under `## Open`, as the next `F-NNN` item, with the situation and the need. The next number is the highest `### F-NNN` in `FEEDBACK.md` and `FEEDBACK-HISTORY.md`, plus 1. If the file does not exist, create it from the starter (Kaya, 2026-11-08; the count of both files: 2026-11-25).
   - Say in the same reply where the words went, for example "Saved to piano2video FEEDBACK.md as F-014." (Kaya, 2026-11-08)
   - Capture direction even when the current session acts on it at once. Then the decision is "accepted → this session", and the item goes straight into `FEEDBACK-HISTORY.md`: it does not wait (Kaya, 2026-11-08).
   - If two projects fit, pick the better one and name it, so Jm can correct it in one word (Kaya, 2026-11-08).
   - If an earlier item says the same thing (search `FEEDBACK-HISTORY.md` too), add `+1 <date>` to it instead of a new item (Kaya, 2026-11-08).
   - **Words about a method, not about one product,** go once to the feedback file of that method's skill, not into each project's file. For the end-state loops that file is `~/.claude/skills/Automation/EndStateLoop/FEEDBACK.md`. (Kaya, 2026-11-25: 84 of 126 items in four project files were copies of 33 quotes about the loops.)
   - In a Claude Code session, write the item yourself; do not send it through the LifeOS Router. A durable fact about Jm may also go to Auto Memory (Kaya, 2026-11-08).
   - When you capture, do not ask Jm to rate, confirm, or add detail. This limit is about capture only. A project's own review or rating packs are its own method (Kaya, 2026-11-08).
   - **The doors.** Jm's words reach `FEEDBACK.md` by three doors. All three write the same item format and tell Jm where the words went (Kaya, 2026-11-08: v2, after Jm's "go"):
     - **Claude Code sessions:** the rule above (global `CLAUDE.md`). The receipt is in the same reply.
     - **Telegram text and voice:** the LifeOS capture Router label `PROJECT_FEEDBACK` (`skills/Productivity/LifeOS/Capture/Router.ts`) appends the item. The reply says, for example, "Saved your words to piano2video feedback, F-004." If the Router cannot match the project, the remark goes to the Scratch Pad `## Items`, flagged, for the next door.
     - **Obsidian Scratch Pad:** the daily 09:00 organizer (`skills/Productivity/InformationManager/Workflows/Organize-ScratchPad.md`) routes it by `skills/Productivity/InformationManager/docs/InformationLayout.md` home 5. The receipt is in `~/Desktop/obsidian/Kaya/Routing History/<date>.md`.
     The Router and the organizer match a project by its folder name, its `# ` title and the `Also called:` line in `AGENTS.md`.
4. **Product review.** Default cadence (Kaya recommendation, approved by Jm 2026-12-08: "all of this is approved. make all changes as you recommend"): a review runs when the default output changes, after 2 units on one gap with no change in the default output, or when Jm's new words arrive; and at least weekly. `AGENTS.md` may set another cadence. The reviewer did not build the last stage. The reviewer judges the real product with default settings (watch it, listen to it, use it; Kaya, 2026-11-08). The review does six things:
   1. Give every open item a decision, and move the whole item to `FEEDBACK-HISTORY.md`, newest first. A session that decides an item between two reviews moves it at once. The decision is one of: accepted (→ where), declined (with a specific reason), snoozed (with a return trigger), or duplicate (of F-xxx). Nothing stays open as a backlog. If a declined idea comes back, it gets a `+1`; the count is a signal (Kaya, 2026-11-08; the move: 2026-11-25).
   2. Rewrite `## Current bet` (ranked gaps plus "Not now") and date it (Kaya, 2026-11-08).
   3. Fill `Outcome` on the items in `FEEDBACK-HISTORY.md` whose change shipped, so that Jm sees what his words changed (Kaya, 2026-11-08).
   4. Add one line to `~/.kaya/state/project-standard-friction.md`: `<date> · <project> · <what in the standard helped or hurt, or "none">` (Kaya, 2026-11-08).
   5. Look at the OTHER projects in `ProjectStatus.ts`. If an `active` project shows old "last work", no "newest handoff PAUSED", and no running session of its chain (`claude agents`), it stopped without Jm's word. Check that it is still relevant (point 5). If it is, restart its chain from its newest handoff (`claude-handoff-spawn.sh`; the usage guard applies); if you doubt it, pause it as point 5 says. Name it in your report to Jm either way. The age is context, not a rule: judge it with the project's own state (Kaya, 2026-11-08).
   6. **Step back before you rank** (Kaya recommendation, approved by Jm 2026-12-07, EndStateLoop F-007 & F-008). (a) For each failing part of the bar, name the stage that causes it: where a stage's truth exists, score with that stage's truth input in turn (an error budget). (b) **Stage-Start Reuse Scan (mandatory before Slice 1 of any capability):** Before opening Slice 1 — and before writing `> 300` lines of custom algorithmic/perception code — list existing OSS models/libraries (license, `16 GB` M1 or free Colab fit, `1`-slice smoke test) and test reuse first (Jm's reuse rule, 2026-11-29, roomtwin F-003; the thresholds: Kaya, 2026-12-07, Jm's words do not say them). (c) Two units on one gap with no change in the default output: the next unit for that gap compares at least two other approaches, one of them an existing tool or a different input where one exists; it is not one more lever of the same approach. (d) **Measure-Only Cap (`<= 1/3`):** At most `1` in `3` units/slices may be measure/eval/harness-only (no instruments grading synthetic test persons, click pages, or quiz wording). (e) **5-Second Human UX Inputs Allowed:** Keep automated tests 100% human-free via synthetic/held-out fixtures, **but** do not conflate zero-human *testing* with zero-input *product UX* — fast `<= 5`-second human inputs (1-tap confirm, typed wall lengths, USB-MIDI) are encouraged over brittle zero-shot heuristics (Kaya, 2026-12-07: written after Jm's F-008 go; Jm's words do not say this). (f) Held-out cases run only at a review, and a fix holds on all seen cases by a clear margin, not only on the case that showed the fault. (g) A bar gives a "met" label; it does not hold later slices. Write (b)–(g) rules concisely in `AGENTS.md`, and when a project switches driver (Claude → Gemini `agy`), update `AGENTS.md` `Status:` and link `LOOP-STATE.md` / `ENDSTATE.md`. Board loops keep legacy docs in `skills/Automation/EndStateLoop/Workflows/Legacy/`.
   7. **Rule tags** (Kaya recommendation, approved by Jm 2026-12-08: "all of this is approved. make all changes as you recommend") (CLAUDE.md "Rules and their source", Jm 2026-12-08). List the rule lines in `AGENTS.md`, the backlog, the map and the briefs that have no tag, and every "Jm" tag with no quote that says it; tag them (a "Jm" label with no such quote becomes "Kaya"). Check again each Kaya rule older than 30 days or whose premise changed: keep it, change it or drop it, and write why. A Jm rule is never dropped here; if its premise changed, ask Jm.
5. **Project ends or pauses: only on Jm's word.** Jm, 2026-11-08 (verbatim): "we shouldn't stop arbitrarily and should see things through until thier end (unless we have good reasons not to, as advised by you, but decided by me)".
   - A finished v1, phase, batch, slice list or brief "done when" is not an end. When the current bet runs out, write the next bet from the plan's remaining items, its "Not in v1" list and the ambitious version, and the chain goes on (Kaya, 2026-11-08: from Jm's words above).
   - A gate that waits on Jm is not an end. Ask once, with a default, in the report. The default is never "wait": it is the best public or stand-in input with truth from outside the product, and an ask of Jm comes only after the product passes its bar on those (Jm, 2026-12-08: "these aren't blockers. they shouldn't spiral without them"; EndStateLoop SKILL "Only Jm stops a plan"). Then do the next work that does not need him (Kaya, 2026-11-08).
   - Only Jm ends, pauses or cancels a project, or a stop rule that he set (example: the weekly-usage guard; Jm, 2026-11-08, above). Write it on the `Status:` line with the date and his words or the rule, for example `Status: paused · 2026-11-08 · Jm: "<his words>"`. A paused project keeps its files (Kaya, 2026-11-08).
   - Before a stalled plan restarts, check that it is still relevant: (1) the target is alive ("used" is not a test: Kaya recommendation, approved by Jm 2026-12-08: "yes to all 7", item 6), (2) the problem still exists in today's code or product, (3) it serves Jm now (his current Rocks, money, security, privacy, Mac health). If Kaya doubts a plan on any of these, pause it, write the reasons with the evidence, and ask Jm (one "Kaya — Needs Jm" task). It waits for his word (Kaya, 2026-11-08: from Jm's words on one plan, below; Jm's words do not say this). Jm, 2026-11-08 (verbatim): "are these plans still relevant? pause fable audit remediation unti you confirm this."

## Status and check

```bash
bun ~/.claude/skills/Development/ProjectStandard/Tools/ProjectStatus.ts            # one line per project
bun ~/.claude/skills/Development/ProjectStandard/Tools/ProjectStatus.ts --check    # also list gaps; exit 1 if any
bun ~/.claude/skills/Development/ProjectStandard/Tools/ProjectStatus.ts --root <dir> # also scan <dir>
```

The tool reads the files when you run it; it keeps no copy. It lists every git repo in `~/projects/*` (a repo without a stamped `AGENTS.md` shows as "not on the standard"), every folder there with the `project-standard:` stamp in `AGENTS.md`, every skill folder in `~/.claude/skills/<category>/` with an `AGENTS.md` (LifeOS), and each `--root`. Git worktrees are skipped. Each line shows "last work": the newest commit in the folder (any branch) or the newest handoff of the chain on the `Chain:` line, plus "newest handoff PAUSED" when that handoff records a stop. It reports; it never blocks work. The numbers are context: an old "current bet" date may be fine, and an `AGENTS.md` over the size budget prints as a NOTE, not a gap.

Run it when Jm asks for the status of his projects, and at each product review (Kaya, 2026-11-08).

## Move an existing project to the standard

Do this at the project's next product review, never in the middle of a stage (Kaya, 2026-11-08; also steps 1-6).
1. Write `AGENTS.md` from the project's current alignment doc. Copy Jm's words verbatim, and keep the order of the ranked gaps exactly. Keep the old doc as history: link it from `AGENTS.md` and do not delete it.
2. Create `FEEDBACK.md`. Put any of Jm's words that still wait for a decision under `## Open`; words that have a decision go to `FEEDBACK-HISTORY.md`. Look in the alignment doc, in the project's review or listen packs, and in its open LucidTasks tasks (search by project name and folder path).
3. For each open LucidTasks task of the project: if it waits on Jm's words, link it from the `FEEDBACK.md` item. If its work is done or superseded, close it with an outcome.
4. Add `CLAUDE.md` with the line `@AGENTS.md`.
5. Make every path in the handoff absolute (old handoffs assume `~/.claude` as the working folder). Then, from the next spawn on, pass the project folder as `<workdir>`.
6. Run `ProjectStatus.ts --check`. The project must show the current version (see "Version" above) with no gaps.

## Upkeep of this standard

- **Owner:** Kaya. Change the standard only because of friction lines or Jm's words. Record each change in "Changes" below, with its reason. Raise the version on any change to the starters. A project that is behind merges the new version at its next review (Kaya, 2026-11-08).
- **Delete unused sections.** At each review of this standard, delete any section that no project decision used (Kaya, 2026-11-08).
- **Review on 2026-12-08** (LucidTasks task). Keep, cut, or change it by these measures (Kaya, 2026-11-08):

  | # | Measure | Target |
  |---|---|---|
  | M1 | times Jm repeats a direction he already gave | 0 |
  | M2 | share of Jm's feedback items that get a decision within one review | 90% or more |
  | M3 | days from Jm's words to a product change he can see | measured, and falling |
  | M4 | new projects that get `AGENTS.md` in session 1, with no reminder | all |
  | M5 | product change per session | not lower than before |
  | M6 | size of `AGENTS.md` | about 1,500 tokens or less |

- **Kill steps** (if the measures did not move): delete this skill folder, the "Projects" section of `~/.claude/CLAUDE.md`, the project-standard line in `skills/Automation/Handoff/SKILL.md`, and the row in `skills/Development/SKILL.md`. The project files stay as plain notes and do no harm (Kaya, 2026-11-08).

## Changes

- 2026-12-08 · **v4** · The `AGENTS.md` starter adds "Check without Jm" (the build bar, with outside truth; Success stays the purpose) and the event-based review cadence; point 4 cadence and job 7 (rule tags, Kaya rules older than 30 days re-checked); point 5 restart check drops "used"; every rule line carries a source tag (CLAUDE.md "Rules and their source"). Reason: Jm 2026-12-08, "all of this is approved. make all changes as you recommend", after the rules audit (`~/.kaya/state/rules-audit-20261208/`). A project on v3 merges v4 at its next product review.
- 2026-12-07 · v3 (starters unchanged) · **F-008 unified playbook (Reuse Scan, Measure Cap, 5s UX Inputs, Legacy Board Archival, Driver Sync).** Updated point 4 job 6 with mandatory Stage-Start Reuse Scan (`> 300` custom lines / before Slice 1), `<= 1/3` measure-only slice cap, `<= 5`-second human UX inputs distinguished from synthetic automated tests, and driver-switch `AGENTS.md` sync. Source: Jm, 2026-12-07 15:07 PST: `"proceed making all changes from adjusted playbook starting with high-priority items"` (EndStateLoop F-008).
- 2026-12-07 · v3 (starters unchanged) · **Step back before you rank.** Point 4 gets job 6: an error budget by stage, the reuse question per gap, a comparison of approaches after 2 units on one gap with no default change, held-out cases only at a review, and a bar that does not hold later slices. Reason: roomtwin stalled on unseen rooms (5 of 6 bar checks failed on kokko and rooms 7-8; 3 units on the top 3 gaps on 2026-12-07 changed no product output), while its custom wall draft grew to 1,588 lines and the layout model named in its 11-29 research was never tried. Build-N chains do not run the EndStateLoop gate, so its re-plan rule never fired. Source: Jm, 2026-12-07: "is there an issue in our looping that is leading to this stalling behavior?" then "yes. approved" (EndStateLoop F-007).
- 2026-11-25 · **v3** · `FEEDBACK.md` holds open items only; a decided item moves to the new `FEEDBACK-HISTORY.md` (new starter); words about a method go once to that method's skill; the next number counts both files. Reason: an audit of the four loop projects found 35 of 43 open items already decided or answered, 84 of 126 items copied across projects, and no rule that removed old text; the edition's file grew from 1.8 KB to 62 KB in 17 days. Source: Jm, 2026-11-25 (verbatim): "is the feedback context getting too large? how are we handling getting rid of unnecessary context over time?" and "make changes and get existing projects to meet the new stadard. also if history lives in git, great. otherwise, shoudl their be a feedback history?" All projects moved the same day; `ProjectStatus.ts` counts decided items in both places.
- 2026-11-08 · **v2** · Starter `AGENTS.md` gets an `Also called:` line under `Status:`; point 3 names the three doors (Claude Code, Telegram and voice through the LifeOS Router label `PROJECT_FEEDBACK`, the Obsidian Scratch Pad through InformationLayout home 5). Reason: the Router matches a project by its names, and "the edition" did not map to Intake from the README alone. Source: Jm, 2026-11-08 ("would it make sense to add as an obsidian capture and/or a lifeos feature?" → "go"), after a dry run filed 4 of 4 project remarks into LifeOS logs. Projects on v1 add the line at their next review.
- 2026-11-08 · v1 (starters unchanged) · **Relevance before restart.** Point 5 and review job 5: a stalled plan restarts only after a relevance check (alive and used, problem still there, serves Jm now); a doubtful plan pauses with its reasons and waits for Jm. This replaces "keep going until he decides". Source: Jm, 2026-11-08: "are these plans still relevant? pause fable audit remediation unti you confirm this."
- 2026-11-08 · v1 (starters unchanged) · **No arbitrary stops.** Point 5 rewritten (only Jm ends or pauses a project; a finished phase or a Jm gate is not an end); review job 5 (check the other projects for silent stops and restart them); `ProjectStatus.ts` shows "last work" and scans skill folders. Source: Jm, 2026-11-08, after a sweep found plans that agents stopped after v1 or at a Jm gate (LifeOS, the Fable-audit remediation, ReverseSpec, Mastery, and others). Sweep: `~/.kaya/state/stalled-plans-sweep/`.
- 2026-11-08 · v1 · Created. Source: Jm, 2026-11-08 ("proceed with your recommendation"), after a first-principles analysis with three research sweeps (agent project methods, why templates live or die, feedback tracking). Plan, evidence and sources: `~/.kaya/state/project-standard-v1-plan.md`.
- 2026-11-08 · v1 (starters unchanged) · Jm asked whether the change affected the running loops. Scoped four rules so that it does not: the start-folder rule applies only to a project with `AGENTS.md`; capture counts only Jm's own message in the session; "do not ask Jm to rate" is about capture only (rating packs stay); the `AGENTS.md` size is a note, not a gap (Learn's file had been trimmed to 1,499 tokens to pass). The move steps now cover open LucidTasks tasks and absolute handoff paths.

## Gotchas moved from memory (2026-11-29)

- **Project data.** Each project's data lives in its own gitignored project folder, never in `~/.kaya`; never commit media; loops delete stage scratch media and report project disk size (Jm, 2026-11-04: "the videos themselves shouldn't be committed. … moved out of Kaya and into projects of their own"; scratch cleanup and size report: Kaya, 2026-11-04). Evidence: memory file `feedback_project_data_lives_in_its_project.md`.

### feedback-read-feedback-open-section-whole (memory file feedback_read_feedback_open_section_whole.md)

*Reading a project's FEEDBACK.md `## Open` with sed -n '/## Open/,/## /p' prints nothing: the intro line names `## Open`, so the range closes at once → false 'Open is empty' (Learn loops 17-18, 11-09; a review was misbriefed)*

On 2026-11-09 learn-loop-18 read `FEEDBACK.md` with `sed -n '/## Open/,/## /p'` and saw only the header. The intro line ("Every session reads `## Open`") starts the range, and the real `## Open` line ends it, so the 3 open items (F-006, F-007, and Jm's new F-008) never printed. The learn-loop-17 handoff also said "Open empty". I told product review 8 "Open is empty", so its first ranking ignored F-008 (Jm: "why does a trial need me? … test the end state without me") and I had to send it a correction.

**Why:** a range that matches its own start line, or one that the intro text names, gives an empty read that looks like "no feedback". Jm's newest words are the input that outranks everything; a false "empty" hides them.

**How to apply:** read Open with an anchored range that ends on the next h2 only: `awk '/^## Open$/{p=1;next} /^## /{p=0} p' FEEDBACK.md`, or Read the file's first 60 lines. Count the `### F-` items and state the count. Before a product review, re-read Open right before writing the brief (Jm may add words mid-session; F-008 landed during review 8). Never copy "Open empty" from a handoff without reading it (Kaya, 2026-11-09: learn-loop-18 incident). Related: [[feedback-verify-end-state-without-jm]], [[feedback-loop-product-review-cadence]].

**Write side (2026-11-10, endstate-setup-4):** inserting a new item "before the first `### F-` after `## Open`" puts it under `## Decided` when Open is empty (the orchestrator had moved F-008/F-009 out; edition F-010 landed in Decided until edition-orch-4 moved it, 2bc9175). Insert right after the `## Open` header block (its intro lines), then re-read Open with the anchored awk and check that the new id is in it (Kaya, 2026-11-10).

**Stale-source trap (same day):** I told Jm the edition's proven work was "not live" from its 09:19 handoff and board notes; the deploys had landed at 09:38-09:47. Before a "not live / not deployed" claim, read the newest evidence (the unit's `shipped` field, deploy logs, the runner's commit), not a handoff written before them (Kaya, 2026-11-10).
