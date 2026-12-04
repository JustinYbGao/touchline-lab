// LIVE provider run (2 calls): insufficient input and prose-versus-board conflict. Each uses a fresh isolated browser context.
import fs from 'node:fs';
import { check, finish, launch, OUT, startDevApp } from './lib.mjs';
const URL_BASE = await startDevApp();
const scenarios = JSON.parse(fs.readFileSync('docs/kiro-handoff/examples/acceptance-scenarios.json', 'utf8'));
const waitForReply = page => page.waitForFunction(() => document.querySelector('.workflow-next') || document.querySelector('.coach-notice.is-error') || document.querySelectorAll('[aria-label="Intake discussion"] *').length > 3, null, { timeout: 175000 }).catch(() => {});
const marker = (page, id) => page.locator(`[data-testid="player-${id}"]`).getAttribute('transform');

// 1. Insufficient input
{
  const prompt = scenarios.find(s => s.id === 'insufficient-context').prompt;
  const { browser, page, errors } = await launch();
  await page.goto(URL_BASE); await page.waitForTimeout(800);
  await page.locator('textarea').first().fill(prompt);
  await page.getByRole('button', { name: /Build my situation/ }).click(); await waitForReply(page); await page.waitForTimeout(1500);
  const thread = await page.locator('[aria-label="Intake discussion"]').innerText().catch(() => '');
  const questions = (thread.match(/\?/g) ?? []).length;
  console.log('--- assistant thread ---\n' + thread + '\n------------------------');
  check('insufficient input: no scene was generated (no confirmed or invented facts)', (await page.locator('.workflow-next').count()) === 0 && (await page.locator('select[aria-label="Local cases"]').count()) === 0);
  check(`insufficient input: asks focused questions (${questions} question marks, at most 3 allowed)`, questions >= 1 && questions <= 3);
  check('insufficient input: the coach message stays in the thread', thread.includes(prompt));
  check('insufficient input: no error banner', (await page.locator('.coach-notice.is-error').count()) === 0);
  await page.reload(); await page.waitForTimeout(1500);
  check('insufficient input: the conversation survives a reload', (await page.locator('[aria-label="Intake discussion"]').innerText().catch(() => '')).includes(prompt));
  await page.screenshot({ path: `${OUT}/live-insufficient-input.png` });
  check('insufficient input: no page errors', errors.length === 0, errors[0]);
  await browser.close();
}

// 2. Prose/board conflict: board says #7 has the ball, text says #9 has it.
{
  const sc = scenarios.find(s => s.id === 'possession-conflict');
  const { browser, page, errors } = await launch();
  await page.goto(URL_BASE); await page.waitForTimeout(800);
  await page.locator('#intake-ball-carrier').selectOption('7');
  const before = await marker(page, 7);
  await page.locator('textarea').first().fill(sc.prompt);
  await page.getByRole('button', { name: /Build from text & board/ }).click(); await waitForReply(page); await page.waitForTimeout(1500);
  const thread = await page.locator('[aria-label="Intake discussion"]').innerText().catch(() => '');
  console.log('--- assistant thread ---\n' + thread + '\n------------------------');
  const asked = (await page.locator('.workflow-next').count()) === 0 && /#?7/.test(thread) && /#?9/.test(thread) && /\?/.test(thread);
  check('prose/board conflict: asks which player has possession instead of choosing silently', asked);
  check('prose/board conflict: no case was created from a silently chosen version', (await page.locator('select[aria-label="Local cases"]').count()) === 0);
  check(`prose/board conflict: board carrier #7 and its coordinates are retained (${before})`, (await page.locator('#intake-ball-carrier').inputValue()) === '7' && (await marker(page, 7)) === before);
  check('prose/board conflict: the coach text stays in the thread', thread.includes(sc.prompt));
  await page.screenshot({ path: `${OUT}/live-prose-board-conflict.png` });
  check('prose/board conflict: no page errors', errors.length === 0, errors[0]);
  await browser.close();
}
await finish();
