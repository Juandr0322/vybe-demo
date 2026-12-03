// Manual product entry ("Add product by hand"): the pure core in js/catalog-import.js. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('js/catalog-import.js'), ctx, { filename: 'js/catalog-import.js' });
const C = ctx.Vybe.catalog;
const plain = (x) => JSON.parse(JSON.stringify(x));
const CTX = { brand: 'Northline Denim', existingIds: ['nd-jean'] };

const row = (size, vals) => Object.assign({ size, chest: '', waist: '', hip: '', inseam: '', rise: '', sleeve: '', body: '' }, vals || {});
const jeanEntry = (over) => Object.assign({
  name: 'Field Jean', sub: 'jeans', material: 'denim', content: '98% cotton 2% elastane', fit: 'slim', color: '#2B3A5C', price: '98',
  unit: 'in', measured: 'body', extras: { rise: true },
  sizes: [
    row('28', { waist: '27.5-28.5', hip: '35.5-37.5', inseam: '30', rise: '9.75' }),
    row('30', { waist: '29.5-30.5', hip: '37.5-39.5', inseam: '31', rise: '10' }),
    row('32', { waist: '31.5-32.5', hip: '39.5-41.5', inseam: '31', rise: '10.25' }),
    row('34', { waist: '33.5-34.5', hip: '41.5-43.5', inseam: '32', rise: '10.5' }),
  ],
}, over || {});
const jeanCSV = 'Product,Category,Size,Waist (in),Hips (in),Inseam (in),Rise (in),Material,Content,Fit,Color,Price\n' + [
  '28,27.5-28.5,35.5-37.5,30,9.75', '30,29.5-30.5,37.5-39.5,31,10', '32,31.5-32.5,39.5-41.5,31,10.25', '34,33.5-34.5,41.5-43.5,32,10.5',
].map((r) => { const [s, w, h, i, ri] = r.split(','); return `Field Jean,Jeans,${s},${w},${h},${i},${ri},denim,98% cotton 2% elastane,slim,denim,98`; }).join('\n') + '\n';
const strip = (p) => { const q = plain(p); delete q.id; delete q.source; delete q.entry; return q; };

test('formToTable: one row per size, direct mapping, 1-based lines, keepOrder', () => {
  const t = C.formToTable(jeanEntry(), CTX);
  assert.equal(t.table.rows.length, 4);
  assert.deepEqual(plain(t.table.lines), [1, 2, 3, 4]);
  assert.equal(t.options.keepOrder, true);
  const f = Object.fromEntries(plain(t.mapping).map((m, i) => [m.field, i]));
  assert.equal(t.table.rows[1][f.waist], '29.5-30.5');
  assert.equal(t.table.rows[1][f.chest], ''); // not a jeans column
  assert.equal(t.table.rows[3][f.name], 'Field Jean'); // product fields repeated on every row
  assert.equal(t.table.rows[0][f.measured], 'body');
  assert.ok(plain(t.mapping).filter((m) => m.unit).every((m) => m.unit === 'in'));
});

test('a hand-made product equals the same product imported from CSV', () => {
  const form = C.checkEntry(jeanEntry(), CTX);
  assert.equal(form.ok, true);
  const csv = C.importText(jeanCSV, { brand: 'Northline Denim' }).products[0];
  assert.deepEqual(strip(form.product), strip(csv));
  assert.deepEqual(plain(form.product.lengths['30']), { rise: 25.4 });
});

test('size presets replace the list and keep values of matching sizes', () => {
  const e = C.applyPreset(jeanEntry(), 'waist');
  assert.deepEqual(plain(e.sizes.map((r) => r.size)), ['26', '28', '30', '32', '34', '36']);
  assert.equal(e.sizes[1].waist, '27.5-28.5');
  assert.equal(e.sizes[0].waist, '');
  assert.deepEqual(plain(C.applyPreset(jeanEntry(), 'letters').sizes.map((r) => r.size)), ['XS', 'S', 'M', 'L', 'XL']);
  assert.deepEqual(plain(C.SIZE_PRESETS.numeric), ['0', '2', '4', '6', '8', '10', '12', '14']);
});

test('cm entry gives the same product as the inch entry; unit switch converts cells', () => {
  const inch = C.checkEntry(jeanEntry(), CTX).product;
  const cmE = C.convertEntryUnits(jeanEntry(), 'cm');
  assert.equal(cmE.unit, 'cm');
  assert.equal(cmE.sizes[0].waist, '69.9-72.4');
  assert.equal(cmE.sizes[0].inseam, '76.2');
  const cmP = C.checkEntry(cmE, CTX).product;
  assert.deepEqual(plain(cmP.chart), plain(inch.chart));
  const back = C.convertEntryUnits(cmE, 'in');
  assert.equal(back.sizes[0].waist, '27.5-28.5');
  const odd = C.convertEntryUnits(jeanEntry({ sizes: [row('30', { waist: 'abc', hip: '38 in' })] }), 'cm');
  assert.equal(odd.sizes[0].waist, 'abc');
  assert.equal(odd.sizes[0].hip, '38 in');
});

