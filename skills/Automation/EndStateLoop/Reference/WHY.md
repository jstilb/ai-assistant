# EndStateLoop: why the rules are as they are

The core files (`SKILL.md`, `Workflows/Orchestrate.md`, `Workflows/Exam.md`, `Workflows/Build.md`, `Workflows/Check.md`) say what to do. This file keeps the evidence, the dated incidents and the quotes that only explain a rule. Open it when you need the why of a rule; a session does not read it at its start. Each section names the core file and the step that its notes support. The text moved here from the core on 2026-11-18 (PLAN-25) with its words unchanged.

## SKILL.md

### Skill origin

Jm, 2026-11-09 (verbatim): "go ahead and build it, starting with the scoreboards. make a skill for this type of workflow so we can use it again in the future."

### Skill evidence

Why (evidence, 2026-11-09):
- Learn caught 16 of 16 of its own planted faults, and 6 of 10 from an independent writer.
- One session that plans, builds and marks: 12 handoffs in 10 hours (Learn). A conductor with bounded chains: 10 of 10 plans in about 9 hours with 2 conductor sessions (deepening, 2026-11-08).

### Skill board

Why one fixed path outside every worktree: the orchestrator and the examiner both write the board from different worktrees.

### Skill status page

- Redesigned 2026-11-18 after Jm: "this UI is not intuitive ... it is crowded, messy, the lack of interactivity is strange". This is why a page change is first used in a browser for each of Jm's tasks at 1280 px and 390 px and judged against the UI bar, not only for errors.
- The store rule (only the owner writes; a Contributor-level write is refused) was checked 2026-11-18.
- Jm's feedback reaches `FEEDBACK.md` at the orchestrator's next wake: at most about 50 min later.

### Skill rules: a move

Release 11, 2026-11-10: Jm, "how do we fixe the endstateloopso these aren't just writing tests, making rows that change nothing?" (Learn F-011, edition F-008). This is why a unit that shipped nothing is not a move, even when its row went up, and why a unit that changes nothing that Jm receives is not a unit (Orchestrate step 3).

### Skill rules: step back, tune on seen cases, a bar is a label (2026-12-07)

roomtwin, 2026-12-07 (F-007; evidence in `~/projects/roomtwin/.scratch/build/reviews/product-review-{10,11}.md` and `.scratch/build/reports/g11{a,b,c}-*.md`). Rooms that got work improved (kokko place 221-486 mm -> 71.8 mm; koivu shape 0.809 -> 0.907), but each unseen room failed 5 of 6 bar checks (review 10 kokko; review 11 rooms 7 and 8), and the merges since review 10 changed nothing on rooms 7 and 8. On 2026-12-07 three units on the top 3 gaps changed no product output (G11b and G11c no change; G11a failed its rule A; two of the three found faults in the test truth). Tuned levers passed by thin margins (0.08 deg, 0.12, IoU 0.007). The wall draft (`src/roomtwin/reconstruct/draft.py`) grew to 1,588 lines in 32 commits, many a rule for the room that had just failed, while the scoping research of 2026-11-29 (`capture-to-metric-3d.md`) named SpatialLM for walls from a point cloud and no unit tried it. Causes: the chain is a ProjectStandard build-N chain with no board, so the gate never fired; each review asked "which fault first?", not "which stage, and was an existing tool tried?"; held-out rooms became tuning rooms after one run (3 unseen public rooms left); the Success bar held slices 3-7. By contrast fittwin, whose gaps were missing features, closed 6 of 7 review-4 gaps in 4 days with the same unit method: small units fit feature gaps, not an open research problem.

### Skill rules: runlock

- How the two locks work: the model lock is light on memory; it keeps the call rate. A run that gives both locks in one call waits holding nothing, then takes the model lock ahead of the other model waiters.
- `RUNLOCK_FIRST=1` exists so that a proven change does not wait behind exam runs: a proven change goes before exam runs.
- Why two locks: on 2026-11-10 one Learn lock held 1 model batch and 5 waiters while 68 % of memory was free.
- Never nest: 2026-11-10: a nested call held the model lock idle behind 5 memory-lock tickets.
- `RUNLOCK_FIRST=1` for the merge check of a proven unit: 2026-11-10 09:53: an examiner that ran back to back took the lock again at once, while 7 waiters, two of them proven merges, waited up to 75 min.

### Skill rules: daemon restart

2026-11-10 09:59: a daemon restart killed 11 sessions, the whole Learn loop. Resumes with flags started copies with new ids, and the copies' original jobs then lost their `EnterWorktree` worktrees and branches (learn-exam-15, -18, -19; a `git worktree add` tree survived).

### Skill rules: wait in flight

- learn-orch-2, 2026-11-10 (05:56): the daemon retired it while it sat idle at its prompt with nothing in flight; a subscription is not work in flight.
- learn-exam-1, 2026-11-09 22:38: an idle notice came while the session waited on its own background run. This is why an idle notice is not a result.

### Skill rules: usage stop

The guard is checked before each slice, with no earlier line. This keeps the real stop close to Jm's limit, so no one stops early (2026-11-10: an early 87 % line held both loops idle below Jm's 90 %).

### Skill rules: no permission prompts

2026-11-10: learn-unit-U19 hung 55 min on a Bash with `rm`.

## Workflows/Orchestrate.md

### Orchestrate step 1

An addendum once answered a real stall (Learn, 2026-11-10 07:08). This is why only a full re-plan gets the `Re-plan at:` line, and why the gate reads that line, not the file time.

### Orchestrate step 2

The list of things that are not waits (the weekly usage, a missing prerequisite, "later in this chain") comes from Jm's check, 2026-11-10, F-015 and F-013.

### Orchestrate step 3

