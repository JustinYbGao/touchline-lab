import type { Frame, Point, Scenario, SimEvent } from '../domain';

export const ENGINE_VERSION = 'touchline-program-executor-v5';

export type Primitive = 'move' | 'carry' | 'pass' | 'shoot' | 'press' | 'mark' | 'hold';
export type Guard = 'always' | 'opponent_near' | 'opponent_far' | 'lane_open' | 'lane_blocked';
export interface Step {
  id: string; actorId: number; kind: Primitive; target: Point;
  targetId: number | null; start: number; end: number; after: string | null;
  condition: Guard; radius: number;
}
export interface TacticalPlan { id: string; title: string; summary: string; steps: Step[] }
export interface AiSession {
  title: string; brief: string; facts: string[]; assumptions: string[]; limitations: string[];
  objective: 'chance' | 'retain'; scene: Scenario;
  plans: TacticalPlan[]; opponents: TacticalPlan[];
}
export interface SampleCondition { opponentId: string; reaction: number; pace: number; passError: number; seed: number }
export type ExecutionBlocker = 'none' | 'dependency' | 'no-ball' | 'has-ball' | 'guard' | 'branch-skipped' | 'actor-busy' | 'time-window'
  | 'target-not-reached' | 'possession-gained' | 'possession-lost' | 'offside' | 'episode-ended' | 'pass-incomplete';
export interface StepExecution {
  stepId: string; actorId: number; kind: Primitive; status: 'completed' | 'not-started' | 'unfinished' | 'skipped';
  startedAt: number | null; endedAt: number | null; blocker: ExecutionBlocker;
  /** A completed hold whose actor had possession when the step started. */
  possessionHold?: true;
}
export interface Rollout {
  frames: Frame[]; events: SimEvent[]; outcome: 'shot' | 'retained' | 'intercepted' | 'out' | 'incomplete';
  quality: number; turnover: boolean; retained: boolean; progress: number;
  utility: number; duration: number;
  execution: StepExecution[];
}
export interface PlanResult {
  plan: TacticalPlan; samples: number; shots: number; turnovers: number; retained: number; score: number;
  byOpponent: {id: string; title: string; samples: number; shots: number; turnovers: number; score: number}[];
  example: Rollout; worst: Rollout;
  exampleCondition: SampleCondition; worstCondition: SampleCondition;
  stalled: number; actionStarts: number; actionOpportunities: number; actionCompletions: number; actionBlocks: number;
}
export interface BatchOptions { seed: number; samplesPerOpponent: number }
export interface BatchResult { results: PlanResult[]; conditions: SampleCondition[]; runs: number; seed: number; elapsedMs: number }
export interface CounterEvidence {
  found: boolean; planId: string; baseline: Rollout | null; failure: Rollout | null;
  alternative: Rollout | null; alternativePlanId: string | null; condition: SampleCondition | null;
  changes: string[]; numRuns: number; numShrinks: number; seed: number; path: string | null; message: string;
}
export interface AiRevision { plan: TacticalPlan; changes: string[]; explanation: string }
export interface ModelUsage {
  inputTokens: number; outputTokens: number; cachedInputTokens: number; reasoningTokens: number; requests: number;
}
/** One provider attempt of a task. `correction` is why the attempt was not used (absent for the accepted one). Optional: older cases have none. */
export interface ModelAttempt {
  mode: 'reasoning' | 'fast'; ms: number; finishReason?: string;
  correction?: 'truncated' | 'invalid-json' | 'schema' | 'constraint' | 'execution';
}
export interface ModelMeta {
  provider: string; model: string; generatedAt: string; elapsedMs: number; requestId: string; usage?: ModelUsage;
  /** The attempts behind this result, in order. At most two: the first and the one correction. */
  attempts?: ModelAttempt[];
}
