// Scripted browser state checks. Each test uses a fresh, isolated browser context (own IndexedDB/localStorage).
// Network timing for cancel/switch tests uses request interception ("scripted responses"): this is NOT live AI.
// Live-provider checks are in qa/live-*.mjs and qa/coaching-output.mjs.
import fs from 'node:fs';
import { check, finish, launch, loadExample, OUT, startDevApp } from './lib.mjs';
const URL_BASE = await startDevApp();

const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const CENTRAL = 'docs/evidence/kiro/central-midfielder-live-2026-11-26-v2-after-prompt-change.json';
const WINGER = 'docs/evidence/kiro/constrained-winger-live-2026-11-26.json';
const activeRev = data => data.case.revisions.find(r => r.id === data.case.activeRevisionId);
const centralRev = activeRev(read(CENTRAL));
const wingerRev = activeRev(read(WINGER));
const intakeReply = { message: 'Draft ready.', questions: [], session: centralRev.session, constraints: centralRev.constraints, resources: read(CENTRAL).case.resources, meta: centralRev.meta };
const reviseReply = { revision: { plan: wingerRev.session.plans.find(p => p.id === 'plan-quick-release-9-shot-rev1'), changes: ['Scripted revision.'], explanation: 'Scripted test response.' }, meta: wingerRev.meta };

function stall(page, pattern, body) {
  let release; const gate = new Promise(r => { release = r; }); const state = { hits: 0, fulfilled: 0, release: () => release() };
  page.route(pattern, async route => { state.hits++; await gate; try { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }); state.fulfilled++; } catch { /* request was aborted by the app */ } });
  return state;
}
async function exportCase(page) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
  return JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
}
const optionCount = page => page.locator('.coach-option').count();
const selectedCase = page => page.locator('select[aria-label="Local cases"]').inputValue();

