// Quick-fit body estimate: data/body-coeffs.js + js/body-estimate.js in one vm context.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const lineFrom = (a) => { const i = html.indexOf(a); assert.ok(i >= 0, `not found: ${a}`); return html.slice(i, html.indexOf('\n', i)); };

// The app's own ranges and test shopper, straight from index.html.
const MEAS = new Function(lineFrom('const MEAS=') + '\nreturn MEAS;')();
const TEST_SHOPPER = new Function(lineFrom('const TEST_SHOPPER=') + '\nreturn TEST_SHOPPER;')();
const STORE_SRC = html.slice(html.indexOf('const STORE='), html.indexOf(']};', html.indexOf('const STORE=')) + 3);
const STORE = new Function(STORE_SRC + '\nreturn STORE;')();

const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('data/body-coeffs.js'), ctx, { filename: 'body-coeffs.js' });
vm.runInContext(read('js/body-estimate.js'), ctx, { filename: 'body-estimate.js' });
const { estimate } = ctx.Vybe.bodyEstimate;
const C = ctx.Vybe.bodyCoeffs;
const R = Object.fromEntries(MEAS.map(([k, , lo, hi]) => [k, [lo, hi]]));
const KEYS = ['height', 'chest', 'waist', 'hip', 'shoulder', 'inseam', 'thigh'];
const base = (o = {}) => ({ heightCm: 170, weightKg: 68, sizing: 'women', stomach: 0, hips: 0, ...o });
const inMeas = (v) => MEAS.every(([k, , lo, hi]) => v[k] >= lo && v[k] <= hi);

test('coefficients are fitted and complete for both sexes', () => {
  for (const s of ['men', 'women']) {
    assert.ok(C[s].n > 1000, s + ' sample size');
    assert.deepEqual([...C[s].features], ['1', 'height', 'weight', 'bmi', 'age']);
    for (const k of ['chest', 'waist', 'hip', 'shoulder', 'inseam', 'thigh']) {
      const t = C[s].targets[k];
      assert.equal(t.coef.length, 5, `${s}.${k}`);
      assert.ok(t.coef.every(Number.isFinite) && t.sd > 0 && t.sd < 8, `${s}.${k}`);
    }
  }
});

test('ranges come from the MEAS line in index.html', () => {
  assert.deepEqual(MEAS.map((m) => m[0]), ['height', 'chest', 'waist', 'hip', 'shoulder', 'inseam']);
});

test('170 cm / 68 kg: every sizing gives numeric values inside MEAS', () => {
  for (const sizing of ['men', 'women', 'avg']) {
    const r = estimate(base({ sizing }), MEAS);
    for (const k of KEYS) assert.ok(Number.isFinite(r.values[k]) && Number.isFinite(r.sd[k]), `${sizing}.${k}`);
    assert.ok(inMeas(r.values), sizing + ' ' + JSON.stringify(r.values));
    assert.equal(r.source, 'Quick estimate');
    assert.deepEqual([...r.locked], []);
  }
});

// Known and reported: the test shopper has a women's shape (hips 100 > chest 92). A man of 170 cm / 68 kg is
// predicted at hips ~93 cm, 2.7 SD below it. That is the data, not a bug, so it is pinned here rather than hidden.
test('170 cm / 68 kg is within 2 SD of TEST_SHOPPER on chest/waist/hip (men: hips is the one known exception)', () => {
  const expectedOutside = { men: ['hip'], women: [], avg: [] };
  for (const sizing of ['men', 'women', 'avg']) {
    const r = estimate(base({ sizing }), MEAS);
    const outside = ['chest', 'waist', 'hip'].filter((k) => Math.abs(r.values[k] - TEST_SHOPPER[k]) > 2 * r.sd[k]);
    assert.deepEqual(outside, expectedOutside[sizing], `${sizing}: ${JSON.stringify(r.values)} sd ${JSON.stringify(r.sd)}`);
  }
});

// Same story with the plan's weights: women 65 kg sit inside 2 SD everywhere; men 75 kg are predicted with a
// 101 cm chest and 88 cm navel waist (2.9 and 2.7 SD above the test shopper), because men carry the extra weight
// on the chest and belly, not the hips.
test('plan weights (women 65 kg, men 75 kg at 170 cm) vs TEST_SHOPPER (men: chest and waist are the known exceptions)', () => {
  for (const [sizing, weightKg, expected] of [['women', 65, []], ['men', 75, ['chest', 'waist']]]) {
    const r = estimate(base({ sizing, weightKg }), MEAS);
    assert.ok(inMeas(r.values));
    const outside = ['chest', 'waist', 'hip'].filter((k) => Math.abs(r.values[k] - TEST_SHOPPER[k]) > 2 * r.sd[k]);
    assert.deepEqual(outside, expected, `${sizing}: ${JSON.stringify(r.values)}`);
  }
});

