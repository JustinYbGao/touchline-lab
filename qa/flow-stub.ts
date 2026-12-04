// A provider stub for the single-flow runner (qa/flow-run.ts): proves the harness and the chaining, nothing about speed or quality.
// Its replies are the saved live case with MARKERS written into the parts each step produces (scene title, revised option, brief headline, practice title).
// A later request that does not carry the earlier marker was not built from the earlier reply. The stub never reads the saved case's own brief or practice
// as if it had been generated for the requested scene: they are only the shape a valid reply needs.
import { frozenCase } from './bench-matrix';
import type { FlowInput } from './flow-run';

export const MARK = { intake: 'STUB-INTAKE-MARKER', revision: 'STUB-REVISION-MARKER', brief: 'STUB-BRIEF-MARKER', training: 'STUB-TRAINING-MARKER' } as const;
export const REVISED_ID = 'stub-revised-1';

/** A flow input the stubbed scene can satisfy: three of the saved case's own players on the board. NOT the input of the paid run. */
export function stubInput(): FlowInput {
  const frozen = frozenCase(); const scene = frozen.revisions[0].session.scene;
  const pick = (id: number) => { const p = scene.players.find(player => player.id === id)!; return { id: p.id, number: p.number, team: p.team, role: p.role, x: p.x, y: p.y }; };
  return { id: 'stub-flow', purpose: 'match-preparation', prompt: frozen.prompt, board: { focusId: 6, players: [pick(6), pick(8), pick(4), pick(106)] },
    resources: { outfieldPlayers: 6, goalkeepers: 0, minutes: 12 }, carrier: { number: 6, near: { x: 52, y: 34 }, within: 1 }, mustExist: [4, 6, 8] };
}

export type Task = 'intake' | 'revise' | 'brief' | 'training';
export interface StubOptions {
  /** HTTP status for every request from this 1-based request number on (e.g. a provider that rejects). */
  rejectFrom?: number; rejectStatus?: number;
  /** The provider answers this task with an HTTP error and no usage (the request was sent and refused). */
  rejectTask?: Task;
  /** Omit the usage block (no receipt). */
  noUsage?: boolean; usage?: { prompt: number; completion: number };
  /** Make every reply of this task unusable JSON, so the one correction is wanted. */
  invalid?: Task[];
  /** Fail the request outright (network error) for this task. */
  failTask?: Task;
  /** Intake asks for clarification instead of returning a scene. */
  clarify?: boolean;
  /** Every plan loses its counterexample: the scene returned is replaced so no verified counterexample exists. */
  mutateScene?: (session: any) => void;
}

export function flowStub(options: StubOptions = {}) {
  const seen: { n: number; task: Task; text: string; bytes: number }[] = [];
  const record = frozenCase().revisions[0];
  const frozen = frozenCase();
  const session = () => { const s = structuredClone(record.session) as any; s.title = `${MARK.intake} ${s.title}`; s.facts = [...s.facts, MARK.intake]; options.mutateScene?.(s); return s; };
  const provider: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body)); const text: string = body.messages[1].content;
    const task: Task = text.includes('TASK: Start a coach case') ? 'intake' : /Revise ONE home plan/.test(text) ? 'revise' : /Write the coaching brief/.test(text) ? 'brief' : 'training';
    const n = seen.length + 1; seen.push({ n, task, text, bytes: Buffer.byteLength(String(init?.body)) });
    if ((options.rejectFrom && n >= options.rejectFrom) || options.rejectTask === task) return new Response(JSON.stringify({ error: { message: 'rejected by the stub provider' } }), { status: options.rejectStatus ?? 400 });
    if (options.failTask === task) throw new TypeError('network down (stub)');
    const reply = (value: unknown) => Response.json({ model: 'deepseek-flash', choices: [{ finish_reason: 'stop', message: { content: typeof value === 'string' ? value : JSON.stringify(value) } }],
      ...(options.noUsage ? {} : { usage: { prompt_tokens: options.usage?.prompt ?? 1000, completion_tokens: options.usage?.completion ?? 500, prompt_cache_hit_tokens: 0, completion_tokens_details: { reasoning_tokens: 300 } } }) });
    if (options.invalid?.includes(task)) return reply('{}');
    if (task === 'intake') {
      if (options.clarify) return reply({ message: 'Which player has the ball?', questions: ['Which player has the ball?'], session: null, constraints: [], resources: null });
      return reply({ message: 'Draft ready.', questions: [], session: session(), constraints: record.constraints, resources: frozen.resources });
    }
    if (task === 'revise') {
      const base = record.session.plans[0];
      const plan = { id: REVISED_ID, title: `${MARK.revision} ${base.title}`, summary: 'Stub revision: carry, then the safe bounce.',
        steps: [
          { id: 'sr-carry', actorId: 6, kind: 'carry', target: { x: 54, y: 32 }, targetId: null, start: 0, end: 3, after: null, condition: 'always', radius: 0.5 },
          { id: 'sr-pass-4', actorId: 6, kind: 'pass', target: { x: 44, y: 38 }, targetId: 4, start: 0, end: 6, after: 'sr-carry', condition: 'always', radius: 1 },
          { id: 'sr-hold-4', actorId: 4, kind: 'hold', target: { x: 44, y: 38 }, targetId: null, start: 0, end: 8, after: 'sr-pass-4', condition: 'always', radius: 0.5 }] };
      return reply({ plan, changes: [`${MARK.revision}: play the bounce straight after the carry.`], explanation: 'Stub explanation.' });
    }
    if (task === 'brief') {
      const ids = [...new Set([...text.matchAll(/([\w-]+):(?:representative|counterexample)/g)].map(match => match[1]))];
      const first = (record.brief!.value as any).recommendations[0];
      const withRevision = ids.includes(REVISED_ID) ? [REVISED_ID, ...ids.filter(id => id !== REVISED_ID)] : ids;
      const recommendations = withRevision.slice(0, 3).map(planId => ({ ...structuredClone(first), planId, fallbackPlanId: null,
        evidenceIds: ['representative', 'counterexample'].map(kind => `${planId}:${kind}`).filter(id => text.includes(id)) }));
      return reply({ ...structuredClone(record.brief!.value), headline: `${MARK.brief} ${(record.brief!.value as any).headline}`, recommendations });
    }
    const ids = [...new Set([...text.matchAll(/([\w-]+:(?:representative|counterexample|worst|alternative))/g)].map(match => match[1]))];
    const t = structuredClone(record.training!.value) as any;
    const marker = /STUB-BRIEF-MARKER/.test(text) ? `${MARK.training} after ${MARK.brief}` : `${MARK.training} WITHOUT a brief marker`;
    t.title = `${marker}: ${t.title}`;
    for (const variation of t.variations) variation.evidenceIds = variation.evidenceIds.filter((id: string) => text.includes(id));
    if (!t.variations.some((v: any) => v.evidenceIds.length)) t.variations[0].evidenceIds = ids.filter(id => id.endsWith(':counterexample')).slice(0, 1);
    return reply(t);
  };
  return { provider, seen, tasks: () => seen.map(item => item.task) };
}
