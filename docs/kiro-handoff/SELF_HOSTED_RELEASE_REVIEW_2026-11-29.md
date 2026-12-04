# Self-hosted release review — 2026-11-29

Independent AI review of Kiro's 282-test handoff. This review changes handoff documents only. No application or QA implementation was changed; no model call, upload, remote command, image build, DNS change or deployment was performed.

## Independently verified

- `npm test`: 22 files passed, 4 diagnostic files skipped; **282 tests passed, 4 skipped**. Local loopback permission was used for the server tests.
- `npm run build`, `npm run build:server` and `git diff --check` passed. The frontend chunk advisory remains.
- The goalkeeper correction uses `Math.max(CARRY_SPEED, role === 'GK' ? KEEPER_SPEED : FIELD_SPEED)`: 6 m/s for a goalkeeper and 7.2 m/s for an outfield player. The original review case, route acceptance and genuine short-window rejection are covered by the passing tests.
- Shutdown prose now describes a bounded wait and warns that an interrupted task can lose its result.
- Submitted archive: `release/touchline-lab-context-2026-11-29.tar.gz`, SHA-256 `72f6f0dcc05c9fa187b56f5a2e9dc5e01beae9b2ecf6f26f5fbe1a28e02bda1f`. The sidecar matched; 146 regular files including the manifest, no unsafe archive members. Every archived source file matched the checkout **before this review's document edits**.
- `.env.local`, Git history and `public/data/metrica-example.json` were absent from that archive. The local Metrica source remains. This is an archive-content check, not a claim that the Docker image was built or exhaustively proven free of every possible secret.

The other browser, printing, context-build and remote self-test counts remain Kiro's reported results; the independent AI review did not rerun them here. Docker, actual Caddy validation, TLS and the live hosted workflow remain unverified.

## 1. Allow the live verification to cover the supported request duration

`qa/remote-verify.mjs:128` and `:136` each stop waiting after **280,000 ms**. The provider allows **180,000 ms per attempt**, and a validation correction can require a second attempt. `deploy/Caddyfile.touchline` explicitly allows 400 seconds for the response headers. Thus a valid first reply after 170 seconds followed by a corrected reply after another 170 seconds can finish at about 340 seconds, while the verifier has already reported failure.

This is a verifier defect, not evidence of a production timeout. The local self-test does not execute `--live`, so its passing count cannot exercise it. The mismatch is established from the actual timeout values and control flow; no paid or deliberately delayed live request was made.

Use one finite live-result deadline that exceeds the supported two-attempt/proxy duration, for example 450,000 ms with a short explanation. Apply it to both situation and brief waits. Keep real application errors and actual deadline expiry as failures. Use a bounded scripted or virtual-time check for a completion between the old and new deadlines; do not spend tokens or wait minutes merely to prove this timing relation.

## 2. Make rollback restore an exact previous release

The rollback row in `docs/DEPLOYMENT_PLAN.md` says to extract the previous archive **over** `/opt/touchline/app`, then build again. Extraction overwrites matching names but does not remove files introduced by the failed release. It can therefore create a mixed source tree, and rebuilding also makes recovery depend on package/image downloads rather than the image that previously worked.

Reproduced in an isolated temporary directory, without touching this checkout or the server:

```json
{
  "method": "extract previous archive over existing app directory",
  "old_file_restored": true,
  "new_only_file_survives": true,
  "exact_previous_tree_restored": false
}
```

Document a small, explicit distinction between first-install rollback and updating an existing release. Before an update, retain the previous running image ID/tag and the matching release/configuration. Restore source into an empty directory (preserving the failed release separately if needed), then start the retained previous image without rebuilding it. Keep `/opt/touchline/touchline.env` outside the replacement directory, preserve PostgreSQL and the retired-site state, and validate the relevant Caddy backup before reload if Caddy changed. No release-management framework or second service is needed.

Verify the directory operation in a temporary fixture: a file unique to the failed release must be absent after rollback. Real image rollback remains a deployment-stage check until images exist.

## Non-blocking notes

- The handoff sentence saying the old proof used 5 m/s for every role is inaccurate: only goalkeepers used 5; outfield players already used 7.2. Correct future summaries without rewriting historical evidence.
- `package.json` repeats the same `package:release` key, and `.dockerignore` repeats `release` and `deploy/*.env`. The values are identical, so this is not the cause of a runtime failure. These can be deduplicated during the small release cleanup.

## Next boundary

Kiro should finish only these release-verification and rollback corrections, record actual checks, and regenerate the archive and its SHA-256 **after all final edits**, including these handoff documents. Do not reopen the completed goalkeeper, accounting, frontend or simulation work.

The owner has already chosen password protection, an existing Hong Kong server and a monthly target below $10. File-transfer tooling is an implementation choice, not an additional product decision. The concrete deployment still needs the hostname and authorization to upload/build/start one Touchline container, add its DNS record and Caddy block, and place the chosen existing key on this server. Check the server's current renewal state. No top-up or password distribution to other people is implied; the password can be delivered only to the owner for their distribution. Source/license/evidence publication remains separate.
