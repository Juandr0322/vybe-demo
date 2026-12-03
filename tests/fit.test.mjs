// Fit core tests. Run: node --test tests/   (set VYBE_HTML to test a merged preview)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const htmlPath = process.env.VYBE_HTML || new URL('../index.html', import.meta.url);
const html = readFileSync(htmlPath, 'utf8');

function between(a, b, { include = false } = {}) {
  const i = html.indexOf(a);
  assert.ok(i >= 0, `marker not found: ${a}`);
  const j = html.indexOf(b, i + a.length);
  assert.ok(j >= 0, `end marker not found: ${b}`);
  return include ? html.slice(i, j + b.length) : html.slice(i + a.length, j);
}
const lineFrom = a => { const i = html.indexOf(a); assert.ok(i >= 0, `not found: ${a}`); return html.slice(i, html.indexOf('\n', i)); };

const src = [
  lineFrom('const NEUTRAL='),
  between('const SEED=[', '\n];', { include: true }),
  lineFrom('function seedCloset(){'),
  between('/*@@FIT_DATA_BEGIN@@*/', '/*@@FIT_DATA_END@@*/'),
  between('/*@@FIT_CORE_BEGIN@@*/', '/*@@FIT_CORE_END@@*/'),
].join('\n');

const F = new Function(src + '\nreturn {NEUTRAL,SEED,seedCloset,TEST_SHOPPER,EASE_IN,STORE,getProduct,toIn,recommendSize,fitRows,matchCloset,fitOutfit};')();
const { TEST_SHOPPER, EASE_IN, getProduct, toIn, recommendSize, fitRows, matchCloset, fitOutfit, seedCloset } = F;
const NAVYBLACK = [['navy', 'black']];
const IDS = { jeans: 'nd-jean', dress: 'nd-dress', hoodie: 'nd-hoodie' };

test('toIn rounds to one decimal', () => {
  assert.equal(toIn(77), 30.3);
  assert.equal(toIn(92), 36.2);
  assert.equal(toIn(100), 39.4);
  assert.equal(toIn(78), 30.7);
});

const EXPECTED = [
  ['jeans', '32', true, 'Hips run tight in 30'],
  ['dress', 'L', true, 'Waist runs tight in M'],
  ['hoodie', 'M', false, 'Waist runs tight in S'],
];
for (const [k, size, btw, note] of EXPECTED) {
  test(`test shopper: ${k} -> ${size}`, () => {
    const r = recommendSize(getProduct(IDS[k]), TEST_SHOPPER);
    assert.equal(r.size, size);
    assert.equal(r.between, btw);
    assert.equal(r.outOfRange, false);
    assert.equal(r.note, note);
    assert.ok(r.why.length > 0);
    assert.ok(Array.isArray(r.rows) && r.rows.length >= 2);
  });
}

test('jeans: per-dim sizes, why and rows', () => {
  const r = recommendSize(getProduct('nd-jean'), TEST_SHOPPER);
  assert.deepEqual(r.perDim, { waist: '30', hip: '32' });
  assert.equal(r.why, 'Your waist fits 30, but your hips need 32. Go with 32.');
  const byDim = Object.fromEntries(r.rows.map(x => [x.dim, x]));
  assert.equal(byDim.waist.body, 30.3);
  assert.equal(byDim.waist.status, 'roomy'); // 30.3 < 31.5
  assert.equal(byDim.hip.status, 'good');
  assert.equal(byDim.hip.label, 'Hips');
  assert.equal(byDim.inseam.status, 'good'); // 31 - 30.7
  // rows for another size
  const r30 = Object.fromEntries(fitRows(getProduct('nd-jean'), TEST_SHOPPER, '30').map(x => [x.dim, x]));
  assert.equal(r30.waist.status, 'good');
  assert.equal(r30.hip.status, 'tight');
});

test('hoodie agrees: why says both', () => {
  const r = recommendSize(getProduct('nd-hoodie'), TEST_SHOPPER);
  assert.equal(r.why, 'Your chest and waist both fit M.');
});

test('inseam missing gives info and never picks the size', () => {
  const p = { ...TEST_SHOPPER }; delete p.inseam;
  const r = recommendSize(getProduct('nd-jean'), p);
  assert.equal(r.size, '32');
  assert.equal(r.rows.find(x => x.dim === 'inseam').status, 'info');
  const short = recommendSize(getProduct('nd-jean'), { ...TEST_SHOPPER, inseam: 86 }); // 33.9 in vs 31
  assert.equal(short.rows.find(x => x.dim === 'inseam').status, 'short');
});

