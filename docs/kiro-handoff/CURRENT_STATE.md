# Current implementation and handoff audit

**Latest independent review, 2026-11-29:** The goalkeeper correction and self-hosted preparation were verified: 282 tests passed, 4 diagnostic skips, both builds and diff check passed. The submitted archive matched its hash and checkout before review-document edits. Remaining work is confined to the live verifier's 280-second deadline and rollback that overlays the old archive on a newer directory. See [the current review](SELF_HOSTED_RELEASE_REVIEW_2026-11-29.md) and [bounded Kiro task](KIRO_JUDGE_DEMO_PROMPT.md). No Docker image build or hosted deployment is established; regenerate the release archive after the final edits. Earlier goalkeeper/Fly task paragraphs below are historical.

**Latest server state, 2026-11-29:** The existing Tencent Cloud Hong Kong host was inspected: Ubuntu 24.04, 2 vCPU/2 GB RAM, Docker/Compose and Caddy. The owner authorized retirement of the old B2B and DormChef sites only; both application services and hostname routes are now disabled, with backups. DNS, files and PostgreSQL were preserved. [SELF_HOSTED_DEMO_PLAN.md](SELF_HOSTED_DEMO_PLAN.md) records verification and restoration details and supersedes Fly instructions. Touchline has not been deployed; its hostname and server renewal state remain to be confirmed. The existing review findings below remain pending unless separately implemented and verified.

**2026-11-28 release-candidate review (latest):** Independent checks passed 271 tests (4 diagnostic skips), both builds and diff check. The previous two false-rejection cases are fixed and Fly configuration is prepared. One new synthetic goalkeeper case is falsely rejected because the diagnostic assumes 5 m/s while the engine permits 6 m/s carrying; see [JUDGE_RELEASE_REVIEW_2026-11-28.md](JUDGE_RELEASE_REVIEW_2026-11-28.md). Cloud/image validation and publication remain pending. The top follow-up in [KIRO_JUDGE_DEMO_PROMPT.md](KIRO_JUDGE_DEMO_PROMPT.md) is the bounded next task; earlier snapshots below are history.

**2026-11-28 follow-up (current):** Independent review passed 255 tests (22 files; 4 diagnostic files/tests skipped), frontend/server builds and `git diff --check`. The prior accounting and worker-QA repairs are complete. Two deterministic review cases expose false generation rejection when parked defenders change guards/offside; see [RELEASE_REVIEW_2026-11-28.md](RELEASE_REVIEW_2026-11-28.md). The owner selected a password-protected judge demo with a monthly target below $10; use [KIRO_JUDGE_DEMO_PROMPT.md](KIRO_JUDGE_DEMO_PROMPT.md). Production Node serving/auth/limits and Kiro's local runtime evidence exist; no cloud deployment or image build has been established by this review. Older snapshots below describe their original dates and are not the current unfinished-task list.

**2026-11-28 update:** Latest independent checks: 222 tests pass, 3 on-demand diagnostic tests skip; frontend and server builds pass. The local/browser/live acceptance evidence remains attributed to Kiro. Production preparation is present but unlaunched. Review reproduced failed-response token undercounting and threshold overrun, and identified a weak worker-rerun assertion plus the need for a separate fresh-generation diagnostic boundary. Use [the current review](REVIEW_2026-11-28.md) and [targeted follow-up](KIRO_PREDEPLOY_PROMPT.md); earlier snapshots below are historical.

**2026-11-26 update:** Kiro implemented the main A–C layouts and partially exercised D. Codex independently reran 19 files / 204 passing tests, the successful build and clean diff check. These are not a full browser/live-model acceptance. Read [the current review](REVIEW_2026-11-26.md) and [remaining assignment](KIRO_FINISH_PROMPT.md); the dated baseline and task-5-only status below are historical snapshots.

Updated 2026-11-25: continue in this existing project, with Kiro owning the frontend redesign and real integration checks in [the active phase plan](../superpowers/plans/2026-11-25-kiro-frontend-refresh.md). The separate full-rebuild route is no longer selected.

Kiro has implemented task 5; see [its work log](../kiro-work-log.md). The corresponding constraint/retest files and UI block are present. The owner relayed a post-change result of 19 test files / 203 passing tests and a successful build. This document update did not rerun those commands. Live constrained generation, browser verification of the retest block and broader position checks remain pending.

