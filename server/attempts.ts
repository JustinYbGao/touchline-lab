import type { ModelAttempt } from '../src/ai/contracts';
import { ExecutionError } from '../src/ai/diagnostics.ts';
import type { CallTrace } from './deepseek.ts';
import type { TaskKind, ThinkingMode } from './policy.ts';

export type CorrectionReason = NonNullable<ModelAttempt['correction']>;

/**
 * Why a completion was discarded, as one of a few fixed categories. Truncation, unusable JSON and a proven execution error are certain
 * (they come from the provider's finish reason, the parser and the `ExecutionError` type). Constraint and schema are told apart by the
 * validators' own wording, so a new validator message that names neither falls under `schema`.
 */
export function classifyFailure(error: unknown, trace?: CallTrace): CorrectionReason {
  if (trace?.contentFailure === 'truncated') return 'truncated';
  if (trace?.contentFailure) return 'invalid-json';
  if (error instanceof ExecutionError) return 'execution';
  return /constraint/i.test((error as Error)?.message ?? '') ? 'constraint' : 'schema';
}

/** One line per provider attempt. Counts, categories, times and ids only: never a prompt, a model reply, reasoning text or a credential. */
export interface AttemptLog {
  event: 'model-attempt';
  at: string;
  requestId: string;
  task: TaskKind;
  attempt: number;
  model: string;
  /** What was requested. `thinking` is "enabled" (with `effort`) or "disabled". */
  mode: ThinkingMode;
  thinking: 'enabled' | 'disabled';
  effort?: 'low';
  outcome: CallTrace['outcome'];
  httpStatus?: number;
  finishReason?: string;
  headersMs?: number;
  bodyMs?: number;
  providerMs: number;
  validationMs?: number;
  parsed: boolean;
  validated: boolean;
  correction?: CorrectionReason;
  /** The program and step of a proven execution defect. */
  locations?: { planId: string; stepId: string }[];
  receipt: 'usage' | 'unreceipted' | 'none';
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
}
