# Guided Coaching Flow Implementation Plan

**Goal:** A first-time coach can enter a football decision, compare simulated options, and reach a usable practice without knowing the six existing modules.

**Architecture:** Reuse the existing intake, analysis, notebook and practice handlers. Make intake the default empty-state screen, show three named stages with a contextual next action, and surface notebook test actions outside collapsed details. Keep auxiliary notebook, brief and session routes.

**Tech stack:** Existing React, TypeScript, CSS and Vitest. No new dependencies.

## Constraints and design decisions

- English product copy and the existing football visual identity stay.
- A typed situation is a direct entry; match notes are an optional second entry.
- A complete example is explicitly labeled recorded/illustrative.
- No API, model, simulation or storage-format changes.
- Readiness comes from the active revision and current-engine evidence; edited boards and changed resources must invalidate downstream guidance.
- The user's standing instruction authorizes direct implementation without another design approval.

## Work and verification

- [x] Entry: render `Intake` on an empty player route and situation route; expose an editable example prompt and direct build action. Preserve clarification history and drafts. Verify typing and route round-trips in the browser.
- [x] Navigation: group three core stages separately from supporting tools; add `WorkflowGuide` with existing callbacks. Use current revision/evidence/resource checks. Verify stale/current readiness with focused tests.
- [x] Notebook: show each confirmed moment's test/open action without opening details. Keep confirmation and destructive actions inside the existing review area. Verify a recorded notebook's visible action and linked situation.
- [x] Finish: run build and all tests, use the recorded example to check situation → compare → practice → session, check desktop/mobile layout, and save a screenshot.

## Scope review

This change reorganizes access to existing operations. It adds no recommendation rules, synthetic outcomes, automatic generation on typing, forced tour, or new user-data collection.

## Verification result

- Production build and 174 tests passed.
- A hypothetical winger prompt was submitted through the real UI, generated a new situation through the configured AI provider, ran 216 simulations, and reached the practice resource form. This checks the flow, not the tactical validity of the generated recommendations.
- The existing recorded case was followed through comparison, practice and the session-log entry. Invalid practice minutes hid the logging action and disabled generation; restoring 15 minutes restored the saved practice.
- Starting an empty analysis survives refresh, and typed intake text survives a detour through an unavailable comparison page.
- 390px mobile layout has no horizontal overflow; desktop entry inspected at 1440px.
- Independent review findings about notebook routing, stale evidence and invalid practice settings were resolved and rechecked.
