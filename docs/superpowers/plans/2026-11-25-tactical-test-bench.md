# Tactical Test Bench Implementation Plan

> **For agentic workers:** Use the existing checkout and implement the coupled presentation changes together, with verification before completion. The user's standing instruction is to develop directly without another approval gate.

**Goal:** Make the working software-testing mechanism visible and understandable in the football coaching workflow.

**Architecture:** Present existing shared-condition simulations, constraint checks and fast-check counterexamples as a tactical test bench. Derive statuses and failure reasons from computed evidence; retain the existing simulation/search criteria and saved-case format. Explicit reruns must execute the worker again instead of returning cached results.

**Tech Stack:** React, TypeScript, existing fast-check engine, Vitest, existing night-football design.

## Global Constraints

- English UI; preserve existing board + text intake and saved drafts.
- No fabricated test counts, progress, passing statuses or failure reasons.
- No counterexample found is a bounded-search result, not a guarantee.
- Shrink counts are accepted simplifications, not total search evaluations or a global minimum.
- Keep football outcomes primary and detailed engine/reproduction information collapsible.
- Preserve previous uncommitted work and all saved cases.

## Task 1: Present a truthful test report

**Files:** `src/coach/ui/TacticalTests.tsx`, `src/coach/ui/tactical-tests.css`, `src/coach/ui/TacticalTests.test.tsx`, `src/ai/experiment.ts`, `src/coach/evidence.ts`.

- [x] Export the existing search budget and utility-gap constants without changing their values or the search algorithm; reuse them in the manifest and report.
- [x] Render a compact Football × software testing identity, suite summary and per-option status.
- [x] Render the selected option's counterexample, actual failure outcome, any same-condition alternative, accepted shrink count, exact replay condition and seed/path.
- [x] State the actual failure predicate in an expandable test contract: successful-baseline loss or successful-alternative advantage of at least 0.12 model utility. Describe manual coach notes as requiring review.
- [x] Test computed reports with a real found counterexample, honest no-counterexample result, no search result, constraint violations and zero applicable ball actions.

## Task 2: Integrate the test loop into the coaching flow

**Files:** `src/coach/ui/Explore.tsx`, `src/coach/ui/Situation.tsx`, `src/coach/ui/WorkflowGuide.tsx`, `src/coach/Workbench.tsx`.

- [x] Rename the second workflow step to Test the options and its page to Tactical test bench.
- [x] Put the failure report before the replay, replacing the buried Stress test section.
- [x] Label the existing replay/revision actions Replay failing test and Revise & retest, using their existing evidence and AI paths.
- [x] Make explicit Run test suite actions bypass the analysis cache; retain caching for downstream brief/practice generation.
- [x] Keep the introduction to software testing compact on intake; preserve the current input layout.

## Task 3: Verify the delivered workflow

- [x] `npm test` — 189 tests pass across 18 files.
- [x] `npm run build` — both TypeScript builds and Vite succeed.
- [x] Browser: restored the existing right-winger case and reran its suite (216 batch runs, 72 shared inputs, 3 options with counterexamples). Verified option switching, same-input alternative replay, successful-baseline replay, exact conditions and expandable reproduction details. Static rendering tests cover no-counterexample presentation.
- [x] Checked desktop (1440 px) and narrow (390 px) layouts; no horizontal overflow in the narrow view. Reset the viewport override, saved `touchline-tactical-test-bench.jpg` and left the working preview open.
