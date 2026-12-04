# Publication and deployment — December 3, 2026

The owner explicitly approved public source publication under MIT, Copyright 2026 Yubin Gao, and updating the existing judge site. The owner uploaded the video to YouTube on December 4: https://youtu.be/l5H8PXBFZbU. An unauthenticated metadata check reported public visibility, 140 seconds, 1080p and audio formats. Final Devpost submission has not been verified.

## Public source

Repository: https://github.com/JustinYbGao/touchline-lab

GitHub reports the repository as public, with `main` as its default branch and MIT as its recognized license. The repository contains the root `.kiro/` directory, English README and Kiro narrative, working source, assets, tests, required synthetic fixtures and installation instructions. Original development history remains in the original local checkout; this repository is the prepared publication snapshot with provenance recorded in the work log.

## Judge application

Application: https://touchline.justinybgao.com/

The existing Basic-auth judge credentials are unchanged and supplied privately. The release uses the December 2 candidate archive:

`c336963b90785c54e2b48e8fab52ad440c4af5a121b0cb8270e550588d8b720f`

The actual Docker build completed on the existing server. Running image:

`sha256:57f80d39eadc5ad1d2fab787a5b68b6584b658892dd4e7ab1fa6c4524c29c3de`

The container is healthy, non-root, read-only and limited to 512 MB, with port 8080 bound only to loopback. The old image, old application directory and original release archive are retained. The Caddy configuration, environment file and PostgreSQL container were unchanged. This is retention for rollback, not a claim that a real rollback was exercised.

The configured model mode remains reasoning. The 6-per-minute throttle, 12-provider-call daily cap and 100,000-token soft threshold remain unchanged. Redeployment starts a new process and therefore resets its in-memory counters; no new paid generation was used after that reset.

## What was checked

- The original remote checker completed 12 checks covering health, HTTPS redirect, authentication, security headers, inaccessible external port 8080, bare-IP rejection and foreign-Origin rejection. It then stopped because its intentionally incorrect Host also changed TLS SNI and received a TLS alert. Its full run is **not** counted as passed; the later busy-guard and throttle probes in that script were not reached.
- A separate targeted check completed **14/14**. It verified authenticated entry, exact hosted JavaScript/CSS content against the local candidate, omitted Metrica data, a new worker run and delivered completion, advancing replay, the new facts card, advice labelling, switching practice phases, and no browser errors or AI-generation attempts.
- With TLS SNI explicitly pinned to the real hostname, an unknown HTTP Host received a **200 with an empty body from Caddy**, not the application. The initial targeted assertion expected only explicit rejection codes and failed; its record was retained. The final assertion also accepts an empty response and records its status and length. No proxy rule was changed to make a check pass.
- The server's post-update logs contained **zero model attempts and zero provider usage receipts** at final inspection. The independent site browser check intercepted all generation POSTs. No new paid model experiment was run.

The final MP4 is 140.03 seconds, 1920×1080 H.264 with AAC English neural narration and 28 timed subtitle cues. Its complete audio and video streams decoded without reported errors. The delivery kit includes the SRT, upload text, covers, screenshots and a PDF printed from the recorded practice on the live site.

## Still to do

The owner pastes the uploaded video URL into Devpost, adds the existing password only to the private judge-access field, and submits the Frankenstein entry. No claim of final Devpost submission is made here.

New-model generation reliability and professional coaching effectiveness are not established by these release checks. See `SUBMISSION_VERIFICATION.md` for the incomplete live acceptance and the simulator's limits.
