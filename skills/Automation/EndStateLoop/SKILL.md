---
name: EndStateLoop
description: Run a product build over many sessions toward a stated end state without drift, with a scoreboard that has one row per end-state sentence, an outside examiner that marks it, a per-project orchestrator that spawns one-unit builder sessions, and a no-move gate. USE WHEN end-state loop, project loop, loop drift, scoreboard, end-state board, examiner, exam a loop, orchestrator session, conductor, loop check, check in on the loops, set up a loop, convert a loop, loop status page, status update, feedback to the orchestrator, OR meaningful progress toward an end state.
---

# EndStateLoop

A loop that marks its own work drifts. This skill moves the judgment of progress out of the loop: the end state is an exam in a file, an outside session marks it, and the session that plans the work never builds and never marks.

The core files say what to do. The evidence, dated incidents and quotes behind each rule are in `Reference/WHY.md` (one section per file and step); read it only for the why (Kaya, 2026-11-18).

## The pattern

```
 FILES (the state)                    SESSIONS (short, one purpose each)

 SCOREBOARD.json <---- marks -------  EXAMINER      fresh never-seen set, fixed brief
     |                                    ^
     | top red row                        | "unit ready"
     v                                    |
 unit contract   <---- writes ------  ORCHESTRATOR  one per project; it loops
     |                                    |
     | the only input                     | spawns and closes
     v                                    v
 RESULT.md       <---- writes ------  BUILDER       one unit, own worktree, no successor
```

| Role | Does | Never |
|---|---|---|
| **Orchestrator** (one per project) | Ranks the red rows by their effect on the key drivers, takes the top one, writes a unit contract, spawns and closes sessions, merges and deploys after a pass | Edits product code. Marks a row. Writes the examiner's brief or sets. Acts on a report without evidence on disk (Kaya, 2026-11-09; ranking: 2026-11-18) |
| **Builder** (one per unit) | Builds one unit from its contract, runs its own checks, writes `RESULT.md`, ends | Touches the board or the exam folder. Spawns a successor. Goes past 40 % context (then the unit was too large) (Kaya, 2026-11-09) |
| **Examiner** (outside the loop) | Runs the row's frozen pass rule on the real product with a set that the builder never saw. Writes marks. Runs the product review and may propose an order | Reuses a set. Takes the builder's own test or prose as proof. Marks with a judge that did not pass its own test (Kaya, 2026-11-09) |

## The board *(Legacy: SCOREBOARD.json loops only)*

One file per project, `SCOREBOARD.json`, one row per sentence of the end state. Tool: `bun ~/.claude/skills/Automation/EndStateLoop/Tools/Board.ts`. The board is **not** in git: it lives at one fixed path outside every worktree, in the project's ignored data folder or its evidence folder (Learn: `data/endstate/`; the edition: `~/projects/intake-backups/endstate/`). The project's `AGENTS.md` and each orchestrator handoff carry the line `Board: <absolute path>`. The tool locks each write and keeps the last version as `SCOREBOARD.json.bak`; the `marks` and `units` lists are the history. The board folder also holds `EXAMINER-BRIEF.md`, `units/`, `requests/` (one exam request per examiner session), `exam/` (sets and evidence), `REVIEW-<n>.md`, `REPLAN-<row>.md`, `KEY-DRIVERS-<n>.md` and `HOLES.md` (Kaya, 2026-11-18).

| Status | Meaning |
|---|---|
| `proven` | The examiner ran the frozen pass rule on a never-seen set, and it passed |
| `claimed` | The loop's own test passes. No outside exam yet |
| `failed` | The last run of the frozen rule failed |
| `untested` | No test without a person exists, or it never ran |

**Progress** is the end-state path, run end to end by an agent on the real product as Jm would use it, with before and after images of what changed. Each handoff and report to Jm opens with it per key driver (`KEY-DRIVERS-<n>.md`): did what Jm receives get better, yes or no. Rows `proven` is a support count, not progress (Kaya, 2026-11-18: rootcause SYNTHESIS-1).

## Status page *(Legacy: SCOREBOARD.json loops only)*

Jm reads legacy board loops on one private claude.ai page: **https://claude.ai/artifact/HYZQ2KKQxtwphAwRGs8kXb** (source `Tools/StatusPage.html`). Jm's words that define it, and the orchestrator's steps: `Workflows/Legacy/Orchestrate.md`, section "Status page". If you change the page, read `Workflows/Legacy/StatusPageChange.md` first.

