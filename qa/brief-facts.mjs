// Browser check of the brief page's program-stated facts, in headless Chromium with scripted network responses (NOT live AI).
// States: evidence and no AI reply; waiting for the AI; AI reply fails; cancel while waiting; evidence out of date after a board edit; switching case;
// desktop and narrow screen; print emulation. Each test uses a fresh browser context.
//   node qa/brief-facts.mjs
import fs from 'node:fs';
import { check, finish, launch, loadExample, OUT, startDevApp } from './lib.mjs';
const URL_BASE = await startDevApp();
const FROZEN = JSON.parse(fs.readFileSync('docs/kiro-handoff/review-evidence/review-2026-11-29-live-case.json', 'utf8'));
const frozenRev = FROZEN.case.revisions[0];
const briefReply = { brief: frozenRev.brief.value, meta: frozenRev.brief.meta };

/** Holds a matching request until released, then answers (or fails, or is cancelled by the page). */
function hold(page, pattern, answer) {
  let release; const gate = new Promise(resolve => { release = resolve; }); const state = { hits: 0, fulfilled: 0, release: () => release() };
  page.route(pattern, async route => { state.hits++; await gate; try { await route.fulfill(answer); state.fulfilled++; } catch { /* aborted by the app */ } });
  return state;
}
const ok = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const fail = (status, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ error }) });
const content = page => page.locator('.coach-content').innerText();
const plan = (page, id) => page.locator(`[data-plan-id="${id}"]`).innerText();

/**
 * Imports the frozen live case WITHOUT its AI brief and practice, through the page's own Import control: a reopened case with simulator evidence and no AI reply.
 * (The recorded example already carries an AI brief, so it cannot show this state.)
 */
