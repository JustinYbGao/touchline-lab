# Kiro continuation — two release corrections, then deployment readiness

Continue in the existing `touchline-lab` checkout. Preserve all existing uncommitted work. Implementation remains Kiro's work; discuss progress in Chinese and keep product UI/coaching content English.

## Current state — 2026-11-29

Your goalkeeper correction, shutdown/budget wording, Metrica packaging exclusion and self-hosted preparation are present. An independent AI review reran **282 passing tests, 4 diagnostic skips, both builds and a clean diff check**. The submitted archive hash and source contents matched before the new review documents were added. Do not repeat the previous implementation assignments or redesign the frontend.

Read:

1. `docs/kiro-handoff/SELF_HOSTED_RELEASE_REVIEW_2026-11-29.md` — the two remaining findings and verification evidence.
2. `docs/kiro-handoff/SELF_HOSTED_DEMO_PLAN.md` — the actual server and the completed old-site shutdown.
3. `docs/DEPLOYMENT_PLAN.md`, `deploy/`, `qa/remote-verify.mjs` and your latest `docs/kiro-work-log.md` entry.

## 1. Fix the live verifier's premature timeout

Both live-result waits in `qa/remote-verify.mjs` use 280 seconds, but two provider attempts may take about 360 seconds and the prepared Caddy timeout is 400 seconds. Use one finite, clearly named live-result deadline above that supported duration (450 seconds is sufficient for the proposed proxy setting), for both situation and brief waits. Actual errors and actual expiry must still fail.

Verify a result arriving after the old deadline but before the new one using a bounded scripted/virtual-time approach. Do not make paid calls or run multi-minute sleeps to test a deadline constant. Keep the existing worker trace and its negative controls intact.

## 2. Correct rollback instructions

Do not extract an old release on top of a newer app tree or require a rebuild to recover an already working image. Keep this simple:

- Distinguish undoing a first installation from rolling back a later update.
- Before an update, retain the previous running image ID/tag and the matching release/configuration.
- Restore the previous source into an empty directory so new-only files cannot survive.
- Restart the retained previous image without rebuilding it.
- Preserve the server-only environment file, existing PostgreSQL, the old sites' stopped state and unrelated Caddy configuration.
- Validate Caddy before a reload when restoration changes it.

Use a temporary fixture to show that a failed-release-only file is absent after restoration. Real image rollback remains untested until actual images exist; do not claim that the directory fixture proves Docker recovery. No new deployment framework, queue, database or extra service is needed.

The duplicate `package:release` key and repeated identical ignore patterns can be removed in this small cleanup. Correct future wording: the old 5 m/s bound applied to goalkeepers, not every role.

## Verify, package and report

Run the focused checks for the changed QA/rollback behavior and the relevant local remote-verifier self-test. Run the normal tests/builds on the final candidate and `git diff --check`; rerun unrelated browser matrices only if the changes actually affect them. Preserve the distinction between stubbed, local, browser and real-host evidence.

Update your work log, then run `npm run package:release` **after the final edits**. Report the new full SHA-256, included/excluded file checks, actual verification results, and the still-pending real Docker/Caddy/cloud checks. Do not reuse `72f6f0dc…da1f` as the final digest after any changes.

## Deployment context and authorization

- Existing host: Tencent Cloud Hong Kong, Ubuntu 24.04, 2 vCPU/2 GB RAM, Docker/Compose, Caddy 2.6.2. No Fly resources or remote builder.
- The owner authorized only the previous B2B/DormChef retirement so far. Those services and hostname routes are disabled; DNS, files and PostgreSQL were retained. Do not restart or remove them.
- Judge scope and monthly target below $10 are already chosen; do not ask again.
- `touchline.justinybgao.com` remains the proposed hostname. Check the server's current renewal state before release.
- Upload/build/start, the new DNS record/Caddy block and placement of the existing provider key require the concrete deployment authorization. No top-up, new hosting purchase, password distribution to third parties, or public source/evidence release is included.
- Choose the transfer mechanism from the access actually available; do not make the owner choose between transport tools. Keep secrets out of chat, archives and command output. The judge password can be given only to the owner for their own distribution.

Complete the authorized local work without requesting approval for each file. Return the prepared release, not another broad product-development plan.