The verified baseline below is the earlier Codex handoff snapshot, before task 5, not the current test result. Frontend implementation work described in the new phase plan has not yet been performed by this documentation update.

## Verified baseline

- This handoff session reran `npm test`: **18 test files, 189 tests passed**.
- This handoff session reran `npm run build`: frontend TypeScript, server TypeScript and Vite completed successfully.
- The build reports a frontend chunk above 500 kB (about 544 kB uncompressed / 168 kB gzip). This is an existing advisory; it is not a failed build or a claimed performance optimisation.
- The preceding implementation session verified the three-step UI, restored an existing right-wing case, ran 216 batch simulations over 72 shared conditions, selected distinct option reports and replayed verified failures with alternative/baseline comparisons. Desktop 1440 px and narrow 390 px layouts were checked. These counts belong to that case, not every case.
- No new live model-generation call was made just to prepare these documents. Historical live-call evidence remains in `docs/evidence/`; screenshots have their provenance described in the visual reference.

## What already works

| Capability | Reference behaviour |
| --- | --- |
| Guided workflow | Three primary steps; secondary notebook/brief/log; readiness/next actions; hash navigation |
| Dual input | Text plus optional sketch, confirmed versus suggested positions, carrier, keyboard/drag, roster editing, draft preservation |
| AI situation | Real server call, clarification, validated 22-player hypothetical scene, dynamic home/opponent programs |
| Corrections | Scoped natural-language patches, manual movement, version history, stale artifact handling |
| Executor | 10-second ground-ball programs, dependencies, movement, possession, interception, offside, out, action diagnostics |
| Comparison | Shared deterministic input pool, actual outcomes and counts, worker progress/cancel |
| Counterexamples | fast-check runtime search, shrinking, exact predicate verification and reproducible conditions |
| Test bench | Real suite counts, per-option status, coach-rule/action/search report, input/seed/path, replay links |
| AI revision | New substantive candidate, original retained, maximum five options, shared-pool rerun |
| Brief/practice | Server-recomputed evidence, conditional instructions, resource validation, counterexample-linked variations, print |
| Development tools | Source moments, draft confirmation, extraction, support/challenge review, hypothetical reconstruction, practice logs and CSV |
| Local records | IndexedDB cases, scoped UI drafts, revision metadata, validated JSON import/export, recovery of bad stored records |
| Visual identity | Dark football shell, local fonts, original night artwork, SVG shirt/floodlight decoration, responsive pages |

## What must not be claimed as already solved

1. **Original-failure regression in the redesigned UI:** Kiro task 5 implemented persisted/reproducible retests. Browser behaviour and the revised presentation still require verification; do not rebuild the underlying feature merely from the older gap list.
2. **Live constrained revision quality:** task 5 carries and validates `CoachConstraint[]` in `/api/ai/revise`, checks generated actions and uses the existing corrective retry. Behaviour with the real model remains unverified by that task.
3. **Club validity:** no professional coach validation or match-calibrated outcome model has been established. The UI can support reasoning but cannot establish the objectively best real action.
4. **Tactical executability:** some real AI programs still stall, lose possession frequently, or produce poor revisions. The system exposes those results; it does not guarantee repair. Better temporal coordination is valuable follow-up work.
5. **Video understanding:** local video playback and time links exist; automatic player tracking, homography, event extraction and video-to-board reconstruction do not.
6. **Full football physics:** no aerial crosses, headers, fouls, detailed duels or full-match dynamics. Untasked players mostly remain in place; opponent policies are short generated programs.
7. **Quantitative personalisation:** skill/footedness is retained qualitatively, not a trained per-player coefficient model. A 2D board cannot establish the player's gaze/perception.
8. **Production release:** the current Vite/Node model service is local-only, with no public multi-user authentication/quotas. Static hosting alone does not provide its APIs.
9. **Cross-device storage:** browser-local cases are not in the source package. Export/import is the transfer mechanism.
10. **Kiro provenance:** preparing `.kiro` documents is not evidence that Kiro already developed the app. Record actual work after opening it in Kiro.

## Recommended next priorities

Redesign the input → test → practice frontend while preserving its behaviour and task 5. Then run real-model and browser checks, improve reproduced program-coordination failures and verify different football positions. Public deployment comes after the local product is coherent, with a separate backend/cost-control plan. See the active phase plan for the ordered work; automatic video tracking and a new 3D engine are outside this phase.

## Source map