test('boundary: exactly max + ease still fits', () => {
  // jeans 30 waist max 30.5 -> 31.0 in = 78.74 cm
  const p = { ...TEST_SHOPPER, waist: 31.0 * 2.54, hip: 37 * 2.54 };
  assert.equal(toIn(p.waist), 31.0);
  const r = recommendSize(getProduct('nd-jean'), p);
  assert.equal(r.perDim.waist, '30');
  assert.equal(r.size, '30');
  assert.equal(r.rows.find(x => x.dim === 'waist').status, 'snug');
  assert.equal(r.note, 'Waist runs tight in 28');
});

test('out of range: waist 110 cm', () => {
  const r = recommendSize(getProduct('nd-jean'), { ...TEST_SHOPPER, waist: 110 });
  assert.equal(r.outOfRange, true);
  assert.equal(r.size, '36');
  assert.equal(r.perDim.waist, null);
  assert.equal(r.note, 'Waist is above our largest size.');
  assert.equal(r.rows.find(x => x.dim === 'waist').status, 'tight');
});

test('smallest size is true to size', () => {
  // 80 cm = 31.5 in chest, 64 cm = 25.2 in waist: both inside XS
  const r = recommendSize(getProduct('nd-hoodie'), { ...TEST_SHOPPER, chest: 80, waist: 64 });
  assert.equal(r.size, 'XS');
  assert.equal(r.note, 'True to size in XS');
});

const closet = seedCloset();
const actual = {};
for (const k of Object.keys(IDS)) {
  test(`closet match: ${k}`, () => {
    const p = getProduct(IDS[k]);
    const m = matchCloset(p, closet, NAVYBLACK);
    actual[k] = m.map(i => `${i.id} ${i.name}`);
    assert.ok(m.length <= 3);
    assert.equal(new Set(m.map(i => i.id)).size, m.length, 'no duplicates');
    for (const it of m) assert.ok(closet.includes(it), `${it.id} must come from the closet`);
    assert.ok(!m.some(i => i.cat === 'bottom' && k === 'dress'), 'dress never pairs a bottom');
    if (k === 'dress') assert.ok(!m.some(i => i.colorName === 'black'), 'navy dress avoids black with the rule');
    assert.equal(m.length, 3);
  });
}

test('matches only from the passed closet (small closet)', () => {
  const small = closet.filter(i => ['t1', 's1'].includes(i.id));
  const m = matchCloset(getProduct('nd-jean'), small, []);
  assert.deepEqual(m.map(i => i.id), ['t1', 's1']);
  assert.deepEqual(matchCloset(getProduct('nd-dress'), [], []), []);
});

test('fitOutfit ids', () => {
  const j = getProduct('nd-jean'), d = getProduct('nd-dress'), h = getProduct('nd-hoodie');
  const mj = matchCloset(j, closet, NAVYBLACK), md = matchCloset(d, closet, NAVYBLACK), mh = matchCloset(h, closet, NAVYBLACK);
  const oj = fitOutfit(j, mj), od = fitOutfit(d, md), oh = fitOutfit(h, mh);
  const top = mj.find(i => i.cat === 'top'), shoesJ = mj.find(i => i.cat === 'shoes');
  assert.deepEqual(oj, { top: top.id, outerwear: null, bottom: 'nd-jean', shoes: shoesJ.id, accessory: null });
  assert.deepEqual(od, { top: 'nd-dress', outerwear: null, bottom: null, shoes: md.find(i => i.cat === 'shoes').id, accessory: null });
  assert.deepEqual(oh, { top: 'nd-hoodie', outerwear: null, bottom: mh.find(i => i.cat === 'bottom').id, shoes: mh.find(i => i.cat === 'shoes').id, accessory: null });
  assert.equal(EASE_IN, 0.5);
});

test('print actual matches', () => {
  for (const k of Object.keys(IDS)) {
    const p = getProduct(IDS[k]);
    const r = recommendSize(p, TEST_SHOPPER);
    console.log(`[fit] ${k}: size ${r.size} | ${r.note} | ${r.why} | matches: ${matchCloset(p, closet, NAVYBLACK).map(i => `${i.id} ${i.name}`).join(', ')}`);
  }
});

test('below the smallest size is not called true to size', () => {
  const r = recommendSize(getProduct('nd-hoodie'), { ...TEST_SHOPPER, chest: 76, waist: 61 });
  assert.equal(r.size, 'XS');
  assert.equal(r.note, 'XS is our smallest size');
});
