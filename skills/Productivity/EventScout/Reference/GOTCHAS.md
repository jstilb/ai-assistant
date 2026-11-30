# EventScout gotchas (verbatim from memory file project_eventscout_gotchas.md, moved 2026-11-29)

### 2026-11-18 "filtering is off" + stale "ongoing" rows (F-004 c3745f4d → F-005 main 96daa76d)

Jm: "filtering is off", then "many 'ongoing' evenets have clearly ended … fix the problems at the source". Since 8f7d6afe7 (11-04, Codex fact fix — on the AGENTS.md keep list) the table keeps rows whose END day ≥ From, and JSON-LD adapters keep source end dates. The F-004 display hide (7-day "Ongoing (N)" box) was REPLACED in F-005 by source fixes:
- **Daily copies:** scrapers re-extracted a running listing each day with start = fetch day (LLM "today" fallback) → 20+ copies per tour. Fix: `Dedup.mergeSpanCopies` (multi-day rows, same source + normalized title + overlapping spans = one row) + the SPAAdapter prompt uses the stated first date.
- **Cache rule 3** (`Cache.supersededRowIds`): single-source row, started, span > 1 day, fetchedAt ≥ 7 days, its source returned events THIS run → dropped. A failed source keeps its rows (sandiego-org-events fails ~half the days: 49 stale rows stayed until a single `cli.ts refresh sandiego-org-events` dropped 37). Multi-source and disabled-source rows are never dropped by it. **"Not seen" ≠ removed for DATED rows on scrapers** (Gulls/dosd/Eventbrite rows not re-seen were still live), so the rule only covers started multi-day listings.
- **TEC (wp-tribe, Balboa) quirk:** `ends_after=<YYYY-MM-DD>` reads a bare date as 23:59:59 → pass yesterday to keep exhibits running today (Balboa 144 fetched, 39 cut by the 120-day horizon).
- **Geocoder trust rule:** `buildGeoQueries` adds ", San Diego, CA" only when no region is named; `usableMatch` rejects assumed-region matches > 75 mi from downtown and city-centre matches inside SD. Before: bandsintown LA/Vegas/Mexico rows had no coords and passed every radius as "unverified" (39 of 42 → 5 after the backfill; 34 now > 25 mi).
- **UI:** help paragraphs in a collapsed `<details class="notes">`; any row that started before From = "Ongoing until <end>", sorted after dated rows.
- Live 11-18: rows 5,524 → 4,961; ongoing-now 687 → 51; Nov 21–22 rows 1,206 → 615 (started before Sat 730 → 119).
- **Overnight sessions (F-005 review, main 502617d6):** a Designer review failed "ongoing rows that ended": Friday 21:00–02:00 shows read "Ongoing until Sat". Fix: in a DAY window (UI From/To; CLI window starting at LA midnight) a timed session ≤ 24 h counts on its start day only. A CLI window starting later ("at 1am", `tests/nineteenhz.test.ts:249`) still lists a running party — a first version that ignored this broke that test. Changed 4 test expectations of the Codex overlap rule (8f7d6afe7); multi-day overlap kept.
- **F-006 dedup (Jm "do this"):** same start instant + shared performer/team = one event whatever the venue text (sd-gulls wrote "Tech CU Arena"/"Home"/"Away"/none per run: 97 → 33 rows); one source + same instant + one venue missing + strict title = one event. NOT safe: ignoring venue for same title + same instant (rec centres / library branches run the same class at the same minute) or cross-source one-missing (date-only rows all start 00:00). api tier stays exempt (Majesty "Level 1/Level 2" at one minute); api feeds are complete feeds in Cache rule 2 (stale Edmtrain lineups).
- **F-006 coordinates:** ActiveNet's list view has only a centre name, but the SAME POST with `for_map: true` returns `body.map_points[]` with lat/lng for all ~95 centres (labels abbreviate: Rec Ctr/Cmty/Mtn). A street `geoHint` in sources.json = a single-venue source's address; the geocoder tries it last. Nominatim misses "<name>, San Diego, CA" but finds some bare names ("San Diego Civic Theatre"); bare "Mic Drop Comedy" = Plano TX (75-mi guard rejects). Belly Up / Lou Lou's: no free form resolves. Live: rows without a point 960 → 511. Geocoder UA has no email since F-006 (Nominatim answers 200).
- Older UI follow-ups (not done): date-only rows show "12:00am" (9 % of future rows); desktop shows the price twice; sticky header covers column labels.
- **Testing traps:** the live `com.kaya.eventscout-ui` binds with a token (401 even on 127.0.0.1:4180) — run a copy with `EVENTSCOUT_UI_BIND=127.0.0.1 EVENTSCOUT_UI_PORT=4199 EVENTSCOUT_UI_NO_OPEN=1 bun Tools/UiServer.ts` (reads the live cache, writes nothing) + the Browser skill's Playwright; `currentFiltered()` is callable from page.evaluate. Never run a cache-writing tool (backfill, refresh, a measure script) while the prefetch runs — each rewrites the whole file.

