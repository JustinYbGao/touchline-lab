import { buildCoachAnalysis } from './evidence';
import type { CaseRevision } from './contracts';

self.onmessage = (event: MessageEvent<CaseRevision>) => {
  try {
    const revision = event.data;
    const result = buildCoachAnalysis(revision.session, revision.constraints, revision.id,
      message => self.postMessage({ type: 'progress', message }));
    self.postMessage({ type: 'complete', result });
  } catch (error) { self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Analysis failed.' }); }
};
