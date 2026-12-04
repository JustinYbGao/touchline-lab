export type Team = 'home' | 'away';
export type ActionKind = 'cross' | 'cutin' | 'cutback' | 'recycle';
export type DefenseMode = 'press' | 'protect' | 'track';

export interface Point {
  x: number;
  y: number;
}

export interface Player extends Point {
  id: number;
  number: number;
  team: Team;
  role: string;
  vx?: number;
  vy?: number;
}

export interface Scenario {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  source: 'synthetic' | 'metrica';
  sourceLabel: string;
  sourceUrl?: string;
  players: Player[];
  ball: Point;
  focusId: number;
  minute: string;
  score: string;
  insight: string;
}

export interface Plan {
  id: string;
  kind: ActionKind;
  label: string;
  description: string;
  target: Point;
  receiverId?: number;
  release: number;
}

export interface Condition {
  mode: DefenseMode;
  reaction: number;
  cover: number;
  marking: number;
  seed: number;
}

export interface Frame {
  time: number;
  players: Player[];
  ball: Point;
  ownerId: number | null;
}

export interface SimEvent {
  time: number;
  type: string;
  message: string;
  playerId?: number;
}

export interface Simulation {
  frames: Frame[];
  events: SimEvent[];
  outcome: 'shot' | 'received' | 'intercepted' | 'out' | 'incomplete';
  quality: number;
  retained: boolean;
  progress: number;
  turnover: boolean;
  duration: number;
  condition: Condition;
}

export interface AnalysisOptions {
  objective: 'chance' | 'retain';
  holdFullback: boolean;
  allowedActions: ActionKind[];
  seed: number;
  samplesPerMode: number;
}

export interface Recommendation {
  plan: Plan;
  samples: number;
  shots: number;
  turnovers: number;
  completed: number;
  quality: number;
  robustness: number;
  score: number;
  byMode: { mode: DefenseMode; samples: number; shots: number; turnovers: number; quality: number }[];
  example: Simulation;
  worst: Simulation;
  reason: string;
  caveat: string;
}

export interface AnalysisResult {
  recommendations: Recommendation[];
  all: Recommendation[];
  totalRuns: number;
  elapsedMs: number;
  seed: number;
}

export interface Counterexample {
  found: boolean;
  original: Scenario;
  variant?: Scenario;
  selected?: Simulation;
  alternative?: Simulation;
  alternativePlan?: Plan;
  changes: string[];
  numRuns: number;
  numShrinks: number;
  seed: number;
  path?: string;
  message: string;
}

export const DEFAULT_OPTIONS: AnalysisOptions = {
  objective: 'chance',
  holdFullback: true,
  allowedActions: ['cross', 'cutin', 'cutback', 'recycle'],
  seed: 20261116,
  samplesPerMode: 32,
};

export const ACTION_LABELS: Record<ActionKind, string> = {
  cross: 'Low cross',
  cutin: 'Cut inside and shoot',
  cutback: 'Cutback',
  recycle: 'Recycle possession',
};

export const MODE_LABELS: Record<DefenseMode, string> = {
  press: 'Active press',
  protect: 'Protect the box',
  track: 'Track receivers',
};
