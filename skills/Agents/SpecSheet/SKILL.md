---
name: SpecSheet
description: Library backing the automated spec-generation pipeline (QueueRouter/SpecPipelineRunner) and the grill flow — screen-inventory parsing, UX/UI structural validation, Autonomous Lens (GrillMeLens) research directives. USE WHEN debugging spec-pipeline UX/UI gating, screen inventory coverage, or grill directive generation.
---

# SpecSheet — Spec-Pipeline Support Library

**This skill has no interactive workflows** (no CreateSpec, QuickSpec,
SpecFromDescription, LucidTasksSpecSheet, AnalyzeSpec, IdealEndState, GroundedIdeal,
GenerateVisionDiagram, ValidateSpec or TestStrategy). Spec generation lives in the
automated **QueueRouter spec-pipeline** (`skills/Automation/QueueRouter/Tools/SpecPipelineRunner.ts`);
the grill/research front end is the **grill flow** (`skills/Automation/QueueRouter/Workflows/GrillTask.md`).
See `/queuerouter` and `/grilling`.

## What Survives Here (live pipeline consumers)

| File | Consumer | Role |
|------|----------|------|
| `CONTEXT.md` | `SpecPipelineRunner.ts` (~L649, `SPECSHEET_CONTEXT_DOC`) | Read verbatim into UX/UI agent context bundles |
| `UXUISpecFormat.md` | `SpecPipelineRunner.ts` (~L648, `UXUI_FORMAT_DOC`) | Read verbatim into UX/UI agent context bundles |
| `Tools/GrillMeLens.ts` | `GrillTask.md` (QueueRouter) + `SpecPipelineRunner.ts` (lazy-imported for research-phase directives; failure is non-fatal) | Socratic lens directives for directed research |
| `Tools/ScreenInventory.ts` | `Tools/SpecValidator.ts` | Parses the Screen Inventory table; `coverageGaps` for structural checks |
| `Tools/UXUIStage.ts` | `SpecPipelineRunner.ts` (imported directly) | Pure gating/model/sequence rules for the UX/UI stage (surface gate, effort→model, review-on-Medium+) |
| `Tools/SpecValidator.ts` — `validateUXCompleteness`, `deriveBehavioralISC` | `SpecPipelineRunner.ts` (imported directly) | Structural screen×state coverage gate; renders GWT acceptance criteria as behavioral ISC rows |

`Workflows/CurrentWork.md` and `Workflows/GenerateHumanGuide.md` are interactive
workflows that remain (out of scope for this deletion sweep) — the former is still
routed to for ad hoc implementation-ready specs, the latter for human-procedure docs.
Both are separate from the automated pipeline above.

## Retired Workflows

Spec generation for real work lives in the QueueRouter pipeline, not in
interview-driven `/specsheet` chat commands. These no longer exist:
`Workflows/{CreateSpec,QuickSpec,SpecFromDescription,LucidTasksSpecSheet,
AnalyzeSpec,IdealEndState,GroundedIdeal,GenerateVisionDiagram,ValidateSpec,
TestStrategy}.md`, `Tools/{SpecRouter,VisionSpecIndex}.ts`,
`Templates/VisionTiers/{GroundedIdeal,SolarpunkVision}.md`, and the
`validateUICompleteness` stub in `Tools/SpecValidator.ts` (the LLM spec-quality
judge in `SpecPipelineRunner.judgeSpecQuality` does those checks).

## Pointers

- Automated spec generation: `/queuerouter`, `skills/Automation/QueueRouter/Tools/SpecPipelineRunner.ts`
- Grill / research front end: `/grilling`, `skills/Automation/QueueRouter/Workflows/GrillTask.md`
- UX/UI spec format reference: `UXUISpecFormat.md`
- ISC-ready implementation spec (still interactive): `Workflows/CurrentWork.md`
