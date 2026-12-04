// Checks the testing pipeline strip: every stage visible and unclipped at 390 px and 1440 px, no page overflow.
import { check, finish, launch, loadExample, OUT, startDevApp } from './lib.mjs';
const URL_BASE = await startDevApp();
for (const width of [390, 1440]) {
  const { browser, page, errors } = await launch({ viewport: { width, height: 900 } });
  await loadExample(page);
  await page.goto(URL_BASE + '#compare'); await page.waitForSelector('.tactical-test-pipeline', { timeout: 20000 });
  const info = await page.evaluate(() => {
    const strip = document.querySelector('.tactical-test-pipeline'); const box = strip.getBoundingClientRect();
    const parent = strip.closest('.tactical-test-suite').getBoundingClientRect();
    const stages = [...strip.querySelectorAll(':scope > span')].map(s => { const r = s.getBoundingClientRect(); return { text: s.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width }; });
    return { stages, stripBottom: box.bottom, parentBottom: parent.bottom, vw: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth + 1,
      scrollW: strip.scrollWidth, clientW: strip.clientWidth };
  });
  check(`${width}px: four stages present (${info.stages.map(s => s.text).join(' > ')})`, info.stages.length === 4);
  check(`${width}px: every stage inside viewport`, info.stages.every(s => s.left >= 0 && s.right <= info.vw && s.w > 20));
  check(`${width}px: every stage inside its container (not clipped)`, info.stages.every(s => s.bottom <= info.parentBottom + 0.5) && info.scrollW <= info.clientW + 1);
  check(`${width}px: no page-level horizontal overflow`, !info.overflow);
  const run = page.getByRole('button', { name: 'Run test suite' });
  const rb = await run.boundingBox();
  check(`${width}px: Run test suite visible and reachable`, !!rb && rb.x >= 0 && rb.x + rb.width <= width);
  await run.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  const focused = await page.evaluate(() => { const e = document.activeElement; return e?.textContent?.includes('Run test suite') ? getComputedStyle(e).outlineStyle : 'none'; });
  check(`${width}px: keyboard focus ring on Run test suite`, focused !== 'none');
  check(`${width}px: no page errors`, errors.length === 0, errors[0]);
  await page.locator('.tactical-test-suite').screenshot({ path: `${OUT}/07-pipeline-${width}.png` });
  await browser.close();
}
await finish();
