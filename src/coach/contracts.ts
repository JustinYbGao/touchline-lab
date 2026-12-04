import type { AiSession, BatchResult, CounterEvidence, ModelMeta, Primitive, SampleCondition, StepExecution, TacticalPlan } from '../ai/contracts';
import type { Point, SimEvent } from '../domain';
import type { Development, ReconstructionOrigin } from './development';

export { ENGINE_VERSION } from '../ai/contracts.ts';
export type Purpose = 'match-preparation' | 'half-time-adjustment';
export interface CoachConstraint {
  kind: 'stay-behind-ball' | 'avoid-action' | 'fixed-start' | 'note';
  playerId: number | null; action: Primitive | null; x: number | null; y: number | null; text: string;
}
export interface TrainingResources { outfieldPlayers: number; goalkeepers: number; minutes: number; area: string }
export interface SessionPatch {
  players: { id: number; x: number; y: number }[];
  ball: Point | null; focusId: number | null;
  facts: { index: number; text: string }[]; addFacts: string[];
  assumptions: { index: number; text: string }[]; addAssumptions: string[];
  plans: TacticalPlan[]; opponents: TacticalPlan[];
  constraints: CoachConstraint[] | null;
}
export interface IntakeReply {
  message: string; questions: string[]; session: AiSession | null; constraints: CoachConstraint[]; resources: TrainingResources | null; meta: ModelMeta;
}
export interface UpdateReply {
  kind: 'correction' | 'what-if' | 'explanation' | 'clarification';
  message: string; questions: string[]; patch: SessionPatch | null; meta: ModelMeta;
}
export interface CoachingBrief {
  headline: string; verdict: 'recommendation' | 'conditional' | 'insufficient-evidence'; summary: string;
  recommendations: {
    planId: string; instruction: string; when: string[]; watchFor: string[]; avoidWhen: string[];
    tradeoff: string; fallbackPlanId: string | null; evidenceIds: string[];
  }[];
  questions: string[];
}
export interface TrainingPlan {
  title: string; objective: string;
  setup: {
    area: string; equipment: string[]; ball: Point;
    players: { playerId: number; group: 'attack' | 'defence' | 'neutral' | 'goalkeeper'; role: string; x: number; y: number }[];
  };
  blocks: { title: string; minutes: number; organization: string; instructions: string[]; coachCues: string[]; endCondition: string; reset: string }[];
  variations: { title: string; change: string; playerQuestion: string; coachObservation: string; evidenceIds: string[] }[];
  observations: { category: 'observation' | 'decision' | 'execution'; prompt: string }[];
}
export interface RecordWithMeta<T> { value: T; meta: ModelMeta; engineVersion: string }
/** Explicit replay of one verified failing input against a revised plan. Passing is one check, not proof of safety. */
export interface RevisionRetest {
  sourceRevisionId: string;
  originalPlanId: string;
  revisedPlanId: string;
  engineVersion: string;
  condition: SampleCondition;
  originalUtility: number;
  revisedUtility: number;
  /** Strongest qualifying comparator from the original verified counterexample, frozen before the revision. */
  referenceUtility: number;
  referenceKind: 'baseline' | 'alternative';
  threshold: number;
  outcome: 'still-fails' | 'passes-original-check' | 'invalid';
  violations: string[];
}
export interface CaseRevision {
  id: string; parentId: string | null; kind: 'initial' | 'correction' | 'what-if' | 'manual' | 'revision';
  label: string; createdAt: string; session: AiSession; constraints: CoachConstraint[];
  changes: string[]; needsProgramRefresh: boolean; savedExample: boolean;
  meta?: ModelMeta; brief?: RecordWithMeta<CoachingBrief>;
  evidence?: EvidenceManifest;
  training?: RecordWithMeta<TrainingPlan> & { resources: TrainingResources; coachNote?: string; reviewed?: boolean };
  coachNote?: string; reviewed?: boolean;
  sourceMomentId?: string;
  reconstruction?: ReconstructionOrigin;
  retest?: RevisionRetest;
}
export interface CoachMessage { id: string; role: 'coach' | 'assistant'; text: string; revisionId: string | null }
export interface CoachCase {
  id: string; title: string; purpose: Purpose; prompt: string; createdAt: string; updatedAt: string;
  activeRevisionId: string; revisions: CaseRevision[]; messages: CoachMessage[]; resources: TrainingResources;
  development?: Development;
}
export interface EvidenceItem {
  id: string; planId: string; kind: 'representative' | 'worst' | 'counterexample' | 'alternative';
  title: string; condition: SampleCondition; outcome: string; utility: number; turnover: boolean;
  time: number; events: SimEvent[];
  execution: StepExecution[];
}
export interface CoachAnalysis {
  revisionId: string; engineVersion: string; batch: BatchResult; counters: CounterEvidence[];
  evidence: EvidenceItem[];
  violations: { planId: string; constraint: string; condition: SampleCondition | null; time: number | null }[];
}
export interface EvidenceManifest {
  revisionId: string; engineVersion: string; seed: number; conditions: SampleCondition[];
  search: { maxChecksPerPlan: number; minUtilityDifference: number };
  evidence: EvidenceItem[]; violations: CoachAnalysis['violations'];
  results: { planId: string; samples: number; shots: number; turnovers: number; retained: number; score: number; stalled: number;
    actionStarts: number; actionOpportunities: number; actionCompletions?: number; actionBlocks?: number }[];
  counters: { planId: string; found: boolean; numRuns: number; numShrinks: number; seed: number; path: string | null }[];
}
export const DEFAULT_RESOURCES: TrainingResources = { outfieldPlayers: 8, goalkeepers: 1, minutes: 15, area: 'Right half of the pitch' };
