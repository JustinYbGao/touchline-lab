// Test-only instrumentation for the analysis web worker. It is injected into the page by the QA script (page.addInitScript);
// the application code is not changed. It records every job the page starts and every message the worker sends back, and can
// swallow completions or block job starts so that a negative control can prove the checks below really depend on the worker.

/** Runs inside the page, before the application. Must not use closure variables. */
export function traceWorkers() {
  const NativeWorker = window.Worker;
  const state = window.__workerTrace = { created: 0, posts: [], messages: [], suppressCompletions: false, preventStart: false };
  window.Worker = class TracedWorker extends NativeWorker {
    constructor(url, options) {
      super(url, options);
      const id = ++state.created;
      this.__traceId = id;
      let handler = null;
      // The application assigns worker.onmessage; keep that contract but route it through the trace.
      Object.defineProperty(this, 'onmessage', { get: () => handler, set: value => { handler = value; }, configurable: true });
      this.addEventListener('message', event => {
        const type = event.data && event.data.type;
        const swallow = type === 'complete' && state.suppressCompletions;
        state.messages.push({ id, type, delivered: !swallow });
        if (!swallow && handler) handler.call(this, event);
      });
    }
    postMessage(message, ...rest) {
      state.posts.push({ id: this.__traceId, started: !state.preventStart });
      if (state.preventStart) return undefined;
      return super.postMessage(message, ...rest);
    }
  };
}

/**
 * Clicks the explicit "Run test suite" button once and reports what happened, from the worker trace and from the page.
 * The numbers shown may legitimately be identical to the previous run, so they are not used as evidence.
 */
export async function measureRerun(page, { suppressCompletions = false, preventStart = false, timeout = 90000 } = {}) {
  await page.evaluate(options => { Object.assign(window.__workerTrace, options); }, { suppressCompletions, preventStart });
  const before = await page.evaluate(() => ({ posts: window.__workerTrace.posts.length, messages: window.__workerTrace.messages.length }));
  const staleCount = await page.locator('.tactical-suite-metrics').innerText();
  const noticeBefore = await page.locator('.coach-notice.is-status').allInnerTexts();
  await page.getByRole('button', { name: 'Run test suite' }).click();
  const applied = await page.waitForFunction(() => [...document.querySelectorAll('.coach-notice.is-status')].some(el => /Test suite complete/.test(el.textContent ?? '')),
    null, { timeout }).then(() => true, () => false);
  await page.waitForTimeout(300);
  const trace = await page.evaluate(({ posts, messages }) => ({ posts: window.__workerTrace.posts.slice(posts), messages: window.__workerTrace.messages.slice(messages) }), before);
  const startedIds = trace.posts.filter(post => post.started).map(post => post.id);
  return {
    jobStarts: trace.posts.length, startedIds,
    progressMessages: trace.messages.filter(message => message.type === 'progress').length,
    completionArrived: trace.messages.some(message => message.type === 'complete' && startedIds.includes(message.id)),
    completionDelivered: trace.messages.some(message => message.type === 'complete' && message.delivered && startedIds.includes(message.id)),
    applied, noticeBeforeClick: noticeBefore.some(text => /Test suite complete/.test(text)),
    busyEnded: (await page.getByRole('button', { name: 'Cancel' }).count()) === 0,
    staleCountVisible: /216/.test(staleCount),
  };
}

/** True only for a genuine new run whose completion reached the application. */
export const rerunVerdict = run => run.jobStarts === 1 && run.startedIds.length === 1 && run.completionDelivered && run.applied && !run.noticeBeforeClick && run.busyEnded;
