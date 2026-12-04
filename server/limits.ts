import type { ModelUsage } from '../src/ai/contracts';
import { MAX_OUTPUT_TOKENS, type Unreceipted } from './deepseek.ts';

export interface LimitOptions {
  /** Authenticated model-endpoint requests one client may send per rolling minute. Counts every such request, including ones refused before the provider. */
  perMinute: number;
  /** Provider requests (paid work) the whole process may start per UTC day, corrections included. */
  dailyCalls: number;
  /**
   * Soft stopping threshold, in provider tokens (input + output) per UTC day. No provider request is started once the recorded total has reached it.
   * It is not a spending ceiling: the request that crosses it completes, and the count resets on restart.
   */
  dailyTokens: number;
}

export interface Refusal { status: 429; message: string; retryAfter: number }

/** What the provider told us about one finished request, or that it told us nothing usable. */
export type Receipt = { usage: ModelUsage } | { unreceipted: Unreceipted };

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Upper bound charged for a request that may have been billed without a receipt: every input byte as a token, plus the maximum output. */
export const estimateUnreceipted = (receipt: Unreceipted) => receipt.requestBytes + MAX_OUTPUT_TOKENS;

/**
 * In-memory usage controls for one server process. State resets on restart and is not shared between instances,
 * so a deployment that relies on them must run exactly one instance (see docs/DEPLOYMENT_PLAN.md).
 *
 * Two different things are counted, on purpose:
 * - requests (throttle): authenticated POSTs to a model endpoint, whether or not they ever reach the provider;
 * - provider calls and tokens (paid work): requests actually sent to the provider, and what the provider reported for them.
 */
export class UsageLimits {
  private readonly starts = new Map<string, number[]>();
  private day = -1;
  private requests = 0;
  private providerCalls = 0;
  private receiptedTokens = 0;
  private estimatedTokens = 0;
  private unreceiptedCalls = 0;

  constructor(private readonly options: LimitOptions, private readonly now: () => number = Date.now) {}

  /** Per-client request throttle. Refusing here means nothing was sent to the provider. */
  throttle(client: string): Refusal | undefined {
    const t = this.now();
    this.rollDay(t);
    const recent = (this.starts.get(client) ?? []).filter(start => t - start < MINUTE);
    if (recent.length >= this.options.perMinute) {
      const wait = Math.max(1, Math.ceil((recent[0] + MINUTE - t) / 1000));
      return { status: 429, message: `Too many model requests from this client. Wait ${wait} seconds and try again.`, retryAfter: wait };
    }
    recent.push(t);
    this.starts.set(client, recent);
    this.requests++;
    if (this.starts.size > 1000) for (const [key, list] of this.starts) if (!list.some(start => t - start < MINUTE)) this.starts.delete(key);
    return undefined;
  }

  /**
   * Admit one provider request (the first attempt and every correction go through here). Admission counts it.
   * Refuses when the day's provider-call allowance is spent or the recorded tokens have reached the soft threshold.
   */
  admitProviderCall(): Refusal | undefined {
    const t = this.now();
    this.rollDay(t);
    const untilMidnight = Math.max(1, Math.ceil((((this.day + 1) * DAY) - t) / 1000));
    if (this.providerCalls >= this.options.dailyCalls) {
      return { status: 429, message: 'This deployment has used its provider-call allowance for today. Try again after 00:00 UTC.', retryAfter: untilMidnight };
    }
    if (this.receiptedTokens + this.estimatedTokens >= this.options.dailyTokens) {
      return { status: 429, message: 'This deployment has reached its token threshold for today. Try again after 00:00 UTC.', retryAfter: untilMidnight };
    }
    this.providerCalls++;
    return undefined;
  }

  /** Record one provider request's outcome exactly once. A reported receipt is exact; a missing one is charged as an upper-bound estimate and flagged. */
  record(receipt: Receipt) {
    this.rollDay(this.now());
    if ('usage' in receipt) this.receiptedTokens += receipt.usage.inputTokens + receipt.usage.outputTokens;
    else { this.estimatedTokens += estimateUnreceipted(receipt.unreceipted); this.unreceiptedCalls++; }
  }

  snapshot() {
    this.rollDay(this.now());
    return { requests: this.requests, providerCalls: this.providerCalls, receiptedTokens: this.receiptedTokens,
      estimatedTokens: this.estimatedTokens, unreceiptedCalls: this.unreceiptedCalls };
  }

  private rollDay(t: number) {
    const day = Math.floor(t / DAY);
    if (day !== this.day) {
      this.day = day; this.requests = 0; this.providerCalls = 0; this.receiptedTokens = 0; this.estimatedTokens = 0; this.unreceiptedCalls = 0;
    }
  }
}
