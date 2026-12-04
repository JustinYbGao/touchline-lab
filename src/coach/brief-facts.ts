// Facts the simulator already knows, stated by code: how often each option retained the ball, how often it stalled, and what happened step by step in each
// saved trace. The brief page, its print view, the brief request sent to the model and the benchmark all read this one module, so a number or a name cannot
// differ between them. Nothing here is estimated: every figure is a field the executor produced, and a missing figure is reported as missing, never as zero.
import type { AiSession, BatchResult, ExecutionBlocker, SampleCondition, StepExecution } from '../ai/contracts.ts';
import type { SimEvent } from '../domain.ts';
import { ENGINE_VERSION, type CaseRevision, type CoachAnalysis, type EvidenceItem, type EvidenceManifest } from './contracts.ts';

/** What both a live analysis and a stored evidence manifest can say. `byOpponent` exists only in a live analysis. */
export interface FactsSource {
  revisionId: string;
  engineVersion: string;
  plans: { planId: string; samples: number; shots: number; turnovers: number; retained: number; stalled: number;
    byOpponent: { id: string; title: string; samples: number; shots: number; turnovers: number }[] | null }[];
  counters: { planId: string; found: boolean }[];
  evidence: EvidenceItem[];
  excludedPlanIds: string[];
  pool: { conditions: number } | null;
}

export function factsSource(measured: CoachAnalysis | EvidenceManifest): FactsSource {
  const excludedPlanIds = [...new Set(measured.violations.map(violation => violation.planId))];
  if ('batch' in measured) {
    const batch: BatchResult = measured.batch;
    return { revisionId: measured.revisionId, engineVersion: measured.engineVersion, excludedPlanIds, evidence: measured.evidence,
      counters: measured.counters.map(counter => ({ planId: counter.planId, found: counter.found })), pool: { conditions: batch.conditions.length },
      plans: batch.results.map(result => ({ planId: result.plan.id, samples: result.samples, shots: result.shots, turnovers: result.turnovers, retained: result.retained, stalled: result.stalled,
        byOpponent: result.byOpponent.map(item => ({ id: item.id, title: item.title, samples: item.samples, shots: item.shots, turnovers: item.turnovers })) })) };
  }
  return { revisionId: measured.revisionId, engineVersion: measured.engineVersion, excludedPlanIds, evidence: measured.evidence,
    counters: measured.counters.map(counter => ({ planId: counter.planId, found: counter.found })), pool: measured.conditions ? { conditions: measured.conditions.length } : null,
    plans: measured.results.map(result => ({ planId: result.planId, samples: result.samples, shots: result.shots, turnovers: result.turnovers, retained: result.retained, stalled: result.stalled, byOpponent: null })) };
}

export type StallStatus = 'all' | 'some' | 'none' | 'not-applicable';
export interface PlanFacts {
  planId: string; title: string; samples: number; retained: number; stalled: number; turnovers: number; shots: number;
  stall: { status: StallStatus; sentence: string | null };
  /** "Retained the ball in 24 of 48 runs; lost it in 24; no shots." Only fields the executor counted. */
  summary: string;
  byOpponent: { id: string; title: string; samples: number; shots: number; turnovers: number; sentence: string }[] | null;
  counterexample: boolean | null;
  excluded: boolean;
}
export interface StepFact { stepId: string; text: string; status: StepExecution['status']; blocker: ExecutionBlocker; started: boolean; completed: boolean }
export interface TraceFacts {
  id: string; planId: string; planTitle: string; kind: EvidenceItem['kind']; label: string;
  opponent: { id: string; title: string; reaction: number; pace: number; passError: number } | null;
  outcome: string;
  /** The first event that ended the possession, or null when the trace shows none. */
  ending: { time: number; text: string } | null;
  summary: string;
  /** Id of an earlier trace of the same option that is the very same run (same input, same events and step results), or null. */
  sameRunAs: string | null;
  steps: StepFact[];
  events: { time: number; text: string }[];
}
export type FactsStatus = 'current' | 'stale' | 'none';
export interface SimulationFacts {
  status: FactsStatus;
  /** Why no numbers are shown, when `status` is not `current`. */
  notice: string | null;
  poolSize: number | null;
  plans: PlanFacts[];
  traces: TraceFacts[];
}

const KIND_LABEL: Record<EvidenceItem['kind'], string> = { representative: 'Representative run', worst: 'Weakest run', counterexample: 'Counterexample', alternative: 'Same-condition alternative' };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const seconds = (value: number) => `${(Math.round(value * 10) / 10).toFixed(1)} s`;

/** `home #6`: team and shirt number, never the internal id. An id missing from the scene is said to be missing rather than guessed. */
export function playerLabel(session: AiSession, id: number): string {
  const player = session.scene.players.find(item => item.id === id);
  return player ? `${player.team} #${player.number}` : `an unknown player (id ${id})`;
}

