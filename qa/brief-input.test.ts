// On-demand: builds the exact brief request (system schema + user prompt) the production route would send for the FROZEN live case, with a capturing
// model runner, and reports its size and which kinds of fact it contains. It never calls a model.
//   BRIEF_INPUT_OUT=docs/evidence/kiro/brief-input/<label> npx vitest run qa/brief-input.test.ts
// writes <label>.prompt.txt and <label>.json (sizes, sha256, content inventory). An existing file is never replaced.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { requestBody } from '../server/deepseek';
import { handleCoachTask } from '../server/coach';
import { BRIEF_SCHEMA } from '../src/coach/schema';
import { frozenAnalysis } from './bench-matrix';

class Captured extends Error { constructor(readonly text: string) { super('captured'); } }
export async function captureBriefPrompt(): Promise<{ prompt: string; body: string }> {
  const ctx = frozenAnalysis();
  const body = { revisionId: ctx.revision.id, needsProgramRefresh: false, session: ctx.revision.session, constraints: ctx.revision.constraints };
  let prompt = '';
  const run = (async (_schema: object, build: (correction?: string) => string) => { prompt = build(); throw new Captured(prompt); }) as never;
  try { await handleCoachTask('/api/ai/coach/brief', body, run, new AbortController().signal); } catch (error) { if (!(error instanceof Captured)) throw error; }
  return { prompt, body: requestBody(BRIEF_SCHEMA, prompt, 'reasoning') };
}

/**
 * What the model is given, by kind. Counts are matches in the real request text, written to work on both the old request (JSON evidence) and the new one
 * (plain sentences), so ONE function describes both and the two can be compared. They describe the request. They do not show how well a model uses it.
 */
export function inventory(prompt: string, ctx = frozenAnalysis()) {
  const count = (pattern: RegExp) => (prompt.match(pattern) ?? []).length;
  const players = ctx.revision.session.scene.players;
  const awaySix = players.find(p => p.team === 'away' && p.number === 6)!;
  const has = (...patterns: RegExp[]) => patterns.some(pattern => pattern.test(prompt));
  return {
    evidenceIdsListed: [...ctx.evidenceIds].filter(id => prompt.includes(id)).length, evidenceIdsTotal: ctx.evidenceIds.size,
    // per option: do the kept-the-ball count and the stalled count appear, in either format
    poolNumbersPerOption: ctx.analysis.batch.results.map(r => ({ planId: r.plan.id,
      retained: has(new RegExp(`"planId":"${r.plan.id}"[^}]*?"retained":${r.retained}\\b`), new RegExp(`\\[${r.plan.id}\\][^\\n]*Retained the ball in ${r.retained} of`), new RegExp(`\\[${r.plan.id}\\][^\\n]*Retained the ball in 0 of`) && r.retained === 0),
      stalled: has(new RegExp(`"planId":"${r.plan.id}"[^}]*?"stalled":${r.stalled}\\b`), new RegExp(`\\[${r.plan.id}\\][^\\n]*(?:All|${r.stalled} of) ${r.retained}?[^\\n]*stalled`)) || (r.stalled === 0 ? 'none to state' : false) }))
      .map(item => ({ ...item })),
    stallSentenceStatedOutright: count(/All \d+ retained runs? stalled/g) + count(/\d+ of \d+ retained runs? stalled/g),
    perOpponentLines: count(/"byOpponent"/g) + count(/\n {2}against \[/g),
    internalIdReferencesToOnePlayer: count(new RegExp(`"(?:playerId|actorId)":${awaySix.id}\\b`, 'g')) + count(new RegExp(`\\bid ${awaySix.id}\\b`, 'g')),
    teamAndNumberReferences: count(/\b(?:home|away) #\d+/g),
    traceEndingMentionsNamingTheWinner: count(/"type":"(?:tackle|interception)"/g) + count(/(?:away|home) #\d+ (?:wins the ball|intercepts the pass)/g),
    traceStepStatuses: count(/"status":"(?:completed|skipped|unfinished|not-started)"/g) + count(/: (?:completed|did not (?:run|start|finish))/g),
    bookkeepingStepEvents: count(/"type":"step"/g),
    velocityFieldsOnPlayers: count(/"vx":/g),
    authoringRulesForNewScenes: count(/Create 22 players|Generate 3 distinct executable attack plans/g),
  };
}

const compare = process.env.BRIEF_INPUT_COMPARE;
describe.skipIf(!compare)('compare the saved old brief request with the current one', () => {
  it('applies the same inventory to both and writes the comparison once', async () => {
    const before = fs.readFileSync('docs/evidence/kiro/brief-input/before.prompt.txt', 'utf8');
    const { prompt, body } = await captureBriefPrompt();
    const bytes = (text: string) => Buffer.byteLength(text);
    fs.writeFileSync(compare!, JSON.stringify({ note: 'One inventory function applied to both requests of the FROZEN live case. A shorter or clearer request is a local observation, not evidence of faster or more accurate generation.',
      before: { promptBytes: bytes(before), promptSha256: crypto.createHash('sha256').update(before).digest('hex'), inventory: inventory(before) },
      after: { promptBytes: bytes(prompt), requestBytes: bytes(body), reservationTokens: bytes(body) + 16384, promptSha256: crypto.createHash('sha256').update(prompt).digest('hex'), inventory: inventory(prompt) } }, null, 1), { flag: 'wx' });
  });
});

const out = process.env.BRIEF_INPUT_OUT;
describe.skipIf(!out)('capture the brief request for the frozen case', () => {
  it('writes the request text and its inventory', async () => {
    const { prompt, body } = await captureBriefPrompt();
    fs.writeFileSync(`${out}.prompt.txt`, prompt, { flag: 'wx' });
    fs.writeFileSync(`${out}.json`, JSON.stringify({ label: out, promptBytes: Buffer.byteLength(prompt), requestBytes: Buffer.byteLength(body),
      reservationTokens: Buffer.byteLength(body) + 16384, promptSha256: crypto.createHash('sha256').update(prompt).digest('hex'), inventory: inventory(prompt),
      note: 'Local observation of the request only. A shorter or clearer request is not evidence of faster or more accurate generation.' }, null, 1), { flag: 'wx' });
  });
});

describe('the brief prompt keeps "attempted but unfinished" apart from "did not happen"', () => {
  it('does not tell the model that an unfinished step never happened', () => {
    const src = fs.readFileSync('server/coach.ts', 'utf8');
    expect(src).not.toMatch(/"did not finish" did not happen/);
    expect(src).toMatch(/started at \.\.\. did not finish" was attempted but not completed \(/);
  });
  it('asks for evidence before a comparison like safer or most reliable, without banning words', () => {
    const src = fs.readFileSync('server/coach.ts', 'utf8');
    expect(src).toMatch(/Comparisons need evidence\./);
    expect(src).toMatch(/same situation for both/);
    expect(src).toMatch(/do not rank it/);
    expect(src).toMatch(/do not vouch for a new action/);
  });
});