test('flat entry = x2 minus fit ease, inseam and lengths not doubled', () => {
  const e = jeanEntry({ measured: 'flat', sizes: [row('30', { waist: '15.5-16', hip: '19.5-20.5', inseam: '31', rise: '10' }), row('32', { waist: '16.5-17', hip: '20.5-21.5', inseam: '31', rise: '10.25' })] });
  const p = C.checkEntry(e, CTX).product;
  assert.deepEqual(plain(p.chart['30']), { waist: [15.5 * 2 - 1.5, 16 * 2 - 1.5], hip: [19.5 * 2 - 1.5, 20.5 * 2 - 1.5], inseam: 31 });
  assert.equal(p.lengths['30'].rise, 25.4);
  assert.equal(p.measured, 'flat');
});

test('issues land on cells: a bad number, an outlier, a gap (both cells), a missing column', () => {
  const bad = C.checkEntry(jeanEntry({ sizes: [row('30', { waist: '3O-31', hip: '38-40' }), row('32', { waist: '31-33', hip: '40-42' })] }), CTX);
  assert.equal(bad.ok, false);
  assert.equal(bad.cells[0].waist[0].level, 'bad');
  assert.match(bad.cells[0].waist[0].msg, /isn't a number/);
  assert.ok(!bad.cells[1].waist);

  const out = C.checkEntry(jeanEntry({ sizes: [row('30', { waist: '29-31', hip: '38-40' }), row('32', { waist: '75-78', hip: '40-42' })] }), CTX);
  assert.equal(out.ok, true); // warnings don't block saving
  assert.equal(out.cells[1].waist[0].level, 'warn');
  assert.match(out.cells[1].waist[0].short, /Check the units/);

  const gap = C.checkEntry(jeanEntry({ sizes: [row('30', { waist: '29-30', hip: '38-40' }), row('32', { waist: '32-33', hip: '40-42' })] }), CTX);
  assert.match(gap.cells[0].waist[0].msg, /a gap of 2 in between 30 and 32/);
  assert.equal(gap.cells[1].waist[0].msg, gap.cells[0].waist[0].msg);

  const miss = C.checkEntry(jeanEntry({ sizes: [row('30', { waist: '29-31', hip: '38-40' }), row('32', { waist: '31-33' })] }), CTX);
  assert.match(miss.cols.hip[0].msg, /Hips is missing for some sizes/);
  assert.equal(miss.cells[1].hip[0].level, 'warn');
  assert.ok(!miss.cells[0].hip);
  assert.deepEqual(plain(miss.product.sizeDims), ['waist']);
});

test('row and form problems: duplicate size, empty size, missing name and category, bad price', () => {
  const r = C.checkEntry(jeanEntry({ sizes: [row('30', { waist: '29-31' }), row('30', { waist: '31-33' }), row('32')] }), CTX);
  assert.equal(r.ok, false);
  assert.match(r.cells[1].size[0].msg, /listed twice/);
  assert.match(r.cells[2].size[0].msg, /has no chest, waist or hips/);
  assert.equal(r.cells[2].size[0].short, 'Fill in this size or remove it.');
  const f = C.checkEntry(jeanEntry({ name: ' ', sub: '', price: 'abc' }), CTX);
  assert.equal(f.ok, false);
  assert.equal(f.form.name[0].level, 'bad');
  assert.equal(f.form.sub[0].level, 'bad');
  assert.equal(f.form.price[0].level, 'bad');
  const noName = C.checkEntry(jeanEntry({ name: '' }), CTX);
  assert.ok(noName.product, 'the grid is still checked without a name');
  assert.equal(noName.ok, false);
  assert.equal(C.checkEntry(jeanEntry({ sizes: [] }), CTX).form.sizes[0].level, 'bad');
});

test('keepOrder: the form keeps the row order; out-of-order sizes are marked on the cell', () => {
  const e = jeanEntry({ sub: 'tee', sizes: [row('M', { chest: '36-38', waist: '30-32' }), row('S', { chest: '34-36', waist: '28-30' })] });
  const r = C.checkEntry(e, CTX);
  assert.deepEqual(plain(r.product.sizes), ['M', 'S']);
  assert.match(r.cells[1].chest[0].short, /Not bigger than M/);
  // The CSV importer still sorts.
  const csv = C.importText('Product,Category,Size,Chest (in),Waist (in)\nT,tee,M,36-38,30-32\nT,tee,S,34-36,28-30\n', {}).products[0];
  assert.deepEqual(plain(csv.sizes), ['S', 'M']);
});

test('productToEntry: an imported product reopens as body measurements and rebuilds the same chart', () => {
  const csv = C.importText(jeanCSV, { brand: 'Northline Denim' }).products[0];
  const e = C.productToEntry(csv, 'in');
  assert.equal(e.measured, 'body');
  assert.equal(e.sizes[0].waist, '27.5-28.5');
  assert.equal(e.sizes[0].rise, '9.8'); // from cm, 1 decimal
  assert.equal(e.extras.rise, true);
  assert.ok(!e.note);
  const again = C.checkEntry(e, CTX).product;
  assert.deepEqual(plain(again.chart), plain(csv.chart));
  const cmE = C.productToEntry(csv, 'cm');
  assert.equal(cmE.sizes[0].waist, '69.9-72.4');
  assert.equal(cmE.sizes[0].rise, '24.8');
  // A flat import says it was converted.
  const flat = C.importText('Product,Category,Size,Chest (in),Measured\nCamp Shirt,shirt,M,20-21,flat\nCamp Shirt,shirt,L,21.5-22.5,flat\n', {}).products[0];
  const fe = C.productToEntry(flat, 'in');
  assert.match(fe.note, /converted from flat measurements/i);
  assert.equal(fe.measured, 'body');
  assert.equal(fe.sizes[0].chest, '37-39');
});

test('productToEntry: a hand-made product reopens exactly as typed', () => {
  const entry = jeanEntry({ unit: 'cm', measured: 'flat', sizes: [row('30', { waist: '39-41', hip: '49-51', inseam: '79' }), row('32', { waist: '41-43', hip: '51-53', inseam: '79' })] });
  const ck = C.checkEntry(entry, CTX);
  const p = C.manualProduct(ck, entry, null);
  assert.equal(p.source, 'manual');
  assert.deepEqual(plain(C.productToEntry(p, 'in')), plain(entry));
  assert.ok(C.validStored(p));
  const stored = JSON.parse(JSON.stringify(p)); // through localStorage
  assert.ok(C.validStored(stored));
  assert.deepEqual(plain(C.productToEntry(stored, 'in')), plain(entry));
});

test('save: a new product gets an imp- id; edit keeps the id and replaces in place', () => {
  const list = [{ id: 'nd-jean' }, { id: 'imp-a' }, { id: 'imp-b' }];
  const ck = C.checkEntry(jeanEntry(), { brand: 'B', existingIds: list.map((p) => p.id) });
  const p = C.manualProduct(ck, jeanEntry(), null);
  assert.equal(p.id, 'imp-field-jean');
  assert.equal(C.upsertProduct(list, p, null), 3);
  const renamed = jeanEntry({ name: 'Renamed Jean' });
  const ck2 = C.checkEntry(renamed, { brand: 'B', existingIds: list.map((q) => q.id).filter((id) => id !== 'imp-a') });
  const p2 = C.manualProduct(ck2, renamed, 'imp-a');
  assert.equal(C.upsertProduct(list, p2, 'imp-a'), 1);
  assert.deepEqual(list.map((q) => q.id), ['nd-jean', 'imp-a', 'imp-b', 'imp-field-jean']);
  assert.equal(list[1].name, 'Renamed Jean');
  assert.equal(C.manualProduct(C.checkEntry(jeanEntry({ name: '' }), CTX), jeanEntry(), null), null);
});

test('nearestColorName and picked hex colours', () => {
  assert.equal(C.nearestColorName('#24314F'), 'navy');
  assert.equal(C.nearestColorName('#FF0000'), 'red');
  assert.equal(C.nearestColorName('#101010'), 'black');
  assert.equal(C.nearestColorName('#FAFAFA'), 'white');
  assert.equal(C.nearestColorName('nope'), 'gray');
  assert.deepEqual(plain(C.mapColor('#3f7a4a')), { color: '#3F7A4A', colorName: 'green' });
  const p = C.checkEntry(jeanEntry({ color: '#C0392B' }), CTX).product;
  assert.equal(p.color, '#C0392B');
  assert.equal(p.colorName, 'red');
});

test('formDims: columns follow the category; extras add lengths', () => {
  assert.deepEqual(plain(C.formDims({ sub: 'tee' })), ['chest', 'waist']);
  assert.deepEqual(plain(C.formDims({ sub: 'jacket' })), ['chest', 'waist']);
  assert.deepEqual(plain(C.formDims({ sub: 'chinos' })), ['waist', 'hip', 'inseam']);
  assert.deepEqual(plain(C.formDims({ sub: 'dress', extras: { body: true } })), ['chest', 'waist', 'hip', 'body']);
  assert.deepEqual(plain(C.formDims({ sub: '' })), []);
  // A typed chest stays in the entry when the category changes, but only the category's columns are sent.
  const e = jeanEntry({ sizes: [row('30', { chest: '40-42', waist: '29-31', hip: '38-40' }), row('32', { chest: '42-44', waist: '31-33', hip: '40-42' })] });
  assert.ok(!('chest' in C.checkEntry(e, CTX).product.chart['30']));
  const n = C.newEntry('cm');
  assert.equal(n.unit, 'cm');
  assert.deepEqual(plain(n.sizes.map((r) => r.size)), ['XS', 'S', 'M', 'L', 'XL']);
});
