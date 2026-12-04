// Fabric physics math (js/fabric.js). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const ctx = {};
ctx.window = ctx;
vm.runInNewContext(readFileSync(new URL('../js/fabric.js', import.meta.url), 'utf8'), ctx);
const F = ctx.Vybe.fabric;

const between = (a, b) => { const i = html.indexOf(a); assert.ok(i >= 0, a); const j = html.indexOf(b, i + a.length); return html.slice(i + a.length, j); };
const lineFrom = (a) => { const i = html.indexOf(a); return html.slice(i, html.indexOf('\n', i)); };
const CORE = between('/*@@FIT_CORE_BEGIN@@*/', '/*@@FIT_CORE_END@@*/');
const page = new Function([lineFrom('const NEUTRAL='), between('/*@@FIT_DATA_BEGIN@@*/', '/*@@FIT_DATA_END@@*/'), CORE].join('\n') +
  '\nreturn {TEST_SHOPPER,EASE_IN,STORE,getProduct,recommendSize,fitRows};')();
const SHOPPERS = {
  test: page.TEST_SHOPPER,
  small: { height: 150, chest: 78, waist: 62, hip: 84, shoulder: 35, inseam: 68 },
  large: { height: 188, chest: 112, waist: 100, hip: 116, shoulder: 49, inseam: 86 },
};

test('EASE_IN matches the page', () => assert.equal(F.EASE_IN, page.EASE_IN));

test('parseContent: fibres, synonyms, elastane stretch, junk', () => {
  const a = F.parseContent('98% cotton 2% elastane', 'denim');
  assert.deepEqual({ ...a.fibers }, { cotton: 98, elastane: 2 });
  assert.equal(a.elastane, 2);
  assert.ok(Math.abs(a.stretch - 0.2) < 0.05, 'denim + 2% elastane ~ .2, got ' + a.stretch);
  assert.deepEqual({ ...F.parseContent('95% Cotton, 5% Spandex').fibers }, { cotton: 95, elastane: 5 });
  assert.deepEqual({ ...F.parseContent('90% nylon 10% lycra').fibers }, { nylon: 90, elastane: 10 });
  assert.deepEqual({ ...F.parseContent('60% poly 40% rayon').fibers }, { polyester: 60, viscose: 40 });
  assert.deepEqual({ ...F.parseContent('cotton 80% / viscose 20%').fibers }, { cotton: 80, viscose: 20 });
  assert.equal(F.parseContent('70% viscose 30% elastane').stretch, 0.6, 'clamped to 0.6');
  for (const junk of ['', 'asdf', null, undefined, 42, '%%%', '200% unobtainium']) {
    const r = F.parseContent(junk);
    assert.equal(r.fibers, null);
    assert.equal(r.elastane, 0);
  }
  const more = F.parseContent('50% cotton 50% elastane');
  assert.ok(more.stretch <= 0.6 && more.stretch >= 0);
});

test('fabricFor: demo overrides, imported fields, no mutation', () => {
  const jean = page.getProduct('nd-jean'), before = JSON.stringify(jean);
  const fj = F.fabricFor(jean);
  assert.equal(fj.key, 'denim'); assert.equal(fj.fit, 'regular'); assert.equal(fj.elastane, 2);
  assert.equal(JSON.stringify(jean), before);
  const fh = F.fabricFor(page.getProduct('nd-hoodie'));
  assert.equal(fh.key, 'fleece'); assert.equal(fh.fit, 'relaxed'); assert.equal(fh.fitEase, 5);
  assert.equal(F.fabricFor(page.getProduct('nd-dress')).key, 'cotton');
  const imp = F.fabricFor({ id: 'x', material: 'Linen', content: '100% linen', fit: 'slim' });
  assert.equal(imp.key, 'linen'); assert.equal(imp.fitEase, 1.5);
  assert.equal(F.fabricFor({ id: 'y', material: '???', fit: 'weird' }).fit, 'regular');
  assert.deepEqual({ ...F.FIT_EASE_IN }, { slim: 1.5, regular: 3, relaxed: 5 });
});

