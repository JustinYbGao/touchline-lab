import { analyzeScenario, findCounterexample } from './engine';
import type { AnalysisOptions, Recommendation, Scenario } from './domain';

self.onmessage = ({ data }: MessageEvent<{ id: number; type: 'analyze' | 'counterexample'; scenario: Scenario; options: AnalysisOptions; recommendation?: Recommendation }>) => {
  const { id, type, scenario, options, recommendation } = data;
  try {
    const payload = type === 'analyze'
      ? analyzeScenario(scenario, options, (completed, total) => self.postMessage({ id, type: 'progress', payload: { completed, total } }))
      : recommendation ? findCounterexample(scenario, recommendation, options) : null;
    if (!payload) throw new Error('Select a plan first.');
    self.postMessage({ id, type: 'complete', task: type, payload });
  } catch (error) {
    self.postMessage({ id, type: 'error', payload: error instanceof Error ? error.message : 'Calculation failed. Please try again.' });
  }
};
