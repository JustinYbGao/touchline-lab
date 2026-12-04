import { useEffect, useRef, useState } from 'react';
import { Activity, AlertCircle, BookOpen, Check, ClipboardCheck, ClipboardList, Download, Flag, FolderOpen, GitBranch, Goal, Layers, LoaderCircle, Plus, Upload } from 'lucide-react';
import { checkModel, revisePlan } from '../ai/client';
import type { CounterEvidence } from '../ai/contracts';
import type { Point } from '../domain';
import { activeRevision, appendCandidate, applyUpdate, branchConversation, createCase, createPlayerCase, movePlayer, recordAnalysis, selectRevision, setArtifacts, setResources } from './case';
import { analyzeRevision, createSituation, extractObservations, getCoachingBrief, getTrainingPlan, reviewDevelopment, updateSituation } from './client';
import { DEFAULT_RESOURCES, ENGINE_VERSION } from './contracts';
import type { CaseRevision, CoachAnalysis, CoachCase, CoachMessage, TrainingResources } from './contracts';
import { appendExtracted, changeDevelopment, developmentKey, emptyDevelopment, evidenceIds, illustrativeDevelopment, makeMoment, momentPrompt, removeRepetition, saveMoment, saveRepetition, sessionsCsv, startPractice } from './development';
import type { Development, MomentInput, ObservedMoment, PracticeSession } from './development';
import { exportCase, exportLocalBackup, importCase, listCases, MAX_CASE_BYTES, saveCase } from './storage';
import { Brief } from './ui/Brief';
import { Explore } from './ui/Explore';
import { PlayerFile } from './ui/PlayerFile';
import { SessionLog } from './ui/SessionLog';
import { Discussion, Intake, PURPOSE_LABELS, Situation } from './ui/Situation';
import { Training } from './ui/Training';
import { EmptyView } from './ui/shared';
import { appendReconstruction, coachingProgress, createSaveQueue, currentPractice, effectiveSelection, MOMENT_SOURCE_LABELS, readView, reconstructionSource, removeObservedSource, restoreIntakes } from './ui/workflow';
import { WorkflowGuide } from './ui/WorkflowGuide';
import type { IntakeDraft, SourceJump, View } from './ui/workflow';
import { intakeBoardInput } from './intake-board';
import { intakeTurnText } from './ui/workflow';
import './workbench.css';
import './development.css';
import './football.css';
import './workflow.css';

const PAGES = {
  player: { icon: BookOpen, label: 'Player notebook', heading: 'Player notebook', detail: 'Turn a confirmed observation into a situation you can test.' },
  scenario: { icon: Goal, label: 'Set the situation', heading: 'Set the situation', detail: 'Describe one match moment. Get options to test and a practice to run.' },
  compare: { icon: Layers, label: 'Test the options', heading: 'Tactical test bench', detail: 'Find the conditions that break a tactic. Replay the evidence.' },
  brief: { icon: ClipboardList, label: 'Coaching brief', heading: 'Coaching brief', detail: 'What to try, when to use it, and when to change.' },
  training: { icon: Flag, label: 'Build a practice', heading: 'Practice studio', detail: 'A clear plan for the next session.' },
  session: { icon: ClipboardCheck, label: 'Session log', heading: 'Session log', detail: 'Observe the cue, the choice and the execution.' },
};

const PREFIX = 'touchline-coach:';
function readLocal<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(PREFIX + key);
    return value === null ? fallback : JSON.parse(value) ?? fallback;
  } catch { return fallback; }
}

function writeLocal<T>(key: string, value: T) {
  try { window.localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* Case data uses IndexedDB. */ }
}

function chatMessage(role: CoachMessage['role'], text: string): CoachMessage {
  return { id: crypto.randomUUID(), role, text, revisionId: null };
}

