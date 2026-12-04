# Deployment plan (prepared 2026-11-26; self-hosted judge demo prepared 2026-11-29; not deployed)

Nothing here has been published. This is a reviewable configuration plus the decisions it needs from the owner.

**Latest server state, 2026-11-29:** Use the owner's existing **Tencent Cloud Hong Kong Ubuntu server and domain**. Inspection confirmed Ubuntu 24.04, 2 vCPU/2 GB RAM, Docker/Compose and Caddy. The explicitly authorized old B2B and DormChef shutdown is complete, with backups; DNS, project files and PostgreSQL were preserved. Follow [SELF_HOSTED_DEMO_PLAN.md](kiro-handoff/SELF_HOSTED_DEMO_PLAN.md) for the actual environment and restoration procedure. Touchline is not deployed; hostname and renewal state remain to be confirmed. The Fly.io route was prepared and never used; its template is kept only as `deploy/historical/fly.toml`.

**2026-11-28 release-candidate review (independent AI review):** Independent checks passed 271 tests (4 diagnostic skips) and both builds. The previous guard/offside regressions are fixed. A newly reproduced goalkeeper speed-bound error was reported; see [the latest review](kiro-handoff/JUDGE_RELEASE_REVIEW_2026-11-28.md). **Fixed by Kiro on 2026-11-29** (see the update below). The budget and source-statement clarifications below are review corrections, not new Kiro implementation claims.

**2026-11-28 owner choice and independent AI review proposal:** The owner selected a password-protected judge demo with a monthly spending target below $10. See [JUDGE_DEMO_PLAN.md](kiro-handoff/JUDGE_DEMO_PLAN.md) for the proposed single-instance Fly configuration, smaller demo limits, dated estimate and remaining publication decision. This is preparation, not a cloud deployment. The generation-admission defect in [the follow-up review](kiro-handoff/RELEASE_REVIEW_2026-11-28.md) was fixed on 2026-11-28; the Fly host in that proposal was replaced on 2026-11-29.

**2026-11-28 update (Kiro):** the accounting defects found by the [review](kiro-handoff/REVIEW_2026-11-28.md) are fixed and tested: every provider response is charged once, before application validation can discard it; lost or receipt-less requests are flagged and charged an upper-bound estimate instead of zero; every provider request, corrections included, passes the same gate. The token setting is still a **soft per-process threshold**, not a spending ceiling. See the next section for exactly what is and is not guaranteed.

**2026-11-29 update (Kiro):** (1) the goalkeeper bound is fixed: the movement proof now uses each player's highest legal speed over every possession state (6 m/s for a goalkeeper, 7.2 m/s for the others), tested on the exact review case, with goalkeepers included in the soundness properties; (2) shutdown and budget wording is corrected below (bounded, not lossless; a tripwire, not a ceiling; the provider balance is account-wide); (3) the Metrica derivative is left out of the build context and built output, local source untouched; (4) the self-hosted route is prepared as files, a release archive and a runbook: nothing was built into an image, uploaded or installed.

## Why a server is needed

`dist/` is only the front end. The model endpoints (`/api/ai/*`) lived in a Vite plugin that exists in `npm run dev` and `npm run preview` and accepts localhost requests only. A public deployment therefore needs a real Node process that serves `dist/` and hosts those endpoints with the provider key kept server-side.

## What was built for this

