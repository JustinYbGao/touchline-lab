import { arr, nullable, num, obj, oneOf, str, TRAINING_SCHEMA, validateShape } from './schema.ts';
import { validateResources } from './validation.ts';
import { createReviewInput, developmentEvidence, developmentKey, evidenceIds, ILLUSTRATIVE_NOTE_PREFIX, ILLUSTRATIVE_SOURCE_LABEL, isLegacyIllustrativeNoteLine, REVIEW_LIMITS, reviewScope, type Development, type DevelopmentReview, type DevelopmentReviewInput, type DevelopmentReviewScope, type MomentInput, type ReconstructionOrigin } from './development.ts';

const text = { ...str, maxLength: 4000 };
const id = { ...str, maxLength: 80 };
const assessment = {
  scan: oneOf(['seen', 'not-seen', 'unknown']), decision: oneOf(['appropriate', 'questionable', 'unknown']),
  execution: oneOf(['successful', 'unsuccessful', 'unknown']),
};
const momentFields = { title: text, source: oneOf(['match', 'training', 'illustrative', 'unverified']), sourceLabel: text,
  startSeconds: nullable(num(0, 86400)), endSeconds: nullable(num(0, 86400)), quote: text, cue: text, action: text, outcome: text, ...assessment };
export const EXTRACTION_SCHEMA = obj({ moments: arr(obj(momentFields), 1, 20) });
const momentSchema = obj({ ...momentFields, id, status: oneOf(['draft', 'confirmed']), revisionId: nullable(id) });
const reviewLabel = { ...str, maxLength: REVIEW_LIMITS.label };
const reviewExcerpt = { ...str, maxLength: REVIEW_LIMITS.excerpt };
const reviewProfile = { ...str, maxLength: REVIEW_LIMITS.profile };
const variationIndex = num(0, 4, true);
const sessionPhase = oneOf(['baseline', 'practice', 'transfer']);
const reviewInputSchema = obj({ player: reviewProfile, target: reviewProfile, excerpted: { type: 'boolean' },
  momentsTotal: num(0, 200, true), repsTotal: num(0, 1000, true),
  moments: arr(obj({ ...momentFields, id, revisionId: nullable(id), title: reviewLabel, sourceLabel: reviewLabel,
    quote: { ...str, maxLength: REVIEW_LIMITS.quote }, cue: reviewExcerpt, action: reviewExcerpt, outcome: reviewExcerpt }), 0, REVIEW_LIMITS.moments),
  sessions: arr(obj({ id, label: reviewLabel, phase: sessionPhase, revisionId: id,
    variations: arr(obj({ index: variationIndex, title: reviewLabel, change: reviewExcerpt, playerQuestion: reviewExcerpt, coachObservation: reviewExcerpt }), 1, 5) }), 0, REVIEW_LIMITS.reps),
  reps: arr(obj({ id, sessionId: id, number: num(1, 200, true), variation: variationIndex, cue: reviewExcerpt, action: reviewExcerpt, outcome: reviewExcerpt,
    note: nullable(reviewExcerpt), ...assessment }), 0, REVIEW_LIMITS.reps),
});
const reconstructionSchema = obj({ momentId: id, source: momentFields.source, sourceLabel: text, quote: text });
const concise = { ...text, maxLength: 700 };
export const DEVELOPMENT_REVIEW_SCHEMA = obj({ headline: { ...text, maxLength: 160 }, summary: concise,
  hypotheses: arr(obj({ title: { ...text, maxLength: 160 }, explanation: concise, category: oneOf(['observation', 'decision', 'execution']),
    supportIds: arr(id, 1, 12), challengeIds: arr(id, 0, 12), checkNext: concise }), 1, 3),
  trainingFocus: arr(concise, 1, 3), playerQuestion: concise, limitations: arr(concise, 1, 4) });

function timeRange(moment: Pick<MomentInput, 'startSeconds' | 'endSeconds'>) {
  if (moment.endSeconds !== null && (moment.startSeconds === null || moment.endSeconds < moment.startSeconds)) throw new Error('The end time must follow the start time.');
}

function illustrativeNoteSpans(notes: string) {
  const spans: { start: number; end: number }[] = [];
  let active: { start: number; end: number } | undefined;
  let start = 0;
  for (const line of notes.split('\n')) {
    const end = start + line.length;
    const content = line.trim();
    if (content.startsWith(ILLUSTRATIVE_NOTE_PREFIX) || isLegacyIllustrativeNoteLine(content)) {
      if (active) active.end = end;
      else {
        active = { start, end };
        spans.push(active);
      }
    } else if (content) active = undefined;
    start = end + 1;
  }
  return spans;
}

