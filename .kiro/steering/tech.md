---
inclusion: always
---
# Touchline Lab — engineering guardrails

Use the existing React/TypeScript/Vite UI, SVG pitch, pure TypeScript executor, fast-check, Web Workers, Vitest and IndexedDB architecture. Read package-lock.json for current versions. The current entry point is src/coach/Workbench.tsx, not the older baseline app.

AI credentials stay in server-side .env.local as DEEPSEEK_API_KEY; never use a VITE_ key or persist credentials in cases. Preserve the configured provider/model unless a verified reason requires change. The current source uses deepseek-flash; do not claim it is permanently the newest model.

Every model response needs schema and semantic validation, at most one corrective retry, cancellation and truthful provenance. Do not fabricate outcomes or silently switch to recorded data on failure. Late work must not update the wrong case/revision.

Simulation and testing must be deterministic for frozen inputs. All candidates share the same condition pool. Initial positions remain fixed during the normal counterexample search. Distinguish batch runs, generated property inputs, accepted shrinks and internal simulation calls. Re-execute a shrunk input before showing a verified failure.

Scene/program changes invalidate evidence and downstream artifacts. Version the engine if its semantics change. Explicit Run test suite must perform computation. Keep validation of imported records and recovery of corrupt cases; do not clear user data as a shortcut.

Verify affected tests and relevant browser interactions. Final local milestone checks: npm test, npm run build, git diff --check. Build includes frontend and server TypeScript. Preserve historical tests and add meaningful regressions for changed invariants; avoid tests that merely echo static markup for no behavioural reason.

The Vite plugin currently hosts local model endpoints in dev/preview. A static dist deployment alone cannot run those APIs. Public serving, access controls and usage limits are separate release work. Do not expose a local unrestricted model proxy as a completed production app.
