import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const B = '/*@@DASH_CORE_BEGIN@@*/', E = '/*@@DASH_CORE_END@@*/';
const i = html.indexOf(B), j = html.indexOf(E);
const src = html.slice(i + B.length, j);
const { DASH, dashMath } = new Function(src + '\nreturn {DASH,dashMath}')();

test('markers present and core defined', () => {
  assert.ok(i >= 0 && j > i, 'DASH_CORE markers missing');
  assert.equal(typeof dashMath, 'function');
  assert.equal(DASH.brand, 'Northline Denim');
});

test('dashMath expected values', () => {
  const m = dashMath(DASH);
  assert.equal(m.orders, 25000);
  assert.equal(m.returns, 6000);
  assert.equal(m.avoided, 600);
  assert.equal(m.saved, 18000);
  assert.equal(m.salesKept, 48000);
  assert.equal(m.planPerYear, 3588);
  assert.ok(Math.abs(m.payback - 18000 / 3588) < 1e-9);
  assert.equal(m.payback.toFixed(1), "5.0");
  assert.equal(Math.floor(m.payback), 5);
});

test('runsSmall matches store fit notes', () => {
  assert.deepEqual(DASH.runsSmall.map(r => [r.name, r.where, r.pct]), [
    ['Wrap Midi Dress', 'Waist', 41], ['Straight Leg Jean', 'Hips', 27], ['Heavyweight Hoodie', 'Waist', 18]]);
});

test('core is pure (no DOM, no state)', () => {
  assert.doesNotMatch(src, /document|window|state\.|\$\(/);
});