// 1. Cancel during generation: busy state ends, late completion cannot create a case or clear newer input.
{
  const { browser, page, errors } = await launch();
  const gate = stall(page, '**/api/ai/coach/intake', intakeReply);
  await page.goto(URL_BASE); await page.waitForTimeout(800);
  await page.locator('textarea').first().fill('Cancel test: our #6 is pressed in the centre.');
  await page.getByRole('button', { name: /Build my situation|Build from text/ }).click();
  await page.getByRole('button', { name: 'Cancel' }).waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
  check('cancel generation: notice shown and busy state ends', (await page.getByText('Cancelled. Your completed work is still available.').count()) === 1 && await page.getByRole('button', { name: /Build my situation|Build from text/ }).isEnabled());
  await page.locator('textarea').first().fill('A newer description typed after cancelling.');
  gate.release(); await page.waitForTimeout(1500);
  check('cancel generation: late response creates no case and no scene', (await page.locator('select[aria-label="Local cases"]').count()) === 0 && (await page.locator('.workflow-next').count()) === 0, `request hits ${gate.hits}, fulfilled ${gate.fulfilled}`);
  check('cancel generation: newer typed input is not cleared', (await page.locator('textarea').first().inputValue()) === 'A newer description typed after cancelling.');
  check('cancel generation: no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 2. Control (stub is a valid response) + cancel during revision.
{
  const { browser, page, errors } = await launch();
  await loadExample(page); await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite');
  const before = await optionCount(page);
  const control = stall(page, '**/api/ai/revise', reviseReply); control.release();
  await page.getByRole('button', { name: /Revise & retest/ }).click();
  await page.waitForFunction(n => document.querySelectorAll('.coach-option').length > n, before, { timeout: 30000 }).catch(() => {});
  check(`control: scripted revise response is accepted when not cancelled (${before} -> ${await optionCount(page)} options, retest block ${await page.locator('.tactical-retest').count()})`, (await optionCount(page)) === before + 1 && (await page.locator('.tactical-retest').count()) === 1);
  await browser.close();
}
{
  const { browser, page, errors } = await launch();
  await loadExample(page); await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite');
  const before = await optionCount(page);
  const gate = stall(page, '**/api/ai/revise', reviseReply);
  await page.getByRole('button', { name: /Revise & retest/ }).click();
  await page.getByRole('button', { name: 'Cancel' }).waitFor();
  check('cancel revision: Revise is disabled while the request runs', await page.getByRole('button', { name: /Revise & retest/ }).isDisabled());
  await page.getByRole('button', { name: 'Cancel' }).click();
  gate.release(); await page.waitForTimeout(1500);
  check('cancel revision: late response appends no option and no retest', (await optionCount(page)) === before && (await page.locator('.tactical-retest').count()) === 0, `hits ${gate.hits}`);
  check('cancel revision: busy ends and Revise is available again', await page.getByRole('button', { name: /Revise & retest/ }).isEnabled());
  check('cancel revision: exported case still has one revision lineage entry per original (no new revision)', (await exportCase(page)).case.revisions.every(r => r.kind !== 'revision'));
  check('cancel revision: no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 3. Switching cases during a request is blocked; after cancel + switch, a late response cannot touch either case.
{
  const { browser, page, errors } = await launch();
  await loadExample(page);
  const exampleId = await selectedCase(page);
  await page.locator('input[type=file]').first().setInputFiles(CENTRAL); await page.waitForTimeout(2500);
  const otherId = await selectedCase(page);
  check('two distinct cases exist', !!exampleId && !!otherId && exampleId !== otherId);
  await page.locator('select[aria-label="Local cases"]').selectOption(exampleId); await page.waitForTimeout(500);
  await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite');
  const exampleOptions = await optionCount(page);
  const gate = stall(page, '**/api/ai/revise', reviseReply);
  await page.getByRole('button', { name: /Revise & retest/ }).click();
  await page.getByRole('button', { name: 'Cancel' }).waitFor();
  check('switch during request: case selector, New analysis and Import are disabled', await page.locator('select[aria-label="Local cases"]').isDisabled() && await page.getByRole('button', { name: /New analysis/ }).isDisabled() && await page.getByRole('button', { name: 'Import' }).isDisabled());
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('select[aria-label="Local cases"]').selectOption(otherId); await page.waitForTimeout(700);
  gate.release(); await page.waitForTimeout(1500);
  check('switch after cancel: late response leaves the newly selected case selected', (await selectedCase(page)) === otherId);
  await page.goto(URL_BASE + '#compare'); await page.waitForTimeout(1500);
  const otherOptions = await optionCount(page);
  await page.locator('select[aria-label="Local cases"]').selectOption(exampleId); await page.waitForTimeout(700);
  await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite');
  check(`switch after cancel: neither case gained the late revision (example ${exampleOptions} -> ${await optionCount(page)}, other ${otherOptions} options)`, (await optionCount(page)) === exampleOptions && otherOptions === 3);
  check('switch: no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 4. Keyboard drag + drag after testing -> new revision, stale evidence not shown as current.
{
  const { browser, page, errors } = await launch();
  await loadExample(page);
  await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite');
  const beforeCounts = await page.locator('.tactical-suite-metrics').innerText();
  await page.goto(URL_BASE + '#scenario'); await page.waitForSelector('[data-testid="player-7"]');
  const marker = page.locator('[data-testid="player-7"]');
  const pos = async () => { const t = await marker.getAttribute('transform'); const m = t.match(/translate\(([-\d.]+),\s*([-\d.]+)\)/); return { x: +m[1], y: +m[2] }; };
  const start = await pos();
  await marker.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  check('keyboard drag: player marker takes focus with a visible ring', await page.evaluate(() => { const e = document.activeElement; return e?.getAttribute('data-testid') === 'player-7' && getComputedStyle(e).outlineStyle !== 'none'; }));
  for (let i = 0; i < 3; i++) await marker.press('ArrowRight');
  await marker.press('ArrowUp');
  const end = await pos();
  check(`keyboard drag: #7 moved +3 m right and 1 m up (${start.x},${start.y} -> ${end.x},${end.y})`, Math.abs(end.x - start.x - 3) < 0.01 && Math.abs(end.y - start.y + 1) < 0.01);
  const exported = await exportCase(page);
  const rev = activeRev(exported); const carrier = rev.session.scene.players.find(p => p.id === rev.session.scene.focusId);
  check(`keyboard drag: ball follows the carrier in the stored scene (ball ${JSON.stringify(rev.session.scene.ball)}, carrier #${carrier.number} ${carrier.x},${carrier.y})`, carrier.id === 7 && rev.session.scene.ball.x === carrier.x && rev.session.scene.ball.y === carrier.y);
  const original = exported.case.revisions[0];
  check('drag after testing: four manual revisions were added; the original revisions keep their coordinates', exported.case.revisions.filter(r => r.kind === 'manual').length === 4 && original.session.scene.players.find(p => p.id === 7).x === start.x);
  check('drag after testing: the new revision needs a program refresh and carries no evidence', rev.needsProgramRefresh === true && rev.evidence === undefined);
  await page.goto(URL_BASE + '#compare'); await page.waitForTimeout(1500);
  check('drag after testing: test bench no longer shows the old counts as current', (await page.locator('.tactical-test-suite').count()) === 0 && /Confirm the current facts|Put the options under test/.test(await page.locator('.coach-content').innerText()), beforeCounts.replace(/\n+/g, ' '));
  await page.goto(URL_BASE + '#training'); await page.waitForTimeout(1200);
  check('drag after testing: practice is not presented as current', (await page.locator('.coach-practice-card').count()) === 0);
  await page.goto(URL_BASE + '#brief'); await page.waitForTimeout(1200);
  check('drag after testing: brief is not presented as current', !/Conditional guidance|The decision/.test(await page.locator('.coach-content').innerText()));
  check('keyboard/drag: no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 5. Reload + JSON round trip with a revision that carries typed rules and a retest.
{
  const original = read(WINGER);
  const { browser, page, errors } = await launch();
  await page.goto(URL_BASE); await page.waitForTimeout(800);
  await page.locator('input[type=file]').first().setInputFiles(WINGER); await page.waitForTimeout(3000);
  await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite', { timeout: 30000 });
  const block = async () => (await page.locator('.tactical-retest').count()) ? (await page.locator('.tactical-retest').first().innerText()).replace(/\n+/g, ' ') : '';
  const first = await block();
  await page.locator('.tactical-test-report').first().screenshot({ path: `${OUT}/12-reopened-case-opens-on-retest.png` });
  check('import: active revision shows its stored original-input retest', /Passes the original failing input/.test(first), first.slice(0, 60));
  await page.reload(); await page.waitForSelector('.tactical-test-suite', { timeout: 30000 }); await page.waitForTimeout(1000);
  check('reload: case, active revision and retest survive in IndexedDB', (await block()) === first && (await page.locator('select[aria-label="Local cases"]').count()) === 1);
  const exported = await exportCase(page);
  const a = activeRev(original), b = activeRev(exported);
  check('export: lineage (ids, parents, kinds), constraints, scene and retest equal the imported file', JSON.stringify(exported.case.revisions.map(r => [r.id, r.parentId, r.kind])) === JSON.stringify(original.case.revisions.map(r => [r.id, r.parentId, r.kind]))
    && JSON.stringify(b.constraints) === JSON.stringify(a.constraints) && JSON.stringify(b.session.scene) === JSON.stringify(a.session.scene) && JSON.stringify(b.retest) === JSON.stringify(a.retest));
  fs.writeFileSync(`${process.env.KIROCREW_SCRATCH ?? '/tmp'}/roundtrip.json`, JSON.stringify(exported));
  await browser.close();
  const second = await launch();
  await second.page.goto(URL_BASE); await second.page.waitForTimeout(800);
  await second.page.locator('input[type=file]').first().setInputFiles(`${process.env.KIROCREW_SCRATCH ?? '/tmp'}/roundtrip.json`); await second.page.waitForTimeout(3000);
  await second.page.goto(URL_BASE + '#compare'); await second.page.waitForSelector('.tactical-test-suite', { timeout: 30000 });
  check('second import of the exported file in a fresh context reproduces the retest block', (await second.page.locator('.tactical-retest').first().innerText().catch(() => '')).replace(/\n+/g, ' ') === first);
  check('round trip: no page errors', errors.length === 0 && second.errors.length === 0, errors[0] ?? second.errors[0]);
  await second.browser.close();
}

// 6. Reduced motion: decorative motion stops, replay stays usable.
for (const reduce of [false, true]) {
  const { browser, page, errors } = await launch({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await loadExample(page); await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite'); await page.waitForTimeout(600);
  const motion = await page.evaluate(() => { const card = document.querySelector('.coach-card'); const button = document.querySelector('.coach-shell .coach-button');
    return { animation: getComputedStyle(card).animationName, transition: getComputedStyle(button).transitionDuration }; });
  if (!reduce) check(`baseline (no preference): cards animate in (${motion.animation})`, motion.animation !== 'none');
  else {
    check(`reduced motion: card entrance animation off (${motion.animation}) and button transitions off (${motion.transition})`, motion.animation === 'none' && /^0s(, 0s)*$/.test(motion.transition));
    const output = page.locator('.coach-playback output'); const t0 = await output.innerText();
    await page.getByRole('button', { name: /Play replay/ }).click(); await page.waitForTimeout(900);
    const t1 = await output.innerText();
    check(`reduced motion: user-controlled replay still plays (${t0} -> ${t1})`, t0 !== t1);
    await page.getByRole('button', { name: /Pause replay/ }).click();
    const slider = page.getByRole('slider', { name: 'Replay time' }); await slider.fill('10');
    check('reduced motion: replay scrubber still works', /1\.0 \//.test(await output.innerText()));
  }
  check(`motion ${reduce ? 'reduced' : 'default'}: no page errors`, errors.length === 0, errors[0]);
  await browser.close();
}

// 7. Narrow layout: primary controls reachable on every main screen, no page-level overflow.
{
  const { browser, page, errors } = await launch({ viewport: { width: 390, height: 844 } });
  await loadExample(page);
  const reachable = async (name, locator) => {
    const el = page.locator(locator).first(); await el.scrollIntoViewIfNeeded();
    const r = await el.boundingBox();
    const ok = !!r && r.x >= 0 && r.x + r.width <= 390 + 0.5 && await el.evaluate(node => { const b = node.getBoundingClientRect(); const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!top && (node === top || node.contains(top)); });
    check(`390 px: ${name} is reachable and not covered`, ok);
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  await page.goto(URL_BASE + '#scenario'); await page.waitForTimeout(800);
  await reachable('next-step action (situation screen)', '.workflow-next button');
  check('390 px: situation screen has no horizontal overflow', !(await overflow()));
  await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-suite');
  await reachable('Run test suite', 'button:has-text("Run test suite")'); await reachable('Replay failing test', 'button:has-text("Replay failing test")'); await reachable('Revise & retest', 'button:has-text("Revise & retest")');
  check('390 px: test bench has no horizontal overflow', !(await overflow()));
  await page.goto(URL_BASE + '#training'); await page.waitForSelector('.coach-practice-card');
  await reachable('Print', 'button[aria-label="Print or save PDF"]'); await reachable('Log this training session', 'a:has-text("Log this training session")');
  check('390 px: practice screen has no horizontal overflow', !(await overflow()));
  check('390 px: no page errors', errors.length === 0, errors[0]);
  await page.screenshot({ path: `${OUT}/10-narrow-practice-390.png`, fullPage: true });
  await browser.close();
}
await finish();
