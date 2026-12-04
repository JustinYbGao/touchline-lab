# Archived continuation prompt — superseded

**Use [KIRO_NEXT_PROMPT.md](KIRO_NEXT_PROMPT.md) for the current phase.** The owner's latest decision on 2026-11-25 is to continue in this existing `touchline-lab` checkout, redesign the frontend and complete integration. The separate full-rebuild route is superseded. This initial handoff prompt is historical; preserve Kiro's completed task 5 and follow the newer phase priorities.

You are taking over Touchline Lab as a product engineer, frontend designer and testing engineer. Build a polished, working football decision-training application. The product direction below is settled; make reasonable implementation decisions and continue developing, rather than restarting an open-ended product brainstorm. Speak to me in Chinese. All product UI and generated user-facing coaching content must be English; accept natural-language input in Chinese or English.

## 1. Read the handoff and choose the correct starting mode

Read these project files before changing code:

1. `docs/kiro-handoff/START_HERE.md`
2. `.kiro/steering/product.md`, `tech.md`, `structure.md`
3. `.kiro/specs/touchline-lab/requirements.md`
4. `.kiro/specs/touchline-lab/design.md`
5. `.kiro/specs/touchline-lab/tasks.md`
6. `docs/kiro-handoff/VISUAL_REFERENCE.md` and its screenshots
7. `docs/kiro-handoff/AI_BEHAVIOR.md`, `ACCEPTANCE.md`, `CURRENT_STATE.md`

If source code already exists, inspect and run it first. Preserve working functionality, local case formats, visual assets, and existing uncommitted work. Do not replace it with a new framework or a generic dashboard. If the project is empty, reconstruct the same product from these specifications, beginning with one working end-to-end case. Small layout and implementation differences are welcome when they improve clarity without changing the core product.

The existing prototype and handoff were produced with AI assistance before the Kiro phase. Your future changes are the Kiro work. Keep that provenance accurate; do not invent historical Kiro sessions, hooks, results or commits. The unchecked task list is your verification/development queue, not a claim that every feature is missing.

## 2. The user and the job

The user is a football coach or player-development analyst preparing a session or discussing an adjustment during a match break. They want to improve a particular player's decision in a local football situation. They need to compare plausible choices, see what makes each fail, and turn the evidence into a useful practice.

Our signature example: a right winger repeatedly cuts inside and shoots without checking the crossing opportunity. The coach wants the player to recognise when to cross, combine with a supporting full-back, continue carrying, or still shoot if the cue supports it. **Do not force crossing to win.** The purpose is conditional decision learning.

We are not building full-match prediction, automatic match-video reconstruction, real-time wearable instructions or a professional scouting database. A simple local episode with real execution and honest evidence is more valuable than many decorative claims.

## 3. The Frankenstein mechanism must be real and visible

Combine three systems:

1. A language model interprets a coaching situation and proposes executable attacking options and defensive responses.
2. A deterministic football executor simulates the frozen programs. Property-based testing deliberately searches for inputs that falsify a tactical claim, simplifies a failing input, and verifies it by replay.
3. AI converts those measured failures and alternatives into conditional coaching guidance and a training activity.

Show this loop in the interface:

**Generate options → Stress-test → Simplify failure → Replay → Revise & retest → Build a practice.**

The tactical plan is the object under test. Opponent responses and bounded uncertainty are test inputs. A failure is defined by an explicit predicate. A saved seed, condition, program version and engine version make it reproducible. Merely showing random animations or writing “AI stress test” on a card does not satisfy the product.

AI owns interpretation, tactical sequences, opponent hypotheses, revisions, advice and practice design. Code owns coordinates, validation, mechanics, rules, metrics, shared conditions, counterexample verification and persistence. Do not hard-code a menu of four tactical answers and ask the model to reword them. Do not ask an LLM to fabricate hundreds of simulation results. Freeze the generated programs before testing; no model call is needed inside each simulation tick.

## 4. Make the main workflow immediately usable

Keep three primary steps in the navigation and a compact progress guide:

### Step 1 — Set the situation

Desktop: short natural-language form on the left, large draggable tactical board on the right. On a narrow screen, stack them. The main heading is “Start with a moment”. Explain the division in one sentence: “Use words for the problem. Use the board for positions.”

