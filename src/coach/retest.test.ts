import { describe, expect, it } from 'vitest';
import type { CounterEvidence, ModelMeta, TacticalPlan } from '../ai/contracts';
import { MIN_UTILITY_DIFFERENCE } from '../ai/experiment';
import { fixture } from '../ai/fixtures';
import { simulatePlan } from '../ai/simulation';
import { activeRevision, appendCandidate, createCase } from './case';
import type { CoachConstraint } from './contracts';
import { buildCoachAnalysis } from './evidence';
import { computeRevisionRetest } from './retest';
import { exportCase, importCase } from './storage';

const meta: ModelMeta = { provider: 'test', model: 'fixture', generatedAt: '2026-11-25T00:00:00.000Z', elapsedMs: 1, requestId: 'r1' };

function failingCase(constraints: CoachConstraint[] = []) {
  const session = fixture();
  session.scene.players.find(player => player.id === 13)!.y = 20.95;
  const current = createCase(session, 'Look up before choosing.', 'match-preparation', { constraints });
  const revision = activeRevision(current);
  const analysis = buildCoachAnalysis(revision.session, constraints, revision.id);
  const counter = analysis.counters.find(item => item.found)!;
  expect(counter).toBeDefined();
  return { current, revision, counter };
}

const clone = (plan: TacticalPlan, id: string): TacticalPlan => ({ ...structuredClone(plan), id, title: `${plan.title} (revised)` });
const raw = (plan: TacticalPlan) => ({ plan, changes: ['Changed the plan.'], explanation: 'Test revision.' });

