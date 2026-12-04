import type { ModelMeta } from '../ai/contracts';
import type { CaseRevision, TrainingPlan, TrainingResources } from './contracts';

export type ScanAssessment = 'seen' | 'not-seen' | 'unknown';
export type DecisionAssessment = 'appropriate' | 'questionable' | 'unknown';
export type ExecutionAssessment = 'successful' | 'unsuccessful' | 'unknown';
export interface MomentInput {
  title: string; source: 'match' | 'training' | 'illustrative' | 'unverified'; sourceLabel: string;
  startSeconds: number | null; endSeconds: number | null;
  quote: string; cue: string; action: string; outcome: string;
  scan: ScanAssessment; decision: DecisionAssessment; execution: ExecutionAssessment;
}
export interface ObservedMoment extends MomentInput {
  id: string; status: 'draft' | 'confirmed'; revisionId: string | null;
}
export type ReconstructionOrigin = Readonly<Pick<MomentInput, 'source' | 'sourceLabel' | 'quote'> & { momentId: string }>;
export const RECONSTRUCTION_PREFIX = 'Reconstruction · ';

export function reconstructionOrigin({ id, source, sourceLabel, quote }: ObservedMoment): ReconstructionOrigin {
  return { momentId: id, source, sourceLabel, quote };
}
export interface Repetition {
  id: string; variation: number; cue: string; action: string; outcome: string; note: string;
  scan: ScanAssessment; decision: DecisionAssessment; execution: ExecutionAssessment;
  insertionOrder?: number;
}
export interface PracticeSession {
  id: string; label: string; createdAt: string; phase: 'baseline' | 'practice' | 'transfer';
  revisionId: string; engineVersion?: string; practice: TrainingPlan; resources: TrainingResources; reps: Repetition[];
}
export interface DevelopmentReview {
  headline: string; summary: string;
  hypotheses: { title: string; explanation: string; category: 'observation' | 'decision' | 'execution';
    supportIds: string[]; challengeIds: string[]; checkNext: string }[];
  trainingFocus: string[]; playerQuestion: string; limitations: string[];
}
export interface Development {
  player: string; target: string; notes: string; moments: ObservedMoment[]; sessions: PracticeSession[];
  review?: { value: DevelopmentReview; meta: ModelMeta; inputKey: string; scope?: DevelopmentReviewScope };
}
export interface AssessmentCounts { total: number; assessed: number; positive: number; unknown: number }

export const REVIEW_LIMITS = { moments: 20, reps: 40, excerpt: 240, quote: 400, label: 120, profile: 300 } as const;
export interface DevelopmentReviewInput {
  player: string; target: string; momentsTotal: number; repsTotal: number; excerpted: boolean;
  moments: Omit<ObservedMoment, 'status'>[];
  sessions: (Pick<PracticeSession, 'id' | 'label' | 'phase' | 'revisionId'> & {
    variations: (Pick<TrainingPlan['variations'][number], 'title' | 'change' | 'playerQuestion' | 'coachObservation'> & { index: number })[];
  })[];
  reps: (Omit<Repetition, 'insertionOrder' | 'note'> & { sessionId: string; number: number; note: string | null })[];
}
export interface DevelopmentReviewScope {
  momentsUsed: number; momentsTotal: number; repsUsed: number; repsTotal: number;
  excerpted: boolean; momentIds: string[]; repIds: string[];
}

export const ILLUSTRATIVE_SOURCE_LABEL = 'Illustrative winger review — not match data';
export const ILLUSTRATIVE_NOTE_PREFIX = `Fictional example (${ILLUSTRATIVE_SOURCE_LABEL}) · `;

