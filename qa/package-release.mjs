// Builds the release archive for the owner's server: the project as the Docker build context sees it (same patterns as .dockerignore), scanned for
// secrets, packed into release/touchline-lab-context-<date>.tar.gz with a SHA-256 file and a file list. Nothing is uploaded and no remote is contacted.
//   npm run package:release
// The archive contains source only: no .env.local, no node_modules, no dist, no git history, no screenshots or live evidence, and no Metrica derivative.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { stageContext } from './context-lib.mjs';

const run = promisify(execFile);
const root = process.cwd();
// RELEASE_LABEL=<name> gives a candidate its own file name (touchline-lab-context-<date>-<name>.tar.gz). An existing archive is never overwritten:
// the published 2026-11-29 package must stay byte-identical, so without a new name the build refuses.
const label = (process.env.RELEASE_LABEL ?? '').trim();
if (label && !/^[a-z0-9][a-z0-9.-]{0,40}$/.test(label)) throw new Error('RELEASE_LABEL may use lowercase letters, digits, dots and hyphens only.');
const stamp = new Date().toISOString().slice(0, 10) + (label ? `-${label}` : '');
const out = path.join(root, 'release');
fs.mkdirSync(out, { recursive: true });
const stage = fs.mkdtempSync(path.join(process.env.KIROCREW_SCRATCH ?? os.tmpdir(), 'touchline-release-'));
const failures = [];
const must = (ok, message) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${message}`); if (!ok) failures.push(message); };

try {
  const { files, bytes } = stageContext(root, stage);
  console.log(`staged ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB`);

  // What must not be there, and what the server build needs.
  must(!files.some(f => /(^|\/)\.env($|\.)/.test(f) && f !== '.env.example'), 'no .env file other than the blank .env.example');
  must(!files.some(f => /^(node_modules|dist|dist-server|\.git|\.qa-tools|release)\//.test(f)), 'no node_modules, build output, git history, QA tooling or earlier archives');
  must(!files.some(f => /^docs\/(kiro-screenshots|evidence)\//.test(f)), 'no screenshots and no live-case evidence');
  must(!files.includes('public/data/metrica-example.json') && !files.includes('scripts/import-metrica.mjs'), 'no Metrica sample-data derivative');
  for (const needed of ['Dockerfile', 'package-lock.json', 'deploy/docker-compose.yml', 'deploy/Caddyfile.touchline', 'deploy/touchline.env.example', 'server/production.ts', 'public/data/ai-example.json', 'public/data/player-development-example.json'])
    must(files.includes(needed), `contains ${needed}`);

  // Secret scan over every staged text file. Patterns only: it does not read .env.local.
  const patterns = [
    [/\bsk-[A-Za-z0-9]{24,}\b/, 'a provider-key-shaped token (sk- followed by 24+ letters or digits)'],
    [/^[ \t]*DEEPSEEK_API_KEY[ \t]*=[ \t]*(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{16,}[ \t]*$/m, 'a DEEPSEEK_API_KEY assignment with a key-like value (16+ letters or digits, at least one digit)'],
    [/^[ \t]*BASIC_AUTH_PASSWORD[ \t]*=[ \t]*[A-Za-z0-9_-]{12,}[ \t]*$/m, 'a BASIC_AUTH_PASSWORD assignment with a password-like value (12+ letters or digits)'],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key block'],
  ];
  const hits = [];
  for (const file of files) {
    let text; try { text = fs.readFileSync(path.join(stage, file), 'utf8'); } catch { continue; }
    if (text.includes('\u0000')) continue;
    for (const [pattern, name] of patterns) if (pattern.test(text)) hits.push(`${file}: ${name}`);
  }
  must(hits.length === 0, `secret scan over ${files.length} files finds nothing${hits.length ? ': ' + hits.join('; ') : ''}`);
  if (failures.length) throw new Error('Refusing to write an archive: ' + failures.length + ' check(s) failed.');

  fs.writeFileSync(path.join(stage, 'RELEASE-MANIFEST.txt'), [
    `Touchline Lab release context, ${stamp}`,
    `Files: ${files.length}  Bytes: ${bytes}`,
    'Built from this checkout by qa/package-release.mjs using the patterns in .dockerignore. Source only; no secrets are intended to be present.',
    'Deploy with docs/DEPLOYMENT_PLAN.md, section "Release runbook".', '', ...files,
  ].join('\n') + '\n');

  const archive = path.join(out, `touchline-lab-context-${stamp}.tar.gz`);
  if (fs.existsSync(archive)) throw new Error(`${path.relative(root, archive)} already exists and is not replaced. Set RELEASE_LABEL=<new-name> for a new candidate.`);
  await run('tar', ['--no-xattrs', '-czf', archive, '-C', stage, '.'], { env: { ...process.env, COPYFILE_DISABLE: '1' }, maxBuffer: 50_000_000 });
  const listing = (await run('tar', ['-tzf', archive], { maxBuffer: 50_000_000 })).stdout.split('\n').filter(Boolean);
  must(!listing.some(entry => /(^|\/)\._/.test(entry)), 'the archive holds no macOS AppleDouble (._*) entries');
  must(listing.some(entry => entry.endsWith('RELEASE-MANIFEST.txt')) && listing.some(entry => entry.endsWith('deploy/docker-compose.yml')), 'the archive lists its manifest and the compose file');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  fs.writeFileSync(`${archive}.sha256`, `${sha}  ${path.basename(archive)}\n`);
  console.log(`\n${path.relative(root, archive)}  ${(fs.statSync(archive).size / 1048576).toFixed(2)} MB\nsha256 ${sha}\nUpload nothing yet: this is a preparation step. After the owner authorizes the release, copy the archive and the .sha256 file to the server and run \`sha256sum -c\` there.`);
} catch (error) {
  console.error(String(error.message ?? error)); process.exitCode = 1;
} finally { fs.rmSync(stage, { recursive: true, force: true }); }
if (failures.length) process.exitCode = 1;
