# Submission artifact checks — December 3, 2026

## Source candidate

- The staged public source passed `npm test`: **448 passed, 11 skipped** across 34 passing and 8 skipped files.
- A normal `npm ci --no-audit --no-fund` installation succeeded in the independent public-source directory. After that fresh install, all 448 ordinary tests and both `npm run build` and `npm run build:server` passed again. The large frontend chunk advisory remains.
- Runtime source matches the December 2 candidate archive, SHA-256 `c336963b90785c54e2b48e8fab52ad440c4af5a121b0cb8270e550588d8b720f`.
- Packaging caught a temporary dependency symlink tracked by the initial snapshot. It was removed from the public branch, and the ignore pattern now covers both dependency directories and symlinks. The final source ZIP contains no symlinks or installed dependencies.
- The source keeps `.kiro/`, the English README, MIT license, QA scripts and required regression fixtures.
- It excludes the real environment file, private judge credentials, dependencies, build products, Metrica data and old release archives. The local provider key and actual judge password were checked against the staged files without printing them; neither was present.
- The initial full-source whitespace check reports inherited whitespace in the two original font license files and two QA files; those originals were retained. The remaining imported files and new submission documentation passed the check.
- The owner approved publication under MIT, Copyright 2026 Yubin Gao, and updating the existing judge site.

## Video

- File: `Touchline-Lab-Kiroween-2026-v2.mp4`
- Duration: **140.03 seconds**, under three minutes.
- H.264, **1920 × 1080**, 30 fps, yuv420p; AAC narration at 48 kHz.
- Full file decoded successfully with no reported decoder errors.
- Audio is present in all nine chapters. Measured peak is below full scale; narration loudness was normalized. English subtitles are burned in, with a separate 28-cue SRT file; all cue times are in bounds and do not overlap.
- Opening, interface, replay, testing connection, facts/advice, practice, Kiro attribution and ending frames were inspected. This is frame inspection and technical audio verification, not professional narration review.
- The app capture verified a changed player position and a new test worker job, including progress, delivered completion and the resulting UI state. No page errors occurred and no AI generation request was attempted.
- AI-generated material in the recording is explicitly a saved example. There is no newly generated revision in the video.

## Files to upload

Upload only the final MP4 to YouTube, optionally adding the separate SRT and supplied thumbnail. Publish only the prepared source directory to GitHub. The complete delivery ZIP is for the owner's convenience; it is not a substitute for a public repository and a public video link.

## Deployment record

Deployment and repository URLs are recorded in `PUBLICATION.md` once independently checked. No paid model calls are part of this release verification.

## December 3 wording and media revision

The public copy uses neutral descriptions for the inherited prototype and independent AI review. Kiro's actual implementation scope, model metadata and simulation outcomes are unchanged. The renamed live-case fixture is byte-for-byte identical to its prior version. After the fixture references changed, all 448 tests and both builds passed. The first test attempt was blocked by sandbox loopback permissions; the rerun allowed local sockets and made no provider calls.

The Kiro narration chapter and card were updated, and the complete video was re-exported as v2 with matching subtitles and transcript. Earlier delivered files remain local historical versions; use only v2 for upload. This is a new commit on the existing public branch; prior Git commits were not rewritten.