export function parseExtractedMoments(raw: unknown, notes: string): MomentInput[] {
  validateShape(raw, EXTRACTION_SCHEMA);
  const { moments } = raw as { moments: MomentInput[] };
  const spans = illustrativeNoteSpans(notes);
  for (const moment of moments) {
    timeRange(moment);
    const first = notes.indexOf(moment.quote);
    if (first < 0) throw new Error('Each source excerpt must be copied exactly from the supplied notes.');
    if (!spans.length) continue;

    const excerpt = moment.quote.trim();
    const leadingWhitespace = moment.quote.indexOf(excerpt);
    let hasIllustrativeOccurrence = false;
    let hasUnmarkedOccurrence = false;
    for (let index = first; index >= 0; index = notes.indexOf(moment.quote, index + 1)) {
      const start = index + leadingWhitespace, end = start + excerpt.length;
      const span = spans.find(span => span.start < end && span.end > start);
      if (!span) {
        hasUnmarkedOccurrence = true;
        break;
      }
      if (span.start <= start && span.end >= end) hasIllustrativeOccurrence = true;
    }
    if (hasUnmarkedOccurrence) continue;
    if (!hasIllustrativeOccurrence) throw new Error('Each excerpt must come from one source. Quote the fictional and coach notes separately.');
    if (moment.source !== 'illustrative' || moment.sourceLabel !== ILLUSTRATIVE_SOURCE_LABEL) {
      throw new Error(`Preserve the fictional observation as an illustrative source labelled "${ILLUSTRATIVE_SOURCE_LABEL}".`);
    }
  }
  return structuredClone(moments);
}
export function validateDevelopmentReview(raw: unknown, ids: string[]): DevelopmentReview {
  validateShape(raw, DEVELOPMENT_REVIEW_SCHEMA);
  const review = raw as DevelopmentReview;
  const known = new Set(ids);
  const prose = [review.headline, review.summary, review.playerQuestion, ...review.trainingFocus, ...review.limitations,
    ...review.hypotheses.flatMap(h => [h.title, h.explanation, h.checkNext])].join(' ');
  if ([...known].some(id => /^[a-f\d]{8}-/i.test(id) && prose.includes(id.slice(0, 8)))) throw new Error('Use moment titles or timestamps in prose; evidence IDs belong only in citation arrays.');
  for (const h of review.hypotheses) {
    const ids = [...h.supportIds, ...h.challengeIds];
    if (ids.some(id => !known.has(id))) throw new Error('Unknown or unconfirmed development evidence ID.');
    if (new Set(ids).size !== ids.length) throw new Error('An evidence ID cannot be duplicated or used as both support and challenge.');
  }
  return structuredClone(review);
}

export function validateReviewInput(raw: unknown): DevelopmentReviewInput {
  validateShape(raw, reviewInputSchema, 'review evidence');
  const input = raw as DevelopmentReviewInput;
  if (typeof input.excerpted !== 'boolean'
    || input.moments.length !== Math.min(input.momentsTotal, REVIEW_LIMITS.moments)
    || input.reps.length !== Math.min(input.repsTotal, REVIEW_LIMITS.reps)) throw new Error('Invalid review evidence coverage.');
  const ids = [...input.moments, ...input.sessions, ...input.reps].map(item => item.id);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate review evidence ID.');
  input.moments.forEach(timeRange);
  const sessions = new Map(input.sessions.map(session => [session.id, new Map(session.variations.map(variation => [variation.index, false]))]));
  const numbers = new Set<string>();
  for (const rep of input.reps) {
    const variations = sessions.get(rep.sessionId);
    if (!variations?.has(rep.variation)) throw new Error('Review repetition refers to a missing session or variation.');
    variations.set(rep.variation, true);
    const number = `${rep.sessionId}/${rep.number}`;
    if (numbers.has(number)) throw new Error('Duplicate review repetition number.');
    numbers.add(number);
  }
  for (const session of input.sessions) {
    const variations = sessions.get(session.id)!;
    if (variations.size !== session.variations.length || [...variations.values()].includes(false)) throw new Error('Review session has a duplicate or unused variation.');
  }
  return input;
}

export function reviewScopeMatches(raw: unknown, expected: DevelopmentReviewScope): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const fields = Object.entries(expected);
  return Object.keys(raw).length === fields.length && fields.every(([key, value]) => {
    const actual = (raw as Record<string, unknown>)[key];
    return Array.isArray(value) ? Array.isArray(actual) && actual.length === value.length && value.every((id, i) => id === actual[i]) : value === actual;
  });
}

export function validateReconstructionOrigin(raw: unknown): ReconstructionOrigin {
  validateShape(raw, reconstructionSchema, 'reconstruction source');
  return raw as ReconstructionOrigin;
}

