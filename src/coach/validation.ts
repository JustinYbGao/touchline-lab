import type { AiSession } from '../ai/contracts';
import { parseSession } from '../ai/validation.ts';
import type { CaseRevision, CoachConstraint, CoachingBrief, EvidenceItem, IntakeReply, SessionPatch, TrainingPlan, TrainingResources, UpdateReply } from './contracts';
import { arr, BRIEF_SCHEMA, CONSTRAINT_SCHEMA, INTAKE_SCHEMA, RESOURCES_SCHEMA, TRAINING_SCHEMA, UPDATE_SCHEMA, validateShape } from './schema.ts';
import { assertIntakeBoardPreserved, intakeBoardFact, type IntakeBoardInput } from './intake-board.ts';

export const parseCoachSession = (raw: unknown) => parseSession(raw, 1);

export function validateConstraints(raw: unknown, session: AiSession): CoachConstraint[] {
  validateShape(raw, arr(CONSTRAINT_SCHEMA), 'constraints');
  const constraints = raw as CoachConstraint[];
  for (const c of constraints) {
    if (c.kind !== 'note' && !session.scene.players.some(p => p.id === c.playerId)) throw new Error('Constraint refers to an unknown player.');
    if (c.kind === 'avoid-action' && (c.action === null || session.scene.players.find(p => p.id === c.playerId)?.team !== 'home')) throw new Error('An action restriction needs an action and a home player. Use a note for opponent restrictions.');
    if (c.kind === 'fixed-start' && (c.x === null || c.y === null)) throw new Error('A fixed start needs coordinates.');
    if (c.kind === 'stay-behind-ball' && session.scene.players.find(p => p.id === c.playerId)?.team !== 'home') throw new Error('Behind-ball constraints currently apply to home players.');
  }
  return structuredClone(constraints);
}

export function validateResources(raw: unknown): TrainingResources {
  validateShape(raw, RESOURCES_SCHEMA, 'resources');
  return structuredClone(raw as TrainingResources);
}

export function parseIntake(raw: unknown, board?: IntakeBoardInput): Omit<IntakeReply, 'meta'> {
  // Preserve independently valid candidates instead of discarding the whole situation.
  if (raw && typeof raw === 'object' && 'session' in raw && raw.session && typeof raw.session === 'object' && 'plans' in raw.session && Array.isArray(raw.session.plans) && raw.session.plans.length <= 5) {
    const session = raw.session as AiSession;
    const accepted = session.plans.filter(plan => {
      try { parseCoachSession({ ...session, plans: [plan] }); return true; } catch { return false; }
    });
    if (accepted.length && accepted.length !== session.plans.length) {
      raw = { ...raw, session: { ...session, plans: accepted,
        limitations: [...session.limitations.slice(0, 29), `${session.plans.length - accepted.length} generated candidate(s) failed execution validation and were excluded. Only the remaining candidates can be compared.`] } };
    }
  }
  validateShape(raw, INTAKE_SCHEMA);
  const result = raw as Omit<IntakeReply, 'meta'>;
  if (result.resources !== null) validateResources(result.resources);
  if (result.session === null) {
    if (!result.questions.length) throw new Error('An incomplete situation needs a clarification question.');
    if (result.constraints.length) throw new Error('Player constraints need an established situation.');
    return result;
  }
  const session = parseCoachSession(result.session);
  if (board) {
    assertIntakeBoardPreserved(session, board);
    const fact = intakeBoardFact(board);
    if (!session.facts.includes(fact)) {
      if (session.facts.length >= 30) throw new Error('Consolidate the coach facts into at most 29 entries, preserving their meaning, to leave room for the starting-board record.');
      session.facts = [...session.facts, fact];
    }
  }
  return { ...result, session, constraints: validateConstraints(result.constraints, session) };
}

export function patchedSession(current: CaseRevision, patch: SessionPatch): AiSession {
  const session = structuredClone(current.session);
  const unique = (ids: (number | string)[], field: string) => { if (new Set(ids).size !== ids.length) throw new Error(`Duplicate ${field}.`); };
  unique(patch.players.map(p => p.id), 'player updates');
  for (const update of patch.players) {
    const player = session.scene.players.find(p => p.id === update.id);
    if (!player) throw new Error('Patch refers to an unknown player.');
    player.x = update.x; player.y = update.y;
  }
  if (patch.ball) session.scene.ball = patch.ball;
  if (patch.focusId !== null) session.scene.focusId = patch.focusId;
  for (const key of ['facts', 'assumptions'] as const) {
    unique(patch[key].map(edit => edit.index), `${key} indices`);
    for (const edit of patch[key]) {
      if (!Object.hasOwn(session[key], edit.index)) throw new Error(`Unknown ${key} index.`);
      session[key][edit.index] = edit.text;
    }
    session[key].push(...patch[key === 'facts' ? 'addFacts' : 'addAssumptions']);
  }
  for (const key of ['plans', 'opponents'] as const) {
    unique(patch[key].map(p => p.id), `${key} updates`);
    for (const plan of patch[key]) {
      const index = session[key].findIndex(p => p.id === plan.id);
      if (index < 0) throw new Error(`Patch refers to an unknown ${key} ID. Keep existing IDs.`);
      session[key][index] = plan;
    }
  }
  return parseCoachSession(session);
}

