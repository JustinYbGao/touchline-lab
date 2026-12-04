# Matchroom Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Implement the user's selected dark Matchroom design with four focused workflow screens, preserving the working football AI experiment.

**Architecture:** Keep experiment state and asynchronous operations in `src/ai/Lab.tsx`. Replace the long page with hash navigation and conditionally mounted Scenario, Compare, Stress test and Training views. Reuse the existing data-driven Pitch and replay, using progressive disclosure for technical detail.

**Tech Stack:** Existing React / TypeScript / Vite / lucide-react; no new dependencies.

## Global Constraints

- Match the selected visual: `/Users/justingao/.codex/generated_images/01a1dd48-7f58-7793-9881-2269d90476c2/exec-d4f25dbd-0de6-450c-8a84-fcc6d5fea2e4.png`.
- All product text must be English. Four independent screens: Scenario, Compare, Stress test, Training.
- Preserve real AI generation and revision, shared-condition simulation, fast-check counterexamples, reproducible replay, revision history, training and JSON export.
- Do not change model/provider/configuration, simulation algorithms, sample data or baseline demo behavior.
- Display actual plan titles, descriptions and metrics. Keep hypothetical/simulation limitations discoverable; never imply real match probabilities or new live generation for saved data.
- Preserve original plans, revision cap, seed/condition comparisons, cancellation and stale-response guards.
- Do not expose credentials. No new dependencies, authentication, persistence, deployment or external publishing.
- The existing functional SVG Pitch is a data visualization, not a decorative asset. Use it unchanged. The reference's scan logo and navigation symbols are standard icons; use the closest existing lucide icons. No raster artwork is required.

### Task 1: Implement Matchroom workflow and styling

**Files:**
- Modify: `src/ai/Lab.tsx` — screen navigation, presentation and workflow links only.
- Modify: `src/ai/lab.css` — replace old long-page layout with selected visual and responsive views.
- Optional create: `src/ai/LabViews.tsx` for presentation helpers if needed to keep the main file manageable; no general framework or duplicate business logic.

**Interfaces:**
- Consume the existing session, batch, selected plan, counter, revisions, training and job state in Lab.
- Keep all existing API/worker/export interfaces unchanged.
- Use `#scenario`, `#compare`, `#stress-test`, `#training`; default to Compare to open the selected visual and existing saved example.

- [x] Inspect the reference image and existing `Lab.tsx`, `lab.css`, `Pitch.tsx`, global `styles.css` and contracts. Notice global `main` margins and `.pitch` max-height must be overridden only under `.lab-shell`.
- [x] Add one active view with browser back/forward support. Navigation must not rerun the model or discard session state. A minimal implementation shape is:

```tsx
type View = 'scenario' | 'compare' | 'stress-test' | 'training';
const views: View[] = ['scenario', 'compare', 'stress-test', 'training'];
const readView = (): View => {
  const value = window.location.hash.slice(1) as View;
  return views.includes(value) ? value : 'compare';
};
const [view, setView] = useState<View>(readView);
useEffect(() => {
  const onHashChange = () => { setView(readView()); window.scrollTo(0, 0); };
  window.addEventListener('hashchange', onHashChange);
  return () => window.removeEventListener('hashchange', onHashChange);
}, []);
function navigate(next: View) { window.location.hash = next; }
```

  Keep a single global job/error notice with cancel visible on every view. Editing prompt must continue to invalidate old results. Navigation into unavailable views should show a concise purposeful empty state and a working route to the required previous step. Do not automatically replace the user's current page when background work finishes.