test('ringEase: sign follows fitStatus, strain formula, clamped 0..1', () => {
  for (const p of page.STORE.products) for (const size of p.sizes) for (const sh of Object.values(SHOPPERS)) {
    const rows = page.fitRows(p, sh, size);
    for (const r of rows) {
      if (!['chest', 'waist', 'hip'].includes(r.dim)) continue;
      const e = F.ringEase(p, size, sh, r.dim);
      assert.ok(e.strain >= 0 && e.strain <= 1);
      assert.equal(e.easeCm < 0, r.status === 'tight', `${p.id} ${size} ${r.dim}: ease ${e.easeCm} vs ${r.status}`);
      if (e.easeCm < 0) {
        const fab = F.fabricFor(p), give = fab.stretch * e.garmentCm;
        if (give >= -e.easeCm) { assert.equal(e.mode, 'hug'); assert.ok(Math.abs(e.strain - -e.easeCm / give) < 1e-9); }
        else { assert.equal(e.mode, 'overtight'); assert.equal(e.strain, 1); }
      } else {
        assert.equal(e.strain, 0);
        assert.equal(e.mode, F.fabricFor(p).stiff >= 0.6 ? 'stand' : 'drape');
      }
    }
  }
  // Decision 1: jeans 30 on the test shopper -> hips tight, so the hip ring is strained.
  const hip30 = F.ringEase(page.getProduct('nd-jean'), '30', page.TEST_SHOPPER, 'hip');
  assert.ok(hip30.easeCm < 0 && hip30.strain > 0);
  // thigh inherits the hip ratio; absent rings use regular ease
  const th = F.ringEase(page.getProduct('nd-jean'), '30', page.TEST_SHOPPER, 'thigh');
  assert.equal(th.from, 'hip'); assert.ok(Math.abs(th.ratio - hip30.ratio) < 1e-12); assert.equal(th.strain, hip30.strain);
  const dh = F.ringEase(page.getProduct('nd-dress'), 'M', page.TEST_SHOPPER, 'hip');
  assert.equal(dh.charted, false); assert.ok(dh.easeCm > 0); assert.equal(dh.strain, 0);
  // overtight with no stretch
  const rigid = { id: 'r', cat: 'top', sub: 'tee', material: 'leather', sizes: ['S'], sizeDims: ['chest'], chart: { S: { chest: [30, 32] } } };
  const o = F.ringEase(rigid, 'S', { chest: 120 }, 'chest');
  assert.equal(o.mode, 'overtight'); assert.equal(o.strain, 1);
});

test('folds grow as stiffness drops; pulls grow with strain', () => {
  let prev = null;
  for (const stiff of [0.9, 0.6, 0.3, 0.1]) {
    const f = F.foldParams(10, { stiff });
    if (prev) { assert.ok(f.amp > prev.amp); assert.ok(f.count >= prev.count); }
    prev = f;
  }
  assert.equal(F.foldParams(-5, { stiff: 0.2 }).amp, 0);
  assert.equal(F.pullParams(0).amp, 0);
  assert.ok(F.pullParams(1).amp > F.pullParams(0.2).amp);
  assert.ok(F.hemFlare(5, { stiff: 0.1 }) > F.hemFlare(5, { stiff: 0.8 }));
});

test('ringRadius is always >= body + thickness', () => {
  for (const fab of Object.values(F.FABRIC)) for (const e of [-20, -1, 0, 3, 30, NaN]) for (const s of [0.8, 1, 1.1]) {
    assert.ok(F.ringRadius(0.15, e, fab, s) >= 0.15 + fab.thickMm / 1000 / s - 1e-12);
  }
});

test('fitMapStatus agrees with fitRows for every product x size x shopper', () => {
  for (const p of page.STORE.products) for (const size of p.sizes) for (const sh of Object.values(SHOPPERS)) {
    const rows = page.fitRows(p, sh, size);
    const m = F.fitMapStatus(rows);
    rows.forEach((r) => {
      assert.equal(m[r.dim], r.status);
      assert.ok(F.STATUS_COLOR[r.status], 'colour for ' + r.status);
    });
  }
  assert.equal(F.STATUS_COLOR.good, '#2F7A4F'); assert.equal(F.STATUS_COLOR.tight, '#B3261E');
  assert.equal(F.STATUS_COLOR.roomy, '#6B6B6B'); assert.equal(F.STATUS_COLOR.snug, '#C98A1B');
});

test('size picks unchanged: test shopper gets 32 / L / M after fabricFor', () => {
  page.STORE.products.forEach((p) => F.fabricFor(p));
  assert.equal(page.recommendSize(page.getProduct('nd-jean'), page.TEST_SHOPPER).size, '32');
  assert.equal(page.recommendSize(page.getProduct('nd-dress'), page.TEST_SHOPPER).size, 'L');
  assert.equal(page.recommendSize(page.getProduct('nd-hoodie'), page.TEST_SHOPPER).size, 'M');
});

test('FIT_CORE is untouched by the engine', () => {
  for (const w of ['FIT_EASE', 'fabric', 'Vybe']) assert.ok(!CORE.includes(w), 'FIT_CORE contains ' + w);
});

test('pendulumStep settles', () => {
  let st = { x: 0.5, v: 0 };
  for (let i = 0; i < 400; i++) st = F.pendulumStep(st, 1 / 60, 0);
  assert.ok(Math.abs(st.x) < 0.01);
});