export function emptyDevelopment(): Development {
  return { player: 'Focus player', target: 'Read the situation before choosing an action', notes: '', moments: [], sessions: [] };
}
export function changeDevelopment(value: Development, patch: Partial<Omit<Development, 'review'>>): Development {
  const { review: _review, ...rest } = value;
  return { ...rest, ...patch };
}
export function makeMoment(input: MomentInput, status: ObservedMoment['status'] = 'draft'): ObservedMoment {
  return { ...input, id: crypto.randomUUID(), status, revisionId: null };
}
export function saveMoment(value: Development, moment: ObservedMoment): Development {
  return changeDevelopment(value, { moments: value.moments.some(m => m.id === moment.id)
    ? value.moments.map(m => m.id === moment.id ? moment : m) : [...value.moments, moment] });
}
export function removeMoment(value: Development, id: string): Development {
  return changeDevelopment(value, { moments: value.moments.filter(m => m.id !== id) });
}
export function appendExtracted(value: Development, moments: MomentInput[]): Development {
  return changeDevelopment(value, { moments: [...value.moments, ...moments.map(m => makeMoment(m))] });
}
export function startPractice(value: Development, revision: CaseRevision, label: string, phase: PracticeSession['phase'] = 'practice'): Development {
  if (!revision.training) throw new Error('Generate a practice before starting a field session.');
  const session: PracticeSession = { id: crypto.randomUUID(), label: (label.trim() || revision.training.value.title).slice(0, 300),
    createdAt: new Date().toISOString(), phase, revisionId: revision.id, engineVersion: revision.training.engineVersion,
    practice: structuredClone(revision.training.value), resources: { ...revision.training.resources }, reps: [] };
  return changeDevelopment(value, { sessions: [...value.sessions, session] });
}
export function saveRepetition(value: Development, sessionId: string, rep: Repetition): Development {
  const session = value.sessions.find(s => s.id === sessionId);
  if (!session) throw new Error('Unknown field session.');
  if (!Number.isInteger(rep.variation) || rep.variation < 0 || rep.variation >= session.practice.variations.length) throw new Error('Choose a variation from this session.');
  const existing = session.reps.find(r => r.id === rep.id);
  const { insertionOrder: _order, ...fields } = rep;
  const newest = () => value.sessions.reduce((max, s) => Math.max(max, ...s.reps.map(r => r.insertionOrder ?? 0)), 0) + 1;
  const insertionOrder = existing ? existing.insertionOrder : newest();
  const saved = insertionOrder === undefined ? fields : { ...fields, insertionOrder };
  return changeDevelopment(value, { sessions: value.sessions.map(s => s.id !== sessionId ? s : { ...s,
    reps: existing ? s.reps.map(r => r.id === rep.id ? saved : r) : [...s.reps, saved] }) });
}
export function removeRepetition(value: Development, sessionId: string, repId: string): Development {
  return changeDevelopment(value, { sessions: value.sessions.map(s => s.id !== sessionId ? s : { ...s, reps: s.reps.filter(r => r.id !== repId) }) });
}
function count(values: string[], positive: string): AssessmentCounts {
  const unknown = values.filter(v => v === 'unknown').length;
  return { total: values.length, assessed: values.length - unknown, positive: values.filter(v => v === positive).length, unknown };
}
export function assessmentSummary(values: Pick<Repetition, 'scan' | 'decision' | 'execution'>[]) {
  return { total: values.length, scan: count(values.map(v => v.scan), 'seen'),
    decision: count(values.map(v => v.decision), 'appropriate'), execution: count(values.map(v => v.execution), 'successful') };
}
export function developmentEvidence(value: Development) {
  const moments = value.moments.filter(m => m.status === 'confirmed');
  return { player: value.player, target: value.target,
    moments, counts: { match: assessmentSummary(moments.filter(m => m.source === 'match')),
      training: assessmentSummary(moments.filter(m => m.source === 'training')),
      unverified: assessmentSummary(moments.filter(m => m.source === 'unverified')),
      illustrative: assessmentSummary(moments.filter(m => m.source === 'illustrative')) },
    sessions: value.sessions.map(s => ({ id: s.id, label: s.label, phase: s.phase, revisionId: s.revisionId,
      objective: s.practice.objective, variations: s.practice.variations,
      reps: s.reps.map((r, i) => ({ ...r, label: `${s.label} · Rep ${i + 1}` })), counts: assessmentSummary(s.reps) })) };
}
export function developmentKey(value: Development): string {
  // Store a compact freshness fingerprint so a review does not duplicate the notebook's evidence.
  const evidence = JSON.stringify(developmentEvidence(value));
  let first = 2166136261, second = 2246822519;
  for (let i = 0; i < evidence.length; i++) {
    const unit = evidence.charCodeAt(i);
    first = Math.imul(first ^ unit, 16777619);
    second = Math.imul(second ^ unit, 3266489917);
  }
  return `recent-1:${evidence.length}:${first >>> 0}:${second >>> 0}`;
}
export function evidenceIds(value: Development): string[] {
  return [...value.moments.filter(m => m.status === 'confirmed').map(m => m.id), ...value.sessions.flatMap(s => s.reps.map(r => r.id))];
}

