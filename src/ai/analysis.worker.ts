import type { AiSession, BatchOptions, BatchResult } from './contracts';
import { analyzeSession, findPlanCounterexample } from './experiment.ts';

type Request = {
  id: number;
  type: 'analyze' | 'counterexample';
  session: AiSession;
  options?: BatchOptions;
  planId?: string;
  batch?: BatchResult;
};

self.onmessage = ({ data: { id, type, session, options, planId, batch } }: MessageEvent<Request>) => {
  try {
    if (type === 'analyze') {
      const payload = analyzeSession(session, options,
        (completed, total) => self.postMessage({ id, type: 'progress', payload: { completed, total } }));
      self.postMessage({ id, type: 'complete', payload });
    } else if (type === 'counterexample' && planId && batch) {
      const payload = findPlanCounterexample(session, planId, batch);
      self.postMessage({ id, type: 'complete', payload });
    } else {
      throw new Error('Complete a batch simulation and select a plan to test first.');
    }
  } catch (error) {
    self.postMessage({ id, type: 'error', payload: error instanceof Error ? error.message : 'Calculation failed. Please try again.' });
  }
};
