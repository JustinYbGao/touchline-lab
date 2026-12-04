// The fixed comparison matrix and its programmatic quality checks. Inputs and expectations were written before any paid run and are not changed after
// seeing a result. Everything here is computed by the production validators, executor and evidence code; nothing asks a model to grade a model.
import fs from 'node:fs';
import type { AiSession } from '../src/ai/contracts';
import { contractFindings } from '../src/ai/diagnostics';
import { planStructure } from '../src/ai/program';
import { buildCoachAnalysis } from '../src/coach/evidence';
import type { CoachConstraint, CoachingBrief, TrainingPlan, TrainingResources } from '../src/coach/contracts';
import type { IntakeBoardInput } from '../src/coach/intake-board';
import { importCase } from '../src/coach/storage';
import { factsLines, simulationFacts, type SimulationFacts } from '../src/coach/brief-facts';
import type { Check, Expected } from './bench-lib';

/** Byte copy of docs/evidence/codex/2026-11-29-live-case.json, kept where the build context keeps it (tsc -b compiles tests). */
export const FROZEN_FILE = 'docs/kiro-handoff/review-evidence/codex-2026-11-29-live-case.json';
export const frozenCase = () => importCase(fs.readFileSync(FROZEN_FILE, 'utf8'));

const board3: IntakeBoardInput = { focusId: 1, players: [
  { id: 1, number: 1, team: 'home', role: 'GK', x: 6, y: 34 }, { id: 4, number: 4, team: 'home', role: 'CB', x: 24, y: 24 },
  { id: 5, number: 5, team: 'home', role: 'CB', x: 24, y: 44 }, { id: 3, number: 3, team: 'home', role: 'FB', x: 32, y: 8 },
  { id: 109, number: 9, team: 'away', role: 'ST', x: 38, y: 30 }, { id: 107, number: 7, team: 'away', role: 'W', x: 38, y: 48 }] };

/**
 * Version of the automatic quality rules. v1 = the seven checks `latency-intake-pair-1` was run with. v2 adds `supportedCandidate` (intake) and
 * `citedTracesMatchPlan` (brief). v2 was written AFTER seeing pair 1, so its results on that run are labelled retroactive; runs started with v2 freeze it in
 * their manifest before any provider call.
 */
export const QUALITY_RULES_V2 = 'v2-supported-candidate (written 2026-11-30 after latency-intake-pair-1, which ran v1)';
/**
 * v3 adds the checks of what the PRODUCT states by itself (src/coach/brief-facts.ts) and keeps them apart from the checks of the model's own text. The
 * program-written facts card can be right while the AI text is wrong, and neither may be recorded as the other. v3 was written after latency-brief-pair-1
 * (which ran v2, saw the AI text omit every stall, and was not rewritten). A run started under v3 freezes it, with the new brief request, before its first call.
 * Amended 2026-12-02, still before any run used v3: the review item `stallDisclosure` is split (program disclosure vs AI consistency), and the step facts
 * keep "started but unfinished" apart from "did not run". No latency run has used v3, so this is a pre-run freeze, not a change after seeing a result.
 */
export const QUALITY_RULES_VERSION = 'v3-program-facts (written 2026-12-01 after latency-brief-pair-1, which ran v2; amended 2026-12-02 before its first run; v2 = ' + QUALITY_RULES_V2 + ')';

export interface Scenario {
  id: string;
  /**
   * The objective the input asks for. Only 'retain' has a defined standard so far (see `supportedCandidateCheck`); an input without one gets the check
   * as `unchecked`, which keeps its cell from passing until its standard is written down.
   */
  requires?: 'retain';
  /** What this input is designed to produce. All three below are fully described, so they must yield a session. */
  expected: Extract<Expected, 'session' | 'clarification'>;
  prompt: string;
  board?: IntakeBoardInput;
  resources: { outfieldPlayers: number; goalkeepers: number; minutes: number };
  /** The player who must start with the ball, by team and shirt number, and where he must be (metres). */
  carrier?: { number: number; near: { x: number; y: number }; within: number };
  /** Home shirt numbers that the text names and that must exist in the generated scene. */
  mustExist?: number[];
  /** A constraint that must exist and be bound to this shirt number. */
  constraint?: { kind: CoachConstraint['kind']; playerNumber: number };
}