The page is a copy of the record on disk next to the board (`status/`; `Workflows/Legacy/Orchestrate.md`, "Status page"); only a Claude session writes it (ArtifactData). Store rule: only the owner writes (a Contributor-level write is refused) (Kaya, 2026-11-18).

## Rules

Jm's words (in force: `FEEDBACK.md` in this folder for all loops and each project's `FEEDBACK.md`; they outrank these rules, which cite them):
- No row waits on Jm. "why can't we test the end state without me? none of the end state is unverifiable … do not take the easy way out" (2026-11-09). Jm does the final check only.
- No use is measured or reported during the build: "i am not using edition or learn until they are completed. so they need to stop trying to measure usage. this was stated directly a while back. same goes for all projects at this time" (2026-11-18, F-030). The end state's use-based final check is read only at Jm's final test.
- No limit claim without a test. Before "cannot", "not reachable", "blocked" or "no data" (in a report, a contract, a wait or a handoff lesson), name the test and its result; else write "not tested" (Jm, 2026-11-09: "none of the end state is unverifiable").
- Only Jm stops a plan (Jm, 2026-11-08: "we shouldn't stop arbitrarily"). A re-plan is not a stop. A gate that waits on Jm gets one question with a default (Kaya, 2026-11-09). The default is never "wait" (Jm, 2026-12-08, F-010: "these aren't blockers. they shouldn't spiral without them"): it is the best public or stand-in input that the loop finds (online video, public datasets, published measurements), and work on the gap goes on with it. Jm's own input (his room, body, pictures) is the last check: it comes to him only after the product passes its bar on the real-world stand-ins (Jm, 2026-12-08: "i want these items to come to me only after they are confident that this works on these other real-world examples"). A product input is the general one ("it just needs to work with a camera video"), never Jm's own device or app (Kaya, 2026-12-08: from roomtwin F-016; Jm's words do not say this for all products). A stand-in has truth from outside the product: a person, room or item made with the product's own model is a self-check, not a stand-in (Kaya, 2026-12-08: audit F-010).
- No stall (2026-11-18, edition F-025, form-doc F-010): "i want to ensure they are unblociking themselves and not taking the easy way out. these should not be stalling". A failed test tool, a wait for data and a weak first check do not stop product work (`Workflows/Legacy/Orchestrate.md` steps 2-3).
- Handoff at 40 % context (Jm, 2026-10-27: "once it reaches 40% it should spawn a new session"), by the Handoff skill. Free the work memory that is no longer needed (Jm, 2026-11-08: "cleaning up work memory that is no longer needed").

Kaya's design rules (change them with evidence):
- **Finishing work** (Kaya recommendation, approved by Jm 2026-12-16: "apply, then merge and push"; Fable 5.2 prompt audit; adapts Anthropic's Fable 5.2 finishing-work text to Jm's "these should not be stalling" above): finish the work that your unit or step owes. An ordinary obstacle (an error, a timeout, a locked file, an empty result, a failing tool) is not a blocker: find its cause, then wait and retry, fix the request, or use another tool or source. A deliberate blocker (a permission refusal, a file marked not to touch, a safety gate) stays: say what you found, and go on with the work that does not need it. Do not end a turn with an offer to continue or a list of what remains while that work needs no input from Jm; a question for Jm goes in the report with its default, and the work goes on. The confirmation steps for risky or irreversible actions stay.
- **Stage-Start Reuse Scan (mandatory before Slice 1 of any capability)** (Kaya, 2026-12-07: from the F-008 playbook; Jm's words do not say this): Before opening Slice 1 of a new capability — and before writing `> 300` lines of custom algorithmic or perception code — list existing OSS models/libraries (license, `16 GB` M1 or free Colab fit, `1`-slice smoke test) and test reuse first. Headless `agy` loops queue package installs via `<state>/agy-loop/PACKAGE-REQUESTS`.
- **Measure-Only Cap (`<= 1/3`)** (Kaya recommendation, approved by Jm 2026-12-07, F-008: "proceed making all changes from adjusted playbook"): At most **`1` in `3` units/slices** may be measure/eval/harness-only; never build instruments that grade synthetic test persons, click pages, or quiz wording.
- **Person inputs in the product** (Kaya's wording, written after Jm's 2026-12-07 playbook approval (F-008); not his words. Limited by Jm 2026-12-08, roomtwin F-016: "it just needs to work with a camera video"): tests stay 100 % human-free (synthetic or held-out fixtures). A product may ask a person for a `<= 5`-second input (a tap, a typed length) only where Jm's words for that product allow it; otherwise the product works from its named input alone. A test never feeds truth data as the "person's" input; a scored arm that uses one is reported beside the input-free arm, never in its place.
- A test with a known answer comes first: planted faults, planted items, planted facts, held-out samples. A judge marks a row only after the judge passed its own test (Kaya, 2026-11-09).
- The pass rule is in the board before the run. A set is used once; after the run it is burned (Kaya, 2026-11-09).
- A unit fits one builder session. Two closed units in a row with no board move: the orchestrator re-plans with a different approach (`Workflows/Legacy/Orchestrate.md` step 1; `Board.ts gate` exits 5; the count is context, and no command refuses because of it). A move is a unit that closed `pass` and put a change live (`--shipped` is not `none`); a row mark is not needed. A unit that shipped nothing is not a move, even when its row went up (Kaya, 2026-11-09).
- **Step back, not one more lever** (Kaya recommendation, approved by Jm 2026-12-07, F-007: "yes. approved"). A re-plan names the stage that causes the failure: where a stage's truth exists, score with that stage's truth input in turn (an error budget). At least one new approach is an existing tool or a different input, where one exists (Jm's reuse rule, 2026-11-29: "if we can get 90% of the way there with existing tech, let's do that and then build custom later", roomtwin F-003). A plan of many sessions with no board (a ProjectStandard `<project>-build-N` chain) runs the same rule: 2 units on one gap with no change in the default output → the next unit compares approaches (ProjectStandard, point 4, job 6).
- **Tune on seen cases only.** A fix holds on all seen cases by a clear margin, not only on the case that showed the fault. A held-out case (a room, a person, a page that the build never tuned on) runs only in an exam or a product review; after a run it is a seen case. Count the held-out cases that are left before you spend one (Kaya recommendation, approved by Jm 2026-12-07, F-007).
- **A bar is a label, not a gate.** An unmet bar does not hold the next milestone or slice (`Workflows/Legacy/OrchestrateV2.md` step 11; end to end first). While a bar is unmet, one builder slot may take the next slice (Kaya recommendation, approved by Jm 2026-12-07, F-007).
- After each merge, a fresh reviewer audits the unit's claims against the product (`Workflows/Check.md`, "Claim audit (per merge)"). A failed audit revokes the move (`Board.ts unit-audit`; Kaya, 2026-11-24).
- **Bars for "met"** (Kaya, 2026-11-24: from form-doc F-029; Jm's words do not say this): a small-v1 current bet lists, for each item, the measured number now with its source (an exam or a product output, never a builder claim), the bar, and the test. Every status post gives 2 or 3 driver numbers with `Status.ts post --number "LABEL|NOW|BEFORE|BAR"`. Examples: edition `intake/AGENTS.md` "Bars for met"; form-doc `AGENTS.md`.
- Each unit is a `product` unit: it changes what Jm receives. A test tool is built only inside a driver's product unit; product units never wait for a row's test tool or mark. A row's test rule has at most 2 versions; then the examiner judges the product directly (`Workflows/Legacy/Exam.md` step 2; Kaya, 2026-11-18: rootcause SYNTHESIS-1).
- **Models by role** (Jm 2026-11-29, F-004: "fable models for orchestrators and opus 5.5 for builders"): `claude-handoff-spawn.sh` starts `<project>-orch-<n>` and `<project>-build-<n>` on Fable (`claude-fable-5-2`) (Agent, approved by Jm 2026-12-15: "do all 3") and `<project>-unit-<id>` on Opus 5.5 (`claude-opus-5-5`); a builder agent is spawned as `subagent_type: "general-purpose"` (no turn cap; the Engineer agent stops at 50 turns) with `model: "opus"`, and `effort: "high"` for perception, drape and research units, `"medium"` for small fixes (Kaya recommendation, approved by Jm 2026-12-08: "all of this is approved. make all changes as you recommend"). `LOOP_MODEL=<id>` on a spawn line overrides one spawn. Examiners and the watch keep the default.
- At most 2 builders per project at one time (16 GB Mac), and only on rows that touch different code (Kaya, 2026-11-09).
- Heavy runs go through `Tools/runlock.sh <lock dir> <session name> <command…>` with the two locks that the examiner brief names (Learn: `data/endstate/RUN.lock` and `data/endstate/MODEL.lock`): the memory lock for one memory-heavy run at a time (a browser, a test suite over the product, a copy server, a fault run); the model lock for one batch of model calls at a time. A run that needs both gives both in one call, the memory lock first (`runlock.sh <memory lock>,<model lock> <you> <command…>`). Never nest two runlock calls (the tool refuses). Waiters queue first come, first served (tickets in `<lock>.queue/`); only the merge check of a proven unit runs with `RUNLOCK_FIRST=1`, and it goes first. Never remove a lock that you do not own. A live content apply writes the live vault: it takes both locks too. (WHY.md, Lessons moved from memory; Kaya, 2026-11-10)
- A copy of the data is not a copy of a shared quota. Free model pools and API limits that the live product uses are live resources: each contract and brief names them and the cap for test runs (Kaya, 2026-11-09).
- A daemon restart kills every background session. Resume each one with `claude --bg --resume <sessionId>` and no flags (with flags the CLI starts a copy with a new id). Before any resume, stop or rm of a session, commit and push its branch. Long runs work in a `git worktree add` tree (Kaya, 2026-11-10).
- A wait is not a session: end the turn, and wake on the done message. While you wait (a builder, a lock, a long run), keep one background command in flight (`run_in_background`; the orchestrator: `Tools/waitboard.sh`): the daemon retires a background session that sits idle at its prompt with nothing in flight after about 60 min. Stop every process that you started (Kaya, 2026-11-09).
- Marks are a convention, not a lock: the threat is honest drift, not forgery. `Board.ts` refuses a `proven` mark without the examiner role, a set id and evidence on disk (Kaya, 2026-11-09).
- **The weekly-usage stop.** `~/.claude/bin/loop-usage-guard.sh --chain <your session name>`: the orchestrator at the start of each session; a builder or an examiner before each slice or batch of model calls. There is no earlier line: below the limit, work as usual. At exit 3, the orchestrator saves, writes a PAUSED handoff, starts nothing, reports and stops (a build-tier stop ends at the weekly reset and the chain resumes then with no word from Jm; a pause that Jm ordered, and the 60 % and 75 % tiers, resume only on his word); a builder or an examiner commits and pushes what is done, writes `RESULT.md` or its report with the steps left, reports and stops (Kaya, 2026-11-18: usage guard).
- **No permission prompts** (builder, examiner): a prompt hangs a background session. Do not run `rm`: move a file to `~/.Trash`, or leave scratch in your job tmp. If a command is refused, do not run it again. A refusal by a permission rule or the safety check is a deliberate blocker: do not get the same result another way (another tool, a script or a subagent); write it in `RESULT.md` or your report, and go on with the work that does not need it (Kaya, 2026-11-18; blocker clause: Kaya recommendation, approved by Jm 2026-12-16: "apply, then merge and push").
- **Rows that need Jm (2026-11-18 ~17:0x, verbatim):** "no rows should be added that need work from me until all other rows have been completed" (Learn F-029, edition F-033, form-doc F-019). Setup adds no row whose work or test needs Jm (taps, opens, filming, ratings, labels, a Takeout) to any board until every other row is proven; Learn's proposed D1 row (edition carries Learn's target, one tap starts a session) was not added. (memory file `project_endstate_loop_pattern_20261109.md`, line 33)
- **3-hour Loop Progress Auditor (`STEER.md`):** Registry at `~/.kaya/state/loop-audits/projects.json` (4 active loops by default; managed via `loop-pulse.py`). If `<state>/STEER.md` exists, honor its course-correction (subordinate to `FEEDBACK.md`) before picking the next unit and move it to `~/.Trash` once its `Retire when` exit check passes or 2-unit expiry elapses (Kaya, approved by Jm 2026-12-14: "yes, 3 hrs is great, and these 4 loops for now").

## Workflow Announcement

```
Running the **WorkflowName** workflow in the **EndStateLoop** skill to ACTION...
```

## Workflow Routing

Active `ProjectStandard` & `agy` loops read only what their current step needs (cutting startup read overhead in half; Kaya, 2026-12-07: F-008 playbook). **`Workflows/Legacy/*`: Legacy: SCOREBOARD.json loops only — active ProjectStandard & agy loops do not read at start.**

| Workflow | Trigger | File |
|----------|---------|------|
| **Setup** | "set up a loop", "write the scoreboard", "convert a loop" | `Workflows/Setup.md` |
| **Build** | a session started from a unit contract | `Workflows/Build.md` |
| **Check** | "check in on the loops", "are the loops making progress" | `Workflows/Check.md` |
| **Run** | a blind product walk runner (`RUN-SCRIPT.md`) | `Workflows/Run.md` |
| **Research** | a stalled-gap lab comparison | `Workflows/Research.md` |
| **Orchestrate** *(Legacy)* | Legacy: `SCOREBOARD.json` loops only — active `ProjectStandard` & `agy` loops do not read at start | `Workflows/Legacy/Orchestrate.md` |
| **OrchestrateV2** *(Legacy)* | Legacy: `SCOREBOARD.json` loops only — active `ProjectStandard` & `agy` loops do not read at start | `Workflows/Legacy/OrchestrateV2.md` |
| **Exam** *(Legacy)* | Legacy: `SCOREBOARD.json` loops only — active `ProjectStandard` & `agy` loops do not read at start | `Workflows/Legacy/Exam.md` |
| **Watch** *(Legacy)* | Legacy: `SCOREBOARD.json` loops only — active `ProjectStandard` & `agy` loops do not read at start | `Workflows/Legacy/Watch.md` |
| **ForeignLoop** *(Legacy)* | Legacy: `SCOREBOARD.json` loops only — active `ProjectStandard` & `agy` loops do not read at start | `Workflows/Legacy/ForeignLoop.md` |
| **StatusPageChange** *(Legacy)* | Legacy: `SCOREBOARD.json` loops only — active `ProjectStandard` & `agy` loops do not read at start | `Workflows/Legacy/StatusPageChange.md` |

## Examples

**Example 1: A new project loop**
```
Jm: "set up a loop for form-doc"
→ Setup: write SCOREBOARD.json from the end-state text, one row per sentence
→ write the examiner brief and the orchestrator start file from Templates/
→ start the orchestrator in the project folder; report the board to Jm
```

**Example 2: The orchestrator's turn**
```
Session formdoc-orch-3 starts from its handoff
→ Orchestrate: Board.ts gate → Board.ts next → unit contract for row R4
→ spawn builder formdoc-unit-U12; start waitboard.sh in the background; end the turn; wake on its done message
→ examiner marks R4; on a pass merge and close the sessions
```

**Example 3: A check from outside**
```
Jm: "check in on the ongoing loops"
→ Check: read each board, the job states and the newest results against the disk
→ report alive / per key driver: better, yes or no / drift signs / usage; send findings to the orchestrators
```

## Quick Reference

Commands and tool usage: `Reference/QUICK-REFERENCE.md`. Templates: `Templates/UnitContract.md`, `Templates/ExaminerBrief.md`, `Templates/OrchestratorStart.md`.

## Integration

### Uses
- **Handoff** (`Automation/Handoff/SKILL.md`): the 40 % handoff and `bin/claude-handoff-spawn.sh` (it runs `Board.ts gate` when a handoff has a `Board:` line).
- **ProjectStandard** (`Development/ProjectStandard/SKILL.md`): `AGENTS.md`, `FEEDBACK.md`, the product review.
- `bin/loop-usage-guard.sh`: the weekly-usage stop.

### Feeds Into
- Each project's `SCOREBOARD.json` and `FEEDBACK.md`; LucidTasks parent task of the project.
- `FEEDBACK.md` in this folder: Jm's words in force for all loops, one dated line each; every loop session reads it with its project's file (ProjectStandard v5, point 3). A project's file gets only words about that product.
- The status page (https://claude.ai/artifact/HYZQ2KKQxtwphAwRGs8kXb): status posts only. It is no longer a door for feedback: its `feedback` collection held 0 documents on 2026-12-14 (ProjectStandard v5).
