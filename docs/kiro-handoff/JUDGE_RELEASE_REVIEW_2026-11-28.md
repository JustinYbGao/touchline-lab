# Judge release preparation review — 2026-11-28

Independent AI review of Kiro's 271-test handoff. This is not another Kiro implementation record. No application source or deployment configuration was changed by this review; no model call, image build, resource creation or deployment was performed.

## Verified

- `npm test`: 22 files passed, 4 opt-in diagnostic files skipped; **271 tests passed, 4 skipped**. The first run could not bind loopback sockets and timed out; rerunning with the required local-server permission passed. The permission failure is not counted as a product regression.
- Frontend and production-server builds passed; the frontend chunk advisory remains. `git diff --check` passed.
- The two previous exact-input regressions now pass, including route assertions for HTTP 200 and one provider request. The provider in those route tests is a stub, not a paid call.
- Kiro's browser/context/remote-self-test counts were not independently rerun in this review. No cloud behavior is established by these local checks.

## One code correction before release: goalkeeper speed bound (P2)

`src/ai/diagnostics.ts:49` selects a 5 m/s upper speed for every goalkeeper. The existing executor's `speedLimit` at `src/ai/simulation.ts:94` instead allows **6 m/s while carrying**, including goalkeepers. The diagnostic therefore does not always compute an optimistic lower bound on arrival time.

Exact synthetic reproduction, validated against the current parser and engine:

- Home goalkeeper #1 starts with the ball at (20,10), at rest.
- Carry to (40,10), window 0–4.2 s, then pass to #3 at (30,20) with `after: carry` and an end time of 10 s.
- The original executor completes the carry at 4.2 s and the pass at 4.791 s; possession is retained.
- The diagnostic computes 4.5 s using 5 m/s, labels the carry `impossible`, and `assertExecutable` rejects it.

[Exact session, condition, execution and rejection evidence](review-evidence/2026-11-28-goalkeeper-bound.json) is saved with source hashes. No inputs were altered to obtain the admission failure; it is a newly constructed goalkeeper case, not one of the previous winger cases.

Smallest correction: make the optimistic speed bound cover every possession state the actor can occupy before reaching the target. For a goalkeeper, the current engine's maximum across those states is 6 m/s; for other home players it is 7.2 m/s. Initial-velocity clipping and explanation text must use the same valid bound. Preserve engine behavior rather than slowing goalkeepers to satisfy the diagnostic. Do not disable genuine timing checks.

Add this exact-case regression, include goalkeepers in the movement-bound properties (carrying and off-ball/possession transitions as relevant), and verify the generated candidate is admitted without a correction. Retain the 60 m / 1 s rejection and its bounded correction. The existing property tests use only outfield actors 2 and 4, so their passing results did not cover this case.

## Release notes to make accurate, without a new architecture

**Shutdown is bounded, not lossless.** `SHUTDOWN_GRACE_MS=190000` and Fly's 200-second wait can cover one 180-second provider attempt, but not the worst-case two-attempt task (~360 seconds). The comment in `drainAndExit` saying the default covers a full task is too strong. Fly also documents its stop timeout as best effort and caps it at 300 seconds. For this small judge demo, document that deployments/password rotations/stops should happen while no generation is active and that an interrupted task can lose its result. Do not add a queue or claim that raising a timeout guarantees delivery. [Fly configuration reference](https://docs.fly.io/reference/configuration#kill_timeout-option).

**Balance behavior has a documented error, not a verified app budget.** DeepSeek's [official error codes](https://api-docs.deepseek.com/quick_start/error_codes/) list HTTP 402 for insufficient balance, and `server/deepseek.ts` already gives it an actionable message. The owner's actual balance, charging settings and use by other projects remain unverified. A shared account balance is not a project-specific $10 cap. An estimate based on the largest recorded call is also not an absolute bound on future calls.

**Metrica has a public-use statement.** The [official README](https://github.com/metrica-sports/sample-data/blob/master/README.md#legal-stuff) requests responsible use and source acknowledgement for public use. The repository metadata has no detected standard license; do not label the data MIT or describe the README statement as nonexistent. This is a source finding, not a legal clearance for every redistribution.

The proposed omission is not implemented yet: `.dockerignore` currently includes the source file and the freshly built `dist/data/metrica-example.json` exists. The judge workflow does not depend on it; legacy baseline mode fetches it and has synthetic fallbacks. Recommended release packaging: omit that data file from the demo build context, keep the local source intact, and verify its absence in the built output. Use the existing context check rather than rebuilding the product. If the owner instead chooses to include it under its source statement, record that decision and retain attribution.

## Concrete release choices already proposed

- Keep the chosen password-protected judge scope and target below $10/month.
- Proposed host remains one Fly shared CPU / 512 MB instance in `iad`, subject to the account's quote. Proposed app name: `touchline-lab-judge` if available, otherwise a short available suffix.
- Use the existing server-side `DEEPSEEK_API_KEY` only after the owner agrees to deploy it; no key should be pasted into chat. Check the account before any top-up; no automatic top-up is proposed.
- Deliver the new judge password to the owner for private distribution. No messaging other people is authorized.
- Keep source license, repository and evidence publication separate.

The next Kiro task is the small goalkeeper correction plus the release-note/packaging adjustments above. Existing Fly configuration and completed checks should be preserved. After the local candidate is ready, obtain the selected Fly account/organization and explicit permission to create the single hosted service. Do not ask the owner to choose the product scope again.