test("'avg' is the mean of men's and women's predictions", () => {
  const m = estimate(base({ sizing: 'men', heightCm: 180, weightKg: 80 }), []);
  const f = estimate(base({ sizing: 'women', heightCm: 180, weightKg: 80 }), []);
  const a = estimate(base({ sizing: 'avg', heightCm: 180, weightKg: 80 }), []);
  for (const k of ['chest', 'waist', 'hip', 'shoulder', 'inseam', 'thigh']) {
    assert.ok(Math.abs(a.values[k] - (m.values[k] + f.values[k]) / 2) <= 1, k);
    assert.ok(Math.abs(a.sd[k] - (m.sd[k] + f.sd[k]) / 2) <= 0.11, k + ' sd');
  }
});

test('stomach picker: waist rises from flatter to average to rounder', () => {
  for (const sizing of ['men', 'women', 'avg']) {
    const w = [-1, 0, 1].map((stomach) => estimate(base({ sizing, stomach }), MEAS).values.waist);
    assert.ok(w[0] < w[1] && w[1] < w[2], sizing + ' ' + w);
  }
});

test('hips picker: curvier raises hip and thigh, narrower lowers them', () => {
  for (const sizing of ['men', 'women', 'avg']) {
    const [lo, mid, hi] = [-1, 0, 1].map((hips) => estimate(base({ sizing, hips }), MEAS).values);
    assert.ok(hi.hip > mid.hip && mid.hip > lo.hip, sizing + ' hip');
    assert.ok(hi.thigh > mid.thigh && mid.thigh > lo.thigh, sizing + ' thigh');
  }
});

test('a size that fits pulls charted numbers halfway to the chart middle and shrinks their ±', () => {
  const dress = STORE.products.find((p) => p.id === 'nd-dress');
  const plain = estimate(base(), MEAS);
  const ref = estimate(base({ ref: { product: dress, size: 'S' } }), MEAS);
  for (const k of ['chest', 'waist']) {
    const mid = ((dress.chart.S[k][0] + dress.chart.S[k][1]) / 2) * 2.54;
    assert.ok(Math.abs(ref.values[k] - mid) < Math.abs(plain.values[k] - mid), k + ' moves toward the chart');
    assert.ok(ref.sd[k] < plain.sd[k], k + ' sd shrinks');
  }
  // jeans "inseam: 30" is a garment length, not a body range: inseam is left alone
  const jean = STORE.products.find((p) => p.id === 'nd-jean');
  assert.equal(estimate(base({ ref: { product: jean, size: '30' } }), MEAS).values.inseam, plain.values.inseam);
});

test('locked values never move, whatever the pickers or the size that fits do', () => {
  const dress = STORE.products.find((p) => p.id === 'nd-dress');
  const jean = STORE.products.find((p) => p.id === 'nd-jean');
  const lockedSets = [{ waist: 71 }, { chest: 99.5, hip: 104 }, { height: 168, inseam: 75, thigh: 58 }, { waist: 125 }];
  for (const locked of lockedSets) {
    for (const sizing of ['men', 'women', 'avg']) {
      for (const stomach of [-1, 0, 1]) for (const hips of [-1, 0, 1]) {
        for (const ref of [undefined, { product: dress, size: 'XS' }, { product: jean, size: '36' }]) {
          const r = estimate(base({ sizing, stomach, hips, ref, locked }), MEAS);
          for (const [k, v] of Object.entries(locked)) assert.equal(r.values[k], v, `${k} ${sizing} ${stomach} ${hips}`);
          assert.deepEqual([...r.locked].sort(), Object.keys(locked).sort());
          for (const k of Object.keys(locked)) assert.equal(r.sd[k], 0);
        }
      }
    }
  }
});

test('locking one number moves the correlated ones the consistent way', () => {
  const plain = estimate(base({ sizing: 'women' }), MEAS);
  const big = estimate(base({ sizing: 'women', locked: { hip: plain.values.hip + 8 } }), MEAS);
  assert.ok(big.values.thigh > plain.values.thigh, 'thigh follows hips');
  assert.ok(big.sd.thigh < plain.sd.thigh, 'thigh gets more certain');
});

test('clamping at the extremes keeps every value in range', () => {
  const cases = [
    { heightCm: 140, weightKg: 38 }, { heightCm: 215, weightKg: 160 }, { heightCm: 150, weightKg: 140 },
    { heightCm: 205, weightKg: 45 }, { heightCm: 300, weightKg: 400 },
  ];
  for (const c of cases) for (const sizing of ['men', 'women', 'avg']) for (const s of [-1, 1]) {
    const r = estimate({ ...c, sizing, stomach: s, hips: s, age: 90 }, MEAS);
    for (const [k, [lo, hi]] of Object.entries(R)) assert.ok(r.values[k] >= lo && r.values[k] <= hi, `${k}=${r.values[k]} ${JSON.stringify(c)}`);
    assert.ok(r.values.thigh >= 40 && r.values.thigh <= 85, 'thigh ' + r.values.thigh);
    for (const k of KEYS) assert.ok(Number.isInteger(r.values[k]), k + ' rounded to 1 cm');
  }
  assert.throws(() => estimate({ sizing: 'men' }, MEAS));
});