export function parseUpdate(raw: unknown, current: CaseRevision, programsOnly = false): Omit<UpdateReply, 'meta'> {
  validateShape(raw, UPDATE_SCHEMA);
  const result = raw as Omit<UpdateReply, 'meta'>;
  if (result.patch) {
    if (result.kind === 'clarification' || result.kind === 'explanation') throw new Error('An explanation cannot silently change the case.');
    const patch = result.patch;
    if (programsOnly && (patch.players.length || patch.ball || patch.focusId !== null || patch.facts.length || patch.addFacts.length || patch.assumptions.length || patch.addAssumptions.length || patch.constraints !== null)) throw new Error('Program refresh must preserve positions and facts.');
    if (programsOnly && (patch.plans.length !== current.session.plans.length || patch.opponents.length !== current.session.opponents.length)) throw new Error('Refresh every existing program, preserving IDs.');
    const session = patchedSession(current, patch);
    validateConstraints(patch.constraints ?? current.constraints, session);
  } else if (programsOnly || result.kind === 'correction' || result.kind === 'what-if') throw new Error('A correction or what-if needs an explicit patch. Use explanation or clarification when nothing changes.');
  if (result.kind === 'clarification' && !result.questions.length) throw new Error('A clarification needs a question.');
  return structuredClone(result);
}

export function validateBrief(raw: unknown, session: AiSession, evidence: EvidenceItem[], excludedPlanIds: string[] = []): CoachingBrief {
  validateShape(raw, BRIEF_SCHEMA);
  const brief = raw as CoachingBrief;
  if (brief.verdict !== 'insufficient-evidence' && !brief.recommendations.length) throw new Error('A recommendation needs at least one conditional instruction.');
  const ids = session.plans.map(p => p.id);
  if (new Set(brief.recommendations.map(r => r.planId)).size !== brief.recommendations.length) throw new Error('Duplicate recommended plan.');
  for (const r of brief.recommendations) {
    if (!ids.includes(r.planId) || (r.fallbackPlanId && !ids.includes(r.fallbackPlanId))) throw new Error('Brief refers to an unknown plan.');
    if (excludedPlanIds.includes(r.planId) || (r.fallbackPlanId && excludedPlanIds.includes(r.fallbackPlanId))) throw new Error('Do not recommend a plan that violates a coach constraint.');
    validateEvidence(r.evidenceIds, evidence);
    if (!r.evidenceIds.some(id => evidence.find(e => e.id === id)?.planId === r.planId)) throw new Error('Recommendation needs evidence for its own plan.');
  }
  return structuredClone(brief);
}

function validateEvidence(ids: string[], evidence: EvidenceItem[]) {
  const unknown = ids.filter(id => !evidence.some(e => e.id === id));
  if (unknown.length) throw new Error(`Unknown evidence ID: ${unknown.join(', ')}. Cite only the supplied simulations.`);
}

export function validateTraining(raw: unknown, session: AiSession, resources: TrainingResources, evidence: EvidenceItem[]): TrainingPlan {
  validateShape(raw, TRAINING_SCHEMA);
  const training = raw as TrainingPlan;
  validatePractice(training, session, resources, new Set(evidence.map(e => e.id)));
  const counterIds = evidence.filter(e => e.kind === 'counterexample').map(e => e.id);
  if (counterIds.length && !training.variations.some(v => v.evidenceIds.some(id => counterIds.includes(id)))) throw new Error('Use at least one verified counterexample as a source for an opponent variation.');
  return structuredClone(training);
}

export function validatePractice(training: TrainingPlan, session: AiSession, resources: TrainingResources, evidenceIds: ReadonlySet<string>) {
  const players = training.setup.players;
  if (new Set(players.map(p => p.playerId)).size !== players.length) throw new Error('Practice players must be unique.');
  if (!players.some(p => p.playerId === session.scene.focusId)) throw new Error('The focus player must participate in practice.');
  for (const p of players) {
    const original = session.scene.players.find(player => player.id === p.playerId);
    if (!original || (original.role === 'GK') !== (p.group === 'goalkeeper')) throw new Error('Use existing player IDs and goalkeeper roles.');
  }
  const focus = players.find(p => p.playerId === session.scene.focusId)!;
  if (Math.hypot(focus.x - training.setup.ball.x, focus.y - training.setup.ball.y) > 1.5) throw new Error('Start the practice ball at the focus player’s feet.');
  // These are field-coordinate constraints, not tactical recommendations. Other free-text areas remain coach-reviewed.
  const side = /\bright half\b/i.test(resources.area) ? 'right' : /\bleft half\b/i.test(resources.area) ? 'left' : null;
  if (side && [...players, training.setup.ball].some(p => side === 'right' ? p.y < 34 : p.y > 34)) throw new Error(`Place every practice player and the ball in the requested ${side} half of the pitch.`);
  if (side && new RegExp(`\\b${side === 'right' ? 'left' : 'right'} half\\b`, 'i').test(training.setup.area)) throw new Error('The practice area description contradicts the requested half.');
  if (players.filter(p => p.group === 'goalkeeper').length !== resources.goalkeepers || players.filter(p => p.group !== 'goalkeeper').length !== resources.outfieldPlayers) throw new Error('Practice must use exactly the available outfield players and goalkeepers.');
  if (training.blocks.reduce((sum, b) => sum + b.minutes, 0) > resources.minutes) throw new Error('Practice exceeds the available time.');
  for (const variation of training.variations) {
    const unknown = variation.evidenceIds.filter(id => !evidenceIds.has(id));
    if (unknown.length) throw new Error(`Unknown evidence ID: ${unknown.join(', ')}. Cite only the supplied simulations.`);
  }
  for (const category of ['observation', 'decision', 'execution']) if (!training.observations.some(o => o.category === category)) throw new Error(`Include a separate ${category} observation.`);
}