- Step 0 must decide: form-doc 2026-11-18: U19 closed "fail by one case" of 19; U15 closed an audio clock with 91.8 % recall on a raw false-onset bar; Jm, F-010: "not taking the easy way out".
- A unit that changes nothing that Jm receives is not a unit: Jm, 2026-11-10; Learn F-011, edition F-008 (quote under "Skill rules: a move").

### Orchestrate step 4

- "Workspace not trusted": the workdir `~/.claude` is safe because the contract tells the builder to read `AGENTS.md` first.
- Re-arm the wait at each wake: learn-orch-2, 2026-11-10 05:56 (see "Skill rules: wait in flight").

### Orchestrate step 5

The examiner starts from a request file, not a message: a file is evidence, and a message can arrive late or be held.

### Orchestrate step 7

2026-11-12: the edition held 103 worktrees, about 0.6 GB each, on a disk at 97 %.

### Orchestrate status page

- The page is a fourth door for Jm's feedback (SKILL.md, "Integration"). The session reads the page store and writes the item itself.
- `--answer` with an F-item from another door reads the item from `FEEDBACK.md`, and the page shows Jm's words with your answer.
- The page shows each goal by its sentence from the board, so a post names the goal as Jm sees it.
- The field limits exist because Jm reads the updates on a phone.

`--progress`: the page shows the facts next to the verdict, so a verdict that the facts do not carry is seen at once.

Plain words: Jm, 2026-11-18, on the first page: "it is crowded, messy". The first real updates were full of codes ("U66 (R22)", "exam-81", "E1 step 0").

### Orchestrate report

Row counts are not progress (Jm, 2026-11-10; Learn F-010, edition F-007: "are we making real progress towards the actual end state goals and not just some proxy metric?").

## Workflows/StatusPageChange.md

See "Skill status page" above (the 2026-11-18 redesign after "this UI is not intuitive").

## Workflows/Exam.md

### Exam step 2

The known-good and known-bad run before a new rule's first real run: rules that could never pass cost the loops days on 2026-11-17/18.

## Workflows/Build.md

### Build step 5

Look at each slice as Jm sees it: Jm 2026-11-18, F-026/F-030/F-015: "are the agents actually looking at the apps as they build them?"

### Build rules

A first check decides only with enough items: Jm, 2026-11-18: "not taking the easy way out".

## Workflows/Check.md

### Claim audit per merge (2026-11-24)

Problem: the form-doc loop on Gemini merged 23 units with 0 exams. Each unit was self-marked "moved". The exam that followed (exam-29) failed 7 of the rows it examined and found 2 false claims on Jm's page.

Why exams were not the fix: from 2026-11-09 to 2026-11-18, exams were the progress currency, and they became the work. Examiners used 43 % of the tokens. 49 of 124 failed marks were test defects, not product faults. The exam clock was removed on 2026-11-18. A new exam clock and a rank-by-exam rule, built on 2026-11-24, repeated two removed designs. The watch reverted them (commit 6ec5885c8).

Jm's 2026-11-19 design: a fresh reviewer after each merge, plus one exam per version. The claim audit is this reviewer, kept cheap and on the path to Jm.

Jm, form-doc F-029, 2026-11-24: "how do we ensure you as the orchestraor of orchestraotrs keeps other orchestrators accountable? how do those orchestrators maintain focus to make meaningful progress (even without you steering them)?" and, on exams: "just remember that we actually moved things away from exams before because they caused issues. it may actullay be helpful to see what we've tried before."

Principle: nobody checks their own work. Each layer is checked by something it cannot set. Jm sees the result without a pass through the checked layer.

First live result: U78 (2026-11-24 15:43). The auditor found 2 FALSE claims of 8 (6 true): "named by starting court side" was turn parity only, and "47 of 51" was a fitted pairing. The move was revoked. Earlier the same day, a revoked U76 and a failed U77 had made the gate say RE-PLAN, and the board refused the unit-open of U78 until a re-plan file existed.

A held post is a failure too: the watch held post form-doc-0060 for a correction post, and Jm's page had no update for 2 h (Jm: "why is the endstate loop artifact not being updated?"). Now the post goes at once with an audit line (`Workflows/Watch.md`, "Status page").

## Cuts of 2026-11-25

Jm, 2026-11-25 (verbatim): "how much of this is unnecessary deterministic tooling? these are file reads and writes. are we overcomplicating this skill?" Then: "make changes".

- `Status.ts pull` and `inbox` (about 190 lines): the page store held 0 feedback documents after 7 days; three incident fixes went into the save folder of `pull`, and one save held a session 8.5 h. A session now makes one ArtifactData query and writes the item itself.
- The contract text scan in `unit-open` (about 125 lines): a regex with negation rules read contract prose for `rm`, `EnterWorktree` and save paths. That is a judgement about content. The rule stays as text (SKILL.md, "No permission prompts"), and the stop guard shows a session that waits.
- The `unit-open` refusal on the no-move gate: the three projects hold 46 re-plan files, form-doc row E1 has 10 versions, and its board still showed stall 9. The gate produced documents, not moves. `gate` still prints the line and exits 5, as context for the orchestrator and for the spawn script.
- The internal-code check in `post`: a word blocklist on the model's text. The field sizes stay, because the page has fixed fields.
- `codex-unit.sh` and `Workflows/Codex.md`: the newest Codex run log on disk was from 2026-11-19. Git has both files.
- Before a new tool command: is it a lock, atomic state, the spawn substrate or machine state? If not, write the sentence, not the code.

## Cuts of 2026-12-07