## Overview

EventScout (`skills/Productivity/EventScout/`, `/eventscout`) aggregates ~33 San Diego event sources (`Tools/sources.json`) and LLM-ranks them against the user's verbatim query. Built 2026-05-31; **markdown-first de-determinization landed 2026-07-03** (4 slices, net ~-3,500 lines vs pre-overhaul): ALL natural-language interpretation moved to SKILL.md + the calling agent; code keeps ingest/persistence, batched LLM ranking, booking ledger/digest, loud flag validation. launchd `com.kaya.eventscout-prefetch` runs daily at 14:00 (the current plist has only the 14:00 slot; the 07:00+14:00 cadence in older notes is stale).

Related: `archive/merged-sources/project_eventscout_design.md`, `archive/merged-sources/project_eventscout_eventbrite_pagination_tradeoff.md`, `archive/merged-sources/project_eventscout_unblock_brightdata.md`, [[feedback-determinism-earns-its-place]], [[project_launchd_plist_gotchas]].

### 2026-08-24 sitemap-llm tier + San Diego Writers, Ink (c05c28a50, MERGED to main 63b90976 same day; merge initially left the shared tree stale — run from worktree cwd, see [[project_worktree_merge_to_main_clobber_and_stale_tree]] — fixed with targeted git restore, verified clean)

