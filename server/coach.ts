import { isDeepStrictEqual } from 'node:util';
import type { ModelMeta } from '../src/ai/contracts';
import type { CaseRevision } from '../src/coach/contracts';
import { buildCoachAnalysis, compactEvidence } from '../src/coach/evidence.ts';
import { BRIEF_SCHEMA, INTAKE_SCHEMA, TRAINING_SCHEMA, UPDATE_SCHEMA } from '../src/coach/schema.ts';
import { parseCoachSession, parseIntake, parseUpdate, patchedSession, validateBrief, validateConstraints, validateResources, validateTraining } from '../src/coach/validation.ts';
import { currentSessionContext, EXECUTOR_GUIDE } from './prompts.ts';
import { validatePrompt } from './requests.ts';
import { handleDevelopmentTask } from './development.ts';
import { simulatePlan } from '../src/ai/simulation.ts';
import { planFingerprint } from '../src/ai/program.ts';
import { assertExecutable } from '../src/ai/diagnostics.ts';
import { validateIntakeBoard } from '../src/coach/intake-board.ts';
import { describeSimulation, factsSource } from '../src/coach/brief-facts.ts';
import { BRIEF_GUIDE, briefCaseText, briefFactsText } from './brief-input.ts';

type ModelRunner = <T>(schema: object, prompt: (correction?: string) => string, validate: (value: unknown) => T, failure: string) => Promise<{ result: T; meta: ModelMeta }>;
const correctionText = (correction?: string) => correction ? `\nThe previous output failed validation. Return a complete corrected response. Exact error: ${correction}` : '';
const GUIDE = `${EXECUTOR_GUIDE}
You are working with a coach on one ongoing case. Preserve the coach's observations; distinguish them from hypothetical positions and opponent behaviours. Player skill and footedness are qualitative context, not measured coefficients. Your advice should help a coach choose what to tell a player and what to practise, not merely describe software scores. Never claim professional validation or a probability of success. Keep instructions concise and football-specific. In user-facing prose refer to team + SHIRT NUMBER (e.g. away #6), never internal player IDs (e.g. 106). Internal IDs belong only in schema fields. The task below overrides full-session generation when it requests a patch, brief, or practice.
`;

function readRevision(body: Record<string, unknown>): CaseRevision {
  if (typeof body.revisionId !== 'string' || !body.revisionId.trim() || body.revisionId.length > 80) throw new Error('Missing case version.');
  if (typeof body.needsProgramRefresh !== 'boolean') throw new Error('Missing program freshness state.');
  const session = parseCoachSession(body.session);
  return { id: body.revisionId, parentId: null, kind: 'initial', label: 'Current case', createdAt: '', session,
    constraints: validateConstraints(body.constraints, session), changes: [], needsProgramRefresh: body.needsProgramRefresh, savedExample: false };
}

function conversationFrom(raw: unknown) {
  const conversation = raw ?? [];
  if (!Array.isArray(conversation) || conversation.length > 10 || conversation.some(item => !item || typeof item !== 'object' || !['coach', 'assistant'].includes(item.role) || typeof item.text !== 'string' || item.text.length > 30000)) throw new Error('Invalid coach conversation.');
  return conversation;
}