Open point 6 of the feedback standard v3 follow-ups (task t-mwwjlrwa-69f3d7): keep or cut the two tools that served only a non-Claude loop driver, by Jm's Gemini decision. Jm's decision: form-doc runs on Gemini again, through the headless `agy-loop.sh` of the Gemini plugin `endstateloop` (slices since 2026-11-28; `form-doc/data/endstate/LOOP-STATE.md` quotes him: "run endstate loop on form doc"). That driver keeps its own `LOOP-STATE.md` and `ENDSTATE.md` and has no board; neither its scripts nor its prompt name the two tools. The board driver they served (`form-doc/data/endstate/orch-agy/loop.sh`) last ran on 2026-11-24, and its board (`SCOREBOARD.json`) has not changed since 2026-11-25.

- `Tools/ClaimAudit.ts` and its test (about 270 + test lines): the claim audit for a driver that cannot start Claude agents. A Claude orchestrator runs the same audit as an Agent from `Workflows/Check.md`, "Claim audit (per merge)"; that text stays.
- `Tools/watch/formdoc-board-requests.py`: it ran `Board.ts` writes outside the agy sandbox for the board driver.
- If a non-Claude driver uses a board again, restore both from git (`git log --diff-filter=D -- skills/Automation/EndStateLoop/Tools/ClaimAudit.ts`).

## Lessons moved from memory (2026-11-29)

Jm approved this move in the context audit plan (phase 3, PROMOTE). Each entry below is the memory file's body, copied unchanged. Headings inside a copied body were demoted by two levels so that they do not break this section.

### Judge and reader calibration

#### A lenient first reader needs a strict second reader (memory file feedback_lenient_first_reader_needs_strict_second.md)

*Sonnet classify-and-patch readers pass generic cases as "named"; a strict second reader with the examiner's NO examples and code-checked quotes found 5-10x more misses (Learn U27 11-17)*

A Sonnet reader that classifies AND patches lessons against a rubric is lenient on the hard criterion. Learn U27 (row R22, 2026-11-17): first-pass readers called "ok" 29 of 37 Volleyball and 25 of 29 Snowboarding worked examples, including cases the examiner's strict read had marked NO ("one turn finished across the hill"). A fresh strict reader, given the examiner's rule verbatim, 3 real NO examples, and a demand to quote the case line and the result sentence (checked by code against the text), found only 3 of 37 and 10 of 29 fully passing. The readers also varied a lot between subjects (Hip Hop 2 of 32 ok vs Volleyball 29 of 37).

Learn U30 (row R24, 2026-11-17), the same pattern on "does the Check ask only what the lesson teaches": the Layer-1 fixers for Software Architecture and Information Ecosystems called 65 of 66 and 55 of 56 flags false in about 70 s each (one picked its quotes by keyword search) and passed gaps like "the Check asks 'move the code or change the work', the Idea never names 'change the work'". A fresh "demand reader" (list each term, label, criterion or named option that the Check uses; one code-checked quote each; 3 NO + 2 YES examples) found SA 4, ML 2, Music 1 more. Also: my own patch checker skipped C2 on reworded text; the project's `c2.ts` caught 6 new runs. Run the project lints on the final copy, not only your own checker.

**Why:** the row exam needs two strict reads to both say YES; a lenient pass leaves most misses in place and the row fails again.

**How to apply:** for any LLM content pass that a strict examiner will mark, run two layers: (1) patch the obvious misses, (2) a fresh strict reader with the examiner's own NO examples and quotes verified by code. Then the builder reads every patch, runs a "new words" check (words in the patch that are in neither the lesson nor the anchor) to catch invented numbers, a hedge diff, and the project lints (Learn: A3, C2, K-lint, lintSubject K5/K8 banned words like "leaves"/"never"). Related: [[feedback-fixer-agents-anchored-drop-hedges]], [[feedback-per-item-judge-misses-pasted-ties]].

#### Fixer agents anchor on the judge and drop hedges (memory file feedback_fixer_agents_anchored_drop_hedges.md)

*LLM agents told to fix judge fails call every fail real and drop hedges/ties to fit limits; pair them with a deterministic hedge diff and an independent precision read*

Agents briefed to "fix these judge fails" judge nearly all of them real and over-fix, and when a word limit bites they cut hedges, ties to Jm's world or safety-adjacent lines.
Learn re-judge, 2026-11-09 (learn-loop-16): fixers called 132 of 132 fails real; an independent Opus read of 10 found 5 real, 4 borderline, 1 false. A per-note hedge-word diff caught 6 slips (dropped "to most ears", "Picture a jam" turned into a fact, a wrong music move, a counting error, a cut low-back paragraph).

**Why:** the brief frames each fail as a defect, so the fixer anchors on the judge; word limits push it to cut the softest words first.
**How to apply:** for any bulk "fix what the judge flagged" pass, (1) run an independent precision read on a random sample before trusting the fail list, (2) diff hedge words and new numbers per changed file before the re-judge (Learn: `data/pilot/learn-loop-16/scripts/hedge_diff.py`), (3) put "never drop a hedge or a tie to fit a limit; cut a repeated sentence" in the brief, (4) finish with a before/after read of random changed items. Related: [[feedback_per_item_judge_misses_pasted_ties]], [[feedback_label_constraint_sources_in_briefs]].

#### Change a judge prompt by the smallest calibrated change (memory file feedback_judge_prompt_minimal_change_calibrated.md)

*Changing an LLM judge rubric: wide rewrites swing recall or precision; calibrate variants on a fixed must-fail + known-false set and prefer the one-sentence change (Learn T6, 11-09)*

When an LLM judge's rubric item gives false fails, the fix that won was the smallest one: one added sentence aimed at the one false-fail pattern. Two wider rewrites of the same item (Learn T6, learn-loop-17, 2026-11-09) each broke something: "a sample may sit anywhere in the prose" passed 4 lessons that must fail; "a sample is one concrete instance" failed the known false fail and a new lesson. The one-sentence change ("a spoken or mental act needs no Try line") kept every must-fail failing and passed 2 of 4 borderline.

