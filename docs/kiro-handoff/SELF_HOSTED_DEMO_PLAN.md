# Judge demo on the owner's server — updated 2026-11-29

The owner has an existing **Ubuntu server on Tencent Cloud in Hong Kong and an existing domain**. This replaces the proposed Fly.io hosting route. Do not ask for a Fly account, create a Fly Machine or use Fly's remote builder. The password-protected judge scope and monthly budget target remain unchanged. Implementation continues in Kiro.

## Server inspection and authorized cleanup

Observed through the owner's signed-in Tencent Cloud console. Read-only inspection was authorized first; the owner then explicitly authorized stopping **only the old B2B and DormChef sites on this Hong Kong server**, keeping DNS, project files and databases. The cleanup below is complete. Touchline deployment remains preparation.

| Item | Current state |
| --- | --- |
| Host | Tencent Cloud Lighthouse, Hong Kong, Ubuntu 24.04 LTS, x86_64; public IP `43.132.206.24` |
| Domain | Existing sites use `justinybgao.com`; the Touchline subdomain is not yet chosen or configured |
| Existing software | Docker 29.1.3, Compose 2.40.3, Caddy 2.6.2; no active Nginx, Apache, BaoTa or 1Panel was found |
| Capacity | 2 vCPU, 2 GB RAM, 40 GB disk; before cleanup: about 1.2 GB available RAM and 15 GB available disk; swap was in use. No image-build or concurrent-session capacity test |
| Network | Cloud firewall already permits TCP 22/80/443; application port 8080 was unused during inspection. No firewall changes made |
| Access | Browser-based command execution through the existing console session; no new credentials or persistent access created |
| Renewal | Console displayed an expiry warning, with `2026-11-28 00:01:11` in the renewal dialog. No renewal/payment was performed or verified; confirm the account's renewal state before deployment |

### Completed old-site shutdown

The operation completed at `2026-11-29T05:05:30Z`. Checks ran on the server after the change:

- `b2bphase1-backend.service` is inactive and disabled.
- `pm2-ubuntu.service` is inactive and disabled. Its live and saved app lists were checked first: DormChef was the only managed app.
- Caddy remains active. Both hostname routes were removed from `/etc/caddy/Caddyfile`; the live Caddy configuration contains neither hostname match. The pre-existing IP-only HTTP 421 rejection route remains.
- Loopback ports 3000 and 8001 no longer accept connections.
- The same `b2bphase1-postgres` container is still running. Both project directories remain present.
- DNS records, project files and database data were not modified. Requests to the migrated sites were not used as a shutdown check, because their DNS destinations must remain untouched.

The original Caddy configuration, service definitions, PM2 saved process list and state manifest are backed up on the server in:

```text
/var/backups/retired-b2b-dormchef-20261129T050522Z/
```

The directory is accessible only to root. To undo this retirement on the server:

```sh
sudo sh /var/backups/retired-b2b-dormchef-20261129T050522Z/restore.sh
```

The restore script checks that Caddy still matches either the pre-cleanup or retired configuration, restores the original routes, enables/starts the two application services and reloads Caddy. It intentionally stops for review if later deployment has changed Caddy. Restoration was prepared but not executed. The replacement Caddy configuration was validated before installation; failed post-change checks would have triggered rollback.

`touchline.justinybgao.com` is a possible dedicated hostname, not an approved or created DNS record. Reuse the existing Caddy installation and add only the eventual Touchline route. Keep the retained IP rejection route and PostgreSQL container; do not restore the retired applications as part of deployment.

## Intended setup

The judge opens the HTTPS subdomain, enters the existing app's access password, and reaches a single production Node service on this server. Reuse the server's current HTTPS proxy/panel if present. If Docker is already used, adapt the existing Dockerfile to one app container behind that proxy; otherwise choose the simplest managed Node process appropriate to the actual environment. The current project already has `npm start` and a production server—moving hosts does not require an application rewrite.

- Route the web page and `/api/ai/*` through the same HTTPS origin. Set `ALLOWED_ORIGINS` to that exact origin.
- Keep the model key and judge password in server-side configuration. The owner should not paste secrets into chat or commit them.
- Expose only the intended web entry point. An app port behind the host proxy should be bound to loopback or an appropriate private container network, according to the actual proxy arrangement.
- Retain one app process and the proposed limits: 6 requests/minute, 12 provider calls/day, 100,000-token soft threshold; retain `TRUST_PROXY=0` until the actual proxy headers are checked.
- Allow enough response time for the existing non-streamed model calls, including one correction. Verify the chosen proxy's settings and any upstream CDN before treating long calls as supported.
- Preserve existing sites during installation and deployment; prepare a specific startup, rollback and stop procedure for this app only. Deploy or restart while no generation is active because the current drain does not guarantee a complete two-attempt task.

The existing server/domain bills continue under the owner's current plan. Remove the proposed purchase of a new Fly Machine from the budget. Additional model usage, traffic overages or any resource upgrade are separate costs; none is authorized by this plan. The soft in-memory counters remain an early stop, not a guaranteed $10 monthly ceiling.

## Hong Kong hosting facts and checks

Tencent Cloud's [official ICP guidance](https://cloud.tencent.com/document/product/243/19630), checked on 2026-11-28, says a website/domain pointing to a Hong Kong server does not require mainland ICP filing. This statement concerns that direct-hosting setup; do not infer the same requirements for a different mainland hosting/CDN arrangement.

An unauthenticated request from this server to DeepSeek's [model-list endpoint](https://api-docs.deepseek.com/api/list-models/) returned HTTP 401 in about 0.23 seconds. This verifies DNS/TLS reachability only: no API key was used and no model generation was requested. Authenticated provider status, long responses through Caddy, judge latency and one bounded live workflow remain untested. Check HTTPS access from outside the server and measure actual response times instead of promising a particular speed.

## Preparation order

1. The goalkeeper correction and packaging preparation are now verified (282 tests and both builds). Finish only the live-verifier deadline and rollback corrections in [the latest code review](SELF_HOSTED_RELEASE_REVIEW_2026-11-29.md), then regenerate the final archive and digest.
2. Confirm the intended hostname and server renewal state. Prepare one application container bound to loopback behind the observed Caddy installation; do not install an additional proxy or alter DNS for the migrated sites.
3. Validate the release image if using Docker, or the production runtime if using Node directly. The previous build-context check is not an actual container build. The local Docker daemon being stopped does not justify buying another host.
4. Present the exact server, hostname, app directory/process or container, proxy addition, DNS change if needed, and rollback for authorization. Having a server is not permission to alter all its running services.
5. After approval, deploy and reuse `qa/remote-verify.mjs` against the HTTPS hostname, adapting it only if the real environment requires it. Verify authentication, a fresh worker run and one live coach flow. Public source/license/evidence release remains separate.

`fly.toml` and previous Fly notes are historical alternatives, not the active deployment instructions. The only remote changes so far are the explicitly authorized retirement of the two old sites and its backup. No Touchline image was built or uploaded, no Touchline service/DNS/TLS entry was created, and no hosting purchase or public release was performed.
