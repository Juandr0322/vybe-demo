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

test('admin module loads and registers the renderDash wrapper', () => {
  assert.equal(typeof AD.pageHTML, 'function');
  assert.equal(typeof Vy.wrapImpl.renderDash, 'function');
  const orig = () => 'orig';
  assert.equal(typeof Vy.wrapImpl.renderDash(orig), 'function');
});

test('monthly returns avoided follow the shape and sum to dashMath', () => {
  assert.deepEqual([...AD.MONTH_SHAPE], [30, 35, 40, 45, 48, 50, 52, 54, 56, 60, 62, 68]);
  const s = AD.series(m, NOW);
  assert.equal(s.length, 12);
  assert.deepEqual([...s.map((x) => x.avoided)], [...AD.MONTH_SHAPE]);
  assert.equal(s.reduce((t, x) => t + x.avoided, 0), m.avoided);
  assert.equal(s.reduce((t, x) => t + x.saved, 0), m.saved);
  assert.deepEqual([...s.map((x) => x.saved)], [...AD.MONTH_SHAPE].map((x) => x * DASH.costPerReturn));
  assert.ok(AD.checkSeries(s, m));
  assert.equal(s[0].label + ' ' + s[0].year, 'Dec 2025');
  assert.equal(s[11].label + ' ' + s[11].year, 'Nov 2026');
});

test('months still sum when DASH changes (shape scales)', () => {
  for (const patch of [{ salesPerYear: 3100000 }, { returnRate: 0.31, costPerReturn: 27.5 }, { salesPerYear: 400000, returnCut: 0.07 }]) {
    const d = Object.assign({}, DASH, patch), mm = dashMath(d);
    const s = AD.series(mm, NOW);
    assert.ok(AD.checkSeries(s, mm), JSON.stringify(patch));
    for (let i = 1; i < 12; i++) assert.ok(s[i].avoided >= s[i - 1].avoided, 'shape stays rising');
  }
});

test('metrics strip numbers match dashMath', () => {
  const t = text(page());
  assert.match(t, new RegExp('Returns avoided ' + dashN(m.avoided) + ' '));
  assert.match(t, new RegExp('Saved on returns \\' + dashUSD(m.saved)));
  assert.match(t, new RegExp('Sales kept \\' + dashUSD(m.salesKept)));
  assert.equal(dashN(m.avoided), '600');
  assert.equal(dashUSD(m.saved), '$18,000');
  assert.equal(dashUSD(m.salesKept), '$48,000');
});

test('return rate 21.6%, down from 24.0%', () => {
  const r = AD.rates(DASH);
  assert.equal(r.text, '21.6%');
  assert.equal(r.beforeText, '24.0%');
  assert.ok(Math.abs(r.after - DASH.returnRate * (1 - DASH.returnCut)) < 1e-12);
  const t = text(page());
  assert.match(t, /Return rate 21\.6% /);
  assert.match(t, /from 24\.0%/);
});

test('payback is $14,412 net, computed', () => {
  const M = AD.model(DASH, dashMath, NOW);
  assert.equal(M.net, m.saved - m.planPerYear);
  assert.equal(M.net, 14412);
  const t = text(page());
  assert.match(t, /Net a year \$14,412/);
  assert.match(t, /−\$3,588/);
  assert.match(t, /plan 5\.0×/);
});