| File | Purpose |
| --- | --- |
| `server/plugin.ts` | `createAiMiddleware` is the same endpoint code as before, now reusable. `aiPlugin` (dev/preview) behaves as it did. |
| `server/production.ts` | Node HTTP server: `/healthz`, HTTP Basic access control, security headers (CSP, nosniff, frame denial, HSTS for https origins), the model endpoints, and static files with a route-only SPA fallback and path-traversal protection. Refuses to start without the key, an https origin and credentials. |
| `server/limits.ts` | Request throttle per client, daily provider-call allowance and daily soft token threshold, with per-response receipt accounting. |
| `server/requests.ts` | `validateAllowedOrigin`: only the configured https origins may call the model endpoints. |
| `Dockerfile`, `.dockerignore`, `.env.example` | Two-stage image, secrets only through the host's environment. `.dockerignore` keeps `docs/kiro-handoff/review-evidence` in the build context on purpose (`tsc -b` also compiles the test files that import it) and leaves out the Metrica derivative, `.superpowers/` and `release/`. |
| `deploy/docker-compose.yml` | One service, one container: image built on the server, published on `127.0.0.1:8080` only, 512 MB with no swap, read-only root, no capabilities, restart on reboot, 200 s stop wait, capped JSON logs. Settings and secrets come from a server-only file. |
| `deploy/Caddyfile.touchline` | The single site block to append to the server's existing Caddyfile: proxies to `127.0.0.1:8080`, explicit 400 s response-header timeout. Hostname is a placeholder proposal. |
| `deploy/touchline.env.example` | Template for the server-only settings file: two blank secrets, the proposed limits, `TRUST_PROXY=0`. |
| `deploy/historical/fly.toml` | The superseded Fly.io template, marked as such. Not used. |
| `qa/package-release.mjs` (`npm run package:release`) | Builds the release archive from the same file set as the Docker build context, with a secret scan and a SHA-256 file. Uploads nothing. |
| `server/production.ts` (changed 2026-11-28) | Keep-alive and header timeouts longer than a proxy's, no response-time cap, and a shutdown that waits for running model requests (`SHUTDOWN_GRACE_MS`, default 190 s) instead of exiting after 10 s. |
| `npm run build:server`, `npm start` | Bundles `server/production.ts` to `dist-server/production.js` and runs it. |

## Access and usage controls (what they do and do not do)

- **Access:** one shared username and password (HTTP Basic, at least 12 characters) over the host's HTTPS. There are no per-user accounts, so everyone who knows the password shares the same limits. Rotate the password by changing the environment variable.
- **Busy guard:** only one model task runs at a time, deployment-wide; another request gets 409.

**What is counted, and where.** Two different things are counted, by design:

| Counter | Counts | Setting | Refusal |
| --- | --- | --- | --- |
| Requests (throttle) | Every authenticated POST to a model endpoint from one client, whether or not it ever reaches the provider (a request refused for a bad prompt or for the busy guard still uses a slot) | `RATE_LIMIT_PER_MINUTE` (code default 4; demo 6) | 429 with `Retry-After`, no provider work |
| Provider calls (paid work) | Each request actually sent to the provider: the first attempt and the one correction attempt | `DAILY_PROVIDER_CALL_CAP` (code default 150; demo 12 per UTC day) | 429 before the call is made |
| Provider tokens (paid work) | Input plus output tokens from each provider response's usage record, charged once when the response arrives, even if the answer is then rejected | `DAILY_TOKEN_THRESHOLD` (code default 3,000,000; demo 100,000 per UTC day) | 429 before the next call is made |

**Receipts.** A response with provider-reported input and output counts is charged exactly. The cached-input and reasoning breakdowns are optional detail; when absent they are recorded as 0, which can only overstate cost. A request that was sent but has no usable receipt (timeout, cancellation, network loss after sending, an unreadable envelope, usage missing) may have been billed, so it is flagged (`unreceiptedCalls`) and charged an **upper-bound estimate**: its request size in bytes (a token is at least one byte) plus the 16,384-token output limit. A provider refusal (HTTP error) is not billed and is not estimated. A request that is cancelled before it is sent is not counted.

**The budget contract, stated precisely.**