function boundedText(value: unknown, label: string, max: number, empty = false): asserts value is string {
  if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) throw new Error(`Invalid ${label}.`);
}
function list(value: unknown, label: string, max: number): asserts value is unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error(`Invalid ${label} or too many entries (maximum ${max}).`);
}
export function validateDevelopment(raw: unknown, revisionIds?: string[]): Development {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid player development notebook.');
  const value = structuredClone(raw) as Development;
  boundedText(value.player, 'player name', 300);
  boundedText(value.target, 'development target', 300);
  boundedText(value.notes, 'observation notes', 12000, true);
  list(value.moments, 'observations', 200);
  list(value.sessions, 'sessions', 50);
  const ids = new Set<string>();
  const unique = (id: string) => {
    boundedText(id, 'evidence ID', 80);
    if (ids.has(id)) throw new Error('Duplicate evidence ID.');
    ids.add(id);
  };
  for (const moment of value.moments) {
    validateShape(moment, momentSchema); timeRange(moment); unique(moment.id);
    if (moment.revisionId && revisionIds && !revisionIds.includes(moment.revisionId)) throw new Error('Observation links to an unknown case version.');
  }
  let total = 0;
  const orders = new Set<number>();
  for (const session of value.sessions) {
    if (!session || typeof session !== 'object') throw new Error('Invalid field session.');
    unique(session.id);
    boundedText(session.label, 'session label', 300);
    boundedText(session.createdAt, 'session date', 80);
    boundedText(session.revisionId, 'session version', 80);
    if (session.engineVersion !== undefined) boundedText(session.engineVersion, 'practice engine version', 80);
    if (revisionIds && !revisionIds.includes(session.revisionId)) throw new Error('Session links to an unknown case version.');
    if (!['baseline', 'practice', 'transfer'].includes(session.phase)) throw new Error('Invalid session phase.');
    validateShape(session.practice, TRAINING_SCHEMA);
    session.resources = validateResources(session.resources);
    const setup = session.practice.setup.players;
    if (setup.length !== session.resources.outfieldPlayers + session.resources.goalkeepers
      || setup.filter(p => p.group === 'goalkeeper').length !== session.resources.goalkeepers
      || new Set(setup.map(p => p.playerId)).size !== setup.length) throw new Error('Practice snapshot does not match its player resources.');
    if (session.practice.blocks.reduce((n, b) => n + b.minutes, 0) > session.resources.minutes) throw new Error('Practice snapshot exceeds its available minutes.');
    list(session.reps, 'session repetitions', 200); total += session.reps.length;
    for (const rep of session.reps) {
      if (!rep || typeof rep !== 'object') throw new Error('Invalid repetition.');
      unique(rep.id);
      validateShape({ scan: rep.scan, decision: rep.decision, execution: rep.execution }, obj(assessment));
      for (const key of ['cue', 'action', 'outcome'] as const) boundedText(rep[key], `repetition ${key}`, 4000);
      boundedText(rep.note, 'repetition note', 4000, true);
      if (!Number.isInteger(rep.variation) || rep.variation < 0 || rep.variation >= session.practice.variations.length) throw new Error('Repetition refers to an unknown practice variation.');
      if (rep.insertionOrder !== undefined) {
        if (!Number.isSafeInteger(rep.insertionOrder) || rep.insertionOrder < 1 || orders.has(rep.insertionOrder)) throw new Error('Invalid repetition insertion order.');
        orders.add(rep.insertionOrder);
      }
    }
  }
  if (total > 1000) throw new Error('This notebook exceeds 1000 repetitions. Export it and start a new case.');
  if (value.review) {
    const hasScope = value.review.scope !== undefined;
    const key = hasScope ? developmentKey(value) : JSON.stringify(developmentEvidence(value));
    const scope = hasScope && value.review.inputKey === key ? reviewScope(createReviewInput(value)) : undefined;
    if (value.review.inputKey !== key || (scope && !reviewScopeMatches(value.review.scope, scope))) delete value.review;
    else {
      value.review.value = validateDevelopmentReview(value.review.value, scope ? [...scope.momentIds, ...scope.repIds] : evidenceIds(value));
      const meta = value.review.meta;
      if (!meta || typeof meta !== 'object') throw new Error('Missing development model provenance.');
      for (const key of ['provider', 'model', 'generatedAt', 'requestId'] as const) boundedText(meta[key], 'model provenance', 300);
      if (!Number.isFinite(meta.elapsedMs) || meta.elapsedMs < 0) throw new Error('Invalid model elapsed time.');
    }
  }
  return value;
}
