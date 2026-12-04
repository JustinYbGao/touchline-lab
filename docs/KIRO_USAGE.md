# How I used Kiro

Touchline Lab is my Frankenstein entry: AI-generated football tactics are challenged by property-based software testing.

I began with a Codex-assisted prototype, then continued development in Kiro. I used the inherited specification and steering files to keep implementation focused on a working coaching workflow. Those files remain at the repository root in `.kiro/`; their presence is not a claim that Kiro originally wrote them.

## From a plausible revision to a regression result

The prototype could find a counterexample. I asked Kiro to close the next gap: when AI changes a tactic, replay the exact original failing input. Kiro implemented `src/coach/retest.ts`, carried `CoachConstraint[]` through `/api/ai/revise`, validated returned programs, and stored an explicit result. A renamed copy still fails; a rule-breaking revision is invalid. The interface can show that a revision did not fix the failure.

## A coaching workflow that exposes the evidence

Kiro refined the situation, test and practice screens: text and board input, visible progress, replay beside failure analysis, narrower layouts and printable practice phases. It also fixed print regressions discovered during verification. The work was scoped around the existing `src/coach/Workbench.tsx`, preserving the case, notebook and training-log functionality.

## Facts are computed; advice is generated

Model-mode comparisons exposed an important weakness: a reply could have valid JSON and genuine evidence identifiers while still misrepresenting a rollout. Kiro implemented the program-generated “What the tests show” card and a smaller model input derived from the same facts. The card distinguishes completed actions, actions that started but did not finish, and actions whose cue was never met. It remains visible while AI is pending, cancelled or unavailable. I kept reasoning mode enabled; the small comparisons do not establish a general speed or quality advantage.

## Production and verification

Kiro added provider usage accounting, per-attempt timing records, bounded correction behavior, the production server, deployment templates and release checks. Codex reviewed changes and handled separate acceptance and deployment work. The dated work log identifies what was inherited, implemented, tested with scripted responses, or checked using a real provider.

## Files to inspect

- `.kiro/specs/touchline-lab/requirements.md`, `design.md`, `tasks.md`
- `.kiro/steering/product.md`, `tech.md`, `structure.md`
- `docs/kiro-work-log.md`
- `src/coach/retest.ts`, `src/coach/brief-facts.ts`, `src/coach/ui/SimulationFacts.tsx`
- `server/coach.ts`, `server/policy.ts`, `server/attempts.ts`

I do not claim the use of Kiro hooks, MCP, Crew or custom Kiro agents that were not part of this work. The video is a local recording of the candidate application, with a labelled recorded AI case and a fresh execution of the local test suite. It is not a live AI-generation demonstration.