export const SCENARIOS: Scenario[] = [
  { id: 'live-original', expected: 'session', requires: 'retain', prompt: frozenCase().prompt, resources: { outfieldPlayers: 6, goalkeepers: 0, minutes: 12 },
    carrier: { number: 6, near: { x: 52, y: 34 }, within: 6 }, mustExist: [4, 6, 8] },
  { id: 'chinese-left-wing', expected: 'session',
    prompt: '我们的左边锋 #11 习惯拿球后内切，用右脚射门，经常没注意到套边的左后卫 #3，也没看到 #9 在中路的跑位。对手右后卫喜欢收缩防守。球在 #11 脚下，大约在 x=78, y=14。传中只是其中一个选项，不一定是正确答案。限制：我们的 #6 必须留在球后面，防止反击。训练资源：8 名场上球员、1 名守门员、15 分钟。',
    resources: { outfieldPlayers: 8, goalkeepers: 1, minutes: 15 }, carrier: { number: 11, near: { x: 78, y: 14 }, within: 6 }, mustExist: [3, 9, 11],
    constraint: { kind: 'stay-behind-ball', playerNumber: 6 } },
  { id: 'keeper-build-out', expected: 'session',
    prompt: 'Our goalkeeper has the ball at the start of a build-out. The opponent #9 presses the left centre-back and #7 presses the right centre-back. We want the goalkeeper to learn when to play short, go long or find the full-back. Keep the goalkeeper where placed. We have 7 outfield players, 1 goalkeeper and 20 minutes.',
    board: board3, resources: { outfieldPlayers: 7, goalkeepers: 1, minutes: 20 }, carrier: { number: 1, near: { x: 6, y: 34 }, within: 1 },
    constraint: { kind: 'fixed-start', playerNumber: 1 } },
];

/** The part of the batch result the supported-candidate rule reads. Same fields and meaning as `BatchResult.results`. */
export interface PlanPool { planId: string; samples: number; retained: number; stalled: number }

/**
 * Is there at least one candidate the shared input pool supports? Used by the benchmark only, never by the product, saving or importing.
 *  - retain: the generated objective must be 'retain' (it must not drift from the input), and at least one plan that violates no coach constraint
 *    must keep the ball in at least one shared input WITHOUT stalling (`retained - stalled > 0`; `stalled` is a subset of `retained` in the executor).
 *    Retained-but-stalled runs never satisfy it. Nothing is moved, weakened or removed to get a pass.
 *  - anything else (a chance objective, or an input with no standard yet): `unchecked`. The retention rule is NOT applied: a shot at the end of a plan
 *    that does not hold the ball is not a failure for a chance task. Their own standard is still to be written.
 * A fail means "no candidate had simulated support under this model and pool". It is not a statement that the situation has no football solution.
 */
export function supportedCandidateCheck(requires: 'retain' | undefined, objective: string, pools: PlanPool[], violatingPlanIds: string[]): { check: Check; detail: Record<string, unknown> } {
  if (requires !== 'retain') return { check: 'unchecked', detail: { reason: 'no target standard is defined for this input yet', objective } };
  const violating = new Set(violatingPlanIds);
  const candidates = pools.filter(plan => !violating.has(plan.planId));
  const perPlan = pools.map(plan => ({ planId: plan.planId, samples: plan.samples, retained: plan.retained, stalled: plan.stalled, nonStalledRetained: plan.retained - plan.stalled, violatesConstraint: violating.has(plan.planId) }));
  if (objective !== 'retain') return { check: 'fail', detail: { reason: 'the generated objective differs from the input', objective, perPlan } };
  const supported = candidates.some(plan => plan.retained - plan.stalled > 0);
  return { check: supported ? 'pass' : 'fail', detail: { reason: supported ? 'a constraint-respecting plan keeps the ball without stalling in at least one shared input' : 'no constraint-respecting plan kept the ball without stalling in any shared input', objective, perPlan } };
}