**Why:** a judge prompt is read as a whole; widening the definition of a key word ("sample") moves verdicts far outside the targeted pattern, and run-to-run flips hide it unless the set is fixed.

**How to apply:** before merging a judge prompt change, run old and new on the SAME frozen lesson texts (backups, not live text) with a labelled set: known real fails (must stay fail), known false fails (should pass), and the rest of those skills (watch for new fails). 3 runs each, no `--record`. Compare per lesson; reject a variant that loses any must-fail. Get an independent review on the raw rows, not on my conclusion. Related: [[feedback_fixer_agents_anchored_drop_hedges]], [[feedback_per_item_judge_misses_pasted_ties]]. Record: `~/Projects/learn/data/pilot/reports/calibration/t6-spoken-act-learn-loop-17.json`.

**Again, learn-loop-22 (2026-11-09, frozen judge set):** two T6 tightenings ("a sample does the judgment once on a case"; "judging his own body line is not a spoken act") each added false fails on the same two good lessons; a sentence that named Try lines moved the judge onto Try lines and lost a must-fail. Only a narrow sentence on another item (T7: a self-contradiction is a wrong claim) passed. Measure flips separately: 6 of 31 lessons changed verdict over 5 single runs, which no rubric sentence fixes. Settle disputed labels with a blind read (neutral names, mixed with agreed items, no judge answers), reported as secondary. Record: `~/Projects/learn/data/pilot/learn-loop-22/JUDGESET-RESULT.md`.

**Again, learn-unit-U8 (2026-11-10, coverage reader R15):** a "judge part is given by its target, measure, method or reason" rule fixed the under-credit (V2 30/32 → 32/32, V4 to 100 %) but credited one CUT copy where only the skill's general aim ("not to stop") was left: the reader read "aim" as "target". A guard sentence ("an aim not linked to this result does not give it") did not hold. Before a run, compute the guard's margin on the old numbers: at 29/32 vs a 90 % line, ONE flip fails the unit. Record: `~/Projects/learn/data/endstate/units/U8/RESULT.md`.

---

##### Merged 2026-11-29 from `feedback_calibration_sets_shared_items.md` (verbatim; the source file is in `archive/merged-sources/`)

Source frontmatter:

```yaml
name: feedback_calibration_sets_shared_items
description: "Before a merge rule uses two calibration sets (must-pass + must-fail/misses), check that no item is in both with opposite labels; Learn U25 T3 rule could not pass (cuff-set, hold-the-circle in both)"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 796406d1-5e30-465c-b234-d92c875f3d25
  modified: 2026-11-18T00:41:59.377Z
```

A judge-change merge rule that wants "must-pass items stay pass" AND "miss-list items fail" cannot pass when the same lesson text is in both sets. Learn U25 (2026-11-17): Climbing/l-cuff-set (same 218-word Idea) and Hip Hop Dance/l-hold-the-circle were in judge-set-v1 must-pass AND the R22 exam miss list. Two T3 versions were calibrated at the vote of 3; neither met the rule, so the T3 change was left out of the branch (candidate kept in commit 4e2e2c9).

**Why:** the must-pass labels were made under the old bar; the miss list came from the examiner's newer, stricter reads. Independent Sonnet readers also split against the examiner's Opus reads on the same lesson, so "confirmed by an independent reader" depends on which reader.

**How to apply:** before writing or running a calibration rule over two sets, diff their item texts (normalized) and resolve each shared item's label first (or drop it from one set). Single-run calibration numbers also overstate a stricter judge: U23's 11/16 at 1 run was 9/16 at the gate's vote of 3. Related: [[feedback_judge_prompt_minimal_change_calibrated]], [[feedback_more_votes_dont_fix_consistent_misreads]].

---

##### Merged 2026-11-29 from `feedback_more_votes_dont_fix_consistent_misreads.md` (verbatim; the source file is in `archive/merged-sources/`)

Source frontmatter:

```yaml
name: feedback-more-votes-dont-fix-consistent-misreads
description: "An LLM judge's false refusals of good items are mostly consistent reads (one rubric item failing 40-90 % of runs on that item), not rare noise; more votes barely help. Replay stored runs per item first (0 calls)."
metadata:
  node_type: memory
  type: feedback
  originSessionId: 438df57d-a2ae-490d-b4ae-a85395709194
  modified: 2026-11-11T00:24:24.213Z
```

Before adding votes or runs to cut an LLM judge's false refusals, measure the per-item fail rate of each rubric item from stored runs (0 model calls). Learn U16 (2026-11-10): the gate's good-lesson refusals came from a few items failing one criterion in 2–4 of 5 runs (T6 Check, T7 "contradicts its own example"); a split-vote rule (majority of 7) changed my own set 3/20 → 3/20 and a replay of the frozen judge set 20/200 → 17/200. Several "good" refusals were real misses that one blind label reader missed (a closing claim contradicting the worked example).

**Why:** votes only help when the per-run false-fail rate is well under 0.5; at 0.5+ they keep or raise the refusal, and a loosening rule risks the bad items.

**How to apply:** for a judge-noise fix, first tabulate fails per item per criterion over stored runs; if they cluster at p ≥ 0.4, plan a targeted second look with code-checked quotes (the U9 pattern) or a calibrated rubric change, not more votes. Related: [[feedback-judge-prompt-minimal-change-calibrated]], [[feedback-own-faults-overstate-test]].

### Instrument validity

#### Screen negative controls at the crop resolution the method sees (memory file feedback_negative_control_truth_at_method_resolution.md)