writeyourstorynow.org = **San Diego Writers, Ink** (Liberty Station, 2730 Historic Decatur Rd #204). NO events page/calendar plugin/ICS/JSON-LD; offerings are WP CPT detail pages enumerated only by per-CPT Yoast sitemaps (classes-workshops, readings-events, certificates-wrkshps, writing-reading, read-critiques), and the /all-programs/ listings omit the TIME/VENUE/PRICE blocks that exist only on detail pages (server-rendered, `<main>`, ~1KB each). New generic `sitemap-llm` tier (`Tools/adapters/SitemapLlmAdapter.ts`) + 5 `sdwritersink-*` sources; live-verified isolated: 11 groups / 34 classes / 5 readings / 5 certs / 9 critiques, exact times+prices, detail links 200.

Traps baked into the adapter (don't re-learn):
1. **Yoast CPT sitemaps list the ARCHIVE page as an entry** — extracting it duplicates every child with invented times (`dropHubEntries`: drop any entry that path-prefixes another).
2. **The shared kernel's 40KB LLM windows OVERLAP** — a page split across a boundary is extracted twice, once degenerate (midnight time, no price, truncated URL). Fix: page-aligned ≤36KB batches, one kernel call each.
3. **Stripped text has no hrefs** → LLM leaves ticketUrl unset or invents truncated archive URLs. Fix: each block header says "set ticketUrl to exactly this URL: <detail url>". Content-level prompting, adapter-local.
4. Slug-date skip uses a 7-day grace (slug date = series START; multi-week classes stay judgeable just after starting).
5. SDWI's `Zoom (Live)`/`TBD` venues don't geocode — kept by radius filter as online events (platform behavior; ~24/34 classes are Zoom).
6. **SDWI's WordPress is likely COMPROMISED** — injected spam pharmacy nav links ("Maribor Lekarna", "Lekarna Ostrava CZ"); outside `<main>` so extraction never sees them, but worth telling SDWI / not clicking.

A second sitemap-only site = new source entries pointing at its leaf sitemaps, tier `sitemap-llm`, no new code.

### 2026-08-20 limitations sweep (worktree-eventscout-limitations, merged d3761c02) — EVERY documented limitation addressed

1. **BrightData tier 3 is REAL now** (see the rewritten ingest section below) — the NO-OP era is over.
2. **57/57 sources enabled, zero disabled.** 19hz-socal (new deterministic `nineteenhz` tier), edmtrain-sd (spa tier — tier-3 stealth defeats its Cloudflare wall, 74 events live), spin-nightclub (the "dateless flyers" verdict was a curl-only artifact; hydrated homepage has a full dated calendar, 19 events), shuffle-vault-classes ("thin content" was the unhydrated Wix shell; 1 honest event). Stale `ra-sd` entry deleted (superseded by `ra-co-sandiego` GraphQL).
3. **EdmtrainAdapter LIVE on api tier since 2026-08-23** — Jm added `EDMTRAIN_API_KEY` to secrets.json and `edmtrain-sd` flipped spa → `"api"` (merge 70a27b43): 135 listings → 130 persisted, exact pre-geocoded venue data, no browser/LLM (vs ~74 via the spa scrape). Missing key throws loudly; spa + tier-3 stealth remains the fallback story if the API dies.
4. **lastFetched split out of sources.json** → gitignored `State/source-state.json` ({id: ISO}, env `EVENTSCOUT_SOURCE_STATE_PATH`); loadSources() merges, saveSources() strips; prefetch no longer dirties the tree. Live freshness reset to never-fetched on migration (reconverges on first prefetch).
5. **Worktree live-state guard in cli.ts** — state-writing commands from a `.claude/worktrees/` checkout hard-fail when their RESOLVED write path lands in live State/ (or exports outward); escape via KAYA_DIR / EVENTSCOUT_*_PATH / `EVENTSCOUT_ALLOW_LIVE_STATE=1`. The 2026-07-03 ledger-corruption class is blocked; env-redirected test runs unaffected.
6. **eventscout-booking-notices migrated to the monitored family** (com.kaya.cron.*, yaml manifest, rebuild-plists write_plist block REMOVED so plist-guard can't resurrect it; live cutover done 08-20 — `launchctl list` shows all three eventscout jobs as com.kaya.cron.*). In cron-health-monitor `DIGEST_ONLY_JOBS` alongside prefetch and the new weekend digest.
7. **Weekend digest BUILT (SPEC §8)** — `Tools/WeekendDigest.ts`, Fridays 07:35, cache-first + normal LLM ranking, ONE digest-tier AlertGate spool fingerprinted per weekend (retries don't double-spool; 0 matches → nothing sent). Standing query const in that file is the only tuning lever. EventScout is no longer pull-only.
8. Left alone BY DESIGN: no taste profile ("query is everything"), LLM-extraction field imperfection (inherent), ActiveNet meridiem verbatim.

### 2026-08-20 census fixes (worktree-eventscout-census-fixes) — 4 problem sources from the first full 57-source census

1. **BrightData tier 4 is REAL now** — BrightDataTool `_tier4` calls the Web Unlocker REST endpoint (`POST api.brightdata.com/request`, zone `mcp_unlocker`, `BRIGHTDATA_API_TOKEN` read from secrets.json at call time), replacing the "MCP-only, not executable programmatically" dead end. Circuit breaker 1/domain/hour stamps on every ATTEMPT (`_recordTier4Use`); block-page detection applies to tier-4 content too; `brightDataUsed` is honest in aggregated failures. **`sdpl-library-events` is the tier-4 source**: its bot wall defeats tiers 1–3 (incl. the stealth tier-3 render), the unlocker serves ~4MB of real listings → 97 events / 94 persisted (isolated-env verified 08-20, Ocean Beach branch present). Each refresh costs 1 unlocker credit; the 720-min pollInterval respects the breaker.
2. **ESPN UA flip:** ESPN now 403s Mozilla-prefixed NON-browser UAs but accepts curl-style — SdfcAdapter sends `User-Agent: curl/8.7.1` (live: 7 events). If another ESPN-backed source is added, use a curl-style UA.
3. **Apify chronic TIMED-OUT → apify tier has ZERO sources.** Every prefetch since ≥08-18 had both apify actor runs TIME OUT at the 200s actor timeout, and they ran CONCURRENTLY at 2×8192MB = the full 16GB account memory cap (→ one-off "memory limit" failures; killing a local prefetch ORPHANS its actor runs, which keep holding memory server-side). Fixes: `bandsintown-sd` → spa tier on the CITY page `bandsintown.com/c/san-diego-ca` (the root `/?latitude=…` URL hits the bot wall even on tier 3; city page = server-side content, 72 events live) and `sandiego-org-events` → spa tier `maxLlmWindows: 8` (26 events via the tier-3 Playwright escalation; tier-4 static HTML extracts 0 there). **ApifyAdapter is now unused and passes the deletion test** (291 adapter lines + 208 test lines + one `case "apify"` arm in Ingest.ts + one enum member; only other ref is an ICSAdapter comment) — delete on the next debt sweep.
4. Ops: `run-cron-job.ts` refuses out-of-slot manual kickstarts (`skip.cron-mismatch`) — to hand-run a job, invoke its wrapper script directly, detached (nohup). Suite baseline: the 2 ics.test.ts failures (tests 28/30, `withTempSecrets` secrets-fixture leak) predate the census branch — they fail identically on main.
5. **Production-confirmed by the 08-20 14:00 prefetch** (first post-merge run, SUCCESS in 13.9 min, 19,984 events): sandiego-org-events 26, bandsintown-sd 108, sandiego-fc 7, sdpl-library-events 94; the ONLY failure was a transient shuffle-vault-classes scrape timeout, zero silent zeros. (Same-day control: the 11:00 pre-merge run in the same dated log shows all 4 failing the old way.) First new-cron-family fires also confirmed: booking-notices Fri 08-21 07:30 SUCCESS, weekend digest Fri 08-21 07:35 SUCCESS on attempt 2 (attempt 1 = inference-timeout kill) spooling a real 392-match digest.
6. **Do NOT misattribute: prefetch failed 08-21/08-22/08-23** (attempt 3, failureClass=timeout, on battery) — mass `[inference] Timeout after 120000ms` on every LLM call blowing the 600s per-source budgets (sd-reader-* etc.). Same inference/sleep class as the 08-01 wedge, started the day AFTER the census merge, and the healthy 08-20 run proves the fixed pipeline fits the 45-min budget — root cause is the inference layer / machine-on-battery, not the census fixes.

### 2026-08-19 rave/EDM + class sources added (commit e4cacce24, merged 42c602cb) — backlog RESOLVED 08-20

Enabled + verified live yields: `ledpresents` (24), `quartyard-events` (42), `musicbox-calendar` (74). The 08-19 disabled backlog was fully resolved in the 08-20 limitations sweep (see top section): `19hz-socal` → deterministic `nineteenhz` tier (76 events, seconds); `ra-sd` → deleted, superseded by `ra-co-sandiego`; `edmtrain-sd` → spa tier via tier-3 stealth (74 events; API adapter dormant pending optional key); `spin-nightclub` → 19 events (dateless-flyers verdict was a curl artifact); `shuffle-vault-classes` → 1 honest event (thin-content verdict was the unhydrated Wix shell). Historic root-cause notes preserved in git history of this file.

**Correction to the note below:** `DEFAULT_PER_SOURCE_TIMEOUT_MS` is now **600_000** (Ingest.ts:88), not 180s. Also: SPAAdapter `maxLlmWindows` caps the FIRST N windows (chunkContent slices head-first), so lowering it drops page-TAIL content, and a window that times out retries 3×120s before being skipped — budget accordingly.

### 2026-08-19 schoolofconsent-calendar source added (merge 6725225b)

Tracks schoolofconsent.org/calendar for Wheel of Consent workshops (Intimacy notebook 07 follow-up; Jm request). html-llm, server-rendered, 2 LLM windows, 42→39 events on first fetch. **Deliberately NO geoHint** — the calendar is worldwide; geoHint is a ranking locality fallback and would mislabel remote workshops as SD. SD limits come from the radius filter. Two venue-cache facts hit here: (1) **'san diego, ca, usa, san diego, ca' was mis-geocoded to Carlsbad (33.128,-117.311 = 26.6mi from OB home → silently radius-cut)** — fixed to downtown SD (32.7157,-117.1611) in live venue-cache + 2 cached events patched; any plain "San Diego, CA, USA" venue was affected. (2) 'online, san diego, ca' → Kearny Mesa coords (pre-existing): online events pass the radius filter and surface as venue "Online" — desirable for this source, platform-wide behavior to be aware of. Verified end-to-end: Nov "wheel of consent" query ranks SD Like a Pro + online workshops top-3.

### 2026-08-01 prefetch hang wedged launchd for 7 days (fixed 2026-08-08)

The Aug 1 14:11 prefetch run deadlocked: bun's event loop wedged (~35 unreaped zombie `claude -p` Inference children after repeated 120s inference timeouts, plus a stuck curl), so the process never exited. **launchd skips firing a job whose previous instance is still alive** — every daily slot Aug 2–8 was silently lost, cache went stale, zero alerts (the wrapper bypasses the cron run-ledger, so ledger-based monitors are blind to it). Diagnostic: `launchctl list | grep eventscout` — a PID in column 1 with an old start date = wedged, not disabled.

**Fix, two layers (both merged 08-08):** (1) commit f05d903eb — `bin/eventscout-prefetch.sh` wraps the bun invocation in `gtimeout -k 60 2700` (45 min ≫ ~21 min normal runs); on timeout it logs loudly and exits non-zero. (2) commit 19a9af452 — the job migrated off its legacy direct-exec plist into the `run-cron-job.ts` family (`com.kaya.cron.eventscout-prefetch`): failures now land in the run-ledger + jsonl logs; runner timeout explicitly `timeout: 3000000` in the yaml (runner default 300s would kill every normal run — never remove it). Alert routing (commit 5f97f102b, Jm's call): eventscout-prefetch is in cron-health-monitor's `DIGEST_ONLY_JOBS` — failures get a bullet in the once-a-day morning digest (AlertGate tier:'digest', key `cron-health-digest-only`), NEVER an hourly page; backstops that still page are the grouped auth-incident (shared-token problem) and incident triage (≥2 jobs failing or a sustained fail-streak). Legacy plist deleted AND its write_plist block removed from `bin/rebuild-plists.sh` (plist-guard's heal source — a leftover block would resurrect the unmonitored variant). `com.kaya.eventscout-booking-notices` is still legacy direct-exec (same monitoring blind spot, lower stakes — it only reads the ledger and alerts).

**Trap — "jobs.disabled/" does NOT mean disabled.** `MEMORY/daemon/cron/jobs.disabled/*.yaml` is the manifest store for ALL launchd-migrated jobs (active ones included — briefing-sentinel, content-daily, etc. live there and run daily). Whether a job actually runs is determined by its plist in `~/Library/LaunchAgents/` being loaded, not by the yaml's directory or its `enabled:` field.

---

## Post-overhaul interface (2026-07-03) — the contract

### The AGENT resolves all NL; the CLI is thin flags with loud validation

`cli.ts query "raw text" --from YYYY-MM-DD --to YYYY-MM-DD [--free] [--max-price N] [--category X]... [--time-of-day X]... [--refresh]`. The calling agent (chat/voice/cron — always LLM-in-the-loop) resolves dates/price/category/refresh per SKILL.md's "How to invoke query (agents)" worked examples (weeks Monday-start). Code does ZERO NL interpretation: `Tools/ConstraintParser.ts` (resolveWhen and its silent single-day-collapse bug class), `wantsRefresh` regexes, `classifyBooking` regexes, and the Filter.ts age-gate are all DELETED. Raw query still flows verbatim to the ranker, so vibes ("meet people to date", "near Balboa Park") get real LLM judgment. Malformed/inverted/oversized windows → hard error; no `--from/--to` → visible 14-day-default banner. The 2026-07-03 "Monday through Thursday"→single-day bug is structurally impossible now (verified by fresh-agent rehearsal: correct 4-day window, footer N==N).

### Query-time refresh fires ONLY on --refresh

The agent judges refresh intent ("latest", "what's new") and passes `--refresh`; `selectRefreshSources`/`isCategoryRelevant` (RefreshIntent.ts) still pick WHICH sources. `highValue` in sources.json is now a prefetch-priority hint only — it no longer triggers implicit query-time live fetches on general/dating queries.

### Ranking is LLM-score-everything; kill switch unchanged

No candidate-pool cap, no pre-score penalties: every filtered event is batch-scored 0–100 (~40/call) against an intent brief + the verbatim query. Unknown locality and the AGE-GATE (kids-only events score 0–20 unless kids/family intent) are rubric/text signals, not code. `EVENTSCOUT_DISABLE_RERANK=1` remains the only LLM kill switch (query path has exactly one LLM call class). `EVENTSCOUT_USE_PROFILE_TASTE`, taste/learned fields, and `Tools/Feedback.ts` are deleted; `InterestProfile.json` is just `{homeLocation, defaultRadiusMiles}` — the only ranking lever is the query wording.

### Booking actions are agent-judged, unclassified nags loudly

`add-to-calendar <id> --action buy-tickets|reserve|rsvp|none [--book-by YYYY-MM-DD]` (same for `booking note`). Agent judges the action per SKILL.md (paid + reservation wording → reserve); omitted action → `"unclassified"` (⚠️ Needs review), which surfaces in EVERY digest until re-noted/booked/dismissed. `CATEGORY_LEAD_DAYS`/`ACTION_LEAD_DAYS` stay as code defaults when `--book-by` absent.

### Eval regression net: suite `eventscout-markdown-first`

3 live evals in `skills/Intelligence/Evals/UseCases/EventScout/` (`eventscout_query_invocation` — includes BOTH 2026-07-03 bug phrasings as permanent cases, `eventscout_booking_classification`, `eventscout_agegate_rubric`), registered in `Suites/eventscout-markdown-first.yaml`, `working_dir: ~/.claude`. TWO EvalExecutor gotchas: (1) `run --task` silently runs 1 trial regardless of the yaml's `trials: 2` — ALWAYS pass `--trials 2` explicitly (CLI default `'1'` overrides); (2) `findTaskFile()` only resolves id-matching underscore filenames — eval files MUST be named `<id>.yaml` (hyphenated names are invisible to `smoke`/suite discovery).

### KAYA_HOME state resolution — worktree demos write to the LIVE tree

`types.ts`: `KAYA_HOME = KAYA_DIR ?? ~/.claude`; `DEFAULT_CACHE_PATH` AND the booking ledger both resolve there — running from a worktree still reads/WRITES the live tree's `State/`. Incident 2026-07-03: worktree booking demos wrote `"unclassified"` entries into the live ledger before the schema knew that enum → every live booking command hard-failed on Zod validation until merge (loud, but production impact). **Since 2026-08-20 cli.ts ENFORCES this**: state-writing commands from a worktree hard-fail when the resolved write path lands in live State/ (escape: KAYA_DIR / EVENTSCOUT_*_PATH / EVENTSCOUT_ALLOW_LIVE_STATE=1). Still true for NON-cli entry points (direct bun runs of Tools/*.ts): expect new-enum writes to break old readers on shared state.

---

## Ingest/adapter gotchas (still valid)

### BrightData tier 3 is a REAL headless Playwright render (2026-08-20) — with new gotchas

The old NO-OP (`tier as 1 | 2` cast falling through to curl) is fixed: `_tier3` lazy-imports the Browser skill's `PlaywrightBrowser`, renders headless (domcontentloaded → best-effort networkidle → settle), strips scripts/styles. Facts that matter:
- **Stealth is load-bearing.** Default headless (HeadlessChrome UA + automation blink flag) gets Cloudflare block pages; with real-Chrome UA + `--disable-blink-features=AutomationControlled`, bandsintown/edmtrain/spin all serve real content. The UA hardcodes Chrome 151 (BrightDataTool.ts TIER3_USER_AGENT) — will age.
- **Block pages are tier FAILURES now.** `looksLikeBotBlockPage()` (narrow patterns, <20KB gate) converts an interstitial "success" into a failure that escalates — before this, edmtrain's block page was cached as `winningTier:3, success:true`.
- **`_getStartTier` is skipBrowser-aware** — a cached tier-3 win restarts browserless callers at tier 1 instead of stranding them on skip→always-fails-tier-4.
- **Dependency chain:** playwright lives ONLY in `skills/Development/Browser/node_modules` (cross-skill-allowed lazy import). A WORKTREE has no node_modules — run `bun install` in the worktree's Browser dir or tier 3 fails with "could not load Playwright". The chromium headless-shell build must match the playwright version (1.58.2 → `chromium_headless_shell-1234`, downloaded to ~/Library/Caches/ms-playwright 2026-08-20 via `bunx playwright install chromium`).
- Tier failures now aggregate per-tier reasons into the final error (the tier-4 message used to mask them).
- Cross-origin iframes remain out of reach (getVisibleHtml = main frame only) — dancestudio-pro's direct POST stays necessary.

### dancestudio-pro tier (The Dancehouse, added 2026-08-20, merge f00b7325)

`thedancehouse-schedule` — Point Loma studio (hip hop/ballet/contemporary/house + Sat Hip Hop Line Dance & Social; ~1.5mi from OB). thedancehouse.com/schedule/ = cross-origin DanceStudio-Pro iframe + AJAX table, unreachable by every existing tier, so `Tools/adapters/DanceStudioProAdapter.ts` POSTs `app.gostudiopro.com/apps/api_classes-ajax.php` directly (dancestudio-pro.com 301s POSTs body-less; GET → empty 200) and feeds the ~12KB table to the shared `extractEventsFromContent` kernel. Deliberately NOT the api tier (api tier skips fuzzy dedup; LLM-extracted events need it). Studio `id`/`s` params parse from the source url — a second DSP studio = just a new sources.json entry. Venue-cache note: the studio's venue-name keys ("the dancehouse, san diego, ca" etc.) can't be Nominatim-resolved; seeded live venue-cache with 32.7390375,-117.2284397 (8 keys incl. the 2176/2180 Chatsworth variants) — Geocoder's venue cache is MODULE-relative (`Tools/../State/venue-cache.json`), so worktree test runs read/write the worktree's own stub, not the live cache (KAYA_DIR does not apply to it).

### Apify (HISTORICAL — zero sources since the 2026-08-20 census; ApifyAdapter is a deletion candidate)

Kept for if the tier is ever revived: `apify/website-content-crawler` default `htmlTransformer:"readableText"` strips event-card anchors → 0 events; use `"none"` + `dynamicContentWaitSecs:25` + `maxScrollHeightPixels:20000`. Two actor runs can't run simultaneously (8192 MB free-tier ceiling) — yet the census showed they DID run concurrently, hitting the 16GB account cap (one known path: killing a local prefetch orphans its actor runs server-side, which then collide with later runs). `APIFY_TOKEN` must be read from `~/.claude/secrets.json` at runtime (launchd env doesn't inherit it).

### BrightData: zone is exactly `mcp_unlocker`; REST path is the only cron-safe option

`POST https://api.brightdata.com/request` `{zone:"mcp_unlocker", url, format:"raw"}` with `BRIGHTDATA_API_TOKEN` from secrets.json. `unblock: true` in sources.json routes `ICSAdapter` through it (needed for Songkick per-user feeds — `/users/*` returns 406 to datacenter fetch; metro-area paths are NOT blocked). MCP BrightData tools are interactive-only — unusable in prefetch cron. Since 2026-08-20 BrightDataTool's tier 4 uses this same REST path (see census section above).

### Eventbrite pagination tradeoff

`eventbrite-sd` has `paginate.pages: 20` (~400 events/fetch). Post-overhaul this cost is paid at prefetch (and on explicit `--refresh`), not silently at query time. Tune via `paginate.pages` in sources.json.

### Per-source timeout must exceed LLM window timeout × retries

`DEFAULT_PER_SOURCE_TIMEOUT_MS` is 180s because `SPAAdapter`'s LLM extraction ceiling is 120s + retry; at 90s the slow high-value sources returned honest-looking 0s (killed mid-extraction).

### Dedup buckets by America/Los_Angeles local day — not UTC string slice

UTC-slicing split the same instant into different day buckets → duplicates. Bucket by LA local day; `performersOrTeams` is a dup signal alongside title/venue Jaccard.

### Geocoder: slice from house number, not venue-name prefix

`buildGeoQuery()` prefers the street address from the house number on (venue-name prefixes make Nominatim miss). Backfill tool: `Tools/backfillGeo.ts`. No-coords events are KEPT by the radius filter (only coordful-far events are cut).

### Misc source facts

SDFC uses ESPN scoreboard date-range endpoint (team id 22529, 180-day window), not team-schedule — with a curl-style UA (`curl/8.7.1`; ESPN 403s Mozilla-prefixed non-browser UAs since ~08-20). Evvnt API returns `links` as dict, keywords as comma-strings. `sd-gulls` 0 yield is honest (AHL off-season). Prefetch cadence 07:00 + 14:00 (Jm's choice); the launchd job is registered in `bin/rebuild-plists.sh` but NOT auto-installed. `Tools/lib/links.ts::bestLink()` falls back to a scoped Google search for non-navigable ICS/feed/API URLs.