function download(text: string, filename: string, type = 'application/json') {
  const file = new Blob([text], { type });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ReplayState = { planId: string; evidenceId: string; time: number };
type Notice = { text: string; type: 'progress' | 'error' | 'status' };
type ReconstructionDraft = { key: string; momentId: string; thread: CoachMessage[]; reply: string };
const EMPTY_REPLAY: ReplayState = { planId: '', evidenceId: '', time: 0 };
const EMPTY_INTAKE: IntakeDraft = { purpose: 'match-preparation', messages: [], value: '' };
const caseRevisionKey = (current: CoachCase) => `${current.id}/${current.activeRevisionId}`;
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

export default function Workbench() {
  const [view, setView] = useState(() => readView(window.location.hash, readLocal('view', 'scenario')));
  const [cases, setCases] = useState<CoachCase[]>([]);
  const [current, setCurrent] = useState<CoachCase>();
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>();
  const [storageWarning, setStorageWarning] = useState('');
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState<{ ready: boolean; message: string }>();
  const [intakes, setIntakes] = useState<Record<string, IntakeDraft> | null>(() => readLocal('intake-by-case', null));
  const [drafts, setDrafts] = useState<Record<string, string>>(() => readLocal('drafts', {}));
  const [replays, setReplays] = useState<Record<string, ReplayState>>({});
  const [analysis, setAnalysis] = useState<Record<string, CoachAnalysis>>({});
  const [localVideos, setLocalVideos] = useState<Record<string, File>>({});
  const [videoNames, setVideoNames] = useState<Record<string, string>>(() => readLocal('video-names', {}));
  const [sourceJump, setSourceJump] = useState<SourceJump & { caseId: string }>();
  const [reconstruction, setReconstruction] = useState<ReconstructionDraft>();
  const currentRef = useRef<CoachCase>(undefined);
  const viewRef = useRef(view);
  const job = useRef<AbortController>(undefined);
  const analyses = useRef<Record<string, CoachAnalysis>>({});
  const enqueue = useRef(createSaveQueue(saveCase));
  const saveSequence = useRef(0);
  const importer = useRef<HTMLInputElement>(null);
  const replayScroll = useRef(window.location.hash === '#stress-test');
  const [busy, setBusy] = useState(false);
  const intakeId = current?.id ?? '';
  const intake = intakes && Object.hasOwn(intakes, intakeId) ? intakes[intakeId] : EMPTY_INTAKE;

  function setIntake(update: ((draft: IntakeDraft) => IntakeDraft) | null, id = intakeId) {
    setIntakes(saved => {
      const previous = saved ?? {};
      if (update) return { ...previous, [id]: update(Object.hasOwn(previous, id) ? previous[id] : EMPTY_INTAKE) };
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }

  function setActive(next?: CoachCase) {
    currentRef.current = next;
    setCurrent(next);
    writeLocal('case', next?.id ?? '');
  }

  function changeView(next: View) {
    // A status message belongs to the screen where it was produced. Errors and running jobs stay visible.
    if (viewRef.current !== next) setNotice(previous => previous?.type === 'status' ? undefined : previous);
    viewRef.current = next;
    setView(next);
    writeLocal('view', next);
  }

  function go(next: View) {
    window.scrollTo(0, 0);
    changeView(next);
    if (window.location.hash !== `#${next}`) window.location.hash = next;
  }

  useEffect(() => {
    const status = new AbortController();
    let mounted = true;
    const handleHash = () => {
      if (window.location.hash === '#stress-test') replayScroll.current = true;
      changeView(readView(window.location.hash));
    };
    const preferred = readLocal<string | null>('case', null);
    window.addEventListener('hashchange', handleHash);
    void listCases(message => { if (mounted) setStorageWarning(message); }).then(stored => {
      if (!mounted) return;
      setCases(stored);
      const selected = stored.find(item => item.id === preferred);
      const restoredIntakes = restoreIntakes(intakes, readLocal('intake', null), selected);
      setIntakes(restoredIntakes);
      const draft = restoredIntakes[''] ?? EMPTY_INTAKE;
      const restored = preferred === '' ? undefined : selected;
      setActive(restored);
      if (!restored && !window.location.hash) changeView('scenario');
    }).catch(error => { if (mounted) setStorageWarning(errorText(error)); })
      .finally(() => { if (mounted) setLoading(false); });
    void checkModel(status.signal).then(setModel).catch(error => {
      if (!status.signal.aborted) setModel({ ready: false, message: errorText(error) });
    });
    return () => {
      mounted = false;
      status.abort();
      job.current?.abort();
      window.removeEventListener('hashchange', handleHash);
    };
  }, []);

  useEffect(() => { if (intakes) writeLocal('intake-by-case', intakes); }, [intakes]);
  useEffect(() => { writeLocal('drafts', drafts); }, [drafts]);
  useEffect(() => { writeLocal('video-names', videoNames); }, [videoNames]);

  function commit(next: CoachCase) {
    if (next === currentRef.current) return next;
    setActive(next);
    setCases(previous => [next, ...previous.filter(item => item.id !== next.id)]);
    const sequence = ++saveSequence.current;
    setSaving(true);
    void enqueue.current(next).then(() => {
      setSaveErrors(previous => {
        if (!(next.id in previous)) return previous;
        const remaining = { ...previous };
        delete remaining[next.id];
        return remaining;
      });
    }).catch(error => {
      setSaveErrors(previous => ({ ...previous, [next.id]: errorText(error) }));
    }).finally(() => {
      if (sequence === saveSequence.current) setSaving(false);
    });
    return next;
  }

  function edit(update: (value: CoachCase) => CoachCase) {
    const value = currentRef.current;
    if (job.current || !value) return;
    try { commit(update(value)); }
    catch (error) { setNotice({ type: 'error', text: errorText(error) }); }
  }

  function stillCurrent(task: AbortController, expected?: CoachCase) {
    const actual = currentRef.current;
    return job.current === task && !task.signal.aborted && actual?.id === expected?.id && actual?.activeRevisionId === expected?.activeRevisionId;
  }

  function progress(task: AbortController, text: string) {
    if (job.current === task) setNotice({ type: 'progress', text });
  }

  function run(label: string, execute: (task: AbortController) => Promise<void>) {
    if (job.current) return;
    const task = new AbortController();
    job.current = task;
    setBusy(true);
    setNotice({ type: 'progress', text: label });
    void execute(task).catch(error => {
      if (job.current === task) setNotice({ type: 'error', text: errorText(error) });
    }).finally(() => {
      if (job.current !== task) return;
      job.current = undefined;
      setBusy(false);
      setNotice(previous => previous?.type === 'progress' ? undefined : previous);
    });
  }

  function cancel() {
    const task = job.current;
    if (!task) return;
    job.current = undefined;
    task.abort();
    setBusy(false);
    setNotice({ type: 'status', text: 'Cancelled. Your completed work is still available.' });
  }

  function select(id: string) {
    const selected = cases.find(item => item.id === id);
    if (selected) {
      setActive(selected);
      setNotice(undefined);
      go(selected.revisions.length ? 'scenario' : 'player');
    } else {
      setActive();
      setNotice(undefined);
      go('scenario');
    }
  }

  function startPlayer() {
    if (job.current || currentRef.current || loading) return;
    commit(createPlayerCase());
    go('player');
  }

  function intakeSubmit() {
    const value = intakeTurnText(intake);
    if (!value) return;
    const expected = currentRef.current;
    const coach = chatMessage('coach', value);
    const thread = [...intake.messages, coach];
    run('Drafting the situation…', async task => {
      const submittedBoard = intakeBoardInput(intake.board);
      const reply = await createSituation(value, intake.purpose, task.signal, intake.messages, submittedBoard);
      if (!stillCurrent(task, expected)) return;
      const response = chatMessage('assistant', [reply.message, ...reply.questions].filter(Boolean).join('\n\n'));
      if (!reply.session) {
        setIntake(previous => ({ ...previous, submittedBoard, messages: [...thread, response], value: previous.value.trim() === value ? '' : previous.value }));
        setNotice({ type: 'status', text: 'The assistant needs a little more match context.' });
        return;
      }
      const draft = createCase(reply.session, thread[0].text, intake.purpose, {
        constraints: reply.constraints, meta: reply.meta, resources: reply.resources ?? expected?.resources,
      });
      const messages = [...thread, response].map(message => ({ ...message, revisionId: draft.activeRevisionId }));
      commit(expected ? { ...draft, id: expected.id, createdAt: expected.createdAt, development: expected.development,
        messages: [...expected.messages, ...messages] } : { ...draft, messages });
      setIntake(null, expected?.id ?? '');
      go('scenario');
      setNotice({ type: 'status', text: 'Draft ready. Check the board and assumptions before analyzing.' });
    });
  }

  function example(next: View = 'scenario') {
    const expected = currentRef.current;
    run('Loading the recorded walkthrough…', async task => {
      const response = await fetch('/data/player-development-example.json', { signal: task.signal });
      if (!response.ok) throw new Error('The recorded walkthrough could not be loaded.');
      const saved = importCase(await response.text());
      if (!stillCurrent(task, expected)) return;
      commit({ ...saved, id: crypto.randomUUID(), updatedAt: new Date().toISOString() });
      go(next);
      setNotice({ type: 'status', text: 'Example loaded with illustrative observations and saved AI results. Check the board, then select Test the options.' });
    });
  }

  function editDevelopment(update: (value: Development) => Development) {
    edit(value => ({ ...value, updatedAt: new Date().toISOString(), development: update(value.development ?? emptyDevelopment()) }));
  }

  function updatePlayerFile(patch: Partial<Pick<Development, 'player' | 'target' | 'notes'>>) {
    edit(value => ({ ...value, title: patch.player && !value.revisions.length ? `${patch.player} · Player file` : value.title,
      updatedAt: new Date().toISOString(), development: changeDevelopment(value.development ?? emptyDevelopment(), patch) }));
    if ((patch.player || patch.target) && currentRef.current && reconstruction?.key === caseRevisionKey(currentRef.current)) setReconstruction(undefined);
  }

  function extractMoments() {
    const expected = currentRef.current;
    const development = expected?.development;
    if (!expected || !development || development.notes.trim().length < 30) return;
    run('Extracting draft moments from your notes…', async task => {
      const { moments } = await extractObservations(development.notes, task.signal);
      if (!stillCurrent(task, expected)) return;
      if (development.moments.length + moments.length > 200) throw new Error('There is not enough space for these drafts. Remove unused moments and try again.');
      commit({ ...expected, updatedAt: new Date().toISOString(), development: appendExtracted(development, moments) });
      setNotice({ type: 'status', text: `${moments.length} ${moments.length === 1 ? 'draft is' : 'drafts are'} ready for your review.` });
    });
  }

  function saveObservedMoment(input: MomentInput, original?: ObservedMoment, confirm = false) {
    editDevelopment(value => {
      const status: ObservedMoment['status'] = confirm || original?.status === 'confirmed' ? 'confirmed' : 'draft';
      const moment = original ? { ...original, ...input, status } : makeMoment(input, status);
      return saveMoment(value, moment);
    });
    if (original && reconstruction?.momentId === original.id && currentRef.current && reconstruction.key === caseRevisionKey(currentRef.current)) {
      setReconstruction(undefined);
    }
  }

  function deleteObservedMoment(id: string) {
    edit(value => removeObservedSource(value, id));
    if (reconstruction?.momentId === id && currentRef.current && reconstruction.key === caseRevisionKey(currentRef.current)) setReconstruction(undefined);
  }

  function generateDevelopmentReview() {
    const expected = currentRef.current;
    const development = expected?.development;
    if (!expected || !development || !evidenceIds(development).length) return;
    run('Reviewing confirmed observations and field repetitions…', async task => {
      const { review, meta, scope } = await reviewDevelopment(development, task.signal);
      if (!stillCurrent(task, expected)) return;
      commit({ ...expected, updatedAt: new Date().toISOString(), development: { ...development, review: { value: review, meta, scope, inputKey: developmentKey(development) } } });
      setNotice({ type: 'status', text: 'Development review ready. Follow the sources to check each hypothesis.' });
    });
  }

  function testObservedMoment(id: string, details?: string) {
    const expected = currentRef.current;
    const development = expected?.development;
    const moment = development?.moments.find(item => item.id === id && item.status === 'confirmed');
    if (!expected || !development || !moment) return;
    const parent = expected.revisions.length ? activeRevision(expected) : undefined;
    const draftKey = caseRevisionKey(expected);
    const initial = momentPrompt(development, moment, parent);
    let thread = details && reconstruction?.key === draftKey && reconstruction.momentId === id ? reconstruction.thread : [];
    let prompt = details?.trim() || initial;
    if (prompt.length > 6000) {
      thread = [chatMessage('coach', prompt), ...thread];
      prompt = 'Use the complete observation in the preceding turn to reconstruct the decision. Ask a focused question if a detail is essential.';
    }
    run('Reconstructing the observed decision…', async task => {
      const reply = await createSituation(prompt, expected.purpose, task.signal, thread);
      if (!stillCurrent(task, expected)) return;
      const response = chatMessage('assistant', [reply.message, ...reply.questions].filter(Boolean).join('\n\n'));
      const messages = [...thread, chatMessage('coach', prompt), response];
      if (!reply.session) {
        setReconstruction({ key: draftKey, momentId: id, thread: messages, reply: '' });
        setNotice({ type: 'status', text: 'The assistant needs more context. Answer the clarification on the moment card.' });
        return;
      }
      const validated = createCase(reply.session, initial, expected.purpose, { constraints: reply.constraints, meta: reply.meta, resources: expected.resources });
      commit(appendReconstruction(expected, activeRevision(validated), moment, messages));
      setReconstruction(undefined);
      if (viewRef.current === 'player') go('scenario');
      setNotice({ type: 'status', text: 'Reconstruction ready. Check the inferred positions before testing options.' });
    });
  }

  function attachVideo(file?: File) {
    const active = currentRef.current;
    if (!active) return;
    setLocalVideos(previous => {
      const next = { ...previous };
      if (file) next[active.id] = file;
      else delete next[active.id];
      return next;
    });
    setVideoNames(previous => {
      const next = { ...previous };
      if (file) next[active.id] = file.name;
      else delete next[active.id];
      return next;
    });
  }

  function openDevelopmentSource(id: string | null) {
    const active = currentRef.current;
    if (!active) return;
    setSourceJump({ id, caseId: active.id });
    go(active.development?.sessions.some(session => session.reps.some(rep => rep.id === id)) ? 'session' : 'player');
  }

  function startFieldSession(label: string, phase: PracticeSession['phase']) {
    edit(value => {
      const revision = activeRevision(value);
      if (!currentPractice(revision, value.resources)) throw new Error('Generate a practice for this version and its current resources first.');
      return { ...value, updatedAt: new Date().toISOString(), development: startPractice(value.development ?? emptyDevelopment(), revision, label, phase) };
    });
  }

  function discuss() {
    const expected = currentRef.current;
    if (!expected) return;
    const message = drafts[expected.id]?.trim();
    if (!message) return;
    run('Reading your coaching message…', async task => {
      const currentAnalysis = analyses.current[caseRevisionKey(expected)];
      const selected = currentAnalysis ? effectiveSelection(activeRevision(expected).session, currentAnalysis, replays[caseRevisionKey(expected)], activeRevision(expected).retest?.revisedPlanId) : undefined;
      const reply = await updateSituation(activeRevision(expected), message, 'discussion', task.signal, branchConversation(expected), selected);
      if (!stillCurrent(task, expected)) return;
      const next = commit(applyUpdate(expected, reply, message));
      setDrafts(previous => previous[expected.id]?.trim() === message ? { ...previous, [expected.id]: '' } : previous);
      if (next.activeRevisionId !== expected.activeRevisionId) {
        go('scenario');
        setNotice({ type: 'status', text: reply.kind === 'what-if' ? 'What-if branch created. Check the changes before analyzing.' : 'Situation updated. Check the changes before analyzing.' });
      } else if (reply.questions.length) setNotice({ type: 'status', text: 'The assistant has a follow-up question.' });
    });
  }

  async function simulate(task: AbortController, expected: CoachCase, rerun = false) {
    const key = caseRevisionKey(expected);
    const cached = analyses.current[key];
    if (!rerun && cached?.engineVersion === ENGINE_VERSION) return cached;
    progress(task, 'Running shared simulations and stress tests…');
    const result = await analyzeRevision(activeRevision(expected), text => progress(task, text), task.signal);
    if (!stillCurrent(task, expected) || result.revisionId !== expected.activeRevisionId) return;
    commit(recordAnalysis(expected, result));
    analyses.current = { ...analyses.current, [key]: result };
    setAnalysis(analyses.current);
    return result;
  }

  function analyze(repair = false) {
    const expected = currentRef.current;
    if (!expected) return;
    const sourceView = viewRef.current;
    run(repair ? 'Checking stalled actions before repairing the options…' : 'Preparing analysis…', async task => {
      let target = expected;
      const revision = activeRevision(target);
      if (repair || revision.needsProgramRefresh) {
        if (!repair) progress(task, 'Updating tactical programs for the edited board…');
        const request = repair ? 'Repair stalled actions using the execution diagnostics. Preserve the existing choices and starting positions.' : 'Analyze this situation.';
        const reply = await updateSituation(revision, request, repair ? 'repair' : 'programs', task.signal, branchConversation(expected));
        if (!stillCurrent(task, expected)) return;
        target = commit(applyUpdate(expected, reply, request));
        if (repair && target.activeRevisionId === expected.activeRevisionId) {
          setNotice({ type: 'status', text: 'The assistant returned the same programs. Check the discussion for details.' });
          return;
        }
        if (activeRevision(target).needsProgramRefresh) throw new Error('The programs still need updating. Check the latest discussion and try again.');
      }
      const result = await simulate(task, target, true);
      if (!result || !stillCurrent(task, target)) return;
      if (viewRef.current === sourceView) go('compare');
      setNotice({ type: 'status', text: repair ? 'Repaired programs tested. Compare the new version’s execution traces.' : 'Test suite complete. Inspect the checks and replay any counterexample.' });
    });
  }

  function revise(counter: CounterEvidence) {
    const expected = currentRef.current;
    if (!expected || !counter.condition) return;
    const condition = counter.condition;
    run('Revising the option against the verified counterexample…', async task => {
      const source = activeRevision(expected);
      const { revision, meta } = await revisePlan(source.session, counter.planId, condition, task.signal, source.constraints);
      if (!stillCurrent(task, expected)) return;
      // Replays the revised plan under the exact original failing input and stores the computed result.
      const target = commit(appendCandidate(expected, revision, meta, counter));
      setReplays(previous => ({ ...previous, [caseRevisionKey(target)]: { ...EMPTY_REPLAY, planId: revision.plan.id } }));
      if (await simulate(task, target)) setNotice({ type: 'status', text: 'The revised option has been tested against the same condition pool.' });
    });
  }

  async function produceBrief(task: AbortController, expected: CoachCase) {
    const revision = activeRevision(expected);
    if (revision.brief?.engineVersion === ENGINE_VERSION) return expected;
    if (!await simulate(task, expected) || !stillCurrent(task, expected)) return;
    progress(task, 'Writing a brief from the simulation evidence…');
    const { brief, meta } = await getCoachingBrief(revision, task.signal);
    if (!stillCurrent(task, expected)) return;
    const latest = currentRef.current;
    if (!latest) return;
    return commit(setArtifacts(latest, { brief: { value: brief, meta, engineVersion: ENGINE_VERSION }, reviewed: false }));
  }

  function generateBrief() {
    const expected = currentRef.current;
    if (!expected) return;
    run('Preparing the brief…', async task => {
      if (await produceBrief(task, expected)) setNotice({ type: 'status', text: 'The coaching brief is ready for review.' });
    });
  }

  function generateTraining(resources: TrainingResources) {
    const expected = currentRef.current;
    if (!expected || job.current) return;
    const updated = commit(setResources(expected, resources));
    run('Preparing a practice…', async task => {
      const target = await produceBrief(task, updated);
      if (!target || !stillCurrent(task, target)) return;
      const revision = activeRevision(target);
      if (!revision.brief) return;
      progress(task, 'Building a practice for the available players and pitch…');
      const { training, meta } = await getTrainingPlan(revision, revision.brief.value, resources, task.signal);
      if (!stillCurrent(task, target)) return;
      commit(setArtifacts(target, { training: {
        value: training, meta, engineVersion: ENGINE_VERSION, resources, coachNote: revision.training?.coachNote, reviewed: false,
      } }));
      setNotice({ type: 'status', text: 'Practice ready. Review the setup and cues before sharing.' });
    });
  }

  function importFile(file?: File) {
    if (!file) return;
    const expected = currentRef.current;
    run('Importing the case…', async task => {
      if (file.size > MAX_CASE_BYTES) throw new Error('The case file exceeds 8 MB.');
      const imported = importCase(await file.text());
      if (!stillCurrent(task, expected)) return;
      const copy = cases.some(item => item.id === imported.id);
      commit(copy ? { ...imported, id: crypto.randomUUID(), updatedAt: new Date().toISOString() } : imported);
      go(imported.revisions.length ? 'scenario' : 'player');
      setNotice({ type: 'status', text: copy ? 'Case imported as a separate copy.' : 'Case imported.' });
    });
  }

  function exportFile() {
    if (!current) return;
    download(exportCase(current), `${current.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'coach-case'}.json`);
  }

  function exportBackup() {
    run('Preparing the local backup…', async task => {
      const backup = await exportLocalBackup();
      if (!task.signal.aborted) download(backup, 'touchline-local-backup.json');
    });
  }

  const revision = current?.revisions.length ? activeRevision(current) : undefined;
  const key = current ? caseRevisionKey(current) : '';
  const development = current?.development ?? emptyDevelopment();
  const source = current && revision && reconstructionSource(current, revision);
  const sourceMoment = source?.sourceMomentId ? development.moments.find(moment => moment.id === source.sourceMomentId) : undefined;
  const origin = source?.reconstruction;
  const practice = current && revision && currentPractice(revision, current.resources);
  const jump = sourceJump?.caseId === current?.id ? sourceJump : undefined;
  const question = reconstruction?.key === key ? {
    momentId: reconstruction.momentId, reply: reconstruction.reply,
    messages: reconstruction.thread.filter(message => message.role === 'assistant').map(message => message.text),
  } : undefined;
  const result = analysis[key];
  const flow = coachingProgress(revision, current?.resources ?? DEFAULT_RESOURCES, result);
  const replay = replays[key] ?? EMPTY_REPLAY;
  const hasFrozenEvidence = !!revision && !revision.needsProgramRefresh && (!!revision.evidence || !!revision.brief || !!revision.training);

  useEffect(() => {
    if (view !== 'compare' || !current || !hasFrozenEvidence || result || job.current) return;
    run('Restoring replay evidence from the frozen programs…', async task => { await simulate(task, current); });
  }, [key, view, hasFrozenEvidence]);

  useEffect(() => {
    if (view !== 'compare' || !result || !replayScroll.current) return;
    replayScroll.current = false;
    const linked = result.evidence.find(item => item.id === replay.evidenceId);
    if (linked) setReplays(previous => ({ ...previous, [key]: { ...replay, time: Math.round(linked.time * 10) } }));
    document.getElementById('stress-test')?.scrollIntoView({ block: 'start' });
  }, [key, result, view, replay.evidenceId]);

  function updateReplay(patch: Partial<ReplayState>) {
    setReplays(previous => ({ ...previous, [key]: { ...(previous[key] ?? EMPTY_REPLAY), ...patch } }));
  }

  function openEvidence(id: string) {
    replayScroll.current = true;
    if (view === 'compare' && id === replay.evidenceId) {
      const linked = result?.evidence.find(item => item.id === id);
      if (linked) updateReplay({ time: Math.round(linked.time * 10) });
      document.getElementById('stress-test')?.scrollIntoView({ block: 'start' });
      replayScroll.current = false;
      return;
    }
    updateReplay({ evidenceId: id, time: 0 });
    go('compare');
  }

  function boardMove(id: number, point: Point) {
    edit(value => movePlayer(value, id, point));
  }

  const page = PAGES[view];
  const starting = !current && (view === 'player' || view === 'scenario');
  const intakeScreen = <Intake purpose={intake.purpose} setPurpose={purpose => setIntake(previous => ({ ...previous, purpose }))}
    value={intake.value} setValue={value => setIntake(previous => ({ ...previous, value }))} messages={intake.messages}
    board={intake.board} setBoard={board => setIntake(previous => ({ ...previous, board }))}
    canSubmit={!!intakeTurnText(intake)}
    submit={intakeSubmit} example={() => example()} busy={busy} notebook={!current ? startPlayer : undefined} />;
  const discussion = current && revision && <Discussion messages={branchConversation(current)} value={drafts[current.id] ?? ''} disabled={busy}
    setValue={value => setDrafts(previous => ({ ...previous, [current.id]: value }))} submit={discuss} compact={view === 'compare'} />;

  return <div className={`coach-shell is-${view}`}>
    <aside className="coach-rail">
      <a className="coach-brand" href="#player" aria-label="Touchline Lab"><span><Goal size={29} /></span><strong>Touchline<span>Lab</span></strong></a>
      <nav aria-label="Coaching workflow">
        <p className="workflow-nav-label">Your workflow</p>
        {(['scenario', 'compare', 'training'] as const).map((id, index) => { const item = PAGES[id]; return <a href={`#${id}`} aria-current={view === id || (starting && id === 'scenario') ? 'page' : undefined} key={id} onClick={() => window.scrollTo(0, 0)}>
          <item.icon size={21} /><span>{item.label}</span><span className={`football-nav-number${[flow.situationReady, flow.optionsReady, flow.practiceReady][index] ? ' is-ready' : ''}`} aria-hidden="true">{[flow.situationReady, flow.optionsReady, flow.practiceReady][index] ? <Check size={15} /> : String(index + 1).padStart(2, '0')}</span>
        </a>; })}
        <p className="workflow-nav-label workflow-nav-tools">Supporting tools</p>
        {(['player', 'brief', 'session'] as const).map(id => { const item = PAGES[id]; return <a className="workflow-tool-link" href={`#${id}`} aria-current={view === id && !starting ? 'page' : undefined} key={id} onClick={event => {
          window.scrollTo(0, 0);
          if (id === 'player' && !current) { event.preventDefault(); startPlayer(); }
        }}>
          <item.icon size={19} /><span>{item.label}</span>
        </a>; })}
      </nav>
      <div className="football-rail-art" aria-hidden="true"><span>READ<br />THE GAME.</span><div className="football-rail-pitch"><i /></div></div>
      <div className="coach-rail-footer">
        {model && <span title={model.message} className={model.ready ? 'coach-model-ready' : ''}><i />{model.ready ? 'Model connected' : 'Model unavailable'}</span>}
        <a href="?mode=lab">Analysis lab</a>
      </div>
    </aside>
    <main className="coach-main">
      <header className="coach-topbar">
        <div className="coach-workspace-label"><Activity size={16} /> Matchroom</div>
        <div className="coach-case-tools">
          {cases.length > 0 && <label className="coach-case-selection" title="Local cases"><FolderOpen size={16} />
            <select aria-label="Local cases" value={current?.id ?? ''} onChange={event => select(event.target.value)} disabled={busy || loading}>
              <option value="">New analysis</option>
              {cases.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>}
          <button type="button" className="coach-button coach-quiet" onClick={() => select('')} disabled={busy || loading}><Plus size={16} /> New analysis</button>
          <button type="button" className="coach-button coach-quiet" onClick={() => importer.current?.click()} disabled={busy || loading} aria-label="Import" title="Import case"><Upload size={16} /><span className="coach-tool-label">Import</span></button>
          <input ref={importer} type="file" accept=".json,application/json" hidden onChange={event => {
            importFile(event.target.files?.[0]);
            event.target.value = '';
          }} />
          {current && <button type="button" className="coach-button coach-quiet" onClick={exportFile} aria-label="Export" title="Export case"><Download size={16} /><span className="coach-tool-label">Export</span></button>}
        </div>
      </header>
      <div className="coach-content">
        <header className="coach-page-heading">
          <div>
            {current && <p className="coach-kicker">{PURPOSE_LABELS[current.purpose]}{revision?.savedExample && ' · Saved example'}</p>}
            <h1>{starting ? 'Start with a moment' : page.heading}</h1>
            {starting && <p>Describe one player decision. We will help you test it and train it.</p>}
          </div>
          {current && !saveErrors[current.id] && <span className="coach-save-state"><Check size={15} /> {saving ? 'Saving locally…' : 'Saved locally'}</span>}
        </header>
        {!loading && <WorkflowGuide view={view} progress={flow} busy={busy} notebook={!!current} recorded={!!revision?.savedExample}
          go={go} analyze={() => analyze()} />}
        {notice && <div className={`coach-notice is-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
          {notice.type === 'progress' ? <LoaderCircle size={18} className="coach-spin" /> : notice.type === 'error' ? <AlertCircle size={18} /> : <Check size={18} />}
          <span>{notice.text}</span>
          {busy ? <button className="coach-button coach-quiet" type="button" onClick={cancel}>Cancel</button>
            : <button className="coach-button coach-quiet" type="button" onClick={() => setNotice(undefined)}>Dismiss</button>}
        </div>}
        {storageWarning && <div className="coach-notice is-error" role="alert">
          <AlertCircle size={18} /><span>{storageWarning}</span>
          <button className="coach-button coach-quiet" type="button" onClick={exportBackup} disabled={busy}>Export local backup</button>
        </div>}
        {Object.entries(saveErrors).map(([id, message]) => <div className="coach-notice is-error" key={id} role="alert">
          <AlertCircle size={18} /><span>{cases.find(item => item.id === id)?.title} · {message}</span>
        </div>)}
        {(view === 'scenario' || view === 'compare') && source && <div className="development-reconstruction">
          <GitBranch size={19} /><p><strong>Tactical reconstruction</strong> Player positions are inferred from the observation and coaching context.
            {origin && <><br /><strong>{MOMENT_SOURCE_LABELS[origin.source]} source</strong> · {origin.sourceLabel}</>}</p>
          {sourceMoment && <button className="coach-button coach-quiet" type="button" onClick={() => openDevelopmentSource(sourceMoment.id)}>View source moment</button>}
        </div>}
        {loading ? <p className="coach-muted" role="status">Loading local cases…</p>
          : view === 'player' ? current ? <PlayerFile key={current.id} development={development} busy={busy} savedExample={!!current.revisions[0]?.savedExample}
            shirtNumber={revision?.session.scene.players.find(player => player.id === revision.session.scene.focusId)?.number}
            file={localVideos[current.id]} fileName={videoNames[current.id]} sourceJump={jump} question={question} onAttach={attachVideo}
            editProfile={updatePlayerFile} extract={extractMoments}
            addExample={() => editDevelopment(illustrativeDevelopment)} save={saveObservedMoment} remove={deleteObservedMoment}
            generateReview={generateDevelopmentReview} openSource={openDevelopmentSource} test={testObservedMoment}
            openRevision={id => { edit(value => selectRevision(value, id)); go('scenario'); }}
            editReply={reply => setReconstruction(previous => previous ? { ...previous, reply } : previous)} dismissQuestion={() => setReconstruction(undefined)} />
            : intakeScreen
          : current && view === 'session' ? <SessionLog key={current.id} development={development} practice={practice?.value} sourceJump={jump} busy={busy}
            start={startFieldSession} save={(id, rep) => editDevelopment(value => saveRepetition(value, id, rep))}
            remove={(id, repId) => editDevelopment(value => removeRepetition(value, id, repId))}
            exportCsv={() => download(sessionsCsv(development), 'touchline-field-sessions.csv', 'text/csv;charset=utf-8')}
            openReview={() => openDevelopmentSource(null)} />
          : !current || !revision ? view === 'scenario'
            ? intakeScreen
            : <EmptyView title="Start with a situation" detail="Describe the decision or test a confirmed moment from the player file."
              next={{ view: 'scenario', label: 'Describe a situation' }} />
          : view === 'scenario' ? <Situation current={current} revision={revision} busy={busy} onMove={boardMove}
            onSelectRevision={id => edit(value => selectRevision(value, id))} onAnalyze={() => analyze()} discussion={discussion} hasEvidence={flow.optionsReady} />
            : view === 'compare' ? <Explore revision={revision} analysis={result} busy={busy} onAnalyze={() => analyze()} onRevise={revise}
              onRepair={result?.engineVersion === ENGINE_VERSION ? () => analyze(true) : undefined}
              planId={replay.planId} onPlan={planId => updateReplay({ ...EMPTY_REPLAY, planId })}
              evidenceId={replay.evidenceId} onEvidence={openEvidence} time={replay.time}
              onTime={time => updateReplay({ time })} discussion={discussion} />
              : view === 'brief' ? <Brief revision={revision} analysis={result} busy={busy} generate={generateBrief} open={openEvidence}
                canGenerate={!!result || hasFrozenEvidence} notes={patch => edit(value => setArtifacts(value, patch))} />
                : <><Training key={current.id} revision={revision} resources={current.resources} analysis={result} busy={busy}
                  canGenerate={!!result || hasFrozenEvidence} open={openEvidence} generate={generateTraining} onResources={resources => edit(value => setResources(value, resources))}
                  notes={patch => edit(value => {
                    const training = activeRevision(value).training;
                    return training ? setArtifacts(value, { training: { ...training, ...patch } }) : value;
                  })} />
                </>}
      </div>
    </main>
  </div>;
}
