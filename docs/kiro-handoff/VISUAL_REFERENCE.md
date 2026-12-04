# Visual and interaction reference

These are historical Touchline Lab references for football identity and behaviour. The active [frontend refresh plan](../superpowers/plans/2026-11-25-kiro-frontend-refresh.md) authorizes substantial layout, component and styling changes. Follow that plan when it differs from the compositions below; do not restrict the work to pixel matching or small cosmetic changes.

## 1. What to preserve

- Night-match atmosphere: near-black charcoal/green, restrained chartreuse actions, muted blue away players and warm failure highlights.
- Football identity through a real pitch, player shirts/numbers, floodlights, pitch stripes, sideline graphics and athletic display typography.
- Strong page hierarchy: one large condensed heading, short explanatory line, compact workflow strip and task content.
- Three primary steps and a distinct secondary-tool group.
- Real working diagrams and evidence; decorative art is subordinate.
- Breathing room. The user repeatedly rejected screens full of prose and controls with no obvious next step.

Do not recreate the pre-redesign white/generic dashboard or promote the legacy analysis lab to the main screen. Do not use third-party club logos, proprietary fonts or gameplay videos to make the interface attractive. Existing bundled visuals are enough.

## 2. Screenshot references and their dates

### Intake — current dual-input composition

![Text and draggable board](reference/01-text-and-board.jpg)

This shows the accepted text/board composition and six explicitly adopted example positions. The screenshot predates the latest label change: **Compare options is now Test the options**. It also predates the compact Football × software testing identity added to intake. Preserve the latest labels and identity from the specs, not stale screenshot text. The sample description and six coordinates are not mandatory user input.

### Test bench — current counterexample report

![Visible tactical software-testing report](reference/02-test-bench.jpg)

This is a narrow viewport from the 2026-11-25 implementation. It demonstrates actual rule/execution/search checks, an observed outcome, generated-input and accepted-shrink counts, failing replay, revision action and exact input. Numbers and outcomes belong to that specific case. Do not copy them as constants. At desktop width, the report uses a wider two-column outcome/input layout; it is not intentionally a narrow card.

### Practice — visual composition, older navigation

![Practice studio layout](reference/03-practice-studio.jpg)

Use the large setup board, active schedule card, typography and restraint. This screenshot has the older six-item primary navigation and “New case” wording. Replace those with the current three-step primary workflow and secondary tools. A practice diagram is a setup, not a replay; the visible example participant arrangement is not a universal exercise.

## 3. Design tokens and typography

| Role | Reference value |
| --- | --- |
| App background | `#0c1012` |
| Navigation/top surface | `#101618` |
| Main panel | `#141a1d` |
| Inner panel | `#1a2225` |
| Neutral border | `#2c363a` |
| Main text | `#f0f3ed` |
| Muted text | `#a0ada9` |
| Primary action/selection | `#ceff65` |
| Warm warning | `#edb67a` |
| Failure text/background | `#ffbba8` / `#422b25` |
| Home/away pitch markers | Light chartreuse / muted light blue |
| Grass/markings | `#274630` / muted pale green |
| Display font | Barlow Condensed ExtraBold, weight 800 |
| Body/control font | DM Sans, regular through semibold |

Approximate dimensions: 216 px desktop rail, 66 px top bar, content maximum 1500 px, 24–52 px outer gutters, 18–24 px panel padding, 3–6 px panel radius. Use a restrained spacing scale. Titles may be 40–64 px depending on width; normal body around 14 px, compact secondary labels around 11–12 px. Small metadata may be smaller, but do not make core actions unreadable to fit more into one screen.

Large display type is uppercase and compressed. Body text is sentence case. Use decorative uppercase kickers sparingly. Numbers in option cards may use the display font; ordinary forms and long instructions should not.

Buttons: chartreuse primary with dark text and a small diagonal/cut corner, dark outlined secondary, obvious disabled/focus states. Maintain accessible hit targets, particularly on mobile. Primary colour should identify the next action, not cover every panel.

## 4. Shell and information architecture

```text
Desktop
┌──────────────────┬────────────────────────────────────────────────┐
│ Touchline Lab    │ Matchroom · case selector · New analysis       │
│                  ├────────────────────────────────────────────────┤
│ YOUR WORKFLOW    │ Large page title                               │
│ 01 Set situation│ [1 Situation] [2 Tests] [3 Practice]            │
│ 02 Test options │ Short next-step instruction                     │
│ 03 Build practice│                                                │
│                  │ Task-specific board / cards / controls          │
│ SUPPORTING TOOLS │                                                │
│ Notebook        │ Details hidden until needed                     │
│ Brief           │                                                │
│ Session log     │                                                │
└──────────────────┴────────────────────────────────────────────────┘
```