1. The process records usage per response and refuses to start another provider request once the recorded total has reached the threshold. This includes the correction attempt: if the first answer used up the allowance, the correction is not made, the client receives 429 and its case is unchanged.
2. It is **soft**: the request that starts below the threshold completes and may cross it. Because only one task runs at a time and every request is gated, the overshoot is at most one provider call. By the recorded sessions a call used 1.2k to 16k input and 1k to 26k output tokens; the hard upper bound per call is the request size in bytes plus 16,384 output tokens (loose; request bodies are capped at 512 KB).
3. Counters are in memory: a restart or a second instance starts from zero. Run exactly one instance. There is **no persistent daily or monthly budget** in this process.
4. **The provider balance is not a project budget.** DeepSeek's [error codes](https://api-docs.deepseek.com/quick_start/error_codes/) list HTTP 402 for insufficient balance, and the server turns it into an actionable message (tested; not billed, not retried). But the balance belongs to the provider account: if the same account or key is used by anything else, the other use draws on it, and nothing here caps this app at a share of it. The [pricing page](https://api-docs.deepseek.com/quick_start/pricing) says usage is deducted from a topped-up balance; it does not say whether usage can overdraw or auto-recharge, and I have not checked the owner's account settings. Hosting, process restarts and provider spending controls are three separate things; none of them is implemented or verified by this process.
5. Multiplying the threshold by a token price is therefore not a spending maximum. It is a tripwire that makes a runaway loop stop quickly. An estimate built from the largest recorded call is likewise a planning figure, not a bound: a later call can be larger.

- **Not provided:** per-user quotas, signup, audit log, persistent counters, abuse detection beyond the above.

## Model cost, from real calls recorded in `docs/evidence/kiro/`

