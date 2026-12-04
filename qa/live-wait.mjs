// Deadline for ONE live model result seen through the proxy. A task may need two provider attempts (180 s each, plus one validation correction, about 360 s),
// and Caddy allows 400 s for the response headers (deploy/Caddyfile.touchline). 450 s is above both. It is finite: a real error or real expiry still fails.
export const LIVE_RESULT_DEADLINE_MS = 450_000;

/** Waits for `done` or an error notice in the page. Returns { ok, timedOut, error }. `timedOut` means neither appeared before the deadline. */
export async function waitForLiveResult(page, done, deadlineMs = LIVE_RESULT_DEADLINE_MS) {
  let timedOut = false;
  await page.waitForFunction(done, null, { timeout: deadlineMs }).catch(() => { timedOut = true; });
  const error = timedOut ? '' : await page.locator('.coach-notice.is-error').first().innerText().catch(() => '');
  return { ok: !timedOut && !error, timedOut, error: timedOut ? `no result within ${Math.round(deadlineMs / 1000)} s` : error };
}
