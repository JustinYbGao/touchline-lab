import { ACTION_LABELS, type ActionKind, type AnalysisOptions } from './domain';

export interface IntentResult {
  options: AnalysisOptions;
  recognized: string[];
  unsupported: boolean;
  error?: string;
}

export function parseIntent(text: string, current: AnalysisOptions): IntentResult {
  const rules: [ActionKind, RegExp][] = [
    ['cross', /传中|找后点|低平球|\bcross(?:es|ing)?\b/i],
    ['cutin', /内切|打门|射门|\bcut(?:ting)? inside\b|\bshoot(?:ing)?\b/i],
    ['cutback', /倒三角|\bcutbacks?\b/i],
    ['recycle', /回做|回传|\brecycl(?:e|ing)\b|\bback pass(?:es)?\b/i],
  ];
  const clauses = text.split(/[，。；,;.!?\n]|但是|但|改为|\bbut\b|\binstead\b/i).filter(Boolean);
  const included = new Set<ActionKind>();
  const excluded = new Set<ActionKind>();
  for (const clause of clauses) {
    for (const [kind, pattern] of rules) {
      if (!pattern.test(clause)) continue;
      if (/不要|不考虑|禁止|别再|不做|\b(?:do not|don't|avoid|no|exclude|without)\b/i.test(clause)) excluded.add(kind);
      else included.add(kind);
    }
  }
  const allowedActions = (included.size ? rules.map(([kind]) => kind).filter(kind => included.has(kind)) : current.allowedActions).filter(kind => !excluded.has(kind));
  const recognized: string[] = [];
  if (included.size) recognized.push(`Compare: ${allowedActions.map(kind => ACTION_LABELS[kind]).join(', ')}`);
  if (excluded.size) recognized.push(`Exclude: ${[...excluded].map(kind => ACTION_LABELS[kind]).join(', ')}`);
  let objective = current.objective;
  if (/保住球权|保球|稳妥|安全|减少丢球|\b(?:keep(?:ing)?|retain(?:ing)?|protect(?:ing)?|prioritize) (?:the )?possession\b|\breduce turnovers\b/i.test(text)) { objective = 'retain'; recognized.push('Prioritize possession'); }
  else if (/创造机会|进攻收益|尽快射门|\bcreat(?:e|ing) (?:shot|chance|shooting)/i.test(text)) { objective = 'chance'; recognized.push('Prioritize shot creation'); }
  let holdFullback = current.holdFullback;
  if (/(?:右后卫|边后卫).{0,8}(?:留|保持|不前插|不要前插)|\b(?:(?:right|left)[ -]?back|full[ -]?back).{0,30}(?:behind the ball|stays? back|hold|do not overlap)/i.test(text)) { holdFullback = true; recognized.push('Keep the fullback behind the ball'); }
  else if (/(?:右后卫|边后卫).{0,6}(?:前插|套边)|\b(?:(?:right|left)[ -]?back|full[ -]?back).{0,20}(?:overlap|push forward|go forward)/i.test(text)) { holdFullback = false; recognized.push('Allow the fullback to advance'); }
  if (!allowedActions.length) return { options: current, recognized, unsupported: false, error: 'Keep at least one action to compare.' };
  return { options: { ...current, allowedActions, objective, holdFullback }, recognized, unsupported: recognized.length === 0 };
}