*Negative controls for an appearance cue (e.g. "no tattoo sleeve") must be screened at the crop resolution the method sees, not on wide frames; form-doc E1 step 0 failed bar (c) on controls that held real tattoos (11-18)*

Screen a negative control ("no player has X") on the same crops the method will see, before the freeze, not on wide full frames.

**Why:** form-doc E1 sleeve step 0 (2026-11-18, form-doc-label-2): I checked 6 public 2v2 control segments by eye on 720p full frames at 15 s and 45 s and saw no sleeves. The Opus vision call then named a person on 6 of 12 control calls; zooming into the 300 px arm crops afterwards showed dark patterned arm marks (likely real tattoos) on every named player. One pier video was caught on the sheets before its calls. The frozen bar counted them, so the step 0 "failed" on control truth, not clearly on the method (Jm found 60/60 with mirrors). Also: tattooed arms were common — 2 of 3 public amateur videos had one.

**How to apply:** for any cue-presence step 0, build the control sheets first, inspect every control person's crops at full size (or have a truth-check agent do it) and record the result before hashing; prefer controls with known truth, and add deliberate confusers with known labels. Related: [[feedback_step0_gate_tests_the_use]], [[feedback_own_faults_overstate_test]].

#### Examiner readings must use the run's exact artifacts (memory file feedback_exam_reading_needs_exact_artifact.md)

*Examiner check readings must use the run's exact artifacts; an estimate (bar end = beat4 + gap) false-failed C1 on a jittery beat grid (form-doc E17 11-18)*

formdoc-exam-15 (E17 part C, 2026-11-18): my pre-set C1 reading said "bar lines = unit beat1 times, plus beats[0::4] if the run lists beats". The run listed no beats, so the fallback estimated a bar end as beat4 + in-bar gap. The real beat grid jitters 41-84 ms, so the estimate failed C1 (45.3 ms; 3.16 s where grid bar 1 was not a unit). The product's own beat_grid() on the run's audio.wav gave all boundaries at 0.0 ms. I had to report a reading computed after the first result: honest, but weaker.