/** The sentence that makes stalls visible. Counts come from the executor's `retained` and `stalled`; `stalled` is a subset of `retained`. */
export function stallFact(retained: number, stalled: number): { status: StallStatus; sentence: string | null } {
  if (retained <= 0) return { status: 'not-applicable', sentence: null };
  if (stalled >= retained) return { status: 'all', sentence: `All ${retained} retained ${retained === 1 ? 'run' : 'runs'} stalled.` };
  if (stalled > 0) return { status: 'some', sentence: `${stalled} of ${retained} retained ${retained === 1 ? 'run' : 'runs'} stalled.` };
  return { status: 'none', sentence: null };
}

const retentionSummary = (item: { samples: number; retained: number; turnovers: number; shots: number }) =>
  `Retained the ball in ${item.retained} of ${item.samples} runs; lost it in ${item.turnovers}; ${item.shots === 0 ? 'no shots' : plural(item.shots, 'shot')}.`;

const ENDING_TYPES = new Set(['tackle', 'interception', 'offside', 'block', 'save', 'out', 'incomplete', 'shot_end']);

/** One event as a sentence naming team and number. `step` events are bookkeeping and are left out. */
export function eventText(session: AiSession, event: SimEvent): string | null {
  const who = event.playerId === undefined ? null : playerLabel(session, event.playerId);
  const receiver = (() => {
    const number = /to number (\d+)/.exec(event.message)?.[1];
    const passer = event.playerId === undefined ? undefined : session.scene.players.find(item => item.id === event.playerId);
    const found = number && passer ? session.scene.players.find(item => item.team === passer.team && item.number === Number(number)) : undefined;
    return found ? `${found.team} #${found.number}` : null;
  })();
  switch (event.type) {
    case 'start': return who ? `${who} has possession` : null;
    case 'pass': return who ? `${who} passes${receiver ? ` to ${receiver}` : ''}` : null;
    case 'receive': return who ? `${who} receives the pass` : null;
    case 'arrive': return who ? `${who} reaches the target area` : null;
    case 'offside': return who ? `${who} is offside when the ball is released` : null;
    case 'shot': return who ? `${who} shoots` : null;
    case 'tackle': return who ? `${who} wins the ball` : 'The ball is won';
    case 'interception': return who ? `${who} intercepts the pass` : 'The pass is intercepted';
    case 'save': case 'block': return who ? `${who} stops the shot` : 'The shot is stopped';
    case 'out': return 'The ball leaves the pitch';
    // One event type, two causes in the executor: a pass whose receiver never made contact, or a sequence still running when the episode ended. Anything else stays neutral.
    case 'incomplete': return /intended receiver does not make contact/.test(event.message) ? 'The ball reaches the target area, but the intended receiver does not make contact' : 'The sequence did not complete';
    case 'shot_end': return 'The shot reaches the goal line';
    case 'step': return null;
    default: return null;
  }
}

const BLOCKER_TEXT: Record<ExecutionBlocker, string> = {
  none: '', guard: 'its cue was not met', 'branch-skipped': 'skipped because the step before it did not run', dependency: 'an earlier step it waits for did not complete',
  'no-ball': 'the player did not have the ball', 'has-ball': 'the player had the ball for an off-ball run', 'actor-busy': 'the player was busy with another step',
  'time-window': 'its time window closed', 'target-not-reached': 'the target was not reached', 'possession-gained': 'the ball was already won back', 'possession-lost': 'possession was lost first',
  offside: 'the receiver was offside', 'episode-ended': 'the run had already ended', 'pass-incomplete': 'the pass did not complete',
};

function stepFacts(session: AiSession, planId: string, execution: StepExecution[]): StepFact[] {
  const program = [...session.plans, ...session.opponents].find(item => item.id === planId);
  return execution.map(item => {
    const step = program?.steps.find(candidate => candidate.id === item.stepId);
    const actor = playerLabel(session, item.actorId);
    const target = step?.targetId != null ? playerLabel(session, step.targetId) : null;
    const action = item.kind === 'pass' ? `${actor} pass${target ? ` to ${target}` : ''}` : item.kind === 'mark' || item.kind === 'press' ? `${actor} ${item.kind}${target ? ` ${target}` : ''}`
      : `${actor} ${item.kind}`;
    const reason = BLOCKER_TEXT[item.blocker];
    // started: the step began (it may have moved or released the ball). completed: it finished. Neither says the whole plan worked.
    const started = item.status === 'completed' || (item.status === 'unfinished' && item.startedAt !== null);
    const text = item.status === 'completed' ? `${action}: completed`
      : item.status === 'unfinished' && started ? `${action}: started at ${seconds(item.startedAt!)}, did not finish${reason ? ` (${reason})` : ''}`
      : `${action}: ${item.status === 'skipped' ? 'did not run' : item.status === 'not-started' ? 'did not start' : 'did not finish'}${reason ? ` (${reason})` : ''}`;
    return { stepId: item.stepId, text, status: item.status, blocker: item.blocker, started, completed: item.status === 'completed' };
  });
}

