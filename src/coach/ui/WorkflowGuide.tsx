import { ArrowRight } from 'lucide-react';
import type { View, coachingProgress } from './workflow';

export function WorkflowGuide({ view, progress, busy, notebook, recorded, go, analyze }: {
  view: View; progress: ReturnType<typeof coachingProgress>; busy: boolean; notebook: boolean; recorded: boolean;
  go: (view: View) => void; analyze: () => void;
}) {
  let instruction = '';
  let action: { label: string; run: () => void } | undefined;
  if (view === 'player' && notebook) {
    instruction = progress.situationReady ? 'Your situation is saved. Open the board to begin the tactical workflow.' : 'Add match notes, confirm an observation, then choose a moment to test.';
    if (progress.situationReady) action = { label: 'Open the situation', run: () => go('scenario') };
  } else if (view === 'scenario' && progress.situationReady) {
    instruction = 'Check the positions and AI assumptions. Drag a player or describe a correction below.';
    action = progress.optionsReady ? { label: 'Open test results', run: () => go('compare') } : { label: 'Test the options', run: analyze };
  } else if (view === 'compare' && progress.situationReady) {
    instruction = progress.optionsReady ? 'Select a tactic, inspect its checks and replay any counterexample. Use the failure to shape the next practice.' : 'Test the same starting situation against varied defensive conditions.';
    action = progress.optionsReady ? { label: progress.practiceReady ? 'Open training plan' : 'Build a training plan', run: () => go('training') } : { label: 'Run test suite', run: analyze };
  } else if (view === 'brief' && progress.optionsReady) {
    instruction = 'Review the coaching cues, then turn the decision into a training session.';
    action = { label: progress.practiceReady ? 'Open training plan' : 'Build a training plan', run: () => go('training') };
  }
  if (!instruction) return null;
  return <section className="workflow-guide" aria-label="Next step">
    <div className="workflow-next">
      <div>{recorded && <span className="workflow-example-label">Recorded example</span>}<p>{instruction}</p></div>
      {action && <button className="coach-button coach-primary" type="button" disabled={busy} onClick={action.run}>{action.label}<ArrowRight size={17} /></button>}
    </div>
  </section>;
}