Provide a small useful starting board with home/away players. These are suggestions until the coach drags, edits or explicitly adopts them. Let the coach choose a home ball carrier, drag players, edit shirt numbers and roles, add/remove players and reset the board. Selecting the carrier confirms its position; the ball follows it. Only confirmed positions are sent as facts. Resetting the board must preserve typed text.

The main action is “Build from text & board” when positions are confirmed, otherwise the equivalent text-only action. Provide “Try a complete example” as a clearly labelled saved walkthrough. Preserve the text and board during clarification, errors, navigation and refresh.

If essential context is missing, ask at most three focused questions and retain previous answers. If text conflicts with an explicit board placement or possession, ask about that conflict rather than silently choosing a version. Use approximate AI-inferred positions when exact coordinates are absent, and label them assumptions.

On generation, display an editable 22-player situation and separate coach facts, AI assumptions, unknowns and constraints in compact disclosures. Manual positions and identities must survive generation exactly. Later corrections produce new case revisions and invalidate stale results; they must not secretly alter unrelated facts or opponent programs.

### Step 2 — Test the options / Tactical test bench

Make software testing a visible product feature:

- Identity: “Football × software testing” and “AI proposes moves. Tests try to break them.”
- Real counters: batch runs, shared test inputs, options with counterexamples.
- Usually three AI-generated option cards, each with actual shot/turnover/retained counts and its own testing status.
- Selecting an option updates its report and replay.
- A report separates coach rules, action execution, and counterexample search.
- A found failure shows the observed football outcome, exact defensive input, generated-input count, accepted shrink count, and “Replay failing test” / “Revise & retest”.
- “Test contract & reproduction details” holds the detailed predicate, seed, shrink path and model provenance.
- Replay shows actual computed frames. A same-input alternative uses exactly the same input; a successful baseline from different conditions is explicitly labelled as a baseline.
- No counterexample means “No counterexample found” in the bounded search, never “safe”, “optimal” or “all tests passed”. An unrun search is a distinct state.

Keep failed and stalled plans visible. When every option is poor, explain that the evidence is insufficient and offer correction/revision; do not quietly relabel the least-bad plan a successful recommendation.

Preserve the current default testing mechanics unless you explicitly version and validate an improvement: 24 shared inputs per opponent program, seed 20261116, reaction delay 0–0.8 seconds, defensive speed multiplier 0.85–1.10, lateral pass error −1 to +1 metre; up to 128 counterexample evaluations per plan including attempted shrinks. The failure threshold is 0.12 model utility against a successful baseline or a successful same-input alternative. Read the full predicate in the design document. These are model assumptions, not calibrated match probabilities.

“Revise & retest” must preserve the original and run the revised candidate. The reference prototype reruns the common pool; a priority improvement is to preserve the old failing input explicitly and report whether the revision fixes that exact case as well as its shared-batch tradeoff. A new plan or a higher average alone does not prove a fix. Never alter the opponent or relax the predicate to obtain a favourable result.

### Step 3 — Build a practice / Practice studio

Use the evidence to create a concrete activity with the available players, goalkeepers, area and time. Show a large setup diagram, a compact phase schedule, the active phase instructions, reset/rotation, defender variations and observable coaching cues. A verified counterexample must inspire at least one variation with a source evidence link.

The training should teach reading the defender and support, not always performing one prescribed action. Include observation, decision and execution as separate assessment categories. This reduced-player drill is a coaching adaptation of the simulated situation; do not claim that its outcomes were numerically validated by the 22-player executor. Allow printing and opening the session log.

### Supporting tools

Keep Player notebook, Coaching brief and Session log in a secondary navigation group. Preserve them in an existing checkout; in a fresh build, complete them after the core three-step loop.

The notebook stores source-linked observations, confirmed versus draft status, and separate perception/decision/execution assessments. AI may extract notes and suggest supported/challenged training hypotheses. A board reconstructed from an observation is labelled hypothetical. Local video is only for playback and timestamps, not automatic tracking.

The brief offers a small number of conditional instructions with evidence, risks and fallback choices. The session log freezes the exact practice and records baseline/practice/transfer repetitions. Unknown assessments are excluded from rated denominators. Changing future training must not rewrite completed session records.