function traceFacts(session: AiSession, item: EvidenceItem): TraceFacts {
  const plan = session.plans.find(candidate => candidate.id === item.planId);
  const opponent = session.opponents.find(candidate => candidate.id === item.condition.opponentId);
  const events = item.events.flatMap(event => { const text = eventText(session, event); return text ? [{ time: event.time, text }] : []; });
  const endingEvent = item.events.find(event => ENDING_TYPES.has(event.type));
  const ending = endingEvent ? { time: endingEvent.time, text: eventText(session, endingEvent) ?? endingEvent.type } : null;
  const condition: SampleCondition = item.condition;
  return { id: item.id, planId: item.planId, planTitle: plan?.title ?? item.planId, kind: item.kind, label: KIND_LABEL[item.kind],
    opponent: opponent ? { id: opponent.id, title: opponent.title, reaction: condition.reaction, pace: condition.pace, passError: condition.passError } : null,
    outcome: item.outcome, ending,
    summary: ending ? `${seconds(ending.time)}: ${ending.text}.` : item.turnover ? 'The ball was lost; the trace shows no single ending event.' : `The run ended: ${item.outcome}.`,
    sameRunAs: null, steps: stepFacts(session, item.planId, item.execution), events };
}

const runKey = (item: EvidenceItem) => JSON.stringify({ condition: item.condition, events: item.events.map(event => [event.time, event.type, event.playerId ?? null]), steps: item.execution.map(step => [step.stepId, step.status, step.blocker, step.startedAt, step.endedAt]) });

/** Builds each trace and marks one that repeats an earlier run of the same option (the weakest run is often the representative one) instead of telling it twice. */
function sameRuns(items: EvidenceItem[], build: (item: EvidenceItem) => TraceFacts): TraceFacts[] {
  const seen = new Map<string, string>();
  return items.map(item => {
    const trace = build(item);
    const key = `${item.planId}|${runKey(item)}`;
    const earlier = seen.get(key);
    if (earlier) return { ...trace, sameRunAs: earlier };
    seen.set(key, item.id);
    return trace;
  });
}

/** The facts for a session and one source of measurements. Used on the server (a live analysis) and in the page (a live analysis or the stored manifest). */
export function describeSimulation(session: AiSession, source: FactsSource): Omit<SimulationFacts, 'status' | 'notice'> {
  const plans: PlanFacts[] = session.plans.flatMap(plan => {
    const result = source.plans.find(item => item.planId === plan.id);
    if (!result) return [];
    return [{ planId: plan.id, title: plan.title, samples: result.samples, retained: result.retained, stalled: result.stalled, turnovers: result.turnovers, shots: result.shots,
      stall: stallFact(result.retained, result.stalled), summary: retentionSummary(result),
      byOpponent: result.byOpponent ? result.byOpponent.map(item => ({ ...item,
        // Per-opponent retention is not counted by the executor, so only lost balls and shots are stated.
        sentence: `${plural(item.samples, 'run')}: lost the ball in ${item.turnovers}; ${item.shots === 0 ? 'no shots' : plural(item.shots, 'shot')}.` })) : null,
      counterexample: source.counters.find(item => item.planId === plan.id)?.found ?? null, excluded: source.excludedPlanIds.includes(plan.id) }];
  });
  const order = (item: EvidenceItem) => session.plans.findIndex(plan => plan.id === item.planId) * 10 + ['representative', 'worst', 'counterexample', 'alternative'].indexOf(item.kind);
  return { poolSize: source.pool?.conditions ?? null, plans,
    traces: sameRuns(source.evidence.filter(item => session.plans.some(plan => plan.id === item.planId)).sort((a, b) => order(a) - order(b)), item => traceFacts(session, item)) };
}

/**
 * Facts for the page. They are shown only when the measurements belong to this very version of the case and to the current engine; otherwise the numbers
 * are withheld and the reason is given, so an old figure is never shown as current.
 */
export function simulationFacts(revision: CaseRevision, analysis?: CoachAnalysis): SimulationFacts {
  const measured = analysis ?? revision.evidence;
  const none = (status: FactsStatus, notice: string): SimulationFacts => ({ status, notice, poolSize: null, plans: [], traces: [] });
  if (!measured) return none('none', 'No simulation results yet. Run the tests to see how each option performs.');
  if (revision.needsProgramRefresh) return none('stale', 'The situation changed after these tests. Refresh the programs and run the tests again.');
  if (measured.engineVersion !== ENGINE_VERSION) return none('stale', 'The simulation engine changed after these tests. Run them again.');
  if (measured.revisionId !== revision.id) return none('stale', 'These results belong to another version of this case. Run the tests again.');
  return { status: 'current', notice: null, ...describeSimulation(revision.session, factsSource(measured)) };
}

/** Plain-text lines of the card, the same sentences the page shows, for tests and for the saved record of what a person saw. */
export function factsLines(facts: SimulationFacts): string[] {
  if (facts.status !== 'current') return facts.notice ? [facts.notice] : [];
  return facts.plans.flatMap(plan => [`${plan.title}: ${plan.summary}`, ...(plan.stall.sentence ? [plan.stall.sentence] : []),
    ...(plan.excluded ? ['Excluded by a coach constraint.'] : []),
    ...facts.traces.filter(trace => trace.planId === plan.planId).map(trace => `${trace.label}: ${trace.sameRunAs ? 'the same run as ' + trace.sameRunAs.split(':')[1] + '.' : trace.summary}`)]);
}
