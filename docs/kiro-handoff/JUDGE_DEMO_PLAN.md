# Password-protected judge demo — proposed configuration

> **Superseded hosting route, 2026-11-28:** The owner has a Tencent Cloud Hong Kong Ubuntu server and a domain. The active proposal is [SELF_HOSTED_DEMO_PLAN.md](SELF_HOSTED_DEMO_PLAN.md). The Fly choice and its hosting-cost allocation below are historical; do not create a Fly account or Machine. The judge access scope and soft-budget limitations still apply.

Prepared during independent AI review on 2026-11-28. The owner chose this release scope and a monthly spending target below $10. The host/configuration below is a recommendation awaiting the final release decision; no service, account, repository or paid resource has been created by this review.

## Deployment proposal

| Item | Proposed choice |
| --- | --- |
| Host | Fly.io, one `shared-cpu-1x` Machine with 512 MB RAM; provisional US region `iad`, verify its current quote before creation |
| Access | Existing HTTP Basic authentication over HTTPS; username `judge`, a newly generated password kept in host secrets; owner distributes it privately to judges |
| Address | Available `<app-name>.fly.dev` hostname; no domain purchase |
| Service | Existing production Node server and Dockerfile; one instance, no autoscaling or idle auto-stop during judging |
| Stored cases | Existing browser-local storage/export; no database or disk volume added |
| AI concurrency | Keep one active model task; other callers receive the existing busy response |
| Source release | Separate decision: proposed MIT license and public GitHub repository, neither applied nor created yet |
| Evidence release | Review synthetic fixtures separately from prompts/model outputs; do not publish all evidence files by default |

The 512 MB size is a starting configuration based on Kiro's measured 99 MB RSS for one session, not a proven concurrency requirement. Restarting or redeploying still resets in-memory counters.

## Budget target

| Allocation | Monthly planning amount | Basis |
| --- | --- | --- |
| Hosting | $5 | Official published base: $2.19 for shared 1x/256 MB plus $6 per extra GB. Adding 0.25 GB gives an indicative $3.69 before region/calendar/tax/traffic effects. $5 is a reserve, not a fixed quote. |
| AI usage | $2 | Planning assumption: about 30 full coach sessions. At the heavier recorded peak estimate of $0.057/session this is $1.71 before revisions, failed calls and variations. |
| Remaining buffer | $3 | Traffic, region differences, tax or additional model work; no paid domain, dedicated IPv4, database or optional support plan |

The base compute calculation is derived from [Fly's October 2026 price update](https://fly.io/pricing-update). Region selection must be checked in the account before creation. Hosting is metered; shared IP addresses are included, while dedicated IPv4 costs extra. [Fly's pricing documentation](https://docs.fly.io/about/pricing) currently states that remote builds and registry storage are free; this does not authorize creation of an app or upload of its source.

AI estimates use the dated recorded sessions in [the deployment plan](../DEPLOYMENT_PLAN.md) and the [official DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing/), checked on 2026-11-28. They are estimates, not a promise that every session has the same cost.

**There is no enforced $10 monthly ceiling.** Proposed initial controls are `DAILY_PROVIDER_CALL_CAP=12`, `DAILY_TOKEN_THRESHOLD=100000`, `RATE_LIMIT_PER_MINUTE=6`. They are deliberately smaller than the current demo defaults. The threshold is per process and soft; a call may cross it and restarts reset it. Reaching a limit can interrupt a coach session, so verify the existing error leaves the case usable. Use the owner/provider billing view to track the $2 AI allocation; do not claim that daily counters implement monthly billing. No automatic top-up is part of this proposal. Verify the account's actual balance and charging behavior before relying on them.

## Configuration to prepare in Kiro

Prepare a local `fly.toml` template without creating a Fly app. Use a clearly marked app-name placeholder until an available name is chosen.

- Listen on the production port 8080, route it through HTTPS, and health-check `/healthz`.
- One shared CPU / 512 MB. Disable idle auto-stop and explicitly prevent the initial deployment's spare second Machine. `min_machines_running=1` is a floor, not a one-instance cap.
- Use a proxy idle timeout of 600 seconds: recorded model responses can exceed a minute, and a request may contain one correction. Confirm both client and server timeouts against the actual route. The supported configuration is documented under [`http_service.http_options.idle_timeout`](https://docs.fly.io/reference/configuration#http_servicehttp_optionsidle_timeout).
- Set the exact HTTPS origin in `ALLOWED_ORIGINS`, the three limit settings above, and `BASIC_AUTH_USER=judge`. Keep the model key and password only in host secrets; never in TOML, screenshots or a committed env file.
- Leave `TRUST_PROXY=0` until proxy-header behavior is verified. This may group callers under the proxy's address; do not advertise accurate per-person limits. If enabling it later, check forged forwarded headers as well as the legitimate path.
- Do not add a database, volume, second region, paid dedicated IP or automatic public repository release.

[Fly's deploy reference](https://docs.fly.io/flyctl/cmd/fly_deploy) supports remote Docker builds and `--ha=false` to avoid spare Machines. A stopped local Docker daemon is therefore not a permanent release blocker. A remote build uploads source and requires the chosen account; run it only as part of the authorized release. The resulting Linux image still needs validation—local production-directory tests do not establish that an image builds.

## Verification after release authorization

First correct the admission defect in [the review](RELEASE_REVIEW_2026-11-28.md). Prepare all local checks and configuration before requesting publication.

After approval, build the image, deploy exactly one Machine, and verify:

1. HTTPS health response, HTTP redirect, and 401 without credentials. Wrong credentials cannot reach either pages or AI routes; the judge credentials can.
2. A saved example, a freshly observed worker run, and one bounded live situation → tests → brief → practice flow through the actual host. Record failed attempts too; do not retry until a good-looking result appears.
3. A simultaneous second model request receives the existing busy response. Observe server memory and actual provider receipt totals; do not infer load capacity from one successful session.
4. Wrong origin, limit exhaustion and proxy-header behavior match the configured policy. Use scripted responses for fault injection; do not spend live tokens merely to exhaust a limit.
5. No secrets in source/public assets or logs. Password delivery remains the owner's action.
6. The actual Machine count, image identity, first cost estimate, and exact commands for stopping or removing the service are recorded. Stopping a Machine can still incur root-filesystem charges; do not describe it as a guaranteed zero-cost cleanup.

## Final release decision

Once the correction and local configuration are ready, present one compact approval request covering: the selected Fly account/app/region and cost estimate, permission to create the single hosted service, the proposed limits and their soft nature, and the intended recipients of access credentials. The owner's selected scope/budget need not be asked again. Repository/license/evidence publication can remain a separate pending action and must not be silently bundled into hosting approval.