| File/module | Responsibility |
| --- | --- |
| `src/main.tsx` | Selects current workbench versus legacy lab/baseline |
| `src/coach/Workbench.tsx` | Case lifecycle, route, async jobs, revision operations and page coordination |
| `src/coach/ui/WorkflowGuide.tsx`, `workflow.ts` | Three-step readiness, intake drafts and workflow helpers |
| `src/coach/ui/Situation.tsx`, `IntakeBoard.tsx` | Prose/board entry, review and correction UI |
| `src/coach/intake-board.ts` | Board draft/input distinction and exact preservation validation |
| `src/components/Pitch.tsx`, `playerMarkers.ts` | Real SVG pitch, movement interaction and readable overlapping badges |
| `src/coach/ui/Explore.tsx`, `TacticalTests.tsx` | Option selection, truthful testing report and replay |
| `src/coach/ui/Training.tsx`, `Brief.tsx` | Usable practice and conditional coaching instructions |
| `src/coach/ui/PlayerFile.tsx`, `DevelopmentReview.tsx`, `SessionLog.tsx` | Evidence notebook and training follow-up |
| `src/ai/contracts.ts`, `schema.ts`, `validation.ts` | Action-program structures and semantic checks |
| `src/ai/simulation.ts`, `program.ts` | Deterministic execution and substantive program fingerprint |
| `src/ai/experiment.ts` | Shared samples and fast-check counterexample search |
| `src/coach/evidence.ts`, `analysis.worker.ts` | Coach analysis, violations, evidence manifest and worker |
| `src/coach/contracts.ts`, `case.ts`, `storage.ts` | Case versions, artifacts, persistence and import/export |
| `src/coach/development.ts`, `development-schema.ts` | Moment/repetition evidence, scope, review and snapshots |
| `server/deepseek.ts`, `plugin.ts`, `requests.ts` | Provider adapter, local API transport, limits, cancellation and origin checks |
| `server/prompts.ts`, `coach.ts`, `development.ts` | Executor-aware model tasks, validation and evidence grounding |
| `src/coach/workbench.css`, `football.css`, `workflow.css`, `ui/practice.css`, `ui/tactical-tests.css` | Current visual system |
| `public/data/player-development-example.json` | Complete labelled recorded walkthrough |
| `public/data/ai-example.json` | Earlier recorded model scenario with provenance |
| `src/App.tsx`, `src/engine.ts`, `src/ai/Lab.tsx` | Historical baseline/lab; not the main product |

## Running and configuration

Use the checked-in lockfile for dependencies. The project README specifies a Node runtime compatible with the current Vite release (20.19+ or 22.12+); use the project's working runtime or a compatible maintained Node release. Do not introduce a new runtime solely for this handoff.

Create `.env.local` only if it does not exist, and set the server variable `DEEPSEEK_API_KEY`. Existing configuration is preserved. Never add a `VITE_` prefix or put the value in docs/browser code. The portable archive deliberately omits this file. The configured model string is currently `deepseek-flash` in `server/deepseek.ts`.

```sh
npm ci
npm test
npm run build
npm run dev
```

Development: `http://127.0.0.1:5173/#scenario`. Preview: `npm run preview` after build; read the printed address rather than assuming the dev port. The app may restore the last view/case; use **New analysis** to start the guided input. A saved example can be loaded without claiming a live generation.

## Artifact provenance and portability

- Reference screenshots are copied from earlier local verification; the visual document identifies stale navigation text in older captures.
- Fonts retain their accompanying OFL licenses. The night-football art and SVG decorations are original project assets, not third-party football brands.
- Public example data is explicitly recorded/illustrative. It is not private match footage or a real club evaluation dataset.
- The source archive is assembled from an explicit allowlist of source/config/assets/docs. It omits `.git`, `.env.local`, installed dependencies, build output, caches and browser data.
- The archive represents the current working files, including accepted uncommitted work; it is not merely an export of an older Git commit.
- Historical design documents remain for context. Current handoff requirements and the actual source take precedence over obsolete navigation or aspirational features.

## Official Kiro references used for this packet

[Specs](https://kiro.dev/docs/specs/) documents requirements/design/tasks artifacts. [Steering](https://kiro.dev/docs/steering/) documents project-level persistent guidance in `.kiro/steering/`. These informed the package organization; product requirements and implementation details above come from this project, not the Kiro documentation.

Use [Kiroween rules](https://kiroween.devpost.com/rules) for current submission requirements. This audit is engineering provenance, not an eligibility determination or a completed submission.
