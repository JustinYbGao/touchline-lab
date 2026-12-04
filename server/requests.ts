import type { SampleCondition } from '../src/ai/contracts';

export function validateLocalRequest(host: string | undefined, origin: string | undefined, fetchSite: string | undefined) {
  if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) throw new Error('The AI endpoint is only available on localhost.');
  if (fetchSite === 'cross-site') throw new Error('Cross-site model requests are not allowed.');
  if (origin) {
    let url: URL;
    try { url = new URL(origin); } catch { throw new Error('Invalid request origin.'); }
    if (url.host !== host || url.protocol !== 'http:') throw new Error('Cross-site model requests are not allowed.');
  }
}

/**
 * Deployed counterpart of validateLocalRequest: the page must be served from one of the configured https origins.
 * Requests without an Origin header (curl, scripts) are not rejected here; they still need the access credentials.
 */
export function validateAllowedOrigin(host: string | undefined, origin: string | undefined, fetchSite: string | undefined, allowedOrigins: string[]) {
  const hosts = allowedOrigins.map(item => new URL(item).host);
  if (!host || !hosts.includes(host)) throw new Error('This host is not allowed to use the model endpoint.');
  if (fetchSite === 'cross-site') throw new Error('Cross-site model requests are not allowed.');
  if (origin && !allowedOrigins.includes(origin)) throw new Error('Cross-site model requests are not allowed.');
}

export function validatePrompt(body: unknown): string {
  const prompt = (body as { prompt?: unknown } | null)?.prompt;
  if (typeof prompt !== 'string' || prompt.trim().length < 8 || prompt.length > 6000) throw new Error('Describe a football scenario in 8–6000 characters.');
  return prompt.trim();
}

export function validateCondition(raw: unknown, opponentIds: string[]): SampleCondition {
  const c = raw as SampleCondition | null;
  if (!c || !opponentIds.includes(c.opponentId)
    || !Number.isFinite(c.reaction) || c.reaction < 0 || c.reaction > .8
    || !Number.isFinite(c.pace) || c.pace < .85 || c.pace > 1.1
    || !Number.isFinite(c.passError) || Math.abs(c.passError) > 1
    || !Number.isSafeInteger(c.seed)) throw new Error('Invalid counterexample conditions. Run the search again.');
  return { opponentId: c.opponentId, reaction: c.reaction, pace: c.pace, passError: c.passError, seed: c.seed };
}