test('every dollar amount and count on the page comes from dashMath or DASH', () => {
  const s = AD.series(m, NOW);
  const allowed = new Set([m.saved, m.salesKept, m.planPerYear, m.saved - m.planPerYear, DASH.salesPerYear, DASH.avgOrder,
    DASH.costPerReturn, DASH.planPerMonth, 0].map(dashUSD));
  allowed.add('$2M');
  const t = text(page());
  for (const tok of t.match(/\$[\d,]+(\.\d+)?M?/g)) assert.ok(allowed.has(tok), 'unexpected amount ' + tok);
  const counts = new Set([m.orders, m.returns, m.avoided].map(dashN));
  for (const tok of t.replace(/\$[\d,]+/g, ' ').match(/\b\d{1,3}(,\d{3})+\b|\b\d{3,}\b/g).filter((x) => !/^20\d\d$/.test(x))) assert.ok(counts.has(tok), 'unexpected count ' + tok);
  // Steps
  assert.match(t, /\$2,000,000 online sales ÷ \$80 per order = 25,000 orders/);
  assert.match(t, /25,000 orders × 24% return rate = 6,000 returns/);
  assert.match(t, /6,000 returns × 10% fewer .* = 600 returns avoided/);
  assert.match(t, /600 × \$30 per return = \$18,000 saved/);
  assert.match(t, /600 × \$80 kept = \$48,000 in sales kept/);
  assert.ok(s.length === 12);
});

test('chart: accessible, months on x, plan line dashed, sums in the label', () => {
  const s = AD.series(m, NOW);
  const svg = AD.chartSVG(s, DASH, { w: 640 });
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="[^"]*\$18,000 in total[^"]*\$299 monthly/);
  for (const mo of ['Dec', 'Jan', 'Jun', 'Nov']) assert.match(svg, new RegExp('>' + mo + '<'));
  assert.match(svg, />\$1,000</);
  assert.match(svg, /stroke-dasharray="6 5"/);
  assert.match(svg, /Plan \$299\/mo/);
  assert.equal((svg.match(/<circle/g) || []).length, 12);
});

test('chart uses no blue or purple except #1F6FEB', () => {
  const hue = (hex) => {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (d < 0.08) return null; // grey
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const s = AD.series(m, NOW);
  for (const svg of [AD.chartSVG(s, DASH, { w: 640 }), AD.chartSVG(s, DASH, { w: 340, compare: true })]) {
    assert.doesNotMatch(svg, /rgb|hsl|blue|purple|violet|indigo/i);
    const cols = (svg.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).map((c) => c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c);
    for (const c of cols) {
      const h = hue(c);
      if (h != null && h >= 180 && h <= 320) assert.equal(c.toUpperCase(), '#1F6FEB', 'blue/purple ' + c);
    }
    assert.ok(cols.map((c) => c.toUpperCase()).includes('#1F6FEB'));
  }
});

test('runs-small table: grammar and status from DASH.runsSmall', () => {
  assert.equal(AD.runsSmallText('Hips'), 'Hips run small');
  assert.equal(AD.runsSmallText('Waist'), 'Waist runs small');
  assert.equal(AD.runsSmallText('Shoulders'), 'Shoulders run small');
  const t = text(page());
  assert.doesNotMatch(t, /Hips runs small/);
  for (const r of DASH.runsSmall) assert.match(t, new RegExp(r.name + ' .*?' + r.pct + '%'));
  assert.match(t, /Needs review/);
  assert.match(t, /Size note added/);
});

test('page frame: back action, sample badge, slots and sidebar', () => {
  const h = page();
  assert.match(h, /data-action="dash-back"/);
  assert.match(h, /Sample numbers/);
  assert.match(h, /id="vyCatSlot"/);
  assert.match(h, /aria-current="page"[^>]*>\s*<span>Earnings/);
  for (const k of ['Home', 'Orders', 'Products', 'Customers', 'Analytics', 'Marketing', 'Fit checks', 'Size charts', 'Settings']) assert.match(h, new RegExp('<span>' + k + '</span>'));
  assert.doesNotMatch(h, /shopify/i);
});

test('CSV export has 12 months and totals that match dashMath', () => {
  const rows = AD.csv(AD.series(m, NOW), DASH).trim().split(/\r\n/);
  assert.equal(rows.length, 14);
  assert.equal(rows[1], 'Dec 2025,30,900,299,601');
  assert.equal(rows[13], ['Total', m.avoided, m.saved, m.planPerYear, m.saved - m.planPerYear].join(','));
});