On narrow screens, collapse/reflow the navigation and stack task columns. The page must not require horizontal scrolling. Keep the current step and next action understandable without relying on the desktop rail. Restore any temporary viewport override after testing.

## 5. Page compositions

### Set the situation — before generation

Two substantial panels: prose left, board right. The textarea is large enough for a real scenario. Context (match preparation / half-time adjustment) can be a disclosure. Under the submit action, provide the saved example and a quiet notebook link. The testing identity is compact, not an essay about Frankenstein.

Board panel: title, confirmed-position count, carrier selector, large lit pitch, legend distinguishing confirmed/suggested positions, adoption action, collapsed roster editor and reset. Ball ownership must be immediately visible. Do not show a randomly moving background animation while the user drags a starting position.

### Set the situation — after generation

Prioritise the reviewable board. Adjacent/below disclosures show facts, assumptions, unknowns and constraints. Corrections and version history stay available. The next action is test the reviewed situation. Do not make the coach re-enter the same information into a second form.

### Tactical test bench

Order:

1. Short workflow context and status.
2. Software-testing suite summary with actual counters and compact process strip.
3. Usually three option cards. A selected card has a chartreuse edge/highlight and distinct number.
4. Selected failure/test report, using warm tones when a counterexample exists.
5. Computed replay with matching alternative/baseline if applicable.
6. Discussion and detailed breakdowns in lower-priority positions.

Option cards show outcome counts with denominators and thin composition bars. They must not look like football trading cards with invented ratings. Counts should update from data and keep their meaning visible.

Desktop failure report: title + status, three compact checks, outcome explanation/actions left and exact test input right. Mobile: stacked checks and full-width action buttons. Search/reproduction details are collapsed. Do not use green for “No counterexample found”.

### Practice studio

Put resource setup in a compact area. Show the practice title and one primary next action. Large setup diagram beside a phase schedule; selected phase exposes concise instructions, reset/rotation and coach cues. Defender variations and observation prompts follow. A static training setup may have a slight stadium-camera perspective; the editable starting board must remain geometrically flat.

### Supporting pages

Notebook: player identity/goal and source moments, optional original shirt graphic. Use actual record counts, not fictional season stats. Review hypotheses should link to source moments. Session log should make adding one repetition fast; do not bury it under a full report. Brief should emphasise instruction, use conditions and risk, with evidence links nearby.

## 6. Motion, SVG and accessibility

- Brief entry/hover transitions are acceptable; avoid perpetual UI movement that competes with tactical replay.
- Stadium-light decoration and grain/scanline textures must ignore pointer events.
- Reduced-motion preference suppresses decorative transitions; replay remains explicitly controlled.
- Player buttons expose team, shirt and role to assistive tech and support arrow-key adjustment.
- Badge separation uses leader lines/true-position dots. Keep all 22 identities visible when full teams are selected.
- Replay controls have accessible names; scrubber is labelled and current time is visible.
- Maintain focus outlines and form labels. Do not rely on colour alone for test status or selected plan.
- Printing removes dark decorative surfaces and navigation and preserves readable practice instructions/diagram.

## 7. Bundled assets and source implementation

| Resource | Location |
| --- | --- |
| Original night-football decorative art | `public/images/football-night.webp` |
| Display font + license | `public/fonts/BarlowCondensed-ExtraBold.ttf`, `BarlowCondensed-OFL.txt` |
| UI font + license | `public/fonts/DMSans-Variable.ttf`, `DMSans-OFL.txt` |
| Base shell and tokens | `src/coach/workbench.css` |
| Football visual layer and SVG decorations | `src/coach/football.css`, `src/coach/ui/FootballVisuals.tsx` |
| Guided workflow and intake | `src/coach/workflow.css`, `ui/WorkflowGuide.tsx`, `ui/IntakeBoard.tsx` |
| Testing layer | `src/coach/ui/tactical-tests.css`, `TacticalTests.tsx` |
| Training layout | `src/coach/ui/practice.css`, `Training.tsx` |
| Pitch and marker identity/layout | `src/components/Pitch.tsx`, `Pitch.css`, `playerMarkers.ts` |

These files are sufficient references for continuation. Avoid piling additional global CSS overrides on top of existing rules; make scoped changes and verify their effect.

## 8. Acceptable latitude

Allowed in the current phase: substantial layout and navigation recomposition, new component/style implementation, clearer microcopy, revised responsive arrangements, simpler report/replay composition, clearer regression results and better accessible target sizes. Preserve the real product behaviours and use the active phase plan for acceptance.

Not interchangeable: genuine testing versus decorative metrics; preserved coach facts versus AI rearrangement; a three-step guided workflow versus an all-in-one dashboard; real conditional advice versus always-cross messaging; actual computed replay versus canned arrows; night-football identity versus a generic AI page.