describe('explicit regression of the original failing input', () => {
  it('replays a wording-only revision under the exact original input and reports that it still fails', () => {
    const { current, revision, counter } = failingCase();
    const original = revision.session.plans.find(plan => plan.id === counter.planId)!;
    const next = appendCandidate(current, raw(clone(original, 'same-actions')), meta, counter);
    const retest = activeRevision(next).retest!;
    expect(retest.sourceRevisionId).toBe(revision.id);
    expect(retest.condition).toEqual(counter.condition);
    expect(retest.originalUtility).toBeCloseTo(counter.failure!.utility, 9);
    expect(retest.revisedUtility).toBeCloseTo(retest.originalUtility, 9);
    expect(retest.outcome).toBe('still-fails');
    expect(retest.referenceUtility - retest.revisedUtility).toBeGreaterThanOrEqual(MIN_UTILITY_DIFFERENCE);
  });

  it('freezes the stronger qualifying comparator and agrees with an independent threshold calculation', () => {
    const { revision, counter } = failingCase();
    const alternative = revision.session.plans.find(plan => plan.id === counter.alternativePlanId);
    const revised = clone(alternative ?? revision.session.plans[1], 'borrowed-actions');
    const session = { ...revision.session, plans: [...revision.session.plans, revised] };
    const retest = computeRevisionRetest(session, counter, revised.id, [], revision.id);
    const qualifying = [counter.baseline, counter.alternative]
      .filter((r): r is NonNullable<typeof r> => !!r && !r.turnover && ['shot', 'retained'].includes(r.outcome)
        && r.utility - counter.failure!.utility >= MIN_UTILITY_DIFFERENCE).map(r => r.utility);
    expect(retest.referenceUtility).toBe(Math.max(...qualifying));
    expect(retest.revisedUtility).toBeCloseTo(simulatePlan(session, revised, counter.condition!, false).utility, 9);
    expect(retest.outcome).toBe(retest.referenceUtility - retest.revisedUtility >= MIN_UTILITY_DIFFERENCE ? 'still-fails' : 'passes-original-check');
  });

  it('passes the original check only when the revision closes the gap, and that is not a general safety claim', () => {
    const { revision, counter } = failingCase();
    // Fixture: the failing option scores 0, its successful baseline 0.217 and the other option 0.15 on this input.
    const other = revision.session.plans.find(plan => plan.id === counter.alternativePlanId)!;
    const revised = clone(other, 'closes-gap');
    const session = { ...revision.session, plans: [...revision.session.plans, revised] };
    const retest = computeRevisionRetest(session, counter, revised.id, [], revision.id);
    expect(retest.revisedUtility).toBeGreaterThan(retest.originalUtility);
    expect(retest.referenceUtility - retest.revisedUtility).toBeLessThan(MIN_UTILITY_DIFFERENCE);
    expect(retest.outcome).toBe('passes-original-check');
    // The shared-batch average is a separate question: the stored result never claims universal safety.
    expect(Object.keys(retest)).not.toContain('safe');
  });

  it('is not fooled by a higher unrelated average: improving on the input but staying below the threshold still fails', () => {
    const { revision, counter } = failingCase();
    const original = revision.session.plans.find(plan => plan.id === counter.planId)!;
    const revised = clone(original, 'no-change');
    const session = { ...revision.session, plans: [...revision.session.plans, revised] };
    const strict: CounterEvidence = { ...counter, baseline: { ...counter.baseline!, utility: counter.failure!.utility + MIN_UTILITY_DIFFERENCE + 0.2 } };
    expect(computeRevisionRetest(session, strict, revised.id, [], revision.id).outcome).toBe('still-fails');
  });

  it('marks a revision invalid when it breaks a coach constraint instead of passing it', () => {
    const { revision, counter } = failingCase();
    const original = revision.session.plans.find(plan => plan.id === counter.planId)!;
    const first = original.steps[0];
    const rule: CoachConstraint = { kind: 'avoid-action', playerId: first.actorId, action: first.kind, x: null, y: null, text: `Home #${first.actorId} must not ${first.kind}.` };
    const revised = clone(original, 'breaks-rule');
    const session = { ...revision.session, plans: [...revision.session.plans, revised] };
    const retest = computeRevisionRetest(session, counter, revised.id, [rule], revision.id);
    expect(retest.outcome).toBe('invalid');
    expect(retest.violations).toEqual([rule.text]);
  });

  it('refuses a comparator that no longer reproduces or a missing counterexample', () => {
    const { revision, counter } = failingCase();
    const original = revision.session.plans.find(plan => plan.id === counter.planId)!;
    const revised = clone(original, 'x');
    const session = { ...revision.session, plans: [...revision.session.plans, revised] };
    expect(() => computeRevisionRetest(session, { ...counter, found: false }, revised.id, [], revision.id)).toThrow(/verified counterexample/);
    const tampered = { ...counter, failure: { ...counter.failure!, utility: counter.failure!.utility + 0.5 } };
    expect(() => computeRevisionRetest(session, tampered, revised.id, [], revision.id)).toThrow(/no longer reproduces/);
    expect(() => computeRevisionRetest(session, counter, original.id, [], revision.id)).toThrow(/differ/);
  });

  it('keeps the scene, opponents and constraints frozen and stores the retest only on the new version', () => {
    const constraints: CoachConstraint[] = [{ kind: 'note', playerId: null, action: null, x: null, y: null, text: 'Look up first.' }];
    const { current, revision, counter } = failingCase(constraints);
    const original = revision.session.plans.find(plan => plan.id === counter.planId)!;
    const next = appendCandidate(current, raw(clone(original, 'frozen-check')), meta, counter);
    const added = activeRevision(next);
    expect(added.kind).toBe('revision');
    expect(added.session.scene).toEqual(revision.session.scene);
    expect(added.session.opponents).toEqual(revision.session.opponents);
    expect(added.constraints).toEqual(constraints);
    expect(next.revisions.find(item => item.id === revision.id)!.retest).toBeUndefined();
  });

  it('survives export and import, and rejects a tampered outcome', () => {
    const { current, revision, counter } = failingCase();
    const original = revision.session.plans.find(plan => plan.id === counter.planId)!;
    const next = appendCandidate(current, raw(clone(original, 'round-trip')), meta, counter);
    const restored = importCase(exportCase(next));
    expect(activeRevision(restored).retest).toEqual(activeRevision(next).retest);
    const tampered = JSON.parse(exportCase(next));
    tampered.case.revisions.at(-1).retest.outcome = 'passes-original-check';
    expect(() => importCase(JSON.stringify(tampered))).toThrow(/retest/i);
    const moved = JSON.parse(exportCase(next));
    moved.case.revisions.at(-1).retest.revisedUtility += 0.3;
    expect(() => importCase(JSON.stringify(moved))).toThrow(/retest/i);
    const old = JSON.parse(exportCase(current));
    expect(() => importCase(JSON.stringify(old))).not.toThrow();
  });
});