**Why:** a known-answer test of the checker on a clean case (the builder's dev run, which listed beats) does not exercise the fallback branch. Absence of the exact artifact only shows up on the exam data.

**How to apply:** before the first run, define each truth from an exact artifact. If the output does not hold it, recompute it with the product's own deterministic code on the run's own inputs, and write that into the notes. Then test the checker on a case that takes each branch (including "artifact missing"). Related: [[feedback_harness_field_known_answer_first]], [[feedback_test_oracle_from_sent_not_written]].

---

##### Merged 2026-11-29 from `feedback_exam_spurious_red_under_load.md` (verbatim; the source file is in `archive/merged-sources/`)

Source frontmatter:

```yaml
name: feedback_exam_spurious_red_under_load
description: "A browser instrument's single reads and 15 s page-load timeouts give spurious reds on a loaded 16 GB Mac; write the re-run reading rule BEFORE the re-run, then probe the red line on the run's own data copy"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 11b0a8a5-f851-4bc4-a1b8-cac464145215
  modified: 2026-11-18T23:18:37.173Z
```

Learn R11 v7 row exam (learn-exam-75, 2026-11-18, main 6c71657): full run 1 went red at 1440 on 5 lines, all page-load timeouts inside one 60 s window; full run 2 went red on a different line (A6@1440, one 4 s read). A read-only probe on run 2's own data copy showed the product right (lesson opens in 0.3 s, 6 of 6 tries). The row was marked failed by the reading rule I had written before run 2.

**Why:** other sessions load the Mac (copy servers, model batches); a single read or one timeout is not evidence of a product hole, and choosing which run counts after seeing it is tuning on the result.

**How to apply:** before a re-run, write in the set's SET.md how the re-run will be read (for example "any red line of run 2 counts"). After a red line, probe it on a copy of that run's own data (the tree moves its copy to ~/.Trash) with several tries and timings, and call it a real hole only if the probe reproduces it. In a new rule version, add one re-read after a wait before a line goes red, and log free memory per tree. Related: [[feedback_exam_reading_needs_exact_artifact]], [[feedback_harness_field_known_answer_first]].

#### A harness case must go red on a known-bad build first (memory file feedback_harness_field_known_answer_first.md)

*An exam harness case must go red on a known-bad build before its pass or fail counts; a wrong field name made a case always fail and another always pass (edition exam-35, 2026-11-10)*

Before an exam harness case is trusted, run it on a build that is known to be wrong, and check that the case reads real values. In edition-exam-35 (2026-11-10), my U34 cases read the built story's desk as `priority_id`, but `build()` returns it as `desk`. N1 was always FAIL, N4 was always PASS, and the random-pool desk counts measured something else ("29 desk-only drops" was really 174). The verdict was right by luck. The builder's own harness found the true numbers first.

**Why:** a field that is missing reads as undefined or null. A check on it then passes or fails the same way on every build, so it looks like a finding. Related: [[feedback-test-oracle-from-sent-not-written]], [[feedback-own-faults-overstate-test]].

**How to apply:** for every new planted case or counter, (1) print the output object's keys once (a small probe), (2) run the same harness on the known-bad commit and on the fixed one, and (3) report the known-answer column next to the result. If a case gives the same answer on both builds, it does not measure anything.

**Also (Learn learn-exam-38, 2026-11-10):** a harness reused on a newer commit can fail on the product's own new gates. The R11 instrument planted every lesson with one shared template; R23's K15 pasted-sentence gate (live since the last run) refused 2 of 4 planted skills with 409, so A0 would have failed for the harness's reason. The self-test on a known-bad tree caught it before the set's runs. Re-run the self-test on each new commit, and make planted text unique per item.

**Confirmed (Learn learn-exam-45, 2026-11-17):** R5 failed twice on the instrument, then passed with this method. The rule named fault kinds (K1-K8), each with its lines and its planted known answer; the writer had to write at least 1 fault per kind. Before the freeze, the new lines ran on the burned faults that the old rule missed (H2, H3): both went red. Then 10 of 10 fresh faults were caught, each on a line of its own kind. Use the burned missed faults as the known-bad builds for the new lines.

---

##### Merged 2026-11-29 from `feedback_selftest_one_copy_per_detector.md` (verbatim; the source file is in `archive/merged-sources/`)

Source frontmatter:

```yaml
name: feedback_selftest_one_copy_per_detector
description: "Examiner self-tests - put each detector's planted faults on its own copy; a plant for detector B can make a TRUE flag for detector A and fail A's \"nothing else\" clause (Learn R23 v3, 2026-11-10)"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 89dfaa41-2b45-4a8c-a9e6-4e359e98a483
  modified: 2026-11-11T01:26:46.480Z
```

When a pass rule validates two detectors with planted faults (for example C1 "lesson stays whole + no new lint" and C2 "no new pasted run"), give each self-test its own copy. Do not plant both on one copy.

**Why:** learn-exam-35 (2026-11-10, rule R23 v3) planted C1 cuts and C2 run sentences on one copy, as v2 did. An 18-word C2 host sentence pushed one Idea over the K10 word range. C1 correctly flagged that true K10 issue, but the rule said "flag exactly those 2 and nothing else", so the self-test failed by its letter. The fail was the examiner's design, not the product. It cost a failed mark, a v4 rule and a new set. v2's shorter plants hid the trap by chance.

**How to apply:** when you write a self-test clause, use one copy per detector. Phrase "nothing else" as "no flag outside the planted faults' own files". Keep each plant inside every lint limit of the lesson it lands in. If a frozen rule fails this way, do not re-read the rule after the result. Mark it failed with "instrument miss, not a product hole", then write a new rule with a new set before any run of it. Related: [[feedback_own_faults_overstate_test]], [[project_exam_fresh_pool_and_budget_check]].

---

##### Merged 2026-11-29 from `feedback_blind_fault_must_break_rule_promise.md` (verbatim; the source file is in `archive/merged-sources/`)

Source frontmatter:

```yaml
name: feedback_blind_fault_must_break_rule_promise
description: "A blind writer's floor fault can have no effect on the fixture or keep the promise another way; check each one before counting it (edition exam-40 11-17)"
metadata:
  node_type: memory
  type: feedback
  originSessionId: dcdcad67-50b7-4b75-807f-1c597ae95e56
  modified: 2026-11-18T04:27:27.517Z
```

Before you count a blind writer's planted fault toward a rule's floor, check two things on THIS fixture: the fault changes the screen, and it breaks the rule's promise. A changed screen alone is not enough.

**Why:** In edition exam-40 (2026-11-17, set R9-5), the blind writer's FR1 ("YouTube loses its source name") had no effect, because every fixture video came from a followed channel and the followed name returns first. Its FR2 ("Bluesky loses Original ↗") changed the screen, but the view kept "Open in the browser" to the original, so R9b stayed true and the check was right to stay green. If I had counted them, the result would have been "check weak" for the wrong reason. A full-walk run of FR1 also stalled at the check's 45-min limit with no report.

**How to apply:** After each green fault, read the clause's result lines next to the clean run's lines. If they are the same, the fault is "no effect". If the screen changed but the promise still holds, the fault is "not the rule's fault". Write an AMEND fault from the rule's words before its run, and report both kinds apart. For a run that stalls, run a walk-off pair (clean + fault) to get a verdict. Related: [[feedback_own_faults_overstate_test]], [[feedback_harness_field_known_answer_first]].

---

##### Merged 2026-11-29 from `feedback_test_oracle_from_sent_not_written.md` (verbatim; the source file is in `archive/merged-sources/`)

Source frontmatter:

```yaml
name: feedback_test_oracle_from_sent_not_written
description: "End-state/page tests — build the expected value from what the test SENT, not from the DB row the product wrote; read rows back by returned id (Learn U3 11-10)"
metadata:
  node_type: memory
  type: feedback
  originSessionId: e509b391-9bfd-4904-9ee3-5407278a894d
  modified: 2026-11-10T11:04:53.625Z
```

A page check that takes its expected words/actor from the DB row the product wrote cannot catch a fault in the write: a write that cuts the words or changes the actor sets its own oracle (Learn T0 "C6 ledger", independent code review of unit U3, 2026-11-10, finding H1). Also: an `UPDATE … WHERE text = ?` to re-date a planted row silently matches 0 rows when the write changed the text.

**Why:** the review showed `text.slice(0, 120)` in the write passed every page check, because the oracle and the page both read the cut row.

**How to apply:** for rows the test plants, keep what it sent (text, actor, skill, lesson); move/date them by the id the action returns and require `changes === 1`; read each row back against what was sent; compare the page with what was sent. Use DB rows as the oracle only for rows the test did not write. For an "on screen" check, centre the token (Range rect), not its element: a tall card pushes its first line off screen. Related: [[feedback_own_faults_overstate_test]].

#### Faults from the test's own author overstate its catch rate (memory file feedback_own_faults_overstate_test.md)

*Fault injection — faults written by the test's own author overstate its catch rate; measure with an independent writer's never-seen set, and treat a set as burned once clauses are written for it (Learn T0 11-09)*

Faults I write after I write a test's clauses measure only "each clause can go red", not the catch rate. Learn T0, 2026-11-09: 18 of 18 on my own planted faults, but 6 of 10 on faults from an independent Opus writer that saw only `src/`, `docs/` and the end-state text (one miss was the week count, the project's success measure).