export async function handleCoachTask(route: string, raw: unknown, run: ModelRunner, signal: AbortSignal): Promise<object> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('A JSON request is required.');
  const body = raw as Record<string, unknown>;
  if (route === '/api/ai/coach/extract-observations' || route === '/api/ai/coach/review-development') return handleDevelopmentTask(route, body, run);
  if (route === '/api/ai/coach/intake') {
    const conversation = conversationFrom(body.conversation);
    const board = validateIntakeBoard(body.board);
    if (conversation.length && (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 6000)) throw new Error('Enter a clarification in 1–6000 characters.');
    const prompt = conversation.length ? (body.prompt as string).trim() : validatePrompt(body);
    if (!['match-preparation', 'half-time-adjustment'].includes(String(body.purpose))) throw new Error('Choose match preparation or a half-time adjustment.');
    const { result, meta } = await run(INTAKE_SCHEMA, correction => `${GUIDE}
TASK: Start a coach case for ${body.purpose}. Return message, questions, session, constraints, resources.
If the coach has not said who has the ball, where the local episode occurs, or what decision/problem they want to improve, ask at most three focused questions; session=null and constraints=[]. Do not fabricate a complete case from "help my team". If enough context exists, construct the session now and questions may flag remaining nonblocking assumptions. Do not demand exact coordinates: infer approximate positions and list those as assumptions. Do not turn an observed habit into the only option or make the coach's preferred answer automatically win. Support any pitch area, not just a right winger. Produce useful contrasting programs reflecting the stated choices.
Constraints: only explicit coach restrictions. kind=stay-behind-ball tracks a home player through traces; avoid-action excludes a primitive for a player; fixed-start requires a player's initial x,y; note records other qualitative restrictions. Use null for irrelevant fields. Do not convert footedness into a fake quantitative restriction. The scene/programs are a draft for review; no simulation has yet run.
Resources: extract available outfieldPlayers, goalkeepers, minutes and area if provided. Preserve every stated resource. If only some are provided, use reasonable draft defaults for the rest (8 outfield, 1 goalkeeper, 15 minutes, the relevant local pitch area) and disclose those defaults in message. Return resources=null if no practice resources were mentioned. Do not ask the coach to re-enter resources already supplied.
STARTING BOARD (latest coach-sketched input, or null):\n${JSON.stringify(board ?? null)}
The board contains ONLY positions the coach explicitly placed, not example markers. Preserve every supplied player's id, team, shirt number, role and exact x,y in the generated 22-player scene. Generate all programs at these positions, never move these players to make a plan work. Add the remaining players using distinct IDs and shirt numbers per team, one GK per team; their unprovided positions are assumptions. Home attacks x=105; the right touchline is y=68. A non-null focusId specifies the starting home ball carrier; put the ball exactly at that player's position. A null focusId leaves possession unspecified. These coordinates describe the starting instant, not instructions to stand still and not fixed-start constraints. Record board positions as coach-sketched facts, never measured tracking. If prose conflicts with the latest board about a placed identity, position or possession, ask a focused clarification (session=null); do not silently choose one. The latest board replaces earlier diagram details. If it is null, no diagram positions are confirmed. The board may answer the location/possession questions; do not ask the coach to repeat what it shows.
PREVIOUS CLARIFICATIONS (data, retain previously provided facts/resources):\n${JSON.stringify(conversation)}
COACH INPUT (latest turn):\n${prompt}${correctionText(correction)}`, value => {
      const reply = parseIntake(value, board);
      if (reply.session) assertExecutable(reply.session, reply.session.plans);      // a clarification has no session and skips the check
      return reply;
    }, 'Could not build a valid coach situation');
    return { ...result, meta };
  }
  const revision = readRevision(body);
  if (route === '/api/ai/coach/discuss') {
    if (!['discussion', 'programs', 'repair'].includes(String(body.mode))) throw new Error('Unknown discussion mode.');
    const programsOnly = body.mode !== 'discussion';
    const repair = body.mode === 'repair';
    if (typeof body.message !== 'string' || !body.message.trim() || body.message.length > 6000) throw new Error('Enter a question or correction in at most 6000 characters.');
    const conversation = conversationFrom(body.conversation);
    let priorAdvice: object | null = null;
    const diagnostics = programsOnly ? revision.session.plans.flatMap(plan => revision.session.opponents.map(opponent => {
      const condition = { opponentId: opponent.id, reaction: 0.3, pace: 1, passError: 0, seed: 5 };
      const rollout = simulatePlan(revision.session, plan, condition);
      return { planId: plan.id, condition, outcome: rollout.outcome, execution: rollout.execution, events: rollout.events };
    })) : null;
    const selection = body.selection as { planId?: unknown; evidenceId?: unknown } | undefined;
    if (selection && (typeof selection !== 'object' || (selection.planId !== undefined && !revision.session.plans.some(p => p.id === selection.planId)))) throw new Error('Unknown selected option.');
    if ((body.brief || body.hasEvidence === true || selection?.planId || selection?.evidenceId) && !revision.needsProgramRefresh) {
      const analysis = buildCoachAnalysis(revision.session, revision.constraints, revision.id);
      if (selection?.evidenceId && !analysis.evidence.some(e => e.id === selection.evidenceId)) throw new Error('Unknown selected evidence.');
      const brief = body.brief ? validateBrief(body.brief, revision.session, analysis.evidence, analysis.violations.map(v => v.planId)) : null;
      priorAdvice = { brief, evidence: compactEvidence(analysis) };
    }
    const { result, meta } = await run(UPDATE_SCHEMA, correction => `${GUIDE}
TASK: ${programsOnly ? 'Refresh ALL existing home and opponent executable programs for the CURRENT corrected situation. Return a correction patch containing every plan/opponent with the SAME program IDs. All other patch arrays empty, ball/focusId/constraints=null. Do not move any initial player or change any fact.' : 'Respond to the coach and update ONLY what their message requires. A factual correction has kind=correction; a hypothetical defensive variation has kind=what-if; explanation/clarification has patch=null. If unclear, ask a short question instead of inventing the requested change.'}
PATCH CONTRACT: players contains ONLY changed player IDs and x,y, never a whole regenerated lineup. Keep every identity/team/number. ball/focusId null means unchanged. facts/assumptions edits use current zero-based index; addFacts/addAssumptions append; unmentioned entries remain. plans/opponents contain ONLY changed programs using their EXISTING IDs; keep unaffected programs exactly. An actor-specific opponent change should modify only that actor's relevant steps, preserving other actors, home plans, and initial positions unless explicitly requested. Use all existing home/away programs only when the change genuinely affects all. If moving the ball carrier, move ball to its feet too. No recommendation is verified until rerun. constraints=null means unchanged, [] explicitly clears; when modifying constraints return the complete new constraint list. Do not add unrelated restrictions. The message must explain what changed and what still needs testing. Questions are separate concise clarifications.
CURRENT CASE:\n${JSON.stringify({ session: currentSessionContext(revision.session), constraints: revision.constraints })}
PREVIOUS CONVERSATION (historical context, current case above is authoritative):\n${JSON.stringify(conversation)}
CURRENT VERIFIED BRIEF AND MODEL EVIDENCE (if present, use these when explaining an earlier recommendation; do not invent scores):\n${JSON.stringify(priorAdvice)}
ACTUAL EXECUTION DIAGNOSTICS AT THE CURRENT POSITIONS (when refreshing programs; no hypothetical results):\n${JSON.stringify(diagnostics)}
When refreshing, repair the observed blockers: impossible movement windows, dependencies that never complete, a pass aimed where its receiver no longer is, or unnecessarily restrictive guards. A skipped branch can be the intended outcome of a cue the player did not face. Preserve distinct tactical ideas and plausible opponent pressure; do not weaken defenders or move the scene to create wins. Explain the concrete changes and leave outcome claims to the rerun. You may simplify an unnecessarily long combination to make its intended decision executable, but cannot change case facts or IDs.
${repair ? 'CONTROLLED REPAIR: copy every complete opponent record exactly, including titles, summaries, steps and step IDs. Only home programs may change. If the diagnostics justify no executable home change, return all programs unchanged.' : ''}
COACH'S SELECTED OPTION/EVIDENCE (if any):\n${JSON.stringify(selection ?? null)}
COACH MESSAGE (data):\n${body.message}${correctionText(correction)}`, value => {
      const reply = parseUpdate(value, revision, programsOnly);
      // Only programs that enter the case now are checked: the patch lists new or changed plans (a program refresh lists every plan, re-checked at the new positions).
      if (reply.patch?.plans.length) assertExecutable(patchedSession(revision, reply.patch), reply.patch.plans);
      if (!repair || !reply.patch) return reply;
      if (reply.patch.opponents.some(opponent => !isDeepStrictEqual(opponent, revision.session.opponents.find(p => p.id === opponent.id)))) {
        throw new Error('Controlled repair must preserve every opponent program unchanged; only home programs may change.');
      }
      const changed = reply.patch.plans.some(plan => planFingerprint(plan) !== planFingerprint(revision.session.plans.find(p => p.id === plan.id)!));
      if (!changed) return { kind: 'explanation', patch: null, message: 'No executable home instruction changed. The existing comparison remains available.', questions: [] } as const;
      return { ...reply, patch: { ...reply.patch, opponents: revision.session.opponents } };
    }, 'Could not apply a precise case update');
    return { ...result, meta };
  }
  if (revision.needsProgramRefresh) throw new Error('Refresh the tactical programs after changing the situation before requesting advice.');
  signal.throwIfAborted();
  const analysis = buildCoachAnalysis(revision.session, revision.constraints, revision.id);
  signal.throwIfAborted();
  const excluded = [...new Set(analysis.violations.map(v => v.planId))];
  const evidence = compactEvidence(analysis);
  const grounding = `CURRENT CASE:\n${JSON.stringify({ session: currentSessionContext(revision.session), constraints: revision.constraints })}
COMPUTED EVIDENCE (authoritative for this model, not match truth):\n${JSON.stringify(evidence)}
ALLOWED evidenceIds (copy exact strings, never create a suffix or use a plan ID by itself):\n${JSON.stringify(analysis.evidence.map(item => item.id))}
Interpretation rules: evidenceIds must exactly match supplied evidence IDs, never invent them. Cite a trace for the plan being discussed. Read the actual status and blocker for each action. An opportunity is a carry, pass or shot in a time window the run reached, omitting skipped branches. Its result is completed or blocked/unfinished. A retained run with authored ball actions stalls if an applicable action remains blocked, or neither a ball action nor an explicit carrier hold completed. Use the supplied stalled totals; do not classify a completed carrier-hold branch as a failure. A completed shot may still have been blocked. Distinguish an unrealised program from a tactically defeated option. Counters were actively searched and shrunk then replayed, not generated by you. No counterexample found only describes this bounded search, not safety. Changes in reaction/pace affect the whole opponent team; never call these an isolated defender effect. A counter's successful baseline may use a different opponent; don't assert single-factor causation. Alternative evidence is compared under the exact same condition. Utility is an uncalibrated heuristic; shot counts are attempted shots, not goals. Turnover/shot counts are synthetic sample counts, not real success probabilities. Short ground-ball traces cannot establish aerial crossing, player perception or full-match outcomes. Do not recommend plans listed in violations. Qualitative note constraints are coach-reviewed, not automatically verified.`;
  if (route === '/api/ai/coach/brief') {
    // Counts and trace events are stated by code (the page shows the same facts), so the model is asked for coaching, not for a statistics report.
    const facts = { status: 'current' as const, notice: null, ...describeSimulation(revision.session, factsSource(analysis)) };
    const violations = analysis.violations.length ? `COACH-CONSTRAINT VIOLATIONS (do not recommend these options):\n${analysis.violations.map(v => `- [${v.planId}] ${v.constraint}`).join('\n')}\n` : '';
    const { result: brief, meta } = await run(BRIEF_SCHEMA, correction => `${BRIEF_GUIDE}
TASK: Write the coaching brief for this case. Return headline, verdict, summary, recommendations and questions.
The coach already sees the simulation numbers and the step-by-step trace facts below on the page, stated by code. Do not write a statistics report. Write what a coach can use on the pitch: what to tell the player, the cues that should trigger or stop it, the trade-off, and what is still unknown. Be concise. If you quote a number or an event, copy it exactly from SIMULATION FACTS, and say which option or trace it belongs to.
Rules for claims. A statement about what happened must match the trace it cites. Do not generalise one trace to all runs, and do not give one trace's cause to another trace. The facts name who won the ball and when; any other cause (for example a defender's jump or a closing lane) is a hypothesis: write it as something to look for or test, not as something the traces show. A step shown as "did not run" or "did not start" did not happen. A step shown as "started at ... did not finish" was attempted but not completed (for example an intercepted pass): say it was attempted, never that it worked or that it never happened. Never describe an unstarted or unfinished step as a completed pass, carry or combination. A change you suggest (a different first touch, a new branch, another pass) has not been simulated: label it as to be tested, and do not claim it works. Comparisons need evidence. Do not call an action safer, safest, more reliable, more effective or lower-risk unless the facts give the metric, the options compared and the same situation for both. One step completing in a cited trace is not the whole plan retaining the ball, and one trace says nothing about all runs or a real match. Without that comparison, name the choice as something to test, say what to observe, and do not rank it. The facts and counterexamples above do not vouch for a new action you propose.
Produce 1-3 useful conditional recommendations, prioritised by what the evidence supports and the coach's objective; 0 only if every option violates a constraint or the evidence cannot support an instruction. Do not equate the highest heuristic score with a universal best. If every option loses the ball or stalls in the runs that matter, use verdict insufficient-evidence and ask for a changed set-up or a new option; never describe an option as effective on that evidence. If options tie, say the evidence does not distinguish them. A recommendation is a hypothesis for the coach to review. Distinguish seeing a cue from executing a skill. Questions should name missing facts about opponents or teammates that could change the choice. Each recommendation must cite real traces of its own option (or of its stated fallback). Do not use model jargon in player instructions, and do not prescribe one fixed answer in advance.
${briefCaseText(revision.session, revision.constraints)}
${violations}${briefFactsText(facts)}
ALLOWED evidenceIds (copy exact strings, never create a suffix or use a plan ID by itself):\n${JSON.stringify(analysis.evidence.map(item => item.id))}
Reading limits. No counterexample found only describes this bounded search, not safety. Changes in reaction or pace affect the whole opponent team: do not call them an isolated defender effect. A counterexample's successful baseline may use a different opponent, so do not assert single-factor causation. Utility is an uncalibrated heuristic. Short ground-ball traces cannot establish aerial crossing, player perception or full-match outcomes. Note constraints are coach-reviewed, not automatically verified.${correctionText(correction)}`, value => validateBrief(value, revision.session, analysis.evidence, excluded), 'Could not ground coaching advice in the evidence');
    return { brief, meta };
  }
  if (route === '/api/ai/coach/training') {
    const resources = validateResources(body.resources);
    const brief = validateBrief(body.brief, revision.session, analysis.evidence, excluded);
    const { result: training, meta } = await run(TRAINING_SCHEMA, correction => `${GUIDE}
TASK: Design a practical football decision-training session for this case. Return a setup, timed blocks, variable opponent cues and an observation rubric. This reduced practice is an ADAPTATION of the 22-player case, not a numerically tested drill. Do not transfer model scores to the drill. A counterexample may inspire a defender variation; if no counterexample was found, use other supplied evidence and state its limits. Do not train a predetermined answer: the player must read the changing defender and available support. Include legitimate occasions to keep the original habit if the cue supports it. Training can proceed even if the brief is insufficient-evidence, as an observation exercise to resolve the question, not a proven solution.
Use EXACTLY ${resources.outfieldPlayers} outfield players and ${resources.goalkeepers} keepers, all with unique existing player IDs; include the focus player. A goalkeeper must use an existing GK ID and group=goalkeeper, no outfield/GK relabelling. Choose only needed participants; update their starting coordinates to fit this practice. Ball at focus player's feet. setup.area must describe the requested area and practical dimensions/boundaries consistent with its diagram. Home attacks x=105, right half y>=34 and left half y<=34, including keepers (use a practice goal within that half). Keep every setup player/ball inside the stated training area. Include equipment and exact organization (who serves, who attacks/defends, who rotates). Every block has duration in whole minutes, concrete start condition/rules, end condition, and reset/rotation. Sum of block minutes <=${resources.minutes}; include setup time if needed. Variations should change observable opponent behaviour, not expose future simulation answers to the player. Cite real source evidenceIds but call them source situations, not drill proof. If a verified counterexample exists, at least one variation must explicitly use it as its source evidence and turn the exposed failure into an observable opponent cue. The observation checklist must separately assess observation, decision and execution and be usable by a coach watching repetitions.
AVAILABLE RESOURCES:\n${JSON.stringify(resources)}
COACHING BRIEF:\n${JSON.stringify(brief)}
${grounding}${correctionText(correction)}`, value => validateTraining(value, revision.session, resources, analysis.evidence), 'Could not produce a practice within the available resources');
    return { training, meta };
  }
  throw new Error('Unknown coach endpoint.');
}
