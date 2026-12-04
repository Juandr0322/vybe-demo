// Shopper / Business modules: business sections (install, returns, size charts) and the index.html mode wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// DASH, dashMath and the formatters come from index.html, so the tests follow any change there.
const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const B = '/*@@DASH_CORE_BEGIN@@*/', E = '/*@@DASH_CORE_END@@*/';
const core = html.slice(html.indexOf(B) + B.length, html.indexOf(E));
const line = (re) => { const m = html.match(re); assert.ok(m, 'missing in index.html: ' + re); return m[0]; };
const helpers = [line(/const esc=s=>.*$/m), line(/const dashN=n=>.*$/m), line(/const dashUSD=n=>.*$/m)].join('\n');
const { DASH, dashMath, esc, dashN, dashUSD } = new Function(core + '\n' + helpers + '\nreturn {DASH,dashMath,esc,dashN,dashUSD}')();

// admin.js in a sandbox with no DOM: it only defines Vybe.admin and the wrapper.
function loadAdmin() {
  const ctx = vm.createContext({ console, Date, Math, JSON });
  vm.runInContext(readFileSync(new URL('../js/admin.js', import.meta.url), 'utf8'), ctx);
  return ctx.Vybe;
}
const Vy = loadAdmin();
const AD = Vy.admin;
const NOW = new Date(2026, 11, 3);
const api = (d = DASH) => ({ DASH: d, dashMath, esc, dashN, dashUSD });
const page = (o) => AD.pageHTML(api(), Object.assign({ now: NOW }, o));
const text = (h) => h.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const m = dashMath(DASH);


test('returns: reasons add up, and only size returns drop, by exactly the returns avoided', () => {
  const r = AD.returnReasons(m);
  assert.equal(r.reduce((t, x) => t + x.before, 0), m.returns);
  assert.equal(r.reduce((t, x) => t + x.before - x.after, 0), m.avoided);
  for (const x of r) if (!x.size) assert.equal(x.after, x.before);
  for (const x of r) assert.ok(x.after >= 0 && x.after <= x.before);
});

test('returns page shows before, after and avoided from dashMath', () => {
  const t = text(page({ section: 'returns' }));
  assert.match(t, /Returns before Vybe 6,000/);
  assert.match(t, /Returns with Vybe 5,400/);
  assert.match(t, /Returns avoided 600/);
  assert.match(t, /Sample numbers/);
  assert.match(page({ section: 'returns' }), /aria-current="page"[^>]*>\s*<span>Returns/);
});

test('install flow: each step renders, the stepper tracks progress, placement moves the button', () => {
  const at = (n, o) => page(Object.assign({ section: 'install', install: n }, o));
  assert.match(text(at(0)), /Add app/);
  assert.match(text(at(1)), /Install app/);
  assert.match(text(at(2)), /Save and publish/);
  assert.match(text(at(3)), /Vybe Fit is live on Northline Denim/);
  assert.equal((at(2).match(/class="done"/g) || []).length, 2);
  const below = at(2, { placement: 'cart' });
  assert.ok(below.indexOf('ins-add') < below.indexOf('ins-vybe'), 'button sits under Add to bag');
  assert.ok(at(2).indexOf('ins-vybe') < at(2).indexOf('ins-add'), 'button sits under the size picker');
  assert.doesNotMatch(at(0), /Not on Shopify/, 'one thing at a time: the script tag waits for the live step');
  assert.match(at(3), /data-store="northline-denim"/);
  assert.match(at(0), /id="vyCatSlot" hidden/);
});

test('size charts section has the visible catalog slot; unknown sections fall back to earnings', () => {
  assert.match(page({ section: 'sizecharts' }), /class="adm-catslot" id="vyCatSlot"/);
  assert.match(text(page({ section: 'nope' })), /Vybe Fit earnings/);
});

test('index.html: two modules with five steps each, hash deep links, shopper tabs without a brand tab', () => {
  assert.equal((html.match(/const STEPS_SHOP=\[/g) || []).length, 1);
  assert.equal((html.match(/const STEPS_BIZ=\[/g) || []).length, 1);
  const count = (name) => { const i = html.indexOf(name), j = html.indexOf('];', i); return (html.slice(i, j).match(/\{t:/g) || []).length; };
  assert.equal(count('const STEPS_SHOP=['), 5);
  assert.equal(count('const STEPS_BIZ=['), 5);
  assert.match(html, /if\(h==='shopper'\|\|h==='business'\)setMode\(h,1\)/);
  assert.match(html, /const VTABS=\[\['shop','Shop'\],\['size','My size'\],\['closet','Closet'\],\['me','Me'\]\];/);
  assert.match(html, /id="screen-home"/);
  assert.match(html, /href="css\/modules.css"/);
  assert.match(html, /id="coach"/);
  assert.match(html, /function coachSteps\(\)/);
});