const withoutAi = () => { const copy = structuredClone(FROZEN); const rev = copy.case.revisions[0]; delete rev.brief; delete rev.training; return { name: 'frozen-no-ai.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(copy)) }; };
async function importFrozen(page) {
  await page.locator('input[type="file"]').setInputFiles(withoutAi());
  await page.waitForFunction(() => /Turn away from the right-shoulder press|Central|retention/i.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
}
async function toBriefWithEvidence(page) {
  await page.goto(URL_BASE); await page.waitForTimeout(800);
  await importFrozen(page);
  await page.goto(URL_BASE + '#brief'); await page.waitForTimeout(900);
}

// 1. Evidence and no AI reply: the facts are there already, before any generation.
{
  const { browser, page, errors } = await launch();
  await toBriefWithEvidence(page);
  const text = await content(page);
  check('brief page without an AI reply: the facts card is shown first', /What the tests show/.test(text) && /Counted by the simulator/.test(text));
  check('it states retained / lost counts from the simulator for every option', (await page.locator('.coach-sim-plan').count()) >= 2 && /Retained the ball in \d+ of \d+ runs/.test(text));
  check('"Generate a coaching brief" is still offered', (await page.getByRole('button', { name: /Generate coaching brief/ }).count()) === 1);
  const stalls = await page.locator('.coach-sim-stall').allInnerTexts();
  const expected = await page.evaluate(() => [...document.querySelectorAll('.coach-sim-plan')].map(li => ({ title: li.querySelector('h3').textContent, stall: li.querySelector('.coach-sim-stall')?.textContent.trim() ?? null })));
  check(`stall sentences (${stalls.length}) sit inside the option they describe and say a real count`, stalls.every(s => /(All \d+|\d+ of \d+) retained runs? stalled\./.test(s)) && expected.filter(e => e.stall).length === stalls.length);
  await page.screenshot({ path: `${OUT}/17-brief-facts-no-ai-desktop.png`, fullPage: true });
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 2. Waiting for the AI, then cancel: facts stay; cancel leaves them; a late reply cannot alter the facts card.
{
  const { browser, page, errors } = await launch();
  await toBriefWithEvidence(page);
  const gate = hold(page, '**/api/ai/coach/brief', ok(briefReply));
  const before = await page.locator('.coach-sim-facts').innerText();
  await page.getByRole('button', { name: /Generate coaching brief/ }).click();
  await page.getByRole('button', { name: 'Cancel' }).waitFor({ timeout: 10000 });
  check('while the AI is writing: the facts card is still shown and unchanged', (await page.locator('.coach-sim-facts').innerText()) === before);
  await page.getByRole('button', { name: 'Cancel' }).click(); await page.waitForTimeout(400);
  check('after cancelling: the facts card is still shown and unchanged', (await page.locator('.coach-sim-facts').innerText()) === before);
  gate.release(); await page.waitForTimeout(800);
  check('a reply that arrives after cancelling is not applied (no advice appears), and the facts are unchanged', !/Coaching advice/.test(await content(page)) && (await page.locator('.coach-sim-facts').innerText()) === before);
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 3. The AI reply fails: the facts stay, the error is shown, nothing is invented.
{
  const { browser, page, errors } = await launch();
  await toBriefWithEvidence(page);
  const before = await page.locator('.coach-sim-facts').innerText();
  const gate = hold(page, '**/api/ai/coach/brief', fail(400, 'Could not ground coaching advice in the evidence'));
  gate.release();
  await page.getByRole('button', { name: /Generate coaching brief/ }).click();
  await page.locator('.coach-notice.is-error').waitFor({ timeout: 15000 });
  check('after a failed AI reply: the error is shown and the facts card is unchanged', (await page.locator('.coach-sim-facts').innerText()) === before && (await page.locator('.coach-notice.is-error').count()) === 1);
  check('no advice was invented', !/Coaching advice/.test(await content(page)));
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 4. A good AI reply: advice appears under the facts, labelled as AI-written; the facts card does not change.
{
  const { browser, page, errors } = await launch();
  await toBriefWithEvidence(page);
  const before = await page.locator('.coach-sim-facts').innerText();
  const gate = hold(page, '**/api/ai/coach/brief', ok(briefReply)); gate.release();
  await page.getByRole('button', { name: /Generate coaching brief/ }).click();
  await page.waitForFunction(() => /Coaching advice/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  const text = await content(page);
  check('with the AI reply: the advice is labelled as AI-written and untested', /Coaching advice\s+Written by AI from the results above/.test(text) && /has not been simulated yet/.test(text));
  check('the facts card comes first and is unchanged', text.indexOf('What the tests show') < text.indexOf('Coaching advice') && (await page.locator('.coach-sim-facts').innerText()) === before);
  await page.screenshot({ path: `${OUT}/18-brief-facts-with-ai-desktop.png`, fullPage: true });
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 5. Edit the board: the previous numbers disappear and the page says the tests must be run again.
{
  const { browser, page, errors } = await launch();
  await toBriefWithEvidence(page);
  check('before the edit: numbers are shown', (await page.locator('.coach-sim-plan').count()) === 3);
  await page.goto(URL_BASE + '#scenario'); await page.waitForSelector('[data-testid="player-6"]', { timeout: 15000 });
  const marker = page.locator('[data-testid="player-6"]');
  await marker.focus(); for (let i = 0; i < 3; i++) await marker.press('ArrowRight');
  await page.waitForTimeout(500);
  await page.goto(URL_BASE + '#brief'); await page.waitForTimeout(900);
  const text = await content(page);
  check('after a board edit: no old numbers are shown', !/Retained the ball in \d+ of \d+ runs|retained runs? stalled/.test(text));
  check('and the page does not present the old facts as current', (await page.locator('.coach-sim-plan').count()) === 0);
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 5b. Switching to another case shows that case's own facts, never the previous case's.
{
  const { browser, page, errors } = await launch();
  await loadExample(page);
  await importFrozen(page);
  await page.goto(URL_BASE + '#brief'); await page.waitForTimeout(900);
  const frozenText = await content(page);
  check('the imported case shows its own options and its own stall sentence', /Turn away from the right-shoulder press/.test(frozenText) && /All 24 retained runs stalled\./.test(frozenText));
  const select = page.locator('select[aria-label="Local cases"]');
  const options = await select.locator('option').allInnerTexts();
  const other = (await select.locator('option').evaluateAll(list => list.map(o => ({ value: o.value, label: o.textContent })))).find(o => /Recorded development walkthrough/.test(o.label ?? ''));
  if (other) { await select.selectOption(other.value); await page.waitForTimeout(900); await page.goto(URL_BASE + '#brief'); await page.waitForTimeout(900); }   // switching a case returns to the first step
  const afterSwitch = await content(page);
  check(`after switching case (${options.length} cases): the first case's options and numbers are gone`, !!other && !/Turn away from the right-shoulder press|All 24 retained runs stalled\./.test(afterSwitch), other ? '' : 'no second case found');
  check('the other case shows its own facts card', /What the tests show/.test(afterSwitch));
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 6. Narrow screen (390 px): no horizontal overflow, facts readable.
{
  const { browser, page, errors } = await launch({ viewport: { width: 390, height: 844 } });
  await toBriefWithEvidence(page);
  const metrics = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 1,
    clipped: [...document.querySelectorAll('.coach-sim-facts *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1; }).length }));
  check('390 px: the facts card does not overflow the screen', !metrics.overflow && metrics.clipped === 0, JSON.stringify(metrics));
  await page.screenshot({ path: `${OUT}/19-brief-facts-390.png`, fullPage: true });
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 7. Print emulation (A4 width): the facts are visible, details open, nothing clipped.
{
  const { browser, page, errors } = await launch({ viewport: { width: 794, height: 1123 } });
  await toBriefWithEvidence(page);
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.waitForTimeout(300);
  const result = await page.evaluate(() => {
    const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'; };
    const plans = [...document.querySelectorAll('.coach-sim-plan')];
    return { plans: plans.length, visiblePlans: plans.filter(visible).length, stall: [...document.querySelectorAll('.coach-sim-stall')].filter(visible).length, stallAll: document.querySelectorAll('.coach-sim-stall').length,
      closed: document.querySelectorAll('.coach-sim-facts details:not([open])').length, rail: visible(document.querySelector('.coach-rail')), overflow: document.documentElement.scrollWidth > innerWidth + 1,
      clipped: [...document.querySelectorAll('.coach-sim-facts *')].filter(el => visible(el) && el.getBoundingClientRect().right > innerWidth + 1).length,
      steps: [...document.querySelectorAll('.coach-sim-steps li')].filter(visible).length, bg: getComputedStyle(document.querySelector('.coach-shell')).backgroundColor };
  });
  check(`print: every option block is visible (${result.visiblePlans}/${result.plans})`, result.plans >= 2 && result.visiblePlans === result.plans);
  check(`print: every stall sentence is visible (${result.stall}/${result.stallAll})`, result.stall === result.stallAll);
  check('print: the folded runs and steps are open', result.closed === 0 && result.steps > 0, `${result.closed} still closed`);
  check('print: navigation hidden, no overflow, nothing clipped, light background', !result.rail && !result.overflow && result.clipped === 0 && result.bg === 'rgb(255, 255, 255)', JSON.stringify(result));
  await page.screenshot({ path: `${OUT}/20-brief-facts-print.png`, fullPage: true });
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  check(`print: PDF renders (${pdf.length} bytes)`, pdf.length > 5000);
  check('no page errors', errors.length === 0, errors[0]);
  await browser.close();
}
await finish();