export function createReviewInput(value: Development): DevelopmentReviewInput {
  const limits = REVIEW_LIMITS;
  const encoder = new TextEncoder();
  let excerpted = false;
  function excerpt(text: string, limit: number) {
    const clean = text.trim();
    let clipped = clean.slice(0, limit);
    if (/[\uD800-\uDBFF]$/.test(clipped) && /^[\uDC00-\uDFFF]/.test(clean.slice(limit))) clipped = clipped.slice(0, -1);
    const budget = limit * 3;
    if (encoder.encode(JSON.stringify(clipped)).length - 2 > budget) {
      // Escaped characters can use six bytes per code unit. Keep the longest prefix within the byte budget.
      clipped = '';
      let bytes = 0;
      for (const character of clean) {
        bytes += encoder.encode(JSON.stringify(character)).length - 2;
        if (bytes > budget || clipped.length + character.length > limit) break;
        clipped += character;
      }
    }
    if (clipped !== text) excerpted = true;
    return clipped;
  }

  const confirmed = value.moments.filter(moment => moment.status === 'confirmed');
  const allReps = value.sessions.flatMap(session => session.reps.map((rep, index) => ({ session, rep, number: index + 1 })));
  const selected = allReps.sort((a, b) => (a.rep.insertionOrder ?? 0) - (b.rep.insertionOrder ?? 0)).slice(-limits.reps);
  const chosenVariations = new Map<string, Set<number>>();
  const reps = selected.map(({ session, rep, number }) => {
    const { id, variation, scan, decision, execution } = rep;
    const used = chosenVariations.get(session.id) ?? new Set<number>();
    used.add(variation);
    chosenVariations.set(session.id, used);
    return { id, sessionId: session.id, number, variation, scan, decision, execution,
      cue: excerpt(rep.cue, limits.excerpt), action: excerpt(rep.action, limits.excerpt), outcome: excerpt(rep.outcome, limits.excerpt),
      note: excerpt(rep.note, limits.excerpt) || null };
  });
  const sessions = value.sessions.flatMap(({ id, label, phase, revisionId, practice }) => {
    const used = chosenVariations.get(id);
    if (!used) return [];
    const variations = practice.variations.flatMap((variation, index) => used.has(index) ? [{ index,
      title: excerpt(variation.title, limits.label), change: excerpt(variation.change, limits.excerpt),
      playerQuestion: excerpt(variation.playerQuestion, limits.excerpt), coachObservation: excerpt(variation.coachObservation, limits.excerpt),
    }] : []);
    return [{ id, label: excerpt(label, limits.label), phase, revisionId, variations }];
  });
  const moments = confirmed.slice(-limits.moments).map(moment => {
    const { id, source, startSeconds, endSeconds, revisionId, scan, decision, execution } = moment;
    return { id, source, startSeconds, endSeconds, revisionId, scan, decision, execution,
      title: excerpt(moment.title, limits.label), sourceLabel: excerpt(moment.sourceLabel, limits.label), quote: excerpt(moment.quote, limits.quote),
      cue: excerpt(moment.cue, limits.excerpt), action: excerpt(moment.action, limits.excerpt), outcome: excerpt(moment.outcome, limits.excerpt) };
  });
  return { player: excerpt(value.player, limits.profile), target: excerpt(value.target, limits.profile),
    momentsTotal: confirmed.length, repsTotal: allReps.length, moments, sessions, reps, excerpted };
}