Prices are `deepseek-flash` per million tokens from the [official pricing page](https://api-docs.deepseek.com/quick_start/pricing), read on 2026-11-26 and re-read unchanged on 2026-11-28: cache-hit input $0.003 off-peak / $0.006 peak, cache-miss input $0.15 / $0.30, output $0.60 / $1.20. Peak is 01:00-04:00 and 06:00-10:00 UTC on weekdays (the page lists exclusions). Prices can change.

| One coach session, three live calls | Input tokens (cached) | Output tokens | Off-peak | Peak |
| --- | --- | --- | --- | --- |
| Situation + brief + practice, lighter run (1 intake request) | 24,194 (8,448) | 21,938 | $0.016 | $0.031 |
| Situation + brief + practice, heavier run (2 intake requests) | 37,879 (9,984) | 40,164 | $0.028 | $0.057 |
| One extra "Revise & retest" call (winger case) | 6,225 (1,408) | 2,906 | $0.0025 | $0.0049 |

Reading: these are dated per-session estimates from recorded calls, not a guaranteed daily or monthly maximum. A call took 8-175 seconds. The threshold gives an early stop, not a bound on dollars: see the budget contract above. For scale only: the recorded calls cost at most about $0.03 each, and a call as large as the loose per-call limit (512 KB of input at the cache-miss rate plus 16,384 output tokens) would cost about $0.18 at peak rates. That limit is arithmetic about the request-body cap, not a measured or proven bound on future calls.

## Verified earlier on this machine (2026-11-28, macOS, Node 20, no container)

- **Unit and route tests** (`server/production.test.ts`, `server/accounting.test.ts`): configuration refusal, health, 401 and exact credential comparison, security headers, traversal refusal, origin refusal, the request throttle, the daily provider-call allowance, the soft token threshold, correction gating, receipt accounting (missing, partial and lost receipts) and the counts-only log line. The provider is a stub at `fetch`; no key.
- **Built server in a browser** (`npm run qa:production`): sign-in, recorded example, an explicit worker rerun judged from a trace of the worker, two negative controls that the check rejects, CSP with no violations, key absent from responses, clean SIGTERM exit and a released port. Fake key.
- **Runtime-stage layout and one live flow** (`npm run qa:deploy -- --live`): a clean directory holding only `package.json`, the lockfile, `dist/`, `dist-server/` and `npm ci --omit=dev` (61 MB of `node_modules`, 1.9 MB front end, 0.19 MB server bundle). Healthy 110 ms after launch. One coach flow with the real server-side key: situation (96 s), shared tests in the browser, coaching brief (72 s). The server's token accounting matched the usage in the responses exactly (35,239 tokens over 2 provider requests, 0 unreceipted), about $0.014 off-peak or $0.028 peak. Resident memory: 29 MB at start, 88 MB after serving the app, 99 MB after the brief. One session, not load.

## Judge demo on the owner's server: selected scope, prepared and not installed

The owner chose a password-protected judge demo on their existing Tencent Cloud Lighthouse server in Hong Kong, with a monthly spending target below $10. The server facts below are from the owner's console inspection recorded in [SELF_HOSTED_DEMO_PLAN.md](kiro-handoff/SELF_HOSTED_DEMO_PLAN.md); I have not connected to the server and have changed nothing on it. The only remote changes so far are the owner-authorized retirement of the two old sites (with a backup and a restore script), which this plan does not touch.

| Item | Prepared choice | Status |
| --- | --- | --- |
| Server | Ubuntu 24.04, x86_64, 2 vCPU, 2 GB RAM, 40 GB disk, Docker 29.1.3, Compose 2.40.3, Caddy 2.6.2 | Observed by the owner's session; renewal state **unconfirmed** (the console showed an expiry notice) |
| Hostname | Proposal: `touchline.justinybgao.com` | **Not chosen, no DNS record exists.** Needs the owner's confirmation |
| Process | One container, `touchline-lab`, published only on `127.0.0.1:8080` | Prepared as `deploy/docker-compose.yml`, not built |
| Proxy | Append one site block to the existing Caddy | Prepared as `deploy/Caddyfile.touchline`, not installed, not validated by Caddy (no Caddy binary here) |
| App directory | `/opt/touchline/app` (released tree), `/opt/touchline/touchline.env` (settings and secrets, root, mode 600) | Does not exist yet |
| Access | HTTP Basic, user `judge`, a new password of 12+ characters made on the server and given to judges by the owner | Not created |
| Limits | `RATE_LIMIT_PER_MINUTE=6`, `DAILY_PROVIDER_CALL_CAP=12`, `DAILY_TOKEN_THRESHOLD=100000`, `TRUST_PROXY=0` | In the env template; soft, in memory, reset by every restart |
| Concurrency | One model task at a time; a second gets 409 | Existing, tested |
| Data | Browser-local cases and export; no database, no volume | Existing |
| Release archive | `npm run package:release` gives `release/touchline-lab-context-<date>.tar.gz` and a `.sha256` file | Built locally; **rebuild after any later edit** and use the hash printed by the final build |

### Timeouts, end to end

| Hop | Setting | Source |
| --- | --- | --- |
| Browser | none (it aborts only when you press Cancel) | `src/coach/client.ts` |
| Caddy | `response_header_timeout 400s`, `dial_timeout 5s`. Caddy's default has no response timeout, so this only states a bound above the worst case | `deploy/Caddyfile.touchline` |
| Node server | `server.timeout` 0 (no response cap), keep-alive 75 s, headers 80 s, request body 200 s | `server/production.ts`, tested |
| Provider | 180 s per request; one correction adds a second: about 360 s worst case | `server/deepseek.ts` |

Recorded calls took 8 to 175 s. **Not yet measured:** a long call through the real Caddy and from outside Hong Kong. `qa/remote-verify.mjs --live` measures one.

### Cost, from published prices read on 2026-11-28, and what it does not establish

The server and domain already exist and keep billing under the owner's current plan: nothing new is bought. What remains is model use, plus any traffic overage on the existing plan, which I could not read.

| Line | Basis | Per month |
| --- | --- | --- |
| New hosting | none: existing server and domain | $0 |
| Model, planned | 30 full coach sessions at the recorded $0.016 to $0.057 each | about $0.9 to $1.7 |
| Model, if the daily threshold is reached every day | 100,000 tokens plus one call the size of the largest recorded one (34,199 tokens), at the measured token mix: $0.052 per day off-peak, $0.105 peak, until the process restarts | $1.6 to $3.1, a planning figure |

**This is not an enforced $10 ceiling.** The counters are in memory and reset by a restart, the threshold is soft, a future call can be larger than the recorded ones, and the provider balance is account-wide (budget contract, point 4). The owner should top up only an amount they accept to lose, use a key that nothing else uses if possible, and compare the provider's usage page with the server's `provider-request` log lines.

### Release runbook (for the authorized release; none of it has been run)

Run on the server with `sudo` as needed. These steps touch only Touchline: a new directory, one container, one DNS record and one Caddy block. Do not run `docker system prune`, `docker volume prune` or `docker compose` commands for other projects: the retained PostgreSQL container and its data belong to the retired sites. The commands assume the standard Caddy package install (systemd service `caddy`, file `/etc/caddy/Caddyfile`); step 1 confirms that.

**Before anything (owner).** Confirm the server's renewal state. Confirm the hostname. Decide how the archive reaches the server (console upload or `scp`; I cannot verify which the console supports).

1. **Preflight, read-only.** `free -m; df -h /; docker ps; docker compose version; systemctl is-active caddy; sudo ss -ltnp | grep -E ':(80|443|8080)\b'; sudo caddy version; sudo head -40 /etc/caddy/Caddyfile`. Expect port 8080 unused, Caddy active, the IP-only 421 route present, several hundred MB of memory free and at least 5 GB of disk. The build needs about 0.4 GB at its peak (measured on a laptop, largest single process: `npm ci` 291 MB, front-end build 373 MB, server bundle 127 MB, one after the other) and roughly 1 GB of disk for the image and cache. Stop here if any of this is not true.
2. **Archive.** On your computer run `npm run package:release`. Copy `release/touchline-lab-context-<date>.tar.gz` and its `.sha256` file to the server, then there `sha256sum -c touchline-lab-context-<date>.tar.gz.sha256` must say OK.
3. **Directory.** First install: `sudo mkdir -p /opt/touchline/app /opt/touchline/releases && sudo cp touchline-lab-context-<date>.tar.gz* /opt/touchline/releases/ && sudo tar -xzf /opt/touchline/releases/touchline-lab-context-<date>.tar.gz -C /opt/touchline/app`. Keep every archive in `/opt/touchline/releases`; a later rollback needs the previous one. For a later **update**, do the retention step in "Updating later" below before this one.
4. **Settings.** `sudo cp /opt/touchline/app/deploy/touchline.env.example /opt/touchline/touchline.env`, then edit it with an editor on the server: set `ALLOWED_ORIGINS=https://<hostname>`, `DEEPSEEK_API_KEY` and `BASIC_AUTH_PASSWORD`. Make the password there: `openssl rand -base64 30 | tr -dc 'A-Za-z0-9' | head -c 24` (no dollar sign, because Compose interpolates it). Then `sudo chown root:root /opt/touchline/touchline.env && sudo chmod 600 /opt/touchline/touchline.env`. Never paste either secret into chat.
5. **Build.** `cd /opt/touchline/app/deploy && sudo docker compose build`. This is the first real test of the Dockerfile. It also pulls `node:22-alpine` from Docker Hub, which I could not check from Hong Kong. If the pull fails or is very slow, stop and report it rather than editing the Dockerfile on the server.
6. **Start, loopback only.** `sudo docker compose up -d`. Then `curl -s http://127.0.0.1:8080/healthz` must print `{"ok":true}`; `sudo docker compose ps` must show healthy; `sudo docker compose logs --tail 20` must show the listening line and no configuration error; `sudo ss -ltnp | grep 8080` must show `127.0.0.1:8080` and no wildcard address.
7. **DNS (owner).** Add one A record, `<hostname>` to `43.132.206.24`, and nothing else; leave the other records alone. Wait until `dig +short <hostname>` returns that address.
8. **Caddy.** `sudo cp -a /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-touchline-$(date -u +%Y%m%dT%H%M%SZ)`. Append `deploy/Caddyfile.touchline` to `/etc/caddy/Caddyfile` and put the real hostname in the new block's first line. Then `sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`, and only if that succeeds `sudo systemctl reload caddy`. Caddy then obtains the certificate itself.
9. **Verify from outside the server** (your laptop, not the server): `JUDGE_PASSWORD=... DIRECT_IP=43.132.206.24 node qa/remote-verify.mjs https://<hostname>`. It checks health, the HTTP-to-HTTPS redirect, 401 for no or wrong credentials, a foreign Origin and Host, that port 8080 is not reachable from outside, that the bare IP does not serve the app, the busy guard, a freshly observed worker run, and the throttle with forged forwarded headers. Then run it once with `--live` for one situation and brief, and compare its tokens with the server's `provider-request` lines (`sudo docker compose logs touchline`). Record failed attempts too; do not retry until a result looks good.
10. **Password (owner).** Give the judge password to the judges yourself.

### Operating rules

- **Restart, redeploy, rotate a secret or stop only while nobody is generating.** The drain is bounded, not lossless: the server waits up to `SHUTDOWN_GRACE_MS` (190 s) and Compose waits 200 s. That covers one 180 s provider attempt, not a task that needs a correction (about 360 s). An interrupted task loses its answer although the provider has billed it. A crash, a kill or a host reboot does the same.
- Editing `touchline.env` takes effect only after `sudo docker compose up -d` recreates the container, and it resets the counters.
- The server writes one JSON line per request and per provider call (counts and totals only, no prompts, no secrets), kept to three 10 MB files.

### Updating later, and rolling back an update

An update replaces the app tree and the image. Keep the way back **before** starting it. `/opt/touchline/touchline.env`, the PostgreSQL container, the retired sites' stopped state and the Caddy file are not part of this and are not touched.

Before the update (once per update, only while nobody is generating):

```
cd /opt/touchline/app/deploy
sudo docker tag touchline-lab:judge touchline-lab:previous
sudo docker image inspect --format '{{.Id}}' touchline-lab:previous | sudo tee /opt/touchline/releases/previous-image-id
ls /opt/touchline/releases
```

Write down which archive is the one now running; it is the previous release. Then extract the new archive into a new empty directory, swap it in, `docker compose build` and `up -d` as in steps 3 to 6. If you reuse `/opt/touchline/app`, move the old tree to `/opt/touchline/app.old` first; never extract one release on top of another.

Rolling back (the new release failed its checks). Replace `<previous>` with the previous archive's name:

```
cd /opt/touchline/app/deploy && sudo docker compose stop
sudo mkdir /opt/touchline/app.restore && sudo tar -xzf /opt/touchline/releases/<previous>.tar.gz -C /opt/touchline/app.restore
sudo mv /opt/touchline/app /opt/touchline/app.failed && sudo mv /opt/touchline/app.restore /opt/touchline/app
sudo docker tag touchline-lab:previous touchline-lab:judge
cd /opt/touchline/app/deploy && sudo docker compose up -d --no-build
curl -s http://127.0.0.1:8080/healthz
```

The source goes into an empty directory, so a file that only the failed release had cannot remain. The failed tree stays in `/opt/touchline/app.failed` for inspection. `--no-build` starts the retained image as it was. The counters reset. If the update also changed the Caddy block, put the saved Caddyfile back, run `sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`, and reload only if it succeeds.

Checked: the empty-directory step on a temporary fixture (`qa/release-checks.test.ts`), including a negative control showing that extracting over the old tree keeps the failed release's extra file. **Not checked:** any Docker image rollback. No image exists yet; this needs the real host.

### Rollback, stop and removal (this app only)

| Goal | Commands | Notes |
| --- | --- | --- |
| Take the site offline, keep everything | put the Caddyfile backup back and `sudo systemctl reload caddy`; then `cd /opt/touchline/app/deploy && sudo docker compose stop` | The container stays, stopped. DNS and the certificate remain |
| Undo the first installation | the "Take the site offline" row, then the removal row below | There is nothing older to return to |
| Roll back a later update | the rollback commands under "Updating later" | Uses the retained previous image. Nothing is rebuilt |
| Remove Touchline completely | the two steps above, then `sudo docker compose down --rmi local`, then `sudo rm -r /opt/touchline` (this one directory only), delete the A record (owner), revoke the provider key in the provider console | Keep the Caddy backup until you are sure. Do not prune Docker globally |
| Restore the retired sites | first put back the Caddyfile that existed before Touchline was added, then run the retirement restore script from the SELF_HOSTED plan | That script refuses to run while Caddy differs from its two recorded states, so the Touchline block must be gone first |

### Checked locally, and still pending

| Check | Status |
| --- | --- |
| `deploy/docker-compose.yml` | Parsed and normalized by `docker-compose config` (no daemon needed) with a fake env file: loopback-only port, 512 MB, no swap, 200 s stop wait. Tested by `server/production.test.ts`; a mutation that publishes on all interfaces fails the test |
| `deploy/touchline.env.example` | Loads through the server's own configuration loader as the proposed limits; refused while the origin is a placeholder or a secret is blank |
| `deploy/Caddyfile.touchline` | Text-checked only (one appendable site block, loopback target, timeout above two provider attempts). **Not validated by Caddy:** there is no Caddy binary here. Step 8 validates it on the server before any reload |
| Release archive | Built and listed; secret scan clean over 145 files, with two planted-secret negative controls; no `.env`, no Metrica file, no screenshots or live evidence, no AppleDouble entries |
| Build context without the Metrica file | `node qa/context-build.mjs`: `npm ci`, `npm run build` and `npm run build:server` pass; the built output has no `metrica-example.json`; the served app returns 404 for it; the legacy baseline still opens; the recorded example still loads. The local source files are untouched |
| Runbook script | `node qa/remote-verify.mjs --local` passes (19 checks). Its exposure checks need the real host and are skipped locally |
| **The container image** | **Not built.** The local Docker daemon is stopped and I did not start the 8 GiB VM. The first real build is runbook step 5 |
| Docker Hub access from Hong Kong; memory headroom during the build; Caddy certificate issuance; DNS; the redirect; a long model call through Caddy (the live verifier waits up to 450 s per result, above two 180 s attempts and the 400 s proxy timeout); direct-IP and port exposure; proxy-header behaviour | **Pending.** They need the real server |
| Provider balance behaviour at zero; whether the key's account is shared | **Unverified** |

## Historical: the Fly.io route

A single 512 MB Fly Machine was prepared and costed ($3.69 to $3.81 a month for the Machine at `iad`, read from Fly's pricing page on 2026-11-28) and then replaced by the owner's own server. No Fly account, app or Machine was created. The template is `deploy/historical/fly.toml`, marked superseded. Its figures are not part of the budget above.

## Decisions and confirmations needed before anything is installed

1. **Authorize the concrete release on the server:** the hostname, the app directory `/opt/touchline`, one container, one appended Caddy block, one DNS A record, and the rollback above. Having server access is not permission to change its other services, and this plan changes none.
2. **Server renewal state** (the console showed an expiry notice) and, if the account is not current, that the server stays up through judging.
3. **How the archive reaches the server** (console upload or `scp`).
4. **Provider key and top-up:** which key, whether anything else uses it, and the amount you accept to lose. Whether a soft in-memory threshold is enough or a persistent or provider-side limit is required first.
5. **Who receives the password,** and when to remove the site.
6. **Source release, separately:** license, repository and evidence cases are in [RELEASE_MANIFEST_PROPOSAL.md](RELEASE_MANIFEST_PROPOSAL.md). Hosting approval does not cover them.
