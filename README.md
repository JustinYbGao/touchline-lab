# Touchline Lab

**Give AI football advice a failing test.**

![Touchline Lab — football meets software testing](docs/submission-assets/cover.png)

Touchline Lab combines AI-generated tactical programs, a short football simulator, and property-based counterexample search. A coach can describe a moment, position the players, compare options against the same defensive conditions, replay a failure, and turn the evidence into a practice.

Built for the **Frankenstein** category of Kiroween 2026.

See the [release verification record](docs/PUBLICATION.md) for what was checked on the hosted candidate.

## Try it

[Watch the 2-minute-20-second demo](https://youtu.be/l5H8PXBFZbU)

[Judge application](https://touchline.justinybgao.com/) — judge credentials are supplied privately in the Devpost submission.

Start with **Try a complete example** to inspect a labelled recorded case. It includes model-generated material and reproducible simulation evidence; opening it does not make a fresh model call. Or start a new analysis with a written description and the draggable board. The interface is in English; inputs can be in English or Chinese.

The main workflow is:

1. **Set the situation:** combine text and player positions, confirm the facts and constraints, and generate candidate programs.
2. **Test the options:** compare shared simulation inputs, find and replay counterexamples, and inspect the actions that actually executed. A revised option is checked against the original failing input.
3. **Build a practice:** read the simulation facts and AI coaching advice, then create a drill for the available players and time. Print it or record observations in the session log.

Player notes, development reviews and training logs support this main workflow. Cases are stored in the current browser and can be exported and imported as JSON.

## Run locally

Use Node.js 20.19+ or 22.12+ and install the locked dependencies:

```sh
npm ci
```

Create `.env.local` in the project root, preserving it if it already exists:

```dotenv
DEEPSEEK_API_KEY=your_server_side_key
```

Then start the development server:

```sh
npm run dev
```

Open `http://127.0.0.1:5173/`. New model generation needs network access and a funded provider account. Keep the key on the server: do not prefix it with `VITE_`, paste it into the webpage, or commit it. Recorded examples and local simulation can be explored without generating new model output.

## Check and build

```sh
npm test
npm run build
npm run build:server
```

Opt-in live-model diagnostics are separate from ordinary tests and incur provider charges when explicitly enabled. A successful test command does not establish football quality or coaching effectiveness.

Production uses the built Node server, which hosts both the frontend and model endpoints. A static-only deployment cannot serve the model routes. See `docs/DEPLOYMENT_PLAN.md` and the templates in `deploy/` for HTTPS proxying, Basic authentication and environment configuration. Production usage thresholds are soft and held in memory; they are not an account-wide spending cap.

## See the workflow

| Replay a failing tactical test | Turn the evidence into a practice |
| --- | --- |
| ![Counterexample replay](docs/submission-assets/counterexample.png) | ![Practice setup and coach cues](docs/submission-assets/practice.png) |

These screenshots show a labelled recorded AI case. The test suite executes locally; opening the case does not generate new model output.

## What makes it Frankenstein

A tactic becomes an executable program. Defensive responses become test inputs. A failed comparison becomes a replayable counterexample. A revision must face the same failing input again.

AI proposes the programs and coaching material. Application code computes the simulation outcomes, checks constraints, and provides the facts card. Keeping those responsibilities distinct makes it possible to inspect and disagree with a recommendation.

## Architecture

- React, TypeScript and SVG for the coaching workbench and tactical board.
- A deterministic executor and Web Worker for shared-condition simulation.
- `fast-check` for bounded counterexample search and shrinking.
- A Node service for DeepSeek requests, validation, constraint checks and one bounded correction.
- IndexedDB and JSON export for local cases, versions and training records.

The app keeps reasoning mode as its default. It makes no general speed claim based on the small number of recorded model-mode comparisons.

## Kiro development

See the English [Kiro development narrative](docs/KIRO_USAGE.md) and [submission verification notes](docs/SUBMISSION_VERIFICATION.md).

An initial prototype was continued in Kiro. Kiro implemented explicit original-input regression, constraint propagation for revisions, workflow and print refinements, provider accounting and diagnostics, the program-generated facts card, and release preparation. Independent AI review, acceptance and deployment work are recorded separately.

The repository retains the inherited specifications in `.kiro/specs/touchline-lab/`, project guidance in `.kiro/steering/`, and the dated implementation record in `docs/kiro-work-log.md`. Their provenance is preserved; this is not a claim that Kiro authored the initial prototype or every specification.

## Boundaries

- The simulator models a ground-ball sequence of up to ten seconds. It does not reconstruct video or simulate an entire match, aerial play or full physical contact.
- Defensive assumptions and scoring are not calibrated to real match probabilities. A simulated shot is not a goal, and retained possession can include stalled runs.
- A revision can still fail the original test. An AI suggestion for a new action remains untested until explicitly evaluated.
- Practice diagrams adapt the evidence into a teaching exercise; the simulator does not prove that the drill improves a player. Professional coach validation remains outstanding.
- Saved cases belong to the current browser. This is not a cloud account or team collaboration service.

## Assets and license

Barlow Condensed and DM Sans are distributed with their original OFL texts in `public/fonts/`. The decorative football image was generated for this project; its provenance is recorded in `docs/football-visual-design.md`. The submission workflow does not depend on Metrica sample data, which is excluded from the public source distribution.

Project source: [MIT](LICENSE). Third-party fonts retain their own OFL licenses. See [asset credits](docs/ASSET_CREDITS.md).
