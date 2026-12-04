import type { ActionKind, AnalysisResult, Simulation } from './domain';

export function recommendationForAction(result: AnalysisResult | null, kind: ActionKind) {
  return result?.all.find(item => item.plan.kind === kind);
}

export function frameAt(simulation: Pick<Simulation, 'frames'> | undefined, time: number) {
  const frames = simulation?.frames;
  if (!frames?.length) return undefined;
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    if (frames[index].time <= time + 1e-6) return frames[index];
  }
  return frames[0];
}