export function reviewScope(input: DevelopmentReviewInput): DevelopmentReviewScope {
  return { momentsUsed: input.moments.length, momentsTotal: input.momentsTotal, repsUsed: input.reps.length, repsTotal: input.repsTotal,
    excerpted: input.excerpted, momentIds: input.moments.map(moment => moment.id), repIds: input.reps.map(rep => rep.id) };
}
export function momentPrompt(value: Development, moment: ObservedMoment, revision?: CaseRevision): string {
  const focus = revision?.session.scene.players.find(p => p.id === revision.session.scene.focusId);
  const identity = focus ? `, home shirt #${focus.number}, role ${focus.role}` : ', using the identity and role given in these observations';
  return `Reconstruct one local football decision for ${value.player}${identity}. Development target: ${value.target}.
Source: ${moment.source} / ${moment.sourceLabel}. Observation: ${moment.quote}. Visible cue: ${moment.cue}. Actual action: ${moment.action}. Observed outcome: ${moment.outcome}.
The observation does NOT provide measured tracking. Infer a plausible board and disclose every positional/defensive assumption; do not claim it is a measured reconstruction. Include the observed action as one option plus contrasting alternatives, without making a preferred answer win. Preserve what is and is not known about scanning (${moment.scan}), decision (${moment.decision}) and execution (${moment.execution}). Compare the local choice over a short episode.`;
}
function csvCell(value: string | number) {
  let text = String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export function sessionsCsv(value: Development): string {
  const rows: (string | number)[][] = [['Player', 'Target', 'Session', 'Phase', 'Date', 'Repetition', 'Variation', 'Observed cue', 'Action', 'Outcome', 'Scan', 'Decision', 'Execution', 'Note']];
  for (const s of value.sessions) s.reps.forEach((r, index) => rows.push([value.player, value.target, s.label, s.phase, s.createdAt,
    index + 1, s.practice.variations[r.variation]?.title ?? '', r.cue, r.action, r.outcome, r.scan, r.decision, r.execution, r.note]));
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}

const ILLUSTRATIVE_OBSERVATIONS = [
  ['12:14', 'Inside lane closed', 'The full-back showed #7 outside. #9 was free near the penalty spot. #7 cut inside and the shot was blocked.', 'Inside lane closed; central support free', 'Cut inside and shoot', 'Shot blocked', 'unknown', 'questionable', 'unknown'],
  ['23:08', 'A useful inside carry', 'The full-back protected the byline; the inside lane opened. #7 checked inside, carried and created a shot.', 'Byline protected; inside space open', 'Carry inside', 'Created a shot', 'seen', 'appropriate', 'successful'],
  ['38:42', 'Good choice, poor delivery', '#7 scanned and chose an available low cross to #9, but underhit the pass and the defender intercepted.', 'Receiver available; delivery lane open', 'Low cross', 'Underhit and intercepted', 'seen', 'appropriate', 'unsuccessful'],
  ['51:05', 'Support was missing', '#7 looked up. Both forwards were marked and the overlap had not arrived. He recycled to #8 and kept the ball.', 'No unmarked box target; late overlap', 'Recycle to #8', 'Possession retained', 'seen', 'appropriate', 'successful'],
  ['66:20', 'Repeated blind inside touch', 'The defender blocked the inside lane again. The coach could not see a scan. #7 cut inside before noticing the overlap and lost possession.', 'Inside covered; overlap available', 'Cut inside', 'Lost possession', 'unknown', 'questionable', 'unknown'],
  ['79:31', 'Earlier release', '#7 checked the runner before the second defender arrived, played a first-time pass down the line and the overlap reached the byline.', 'Second defender approaching; overlap starting', 'Release overlapping full-back', 'Runner reached byline', 'seen', 'appropriate', 'successful'],
] as const;
const illustrativeNoteLines = ILLUSTRATIVE_OBSERVATIONS.map(([time, , quote]) => `${time} ${quote}`);

export function isLegacyIllustrativeNoteLine(line: string): boolean {
  return illustrativeNoteLines.includes(line);
}

export function illustrativeDevelopment(): Development {
  return { ...emptyDevelopment(), player: '#7 · Right winger', target: 'Recognise when to release the ball, without removing a useful inside carry',
    notes: illustrativeNoteLines.map(line => `${ILLUSTRATIVE_NOTE_PREFIX}${line}`).join('\n'), moments: ILLUSTRATIVE_OBSERVATIONS.map(n => makeMoment({ title: n[1], source: 'illustrative', sourceLabel: ILLUSTRATIVE_SOURCE_LABEL,
      startSeconds: Number(n[0].split(':')[0]) * 60 + Number(n[0].split(':')[1]), endSeconds: null, quote: n[2], cue: n[3], action: n[4], outcome: n[5], scan: n[6], decision: n[7], execution: n[8] }, 'confirmed')) };
}