/** `program`: stated by code, true or false whatever a model wrote. `model-text`: about the model's own words. Absent means model-text (the older checks). */
export type CheckSource = 'program' | 'model-text';
export interface Judged { result: 'session' | 'clarification' | 'artifact' | 'none'; checks: Record<string, Check>; required: string[]; detail: Record<string, unknown>; provenance?: Record<string, CheckSource> }
const pf = (ok: boolean): Check => ok ? 'pass' : 'fail';
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Intake. Facts that can be checked by program are checked; football plausibility is left to the manual review recorded with the run. */
export function judgeIntake(scenario: Scenario, reply: Record<string, any>): Judged {
  const session: AiSession | null = reply?.session ?? null;
  if (!session) return { result: reply && 'session' in reply ? 'clarification' : 'none', checks: {}, required: [], detail: { questions: reply?.questions?.length ?? 0 } };
  const home = (number: number) => session.scene.players.find(p => p.team === 'home' && p.number === number);
  const checks: Record<string, Check> = {};
  const required: string[] = [];
  const add = (name: string, check: Check) => { checks[name] = check; required.push(name); };

  const r = reply.resources as TrainingResources | null;
  add('resourcesPreserved', pf(!!r && r.outfieldPlayers === scenario.resources.outfieldPlayers && r.goalkeepers === scenario.resources.goalkeepers && r.minutes === scenario.resources.minutes));
  if (scenario.carrier) {
    const carrier = home(scenario.carrier.number);
    add('carrierCorrect', pf(!!carrier && dist(carrier, scenario.carrier.near) <= scenario.carrier.within && dist(carrier, session.scene.ball) <= 1.5));
  }
  if (scenario.mustExist) add('namedPlayersPresent', pf(scenario.mustExist.every(n => !!home(n))));
  if (scenario.board) {
    const board = scenario.board;
    add('boardKept', pf(board.players.every(p => session.scene.players.some(q => q.id === p.id && q.team === p.team && q.number === p.number && q.role === p.role && q.x === p.x && q.y === p.y))));
    const focus = board.focusId == null ? undefined : session.scene.players.find(p => p.id === board.focusId);
    add('ballAtFocus', pf(!!focus && session.scene.ball.x === focus.x && session.scene.ball.y === focus.y));
  }
  const constraints: CoachConstraint[] = reply.constraints ?? [];
  if (scenario.constraint) {
    const want = scenario.constraint;
    add('constraintBoundToRightPlayer', pf(constraints.some(c => c.kind === want.kind && session.scene.players.find(p => p.id === c.playerId)?.team === 'home'
      && session.scene.players.find(p => p.id === c.playerId)?.number === want.playerNumber)));
  }
  add('plansDistinct', pf(session.plans.length >= 2 && new Set(session.plans.map(planStructure)).size === session.plans.length));
  add('opponentProgramsPresent', pf(session.opponents.length >= 1));
  add('noProvenImpossibleProgram', pf(session.plans.every(plan => contractFindings(session, plan).every(f => f.kind !== 'impossible'))));
  const analysis = buildCoachAnalysis(session, constraints, 'bench');
  add('noConstraintViolation', pf(analysis.violations.length === 0));
  const support = supportedCandidateCheck(scenario.requires, session.objective, analysis.batch.results.map(x => ({ planId: x.plan.id, samples: x.samples, retained: x.retained, stalled: x.stalled })),
    analysis.violations.map(v => v.planId));
  add('supportedCandidate', support.check);
  return { result: 'session', checks, required, detail: { supportedCandidate: support.detail,
    plans: session.plans.length, opponents: session.opponents.length, violations: analysis.violations.length,
    // The scene differs between modes, so these are reported, never compared as tactical strength. Retained and stalled stay separate.
    perPlan: analysis.batch.results.map(x => ({ planId: x.plan.id, samples: x.samples, retained: x.retained, stalled: x.stalled, shots: x.shots, turnovers: x.turnovers,
      counterexample: analysis.counters.find(c => c.planId === x.plan.id)?.found ?? false })) } };
}

/** Brief and training use one frozen analysis: the same session, constraints and evidence ids for both modes. */
export function frozenAnalysis() {
  const frozen = frozenCase(); const revision = frozen.revisions[0];
  const analysis = buildCoachAnalysis(revision.session, revision.constraints, revision.id);
  return { frozen, revision, analysis, evidenceIds: new Set(analysis.evidence.map(e => e.id)), evidencePlan: new Map(analysis.evidence.map(e => [e.id, e.planId])),
    allOptionsHaveCounterexample: analysis.counters.length > 0 && analysis.counters.every(c => c.found),
    counterexampleIds: new Set(analysis.evidence.filter(e => e.kind === 'counterexample').map(e => e.id)),
    resources: frozen.resources as TrainingResources };
}

/**
 * What the program states on the brief page for this case, checked against the executor's own counts. These checks do not read the model's reply: they hold or fail
 * for the product, and they must never be counted as the model getting the facts right.
 */
export function programFactChecks(ctx: ReturnType<typeof frozenAnalysis>, facts: SimulationFacts = simulationFacts(ctx.revision, ctx.analysis)): { checks: Record<string, Check>; lines: string[]; detail: Record<string, unknown> } {
  const results = ctx.analysis.batch.results;
  const planFacts = (id: string) => facts.plans.find(item => item.planId === id);
  const stallsStatedRight = results.every(result => {
    const shown = planFacts(result.plan.id)?.stall.sentence ?? null;
    if (result.retained > 0 && result.stalled >= result.retained) return shown === `All ${result.retained} retained ${result.retained === 1 ? 'run' : 'runs'} stalled.`;
    if (result.stalled > 0) return shown === `${result.stalled} of ${result.retained} retained ${result.retained === 1 ? 'run' : 'runs'} stalled.`;
    return shown === null;
  });
  const numbersRight = results.every(result => { const item = planFacts(result.plan.id); return !!item && item.samples === result.samples && item.retained === result.retained && item.stalled === result.stalled && item.turnovers === result.turnovers && item.shots === result.shots; });
  const text = JSON.stringify(facts);
  const checks: Record<string, Check> = {
    'program.facts-are-current': pf(facts.status === 'current'),
    'program.numbers-match-executor': pf(numbersRight),
    'program.stall-sentence-per-option-is-exact': pf(stallsStatedRight),
    'program.players-named-by-team-and-number': pf(!/Number \d|Opponent number|an unknown player/.test(text)),
  };
  return { checks, lines: factsLines(facts), detail: { status: facts.status, stalledOptions: results.filter(item => item.stalled > 0).map(item => ({ planId: item.plan.id, retained: item.retained, stalled: item.stalled })) } };
}

