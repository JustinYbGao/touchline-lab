// Print check. Method: print-media emulation at A4 width (794 px) + the app's own beforeprint handler + page.pdf() page count.
// This is rendered print output, NOT a manual print-preview inspection.
import { check, finish, launch, loadExample, OUT, startDevApp } from './lib.mjs';
const URL_BASE = await startDevApp();
const { browser, page, errors } = await launch({ viewport: { width: 794, height: 1123 } });
await loadExample(page);
await page.goto(URL_BASE + '#training'); await page.waitForSelector('.coach-practice-card', { timeout: 20000 });
const expected = await page.evaluate(() => [...document.querySelectorAll('.practice-phase')].map(section => ({
  title: section.querySelector('h3').textContent.trim(),
  instructions: [...section.querySelectorAll('details li, .practice-cues li')].map(li => li.textContent.trim()).filter(Boolean).length })));
await page.emulateMedia({ media: 'print' });
await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));   // runs the app's real preparePrint
await page.waitForTimeout(300);
const result = await page.evaluate(() => {
  const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'; };
  const phases = [...document.querySelectorAll('.practice-phase')].map(section => ({
    title: section.querySelector('h3').textContent.trim(), visible: visible(section),
    visibleItems: [...section.querySelectorAll('details li, .practice-cues li')].filter(visible).length,
    visibleDetails: [...section.querySelectorAll('details')].every(d => d.open),
    clipped: [...section.querySelectorAll('*')].some(el => visible(el) && el.getBoundingClientRect().right > innerWidth + 1) }));
  const pitch = document.querySelector('.practice-board svg');
  return { phases, pitchVisible: !!pitch && visible(pitch), pitchRight: pitch?.getBoundingClientRect().right, rail: visible(document.querySelector('.coach-rail')),
    overflow: document.documentElement.scrollWidth > innerWidth + 1, vw: innerWidth };
});
check(`${expected.length} phases found`, expected.length >= 1);
expected.forEach((e, i) => {
  const got = result.phases[i];
  check(`phase ${i + 1} "${e.title}" is visible in print`, !!got?.visible);
  check(`phase ${i + 1}: all ${e.instructions} cue/instruction lines visible and details open`, got?.visibleItems === e.instructions && got?.visibleDetails);
  check(`phase ${i + 1}: nothing clipped on the right`, got && !got.clipped);
});
const contrast = await page.evaluate(() => {
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const parse = v => { const m = v.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { rgb: [r, g, b], a }; };
  // Gradient backgrounds count too: use the darkest colour stop as the worst-case backdrop.
  const stops = img => [...img.matchAll(/rgba?\([^)]+\)/g)].map(m => parse(m[0])).filter(p => p && p.a > .5).map(p => p.rgb);
  const backdrop = el => { for (let n = el; n; n = n.parentElement) { const st = getComputedStyle(n); const g = stops(st.backgroundImage); if (g.length) return g.sort((a, b) => lum(a) - lum(b))[0]; const p = parse(st.backgroundColor); if (p && p.a > .5) return p.rgb; } return [255, 255, 255]; };
  const worst = []; 
  for (const el of document.querySelectorAll('.practice-phase h3, .practice-phase li, .practice-phase dt, .practice-phase dd, .practice-phase p, .practice-phase .practice-cue-label')) {
    const r = el.getBoundingClientRect(); if (!r.width || !el.textContent.trim()) continue;
    const fg = parse(getComputedStyle(el).color)?.rgb ?? [0, 0, 0]; const bg = backdrop(el);
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x); worst.push({ text: el.textContent.trim().slice(0, 30), ratio: (a + .05) / (b + .05) });
  }
  worst.sort((a, b) => a.ratio - b.ratio); return { n: worst.length, min: worst[0] };
});
check(`printed phase text is readable (lowest contrast ${contrast.min?.ratio.toFixed(1)}:1 over ${contrast.n} elements, need ≥ 4.5:1)`, contrast.n > 0 && contrast.min.ratio >= 4.5, contrast.min?.text);
check('setup diagram visible and inside the page width', result.pitchVisible && result.pitchRight <= result.vw + 1);
check('navigation rail hidden', !result.rail);
check('no horizontal overflow', !result.overflow);
const closed = await page.evaluate(() => document.querySelectorAll('.practice-workspace details:not([open])').length);
check('every folded section (setup roles, objective, variations, checklist) is open for printing', closed === 0, `${closed} still closed`);
await page.screenshot({ path: `${OUT}/09-print-emulation-a4-width.png`, fullPage: true });   // before pdf(): pdf() fires afterprint, which re-folds the sections
const pdf = await page.pdf({ format: 'A4', printBackground: true });
const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
check(`PDF renders (${pdf.length} bytes, ${pages} A4 page(s))`, pdf.length > 5000 && pages >= 1);
check('no page errors', errors.length === 0, errors[0]);
await browser.close(); await finish();
