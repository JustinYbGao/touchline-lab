# DeepSeek Flash switch implementation plan

> **For agentic workers:** Use subagent-driven-development for implementation and independent review. The user approved the replacement candidate and is entering the key in the project `.env.local`; no further design approval is needed.

**Goal:** Replace the default local model CLI transport with DeepSeek's current `deepseek-flash` API, and verify the existing football generation → counterexample → revision → retest flow.

**Architecture:** A small server-only HTTP adapter replaces the legacy local CLI adapter. Vite loads `DEEPSEEK_API_KEY` without exposing it to client bundles. Keep existing request guards, semantic validators, frozen simulations and bounded correction. Record actual API token usage across successful and correction responses; old saved local-CLI examples retain their true provenance until a genuine DeepSeek example is recorded.

**Tech stack:** Existing Node 20 fetch, Vite loadEnv, TypeScript, Vitest; no new dependency or provider framework.

## Global constraints

- Default requested model is `deepseek-flash`, currently documented as DeepSeek-V4.1-Flash-1017. Endpoint is fixed to `https://api.deepseek.com/chat/completions`; API key goes only in its Authorization header.
- Read `DEEPSEEK_API_KEY` server-side from project env files or process environment. Never use a VITE-prefixed secret, print the key, commit it, embed it in JSON exports, or return upstream raw error bodies. Do not inspect `.env.local` values in tool output.
- No silent fallback to the legacy CLI or saved responses on a live error. Remove the now-unused local CLI adapter and its process-only tests, retaining unrelated request/evidence tests.
- Preserve all existing simulation, counterexample, same-condition retest and source/fact boundaries. No model-specific football templates or modifications to scores.
- Use JSON object mode with the exact existing schema supplied as prompt data, then parse and semantically validate in the server. JSON mode is not claimed to enforce the schema at the provider.
- Use thinking enabled with low reasoning effort and max_tokens 16384; no tools or search. Per-call timeout 180000 ms and upstream abort on caller cancellation, including during response-body reading.
- At most two model calls for a generation or revision, including one correction for invalid JSON/schema/semantic content; no automatic retry of auth/balance/rate errors. Count usage for both responses when a corrected request succeeds.
- Preserve existing saved/example metadata. New metadata records provider DeepSeek API, actual returned model, elapsed time, and optional usage totals. Do not fabricate usage if provider omits it.
- Keep local-only Host/Origin/body/concurrency safeguards. No public deployment.

## Task 1: server transport and configuration

**Owner:** implementation worker. Files: new `server/deepseek.ts`, new `server/deepseek.test.ts`; modify `server/plugin.ts`, `server/server.test.ts`, `server/revision.test.ts`, `vite.config.ts`, `src/ai/contracts.ts`; remove the legacy local CLI adapter; add `.env.example`. Do not edit `.env.local`, UI, docs, engine or saved responses.

**Shared additions:**

```ts
export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  reasoningTokens: number;
  requests: number;
}
// Optional addition to existing ModelMeta: usage?: ModelUsage
```

Provider adapter receives a server-only key (factory or function parameter), not browser data. The existing public endpoints remain:

```ts
GET /api/ai/status -> { ready, provider, model, message }
POST /api/ai/generate { prompt } -> { session, meta }
POST /api/ai/revise { session, planId, condition } -> { revision, meta }
```

- [x] Write focused failing tests. Verify fixed destination/model and header-only key; JSON/schema prompt; no tools; valid final content and actual usage metadata; already-aborted and active-abort requests; bounded timeout; no raw key/upstream errors exposed on 401/402/429/5xx/network; blank/truncated/malformed JSON does not become success; at most one corrective retry and aggregation of its token usage. Keep existing server evidence validation regressions.
- [x] Run `npx vitest run server/deepseek.test.ts server/server.test.ts server/revision.test.ts` and record RED.
- [x] Implement the small fetch adapter. Request shape:

```ts
{
  model: 'deepseek-flash',
  messages: [
    { role: 'system', content: 'Return only a JSON object conforming to this schema: ' + JSON.stringify(schema) },
    { role: 'user', content: prompt }
  ],
  response_format: { type: 'json_object' },
  thinking: { type: 'enabled' },
  reasoning_effort: 'low',
  max_tokens: 16384,
  stream: false
}
```

Use `redirect: 'error'`, a combined caller/timeout signal, and clear listeners/timers after both fetch and response body settle. Read only choices[0].message.content, never publish reasoning_content. Reject non-stop/blank/truncated outputs before acceptance; route content/semantic failures through the existing single correction budget. Keep HTTP error messages bounded and generic. Status may probe `https://api.deepseek.com/models` with an 8-second bound and the same header; missing credentials returns ready:false without a request.

- [x] Wire Vite to load only the named server key:

```ts
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'DEEPSEEK_');
  return { plugins: [react(), aiPlugin(env.DEEPSEEK_API_KEY)], /* existing server/preview/test settings */ };
});
```

`.env.example` contains only `DEEPSEEK_API_KEY=` and a server-only comment. Actual `.env.local` is user-owned and ignored.

- [x] Update plugin imports and metadata. Sum provider prompt_tokens, completion_tokens, prompt_cache_hit_tokens and completion_tokens_details.reasoning_tokens (already part of completion_tokens), with requests counting all correction responses. Metadata usage omitted if unavailable/incomplete; actual returned model used. Preserve evidence recomputation and substantive-plan-change validation.
- [x] Run focused tests, `npm run build`, `git diff --check`; commit only owned files. Report RED/GREEN, exact API/key loading behavior, tests and limitations in `.superpowers/sdd/deepseek-server-report.md`.

Official docs checked 2026-11-16: https://api-docs.deepseek.com/quick_start/pricing/ ; https://api-docs.deepseek.com/guides/json_mode/ ; https://api-docs.deepseek.com/guides/thinking_mode/ ; https://api-docs.deepseek.com/api/create-chat-completion/ .

## Task 2: UI, live verification and handoff

**Owner:** root. Files: `src/ai/Lab.tsx`, `src/ai/client.ts` (copy only if needed), README, `.kiro/steering/product.md`, `docs/KIRO-HANDOFF.md`, `docs/VERIFICATION.md`, genuine public example/evidence artifacts. No credential values in outputs.

- [x] Update live-source/missing-status UI copy to DeepSeek server API. Keep ModelStamp driven by actual meta; old saved local-CLI responses are still described by their recorded metadata. Show usage when present:

```tsx
{meta.usage && <span>输入 {meta.usage.inputTokens} / 输出 {meta.usage.outputTokens} token · {meta.usage.requests} 次请求</span>}
```

- [x] Once the user saves the key, verify presence only and restart/reload server env. Verify actual status and generation through localhost; replay a known failed condition and obtain a real DeepSeek revision. Record actual latency/tokens and numerical outcomes without promising improvement. No provider call per numerical simulation.
- [x] Independent review and fix material findings. Run `npm test`, `npm run build`, `git diff --check`; scan built assets for secret-value presence using an in-process boolean check without printing it.
- [x] Browser: verify new provider status, real natural-language generation, computed plans and model stamp, then counterexample/revision if available; export retains model/usage; user sees working tab and screenshot. Preserve genuine saved response labels. Never replace historical provenance by renaming old metadata.
- [x] Update README/key setup and Kiro handoff, write measured verification, commit scoped work locally. Keep demo branch and localhost server.