**Why:** the author aims each fault at a clause; real bugs land where no clause looks. Product review 10 predicted it; the loop check (2026-11-09) made "never-seen N of 10" a standing number.

**How to apply:** for any end-state or e2e test, get a fault set from a writer who cannot see the tests, rule before the run (e.g. ≥ 8 of 10 caught; invalid = no build/no server, not counted). Read each miss before calling it a hole (one was masked by a version poll). Once you write clauses for a set, it is burned: re-running it checks the clauses, not the rate; the next rate needs a fresh set. Related: [[feedback-verify-end-state-without-jm]], [[feedback_loop_product_review_cadence]].

2026-11-09 (learn-exam-1, fresh writer, 33 faults, 3 per end-state row, after the loop closed the 6/10 holes with clauses): T0 caught 20 of 33 (61 %); only 3 of 11 rows caught all 3. Closing the named holes did not raise the never-seen rate.

2026-11-18 (Learn U41, the teach read gate): tuned on exam-74's 8 real holes → refused 7 of 8; on exam-76's 7 fresh real holes of the same 3 kinds → 2 of 7. A blind writer's "clean" must-pass labels also failed (one was an exam-76 real hole). Before a gate's calibration run, hold back fresh real holes and get 2 blind labels for the must-pass set.

#### A fault writer returns counts and file paths only (memory file feedback_fault_writer_handback_counts_only.md)

*Exam fault/plant writer agents must return counts + file paths only; a per-item summary reveals the set before the instrument freeze (Learn exam-29 11-10)*

When an examiner spawns a fresh writer agent for planted faults or quiz plants, the brief must say: "end with counts and file paths only; do not describe the items". In learn-exam-29 (2026-11-10, sets R5-2 and R19-2) both writers' hand-backs named every fault in one line before the examiner froze the instrument, so the examiner could only add what the rule already named and had to disclose it in CHANGES.md and the mark.

**Why:** the exam's independence rests on freezing the instrument before reading the set (Exam.md, [[feedback-own-faults-overstate-test]]). A hand-back summary is read automatically; it cannot be "not opened".

**How to apply:** in every writer brief, put the output rule last: "Final message: N written, N type-check clean, paths. No item text." Also: write the rule (set-test) before spawning the writer. Related exam lesson from the same run: a time variation in a test write (an overlap start) must be checked against every other planted event's start, because Learn orders sessions and Today's "Last time" by start time.

#### Pin the exam's own detached worktree for main (memory file feedback_exam_pin_own_main_worktree.md)

*An exam's "main" comparison line must use its own detached worktree at the base commit; the shared edition-main-merge worktree moves when the orchestrator merges mid-exam*

An exam that compares the examined commit with "main" must import main's code from its OWN detached worktree at the base commit (`git worktree add --detach <path> <base sha>`), never from a shared worktree such as `edition-main-merge`.

**Why:** edition-exam-42 (2026-11-17): the orchestrator merged U41 into `edition-main-merge` (2818b91, 15:49) while the exam's plant run waited for the heavy lock. The run's "main" line silently became U41's code (identical to U41: P1 1 of 8), which hid that true main 969b8fb seats 5 of 8. I caught it only because main's numbers made no sense against the fault F1 (7 of 8). The rerun cost 0 calls because the prepared copies and state file were kept.

**How to apply:** at exam start, pin `edition-exam<N>-main` at the request's base sha; before reading results, check `git -C <main worktree> log -1` still equals the base. Keep prepared copies until the mark, so a line can be rerun cheaply. Related: [[feedback_harness_field_known_answer_first]].

### Spend and run safety

#### Labeller hand-backs flood the parent's context (memory file feedback_label_runs_handback_floods_parent_context.md)

*Many labeller subagents that return big JSON answers fill the parent's context; 18 runs took form-doc-label-4 from ~25 % to 50 %*

A frozen labeller prompt that says "your final message is only one JSON object" puts every answer into the parent session's context as the hand-back. E9 (form-doc-label-4, 2026-11-18): 18 Opus runs x 72-132 answers (one note each) = about 10-14k tokens per hand-back; the parent went past the 40 % and 50 % context guards before scoring. The parent also cannot hand off while the runs are in flight (they are its children; a result after it stops is lost).

**Why:** the hand-back text is shown to the parent in full; transcripts already hold the same JSON (save_run.py reads it from the transcript file).
**How to apply:** when a label brief allows it, budget the parent for ~12k tokens per run and launch all passes early; or (if the frozen method can change before the freeze) ask runs to end with a short line and read the JSON from the transcript. Related: [[feedback-subagent-turn-limits-write-early]], [[feedback-fault-writer-handback-counts-only]].

#### Check the call cap, fresh pool and ask count before an exam (memory file project_exam_fresh_pool_and_budget_check.md)

*Before an EndStateLoop exam, check the frozen rule's call cap against the request cap, the fresh-item pool, AND the real chain's ask count; R15 v3 (11-10) and R31 (exam-71 11-18: 15 calls vs >= 600 asks) could not mark*

edition-exam-33 (2026-11-10) could not run R15 v3. Two checks would have shown this before the request was written:
1. **Calls:** the frozen set writer is "one call a story" (40 calls), plus about 20 judge calls. The request cap was 30.
2. **Fresh pool:** each exam burns its real items. Only 12 of 47 real reason lines in the newest export were outside earlier sets and dev sets. The product makes about 4 new ones a day, so the row can be examined only about once in 5 days.

3. **The chain's real ask count (edition-exam-71, 2026-11-18):** R31's frozen stage 2 has a 15-call cap, but U60's chain asks 20 since pairs in every known-job run (33 of 33) and about 945 distinct prompts over 11 day copies (each day starts with a fresh state). So stage 2 can never finish: the rule can only fail at stage 1 or give no mark. A calls-off run with the per-run caps raised (a scratch agent copy) counts the asks at 0 calls; do it before the set is written.

