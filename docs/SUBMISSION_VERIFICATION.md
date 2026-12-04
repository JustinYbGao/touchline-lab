# Submission verification and scope

Prepared December 3, 2026. This document distinguishes the candidate from the existing hosted release.

## Candidate

The application recording uses the December 2 judge candidate. The runtime source matches the candidate archive with SHA-256 `c336963b90785c54e2b48e8fab52ad440c4af5a121b0cb8270e550588d8b720f`.

The public-source candidate also includes QA scripts, curated regression fixtures, root `.kiro/` files, documentation and the owner-approved MIT license. It omits secrets, dependencies, build outputs, Metrica data, old release archives and raw private development evidence. Its packaging-only Metrica check reflects the deliberate absence of the source data as well as its absence from the image. Runtime application code is unchanged.

## Demonstrated behavior

The recording shows actual text input, board dragging, opening the labelled recorded case, running a new local test job, counterexample playback, simulation facts, saved coaching advice and saved practice instructions. Source materials document the optional AI revision path, but the recording does not claim to perform a new revision.

The recorded example has three options and 72 shared inputs per option. The low-cross option creates a shot in 43 of 72 runs and loses possession in 29. These are counts in a short synthetic simulator, not goals or real-world probabilities. The comparison replay includes a recorded search baseline; it is not described as a same-input alternative when the input differs.

## Real-model acceptance limitation

The separately authorized `judge-flow-1` run did not complete. Intake made two provider attempts: the first was truncated, and the corrective reply failed schema validation. No revision, brief or training was generated in that run. Its test harness reported successful evidence capture, not successful completion of the coaching workflow. The budget was not reused and the run was not repeated.

There is no professional coach validation. AI advice and drills remain proposals; a locally simulated tactic does not establish the effectiveness of the teaching exercise. New generation may take time or fail validation. The application is a bounded ground-ball prototype rather than a full-match predictor or video-analysis service.

## Publication status

The owner authorized public MIT source publication and the candidate deployment on December 3, 2026. The public repository is https://github.com/JustinYbGao/touchline-lab and the existing judge application has been updated. Hosted JavaScript and CSS match the locally verified candidate byte for byte. The owner supplied the uploaded video at https://youtu.be/l5H8PXBFZbU. An unauthenticated metadata check on December 4 reported public visibility, 140 seconds, 1080p and audio formats. Final Devpost submission is still pending. Judge credentials and production model limits are unchanged.

See the adjacent release-check record in the delivery kit for checks actually run on the final prepared artifacts.