## 5. Preserve the visual character

Use the supplied screenshots and existing assets. This is a premium night-football coaching workspace: near-black green/charcoal surfaces, restrained chartreuse highlights, condensed bold uppercase display typography, clean readable body text, stadium lights, pitch lines, shirt numbers and football-specific graphics.

Reference tokens: background `#0c1012`, panel `#141a1d`, line `#2c363a`, primary text `#f0f3ed`, muted `#a0ada9`, primary accent `#ceff65`, failure accent warm orange. Fonts: Barlow Condensed ExtraBold for display; DM Sans for controls/body. Local font files, licenses and original night-football artwork are supplied.

Use a roughly 216 px desktop navigation rail, generous content space, one strong primary action per step, concise default copy and expandable details. Use the large real pitch as the main visual object. Keep editable boards flat and coordinate-correct; mild perspective is allowed on a static training setup. Separate overlapping display badges with leader lines while preserving the actual player coordinates and number of players. Never hide a marker to avoid overlap.

Small spacing, icons and component choices may differ. Do not replace the visual language with a white admin template, excessive gradients, a generic purple AI chatbot, dense documentation on every screen, or a static field image pretending to be an interactive board. Decorative art must not claim to depict the selected real player. Honour keyboard access, visible focus and reduced motion.

## 6. Engineering expectations

Continue the existing React + TypeScript + Vite project, pure TypeScript simulation, fast-check, Web Workers, SVG board and local persistence. Keep the provider behind the existing server boundary. The current configured model is `deepseek-flash`; verify provider availability before changing it, and do not downgrade or silently fall back. Model choice is an implementation detail; truthful provenance and valid structured output matter more than the provider name.

Keys stay in server-side `.env.local`, never `VITE_` variables or browser storage. Missing keys and failed calls produce an honest error; the explicitly saved example remains usable without live AI. Retain JSON schema plus semantic validation, a bounded correction attempt, timeout/cancellation, stale-request protection, and real model/token metadata.

Persist cases and revisions in IndexedDB; keep per-case input drafts separate. Support validated JSON export/import and recovery from one bad case without destroying others. A static `dist/` deployment alone does not host the model API. The current Node/Vite service is local-only; do not claim a public release until an actual server deployment, access controls and usage limits are implemented and verified.

The simulator is a simplified, uncalibrated model of one ground-ball possession lasting up to 10 seconds. No aerial play, full-match tactics, guaranteed best action, or automatic inference of what a player actually saw. Present these limits in context, not as walls of text before the user can act.

## 7. Work order and definition of done

1. Inspect the source and run the current tests/build. Report a concise implementation audit and which mode you are in; then proceed.
2. Preserve or build the visual shell, text + board intake and clarification.
3. Establish valid structured AI programs and exact preservation of coach facts.
4. Validate deterministic execution, shared-condition comparison, fast-check search, shrinking and verified replay.
5. Make the test bench accurate and usable, including negative/no-result states.
6. Finish evidence-grounded revision, practical training and source-linked supporting tools.
7. Check local save/restore, stale-result invalidation, keyboard/mobile behaviour and the end-to-end acceptance scenarios.
8. Update the Kiro task list with actual evidence, record real Kiro contributions and leave a working local preview.

Do not stop after producing a plan or screenshots of mock data. Work through the runnable product. If an external credential is missing, finish all independent implementation and recorded-example verification; identify only the live checks that remain blocked. Do not make paid live calls in an unbounded loop.

Use `docs/kiro-handoff/ACCEPTANCE.md` as the completion checklist. Each visible number, status and replay must connect to real data. Test changing the position, moving the opponent, forbidding an action, restoring a case, a failed AI response, an unchanged revision, no-counterexample search and an option with no applicable ball actions. Validate a different football position so the product cannot be a disguised right-winger template.

Show progress with concise updates about working behaviour and unresolved issues. For each completed milestone, state what works, what was tested and what remains. Prefer fixing concrete gaps over adding speculative features. Maintain English product copy and the compact, football-led design throughout.

Begin now by inspecting the repository and reading the handoff. Continue into implementation after the initial audit.
