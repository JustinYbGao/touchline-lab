> **Owner decision, December 3, 2026:** The owner approved public source publication under MIT, Copyright 2026 Yubin Gao, and updating the existing judge site. The historical proposal below is retained for provenance. The prepared distribution omits Metrica data, secrets and raw private development evidence.

# Source, license and evidence release: a proposal (nothing applied)

Prepared by Kiro on 2026-11-28 for the owner's decision. **Hosting approval does not cover this.** No license file was added, no commit was made, no remote or repository was created, and no evidence was published. Everything below is a recommendation with the facts it rests on.

## Repository state today

| Fact | Value |
| --- | --- |
| Commits | 29, none of them contain the 2026-11-25 handoff baseline's uncommitted work or any Kiro work |
| Remote | none |
| Working tree | 102 tracked files plus 116 untracked paths: the handoff specs, fonts, images, `.kiro/`, `qa/`, `server/production.ts` and the rest of the Kiro work, and modified tracked files |
| License file | none |
| Secrets | `.env.local` is ignored by git (`.env*` rule). A text search of everything outside `node_modules`, `dist` and `.env.local` found no provider-key pattern; the only matches were fake strings used by tests and `qa/` scripts. I did not open `.env.local` |
| `.kiro/` | present with `specs/touchline-lab` and `steering` (the Kiroween rules, as summarised in `docs/kiro-handoff/START_HERE.md`, ask for it at the repository root; re-check the rules on the official page before submitting) |

A public repository needs a commit decision first (what to commit, in how many commits, under whose name). I did not commit.

## License proposal

**MIT**, held by the owner, applied to the project's own source. Reasons: every runtime dependency in `package-lock.json` is MIT (7) or ISC (1); build and test dependencies are MIT (62), Apache-2.0 (23), MPL-2.0 (12), ISC (2), BSD-3-Clause (1) and 0BSD (1), all compatible with publishing MIT source. The owner may prefer another license; the choice is theirs and needs the legal name and year for the notice.

The project license does **not** cover the third-party material below, and must not be described as if it did (`docs/SOURCES.md` already says so for data).

## Third-party and unverified material

| Material | Where | Status | Proposal |
| --- | --- | --- | --- |
| Barlow Condensed and DM Sans fonts | `public/fonts/` with `BarlowCondensed-OFL.txt` and `DMSans-OFL.txt` | SIL Open Font License texts are present | Keep the fonts and both license texts together. They stay under the OFL, not MIT |
| Night-football image | `public/images/football-night.webp` | `docs/kiro-handoff/CURRENT_STATE.md` calls it an original project asset. I could not verify how it was made or who owns it | Owner confirms origin and rights before publishing |
| Metrica Sports sample tracking data (derived) | `public/data/metrica-example.json`, `scripts/import-metrica.mjs`, `docs/SOURCES.md` | Independent AI source check, 2026-11-28: the [official README's Legal stuff section](https://github.com/metrica-sports/sample-data/blob/master/README.md#legal-stuff) asks for responsible use and attribution for public use. GitHub metadata reports no detected standard license. This statement is not the project's MIT license or a blanket redistribution clearance | The three-step judge workflow does not depend on it. Omission is now applied in the build context (`.dockerignore` excludes the data file and `scripts/import-metrica.mjs`); `qa/context-build.mjs` checks it is absent from the built output and that the app still loads. Keep local source intact. If the owner chooses inclusion under the source statement instead, record that choice and preserve attribution; decide public-source redistribution separately |
| Recorded AI examples | `public/data/ai-example.json`, `public/data/player-development-example.json` | Model outputs for fictional scenarios, labelled as recorded; the app's saved-example path needs them | Keep. Their provider terms (output use and redistribution) are not checked here |
| npm packages | `package-lock.json` | Licenses read from the lockfile (above) | No action beyond keeping the lockfile |

## Evidence manifest (what to publish, what to hold)

All of this is decided by the owner. "Default" is my recommendation, not an action taken.

| Path | Contents | Credentials | Default |
| --- | --- | --- | --- |
| `public/data/*.json` | Recorded examples the app loads | none | **Publish** (the app needs them), except `metrica-example.json` (see above) |
| `docs/evidence/kiro/*.json`, `*.txt` | Live cases from 2026-11-26 and 2026-11-28: the acceptance prompt text, model output, token counts, request IDs | none found | **Hold** for review. A few could illustrate a write-up; none is needed to run the app |
| `docs/evidence/*.json` | Earlier model transcripts and checks from the inherited baseline | none found | **Hold**; not Kiro work, so publishing them under a Kiro write-up would blur provenance |
| `docs/kiro-screenshots/` (9.8 MB) | Browser captures, some of them live-case screens | none | **Publish a selection** (for example 01-06, 08, 12-16) with the work log that labels each one |
| `docs/kiro-work-log.md` | Dated record of Kiro's actual work, limits and live-versus-scripted labels | none | **Publish**: it is the accurate Kiro-use account the rules ask for |
| `docs/kiro-handoff/` | AI-assisted handoff prompts, reviews and examples | none | Owner decides. They show provenance but contain the owner's instructions and reviewer text |
| `docs/DEPLOYMENT_PLAN.md`, `qa/README.md` | Plan, runbook, QA method | none | **Publish**, after replacing nothing: they contain no keys and no real app name |
| `docs/superpowers/`, `.superpowers/`, `design-qa.md` | Earlier tooling plans and QA notes | none | `.superpowers/` is already git-ignored. Three of these files contain the local path `/Users/justingao/...`; remove or keep private |
| `qa/` | Browser and release checks | none (they read the key from the server's environment) | **Publish** |
| `deploy/docker-compose.yml`, `deploy/Caddyfile.touchline`, `deploy/touchline.env.example` | Self-hosted templates (loopback container, Caddy block, blank-secret env). Hostname is a placeholder | none | **Publish the templates**; never commit a filled `deploy/*.env` (ignored) |
| `deploy/historical/fly.toml` | Superseded Fly template | none | Optional; marked SUPERSEDED |
| `release/`, `qa/package-release.mjs` | Context archive and its builder (secret scan) | none | Archive is not committed (ignored); the builder may be published |

## Steps for the owner, once decided (none run)

1. Decide the license holder, year and text; add `LICENSE`.
2. Decide the Metrica file, the image, and which evidence to include; adjust `.dockerignore` and the repository to match, and re-run `node qa/context-build.mjs` (it proves the reduced build context still compiles).
3. Decide the commit structure; commit.
4. Create the repository and push, as a separate, explicit action.
5. Re-read the Kiroween rules page for current requirements (open-source license, public repository, root `.kiro/`, a description of how Kiro was used).