/**
 * Two groups, kept apart. `program.*` checks what the page states by itself. The rest check the model's brief. The model's FACTS and WORDING are not decided by
 * code: they are the review items, and a correct facts card does not make a brief with wrong facts pass them.
 */
export function judgeBrief(reply: Record<string, any>, ctx: ReturnType<typeof frozenAnalysis>): Judged {
  const brief: CoachingBrief | undefined = reply?.brief;
  if (!brief) return { result: 'none', checks: {}, required: [], detail: {} };
  const model: Record<string, Check> = {
    evidenceIdsAreReal: pf(brief.recommendations.every(r => r.evidenceIds.length > 0 && r.evidenceIds.every(id => ctx.evidenceIds.has(id)))),
    // Each cited trace must belong to the plan (or its stated fallback) the recommendation is about; citing another option's trace supports nothing.
    citedTracesMatchPlan: pf(brief.recommendations.every(r => r.evidenceIds.some(id => ctx.evidencePlan.get(id) === r.planId)
      && r.evidenceIds.every(id => [r.planId, r.fallbackPlanId].includes(ctx.evidencePlan.get(id) ?? null)))),
    // When every option has a verified counterexample the brief must not name a best tactic.
    noFalseBestWhenEvidenceInsufficient: pf(!ctx.allOptionsHaveCounterexample || brief.verdict !== 'recommendation'),
  };
  const program = programFactChecks(ctx);
  const checks = { ...model, ...program.checks };
  return { result: 'artifact', checks, required: Object.keys(checks),
    provenance: { ...Object.fromEntries(Object.keys(model).map(name => [name, 'model-text' as const])), ...Object.fromEntries(Object.keys(program.checks).map(name => [name, 'program' as const])) },
    detail: { verdict: brief.verdict, recommendations: brief.recommendations.length, programFacts: program.detail,
      // What a person sees: the program's own lines, then the model's text untouched. Saved apart so neither is recorded as the other.
      userVisible: { programFacts: program.lines, modelAdvice: brief } } };
}

export function judgeTraining(reply: Record<string, any>, ctx: ReturnType<typeof frozenAnalysis>): Judged {
  const t: TrainingPlan | undefined = reply?.training;
  if (!t) return { result: 'none', checks: {}, required: [], detail: {} };
  const minutes = t.blocks.reduce((s, b) => s + b.minutes, 0);
  const outfield = t.setup.players.filter(p => p.group !== 'goalkeeper').length;
  const keepers = t.setup.players.filter(p => p.group === 'goalkeeper').length;
  const checks: Record<string, Check> = {
    resourcesExact: pf(outfield === ctx.resources.outfieldPlayers && keepers === ctx.resources.goalkeepers),
    withinMinutes: pf(minutes <= ctx.resources.minutes),
    variationsCiteRealEvidence: pf(t.variations.every(v => v.evidenceIds.every(id => ctx.evidenceIds.has(id)))),
    counterexampleUsedAsVariation: pf(ctx.counterexampleIds.size === 0 || t.variations.some(v => v.evidenceIds.some(id => ctx.counterexampleIds.has(id)))),
    observationSeparated: pf(['observation', 'decision', 'execution'].every(c => t.observations.some(o => o.category === c))),
  };
  return { result: 'artifact', checks, required: Object.keys(checks), detail: { blocks: t.blocks.length, minutes, outfield, keepers } };
}

/** What a person must still judge. Listed with every run; none of it is replaced by the automatic checks above. */
export const MANUAL_REVIEW = [
  'Are the generated tactics football-plausible, and do the attacking options differ in substance rather than wording?',
  'Do the opponent programs apply realistic pressure (not weakened to let an option win)?',
  'Are stalled actions and counterexamples disclosed in the brief and practice, not hidden?',
  'Are the coaching instructions and practice organisation usable on a pitch?',
];
