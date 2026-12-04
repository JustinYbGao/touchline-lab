// LIVE provider run: coach states typed rules in prose, tests the options, revises one with a verified counterexample.
// Saves the exported case, the retest block text and a screenshot of the retest presentation.
import fs from 'node:fs';
import { check, finish, launch, OUT, startDevApp } from './lib.mjs';
const URL_BASE = await startDevApp();
const tag = process.env.TAG ?? 'constrained-central';
const prompt = process.env.PROMPT ?? `Our #6 receives centrally around x=52, y=34 facing his own goal. An opponent presses from his right shoulder, #8 offers a passing angle ahead, and #4 supports behind. We want to retain possession and learn when to turn, bounce the ball back or find a third player. Rules: #6 must never carry the ball, and #4 must stay behind the ball at all times. We have 6 outfield players, no goalkeepers and 12 minutes.`;
const { browser, page, errors } = await launch();
const api = []; page.on('response', r => { if (r.url().includes('/api/ai/') && !r.url().endsWith('/status')) api.push(`${r.url().split('/api/ai/')[1]} ${r.status()}`); });
await page.goto(URL_BASE); await page.waitForTimeout(800);
await page.locator('textarea').first().fill(prompt);
let t0 = Date.now();
await page.getByRole('button', { name: /Build my situation|Build from text/ }).click();
await page.waitForFunction(() => document.querySelector('.workflow-next') || document.querySelector('.coach-notice.is-error'), null, { timeout: 175000 }).catch(() => {});
console.log(`intake ${Math.round((Date.now() - t0) / 1000)} s`, api.join(', '));
check('intake produced a draft', (await page.locator('.workflow-next').count()) > 0, await page.locator('.coach-notice.is-error').first().innerText().catch(() => 'clarification or error'));
await page.getByRole('button', { name: /^Test the options/ }).first().click();
await page.waitForSelector('.tactical-test-suite', { timeout: 120000 });
await page.waitForTimeout(1500);
const options = await page.locator('.coach-option').evaluateAll(els => els.map(e => e.innerText.replace(/\n+/g, ' | ')));
options.forEach(o => console.log('OPTION', o));
const index = options.findIndex(o => /Counterexample found/.test(o) && !/Rule breached/.test(o));
check('an option with a counterexample and no rule breach exists', index >= 0);
if (index >= 0) {
  await page.locator('.coach-option').nth(index).click(); await page.waitForTimeout(500);
  console.log('RULES:', (await page.locator('.tactical-checks').first().innerText()).replace(/\n+/g, ' | '));
  t0 = Date.now();
  await page.getByRole('button', { name: /Revise & retest/ }).click();
  await page.waitForFunction(() => document.querySelector('.tactical-retest') || document.querySelector('.coach-notice.is-error'), null, { timeout: 175000 }).catch(() => {});
  console.log(`revise ${Math.round((Date.now() - t0) / 1000)} s`, api.join(', '));
  const error = await page.locator('.coach-notice.is-error').first().innerText().catch(() => '');
  const block = page.locator('.tactical-retest').first();
  check('revision returned and retest block shown', (await block.count()) > 0, error);
  if (await block.count()) {
    await page.waitForTimeout(2500);
    console.log('RETEST:', (await block.innerText()).replace(/\n+/g, ' | '));
    await block.scrollIntoViewIfNeeded();
    await page.locator('.tactical-test-report').first().screenshot({ path: `${OUT}/08-retest-block-current-presentation.png` });
    console.log('REVISED OPTION RULES:', (await page.locator('.tactical-checks').first().innerText()).replace(/\n+/g, ' | '));
    await page.screenshot({ path: `${OUT}/live-${tag}-after-revision.png`, fullPage: true });
  }
}
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
await download.saveAs(`docs/evidence/kiro/${tag}-live-${new Date().toISOString().slice(0, 10)}.json`);
check('no page errors', errors.length === 0, errors[0]);
await browser.close(); await finish();