**Why:** an examiner that finds this mid-session spends usage for no mark. A rule whose set needs more fresh items than the product makes sets the exam cadence, not the loop.
**How to apply:** when an orchestrator writes an exam request, or an examiner starts one, count the rule's calls against the cap and the fresh items against the set size first. If either is short, say so before any run, and write what the exam needs (calls, days of new data). Related: [[feedback-own-faults-overstate-test]], [[project-endstate-loop-pattern-20261109]].

#### Never test a gated spend script by running it for real (memory file feedback_gate_test_runs_real_step.md)

*Never "test" a gated run script by calling it for real; if every gate passes, the real live-budget step runs (edition-exam-78, 11-18)*

I called my own gated run script (`run_day.sh`: usage guard, then a live pool reading, then the harness) to "test the gate". I expected it to stop at the pool reading (D1 had refused a read 11 min before). The read worked again, every gate passed, and the script spent 2 live Workers AI asks and burned 8 plants of a frozen set. 3 min later Setup stopped that rule.

**Why:** a test of a gate is the real run when the gate passes. The state I expected (D1 limit) had changed without notice.

**How to apply:** give every gated script that spends a live budget or burns a set a `--check` mode that runs the gates and exits before the spend; test only with that mode. Run the real mode only when I mean to spend. Before I spend, send the plan and wait one beat for a reply, if a stop from Setup or the orch is likely (a rule defect I just reported). Related: [[feedback-harness-field-known-answer-first]], [[feedback-verify-async-task-notifications]].

---

##### Merged 2026-11-29 from `feedback_sed_edit_spend_script_gate.md` (verbatim; the source file is in `archive/merged-sources/`)

Source frontmatter:

```yaml
name: feedback-sed-edit-spend-script-gate
description: An edit to a model-spend script (sed) that matches nothing re-runs the old spend; gate the run on the edit's match count with &&
metadata:
  type: feedback
```

When I narrow a script that spends model calls with `sed -i`, a pattern that does not match (the script holds an expanded path, not `$J`) leaves the old command, and the run spends its calls again. edition-unit-U72 (2026-11-18): `grep -c` printed 0, but the run was in the same command line, so 6 calls ran twice (41 of a 40-call budget).

**Why:** sed exits 0 on no match; a printed count does not stop the next command.

**How to apply:** chain the run on the check: `grep -q '<new text>' script && runlock … script`; or rewrite the script whole (heredoc) instead of sed. Related: [[feedback-gate-test-runs-real-step]].

#### A live content apply holds both run locks (memory file feedback_live_apply_holds_run_lock.md)

*An orchestrator's gated live content apply must hold RUN.lock AND MODEL.lock in one runlock call, so it cannot edit the live vault while an examiner's T0 or planted-fault run is in flight (Learn review 6, 2026-11-18)*

A gated live apply of a content batch (Learn: `units/U25/apply.ts --url …`) writes the LIVE vault. Run it as `runlock.sh <RUN.lock>,<MODEL.lock> <session> <apply…>` (memory lock first, one call), never with MODEL.lock alone.

**Why:** learn-orch-8 and learn-orch-9 ran four live applies (r22-u27, r24-u30, r22-u28, r22-u31; 2026-11-17 19:49 to 2026-11-18 00:24) on MODEL.lock only. learn-exam-44's planted-fault runs (which hold RUN.lock) were in flight; three of them logged `liveMapsUnchanged: false`, so the exam could not tell its own writes from the applies. That breaks EXAMINER-BRIEF ("Never edit the live vault while a T0 or planted-fault run is in flight"). Product review 6 (learn-exam-59, REVIEW-6.md, "F-021 exception 2") found it, not the orchestrator.

**How to apply:** in every apply script (`orch/apply*.sh` pattern), take both locks per hold; tell any running examiner when an apply already overlapped its runs. A restart of the live service (install-launchd.sh) does not change the vault, but say it to running examiners too. Related: [[feedback_shared_lock_cleanup_only_own]], [[project_endstate_loop_pattern_20261109]].

### Other

#### A step 0 gate tests the product's use of a signal (memory file feedback_step0_gate_tests_the_use.md)

*Unit step-0 bars must test the product's use of a signal, not the raw signal; a raw-signal bar killed a working audio clock (form-doc U15, 2026-11-18)*

A contract's step-0 gate must measure what the product will do with the signal, not an intermediate property of it.
form-doc U15 (2026-11-18): the audio contact clock found 91.8 % of labelled contacts on two venues with one offset, but my bar on RAW false onsets (<= 0.5 per contact; it was 0.88) stopped the unit before its step 0 (b), the real use (the first contact sound after a serve, filtered by pose). 3 E2 units failed at step 0 in one night; the third failed on my own bar.

**Why:** a gate on an intermediate signal fails approaches whose noise the next stage would filter; the rule's real bar is on the output (touch time within 0.3 s).
**How to apply:** when writing a step 0, gate on the use-case number (the row's own measure on tune data); report intermediate numbers (raw recall, false rate) as information. If two tests are listed, let the use test run even when the intermediate one misses. Related: [[feedback_verify_end_state_without_jm]].

**Also (formdoc-exam-16, review 4, 2026-11-18):** state n before the bar. U19 failed 15/19 against a bar of 16, U18 28/34 against 29: at n = 19 a true-85 % rule fails about 32 % of the time and a true-75 % rule passes about 26 %. Aim for about 60 items for +/- 10 points; on imbalanced sets gate on the found and false shares of the rare class, not overall accuracy.