- [x] Build the slim permanent left rail: scan icon + Touchline Lab, four icon/text navigation links, active lime indicator, secondary export and baseline utilities at bottom. Main header uses actual scene title and compact current-step subtitle; Edit scenario opens Scenario. Use accessible current-page state and names. On small screens use a compact top navigation row, not an offscreen rail.
- [x] Build Compare as the selected visual. At desktop roughly 144px rail, 116px header, 40px content inset, 310px inspector with 28px left inset and one vertical separator. Pitch occupies the majority of remaining space. Remove obsolete 510px max-height. Preserve real proportions, markers and paths. Playback sits beneath, then a horizontal A/B/C/... plan selector with lime underline and actual full titles (wrapping is acceptable, no inaccessible truncation). Only the chosen plan's summary/score/shots/turnovers appear in the inspector; additional metrics, ranking, actions, defensive programs, coverage and simulation events are in disclosures. The main CTA is Find weak points and routes to Stress test while starting existing search. Representative / Lowest score replay choice stays available but secondary. The plan order and labels derive from session.plans; no shortened hardcoded labels for sample plans.

```css
.lab-shell { --lab-bg: #0c1712; --lab-line: #34443a; --lab-accent: #cefa73; background: var(--lab-bg); }
.lab-main { margin: 0 0 0 144px; min-width: 0; }
.lab-matchroom { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 30px; }
.lab-shell .pitch { width: 100%; height: auto; max-height: none; }
```

  Adapt exact spacing by visual comparison. Use system sans fallback already in the app, clean weight hierarchy and no new fonts fetched at runtime. Existing lucide ScanLine, Layers, Activity, Goal/Flag icons match the reference's thin geometric symbols. Do not add decorative gradients, large marketing hero, card grid, fixed floating obscuring panels or made-up values.
- [x] Build Scenario as a calm two-column authoring screen. Coach brief gets generous text space, Generate with AI, Load saved example and model readiness. Show existing scene/start positions or a useful empty state on the other side; Continue to comparison links to Compare. Facts, assumptions, limitations and source/model metadata remain in disclosures. Saved English translation provenance remains truthful and visible within source details. No fake chat or unnecessary new input fields.
- [x] Build Stress test as a focused case study: selected plan, search CTA, found/not-found state, actual condition, successful baseline/failure/alternative replays, Revise with this evidence and Train this decision. Keep search seed/shrinks/trace detail in disclosure. Preserve before/after replay, truthful exact-counter vs batch verdicts, changed steps and earlier revision history. Details/revision sections may scroll vertically on this screen; do not mount the Scenario, Compare or Training screens here. View revised plan selects it and navigates to Compare.
- [x] Build Training as pitch + decision panel. Before choosing, show actual starting positions, the found condition and plan choices; after choice show the actual replay and computed ranking. Counterexample required; if absent, link to Stress test. Keep real same-condition evaluation and explicitly scoped result text. Avoid showing unrelated experiment panels on this screen.
- [x] Preserve form, button, disclosure, replay and accessible focus affordances. Responsive at 390/1280/1487 widths; no horizontal document overflow. At narrow widths stack pitch before inspector and keep navigation and controls reachable. Respect reduced motion.
- [x] Remove only CSS/helper/imports made obsolete by this redesign. Leave shared engine and baseline files alone.
- [x] Run `npm test` and `npm run build`, inspect errors, fix and report exact results. Do not make paid model calls for layout verification. Existing saved sample exercises real worker simulation. UI browser validation is the controller's task; do not use browser tools in the worker.
- [x] Commit only implementation files. Write implementation report with changed files, test evidence and risks. Return concise commit/status to controller.

### Verification and handoff (controller)

- [x] Independent task code review with the task brief, report and exact base/head diff.
- [x] Browser-test existing saved example in all four screens; replay/reset/seek, plan switch, counter search, training choice, invalidation, empty-state routes and back/forward. Verify revision rendering using recorded test evidence if practical without presenting replayed data as a new model result.
- [x] Compare screenshot with the selected reference at 1487x1058; inspect at 1280x900 and 390x844. Check primary controls, English copy and overflow; fix P0/P1/P2.
- [x] Save `design-qa.md` including source/screenshot dimensions, state, five fidelity surfaces, functional checks, fixes and `final result: passed` only after actual visual comparison.
- [x] Update relevant handoff documentation and complete broad code review; preserve the local preview for the user.
