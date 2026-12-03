// D (quality of life): storage, presenter keys, in/cm converters, persistence hooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

function memStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _m: m,
  };
}
function sandbox(extra = {}) {
  const ctx = { console, Math, JSON, ...extra };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('js/engine-boot.js'), ctx, { filename: 'js/engine-boot.js' });
  return ctx;
}

// Pull a top-level function or const out of index.html's source.
function grab(startRe) {
  const i = html.search(startRe);
  assert.ok(i >= 0, 'not found in index.html: ' + startRe);
  const end = html.indexOf('\n}\n', i);
  const line = html.indexOf('\n', i);
  return html.slice(i, /^function/.test(html.slice(i, i + 9)) ? end + 2 : line);
}
function originals() {
  const src = [
    "const esc=s=>String(s).replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c]));",
    grab(/const FIT_PILL=/),
    grab(/function fitRowHTML\(/),
    grab(/const ST_DIMS=/),
    grab(/function stChart\(/),
    'this.fitRowHTML=fitRowHTML;this.stChart=stChart;',
  ].join('\n');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx;
}
const JEAN = { sub: 'jeans', sizes: ['30', '32'], chart: { '30': { waist: [29.5, 30.5], hip: [37, 38.5], inseam: 31 }, '32': { waist: [31.5, 32.5], hip: [38.5, 40.5], inseam: 31 } } };

test('Vybe.store round trip, delete and clear (localStorage and memory)', () => {
  const ls = memStorage();
  const { Vybe } = sandbox({ localStorage: ls });
  Vybe.store.set('profile', { height: 170 });
  Vybe.store.set('units', 'metric');
  assert.deepEqual(Vybe.store.get('profile'), { height: 170 });
  assert.equal(ls.getItem('vybe.v1.units'), '"metric"');
  ls.setItem('other.key', 'keep');
  Vybe.store.del('units');
  assert.equal(Vybe.store.get('units', 'none'), 'none');
  Vybe.store.clear();
  assert.equal(Vybe.store.get('profile', null), null);
  assert.equal(ls.getItem('other.key'), 'keep', 'clear only touches vybe keys');
});

test('keyAction maps 1-5 and R, ignores typing and modifiers', () => {
  const { Vybe } = sandbox();
  const k = (key, o = {}) => Vybe.keyAction({ key, target: { tagName: 'BODY' }, ...o });
  for (let n = 1; n <= 5; n++) assert.deepEqual({ ...k(String(n)) }, { step: n });
  assert.deepEqual({ ...k('r') }, { reset: true });
  assert.deepEqual({ ...k('R') }, { reset: true });
  assert.equal(k('6'), null);
  assert.equal(k('0'), null);
  assert.equal(k('Escape'), null, 'Escape is left to the app');
  assert.equal(k('a'), null);
  for (const tagName of ['INPUT', 'SELECT', 'TEXTAREA', 'input']) assert.equal(k('2', { target: { tagName } }), null, tagName);
  assert.equal(k('3', { target: { tagName: 'DIV', isContentEditable: true } }), null);
  for (const m of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) assert.equal(k('r', { [m]: true }), null, m);
  assert.equal(k('1', { defaultPrevented: true }), null);
  assert.deepEqual({ ...k('2', { target: { tagName: 'BUTTON' } }) }, { step: 2 });
});

test('fit rows: in -> cm converts measurements, keeps size names and labels', () => {
  const { Vybe } = sandbox();
  const { fitRowHTML } = originals();
  const waist = fitRowHTML({ dim: 'waist', label: 'Waist', status: 'snug', body: 30.3, min: 29.5, max: 30.5 }, JEAN);
  assert.match(waist, /you 30\.3 in · chart 29\.5–30\.5 in/);
  const cm = Vybe.units.fitRowToCm(waist);
  assert.match(cm, /you 77 cm · chart 74\.9–77\.5 cm/);
  assert.doesNotMatch(cm, /\bin</);
  assert.match(cm, /<b>Waist<\/b>/);
  assert.match(cm, /Snug/);

  const ins = Vybe.units.fitRowToCm(fitRowHTML({ dim: 'inseam', label: 'Inseam', status: 'good', body: 30.7, min: 31, max: 31 }, JEAN));
  assert.match(ins, /you 78 cm · jean 78\.7 cm/);
  assert.match(ins, /Good length/);
  const noBody = Vybe.units.fitRowToCm(fitRowHTML({ dim: 'hip', label: 'Hips', status: 'info', body: null, min: 37, max: 38.5 }, JEAN));
  assert.match(noBody, /chart 94–97\.8 cm/);

  // A label that happens to contain digits and "in" is not a measurement.
  const odd = Vybe.units.fitRowToCm('<div class="fitrow"><div class="ft-rl"><b>Size 30 in stock</b><span class="mono">chart 30–31 in</span></div></div>');
  assert.match(odd, /<b>Size 30 in stock<\/b>/);
  assert.match(odd, /chart 76\.2–78\.7 cm/);
});

test('store chart: in -> cm converts cells and title, keeps size names', () => {
  const { Vybe } = sandbox();
  const { stChart } = originals();
  const h = stChart(JEAN);
  assert.match(h, /Size chart \(inches\)/);
  const cm = Vybe.units.chartToCm(h);
  assert.match(cm, /Size chart \(cm\)/);
  assert.match(cm, /<th scope="row">30<\/th>/);
  assert.match(cm, /<th scope="row">32<\/th>/);
  assert.match(cm, /<td>74\.9–77\.5<\/td>/);
  assert.match(cm, /<td>78\.7<\/td>/, 'inseam cell');
  assert.doesNotMatch(cm, /<td>29\.5/);
});

test('wrappers convert only in metric, and chain with earlier wraps', () => {
  const { Vybe } = sandbox();
  const row = () => '<div><span class="mono">chart 29.5–30.5 in</span></div>';
  const st = { units: 'us' };
  Vybe.boot({ state: st, A: {}, renderAll() {}, queue3D() {} });
  const wrapped = Vybe.wrap.fitRowHTML(row);
  assert.match(wrapped(), /in<\/span>/);
  st.units = 'metric';
  assert.match(wrapped(), /74\.9–77\.5 cm/);
  assert.match(Vybe.wrap.stChart(() => '<summary>Size chart (inches)</summary><td>31</td>')(), /Size chart \(cm\).*<td>78\.7<\/td>/);
});

test('persistence: restore on boot, save on change, reset and delete clear', () => {
  const ls = memStorage();
  const defaults = () => ({ profile: { height: 170, chest: 92, waist: 77, hip: 100 }, units: 'us', ob: { height: 170 } });
  // First visit: nothing saved, a render writes nothing until something changes.
  let { Vybe } = sandbox({ localStorage: ls });
  let state = defaults();
  let resets = 0;
  const api = { get state() { return state; }, A: {}, renderAll() { Vybe.runRender(); }, queue3D() {} };
  api.A.reset = () => { resets++; state = defaults(); api.renderAll(); };
  api.A['confirm-delete'] = () => { state = defaults(); api.renderAll(); };
  Vybe.boot(api);
  Vybe.runRender();
  assert.equal(ls.getItem('vybe.v1.profile'), null);
  state.profile = { height: 180, chest: 100, waist: 85, hip: 104 };
  state.hair = { style: 'long', color: '#2B2118' };
  api.A['vy-units']({ dataset: { u: 'metric' } });
  assert.equal(JSON.parse(ls.getItem('vybe.v1.profile')).height, 180);
  assert.equal(JSON.parse(ls.getItem('vybe.v1.units')), 'metric');

  // Reload: restored before the first render.
  ({ Vybe } = sandbox({ localStorage: ls }));
  state = defaults();
  Vybe.boot(api);
  assert.equal(state.profile.height, 180);
  assert.equal(state.ob.height, 180);
  assert.equal(state.units, 'metric');
  assert.equal(state.hair.style, 'long');

  // Reset clears the keys and the default render does not write them back.
  api.A.reset();
  assert.equal(resets, 1, 'original reset still runs');
  for (const k of ['profile', 'units', 'hair']) assert.equal(ls.getItem('vybe.v1.' + k), null, k);
  ({ Vybe } = sandbox({ localStorage: ls }));
  state = defaults();
  Vybe.boot(api);
  assert.equal(state.profile.height, 170);
  assert.equal(state.units, 'us');

  // confirm-delete clears too; a bad stored profile is ignored.
  state.units = 'metric'; Vybe.runRender();
  assert.ok(ls.getItem('vybe.v1.units'));
  api.A['confirm-delete']();
  assert.equal(ls.getItem('vybe.v1.units'), null);
  ls.setItem('vybe.v1.profile', JSON.stringify({ height: 'x' }));
  ({ Vybe } = sandbox({ localStorage: ls }));
  state = defaults();
  Vybe.boot(api);
  assert.equal(state.profile.height, 170);
});
