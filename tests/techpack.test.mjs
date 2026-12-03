// Tech packs (js/techpack.js): transposed measurement pages -> the importer's long table. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { csv as sampleCsv, xlsx as sampleXlsx } from '../scripts/make-techpack-sample.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const readBytes = (p) => new Uint8Array(readFileSync(new URL('../' + p, import.meta.url)));
const plain = (x) => JSON.parse(JSON.stringify(x));

function load(files = ['js/xlsx-lite.js', 'js/catalog-import.js', 'js/techpack.js']) {
  const ctx = { console, DecompressionStream, Blob, Response, TextDecoder, Uint8Array, ArrayBuffer };
  ctx.window = ctx;
  vm.createContext(ctx);
  files.forEach((f) => vm.runInContext(read(f), ctx, { filename: f }));
  return ctx.Vybe;
}
const V = load();
const C = V.catalog, T = V.techpack, X = V.xlsx;
const BRAND = { brand: 'Northline Denim' };
const csvOf = (rows) => rows.map((r) => r.join(',')).join('\n') + '\n';
const build = (rows) => plain(C.importText(csvOf(rows), BRAND));
const strip = (ps) => plain(ps).map(({ id, source, ...rest }) => rest);

// A small chino page: header lines, then code | POM | tol | grade | sizes.
const page = (over = {}) => [
  ['Style no', 'TP-1'], ['Style name', over.name || 'Test Chino'], ['Fabric', 'cotton twill'], ['Composition', '100% cotton'], ['Fit', over.fit || 'Regular'],
  ...(over.head || []),
  [],
  over.tableHead || ['Code', 'Point of measure', 'Tol (+/-)', 'Grade', '30', '32', '34'],
  ...(over.poms || [
    ['A', '1/2 waist relaxed', '1/2', '1', '', '17 1/2', ''],
    ['B', 'Seat', '1/2', '2', '', '43', ''],
    ['C', 'Inseam', '1/2', '0', '', '32', ''],
    ['D', 'Front rise', '1/4', '1/4', '', '10 1/2', ''],
    ['E', 'Knee', '1/4', '1/4', '', '9', ''],
    ['F', 'Pocket bag depth', '1/4', '', '', '7', ''],
  ]),
];

/* ---------- small parsers ---------- */
test('parseVal: fractions, unicode fractions, ±, units', () => {
  const cases = [['21', 21], ['21.5', 21.5], ['21,5', 21.5], ['21 1/2', 21.5], ['21-1/2', 21.5], ['21½', 21.5], ['½', 0.5], ['1/4', 0.25],
    ['+/- 1/2', 0.5], ['±0.5', 0.5], ['+/-1/4', 0.25], ['-1', -1], ['32"', 32], ['81 cm', 81], [17.5, 17.5], ['', null], ['n/a', null], ['A', null]];
  for (const [v, want] of cases) assert.equal(T.parseVal(v), want, String(v));
});

test('POM mapping table (descriptions first, codes as a fallback only)', () => {
  const want = {
    '1/2 chest 1in below armhole': 'chest', 'Chest width': 'chest', 'Pit to pit': 'chest',
    'Waist relaxed': 'waist', '1/2 waist': 'waist', 'Waist extended': null,
    'Hip 3in below waist': 'hip', 'Seat': 'hip', '1/2 hip': 'hip',
    'Inseam': 'inseam', 'Front rise': 'rise', 'Back rise': null,
    'Sleeve length from CB': 'sleeve', 'Sleeve length from shoulder': 'sleeve',
    'Body length HPS': 'body', 'Body length from HPS': 'body', 'Center back length': 'body',
    'Thigh 1in below crotch': null, 'Knee': null, 'Leg opening': null, 'Shoulder width': null, 'Armhole': null, 'Neck width': null, 'Sleeve opening': null,
  };
  for (const [d, f] of Object.entries(want)) assert.equal(T.mapPom(d, '').field, f, d);
  assert.deepEqual(plain(T.mapPom('', 'A')), { field: 'chest', byCode: true, known: false }); // code fallback
  assert.equal(T.mapPom('Mystery POM', 'B').field, 'waist');
  assert.equal(T.mapPom('Mystery POM', 'B').byCode, true);
  assert.equal(T.mapPom('Knee', 'A').field, null); // a known-but-unused POM never maps by code
  assert.equal(T.mapPom('Inseam', 'A').field, 'inseam'); // description wins over code
  assert.ok(T.isHalf('1/2 waist') && T.isHalf('Half hip') && T.isHalf('½ chest') && T.isHalf('Chest width') && T.isHalf('Across chest'));
  assert.ok(!T.isHalf('Waist relaxed') && !T.isHalf('Seat'));
});

/* ---------- detection ---------- */
test('transposed layout is detected; a regular chart is not', () => {
  assert.ok(T.detect(page()));
  assert.equal(T.detect(plain(C.parseDelimited(read('samples/northline-catalog.csv'))).rows), null); // data rows alone
  const clean = plain(C.parseDelimited(read('samples/northline-catalog.csv')));
  assert.equal(T.detect([clean.header].concat(clean.rows)), null);
  assert.equal(plain(C.prepareTable(read('samples/northline-catalog.csv'))).techpack, null);
  assert.equal(plain(C.prepareTable(read('samples/messy-catalog.csv'))).techpack, null);
  // Sizes across the top but nothing we can map: not a tech pack.
  assert.equal(T.detect([['Item', 'S', 'M', 'L'], ['Buttons', '5', '5', '6'], ['Labels', '1', '1', '1']]), null);
  // Table at the very top, letter sizes, no code column.
  const tp = T.detect([['Point of measure', 'Tol', 'S', 'M', 'L'], ['Chest width', '1/2', '20', '21', '22'], ['Body length HPS', '1/2', '27', '28', '29']]);
  assert.deepEqual(plain(tp.info.sizes), ['S', 'M', 'L']);
  assert.deepEqual(plain(tp.info.poms).map((p) => p.field), ['chest', 'body']);
});

test('the clean and messy samples import exactly as before', () => {
  for (const f of ['samples/northline-catalog.csv', 'samples/messy-catalog.csv']) {
    const withTp = plain(C.importText(read(f), BRAND));
    const without = plain(load(['js/catalog-import.js']).catalog.importText(read(f), BRAND));
    assert.deepEqual(withTp.products, without.products, f);
  }
});

/* ---------- conversion ---------- */
test('half -> full -> body: half POMs pass as flat, full ones are halved, then ×2 − ease; lengths untouched', () => {
  const r = build(page());
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  const p = r.products[0];
  assert.equal(p.name, 'Test Chino');
  assert.equal(p.sub, 'chinos'); // from the name
  assert.equal(p.measured, 'flat');
  // waist: half 17.5 -> 35 garment - 3 (regular) = 32 body. seat: full 43 -> 43 - 3 = 40.
  assert.deepEqual(p.chart['32'], { waist: [31.5, 32.5], hip: [39.5, 40.5], inseam: 32 });
  assert.deepEqual(p.chart['30'], { waist: [29.5, 30.5], hip: [37.5, 38.5], inseam: 32 }); // graded: seat -2, half waist -1
  assert.equal(p.lengths['32'].rise, 26.7); // 10.5 in -> cm, not doubled
  // Slim fit takes 1.5 in off instead.
  const slim = build(page({ fit: 'Slim' })).products[0];
  assert.deepEqual(slim.chart['32'].waist, [33, 34]);
  assert.match(plain(C.importText(csvOf(page()), BRAND)).techpack.garmentNote, /Tech packs measure the garment\. Half measurements were doubled and 3 in of fit ease taken off/);
});

test('user decision: a waist under 22 in (56 cm) without a half marker is read as half, with a note', () => {
  const poms = (w) => [['A', 'Waist relaxed', '1/2', '1', '', w, ''], ['B', 'Inseam', '1/2', '0', '', '32', '']];
  const r = plain(C.importText(csvOf(page({ poms: poms('17 1/2') })), BRAND));
  const w = r.techpack.poms.find((p) => p.field === 'waist');
  assert.equal(w.half, true); assert.equal(w.halfAssumed, true);
  assert.match(r.techpack.notes.join(' '), /too small for a full waist, so it was read as half the waist and doubled/);
  assert.deepEqual(r.products[0].chart['32'].waist, [31.5, 32.5]);
  // A full waist stays full (35 garment -> 32 body), no note.
  const full = plain(C.importText(csvOf(page({ poms: poms('35') })), BRAND));
  assert.equal(full.techpack.poms[0].half, false);
  assert.equal(full.techpack.notes.length, 0);
  assert.deepEqual(full.products[0].chart['32'].waist, [31.5, 32.5]);
  // In cm the line is 56: 44.5 cm is half, 89 cm is full.
  const cm = (v) => plain(C.importText(csvOf(page({ head: [['Units', 'cm']], poms: [['A', 'Waist relaxed', '1', '2.5', '', v, ''], ['B', 'Inseam', '1', '0', '', '81', '']] })), BRAND));
  assert.equal(cm('44.5').techpack.poms[0].halfAssumed, true);
  assert.equal(cm('89').techpack.poms[0].half, false);
  assert.deepEqual(cm('44.5').products[0].chart['32'].waist, cm('89').products[0].chart['32'].waist);
});

test('grading: empty cells = base + steps × grade; filled cells win; base from the header line or the "base" column', () => {
  const r = plain(C.importText(csvOf(page({ poms: [
    ['A', '1/2 waist', '1/2', '1', '', '17 1/2', '19'], // 34 filled by hand: wins over 18.5
    ['B', 'Inseam', '1/2', '0', '', '32', ''],
  ] })), BRAND));
  const rows = r.table.rows.map((x) => x[4]);
  assert.deepEqual(rows, ['16.5', '17.5', '19']);
  assert.deepEqual(r.techpack.graded, ['30', '34']); // 30 graded (waist, inseam), 34 graded (inseam)
  // "32 base" header marks the base even when every column has numbers.
  const t = T.detect([['POM', 'Grade', '30', '32 base', '34'], ['1/2 waist', '1', '16', '17.5', '18.5'], ['Inseam', '0', '', '32', '']]);
  assert.equal(t.info.base, '32');
  assert.deepEqual(plain(t.table.rows).map((x) => x[4]), ['16', '17.5', '18.5']);
  // Base size header line picks the base column.
  const h = T.detect([['Base size', 'M'], [], ['POM', 'Grade', 'S', 'M', 'L'], ['Chest width', '1', '', '21', ''], ['Body length HPS', '1/2', '', '28', '']]);
  assert.equal(h.info.base, 'M');
  assert.deepEqual(plain(h.table.rows).map((x) => [x[3], x[4], x[5]]), [['S', '20', '27.5'], ['M', '21', '28'], ['L', '22', '28.5']]);
});

test('tolerance is kept in the preview data and not used for sizes', () => {
  const r = plain(C.importText(csvOf(page()), BRAND));
  assert.deepEqual(r.techpack.poms.map((p) => [p.desc, p.code, p.field, p.base, p.tol]), [
    ['1/2 waist relaxed', 'A', 'waist', 17.5, 0.5], ['Seat', 'B', 'hip', 43, 0.5], ['Inseam', 'C', 'inseam', 32, 0.5], ['Front rise', 'D', 'rise', 10.5, 0.25]]);
  const tighter = page(); tighter[7 + 0][2] = '1/8';
  assert.deepEqual(build(tighter).products, build(page()).products);
  assert.ok(!('tol' in r.products[0]) && !JSON.stringify(r.products[0]).includes('tol'));
});

test('unknown and unused POMs are listed as ignored; duplicates too', () => {
  const r = plain(C.importText(csvOf(page({ poms: [
    ['A', '1/2 waist relaxed', '1/2', '1', '', '17 1/2', ''],
    ['B', 'Inseam', '1/2', '0', '', '32', ''],
    ['C', 'Knee', '1/4', '1/4', '', '9', ''],
    ['Z9', 'Mystery measure', '1/4', '', '', '7', ''],
    ['', 'Waist extended', '1/2', '1', '', '19', ''],
    ['', '1/2 waist at top edge', '1/2', '1', '', '17', ''],
  ] })), BRAND));
  assert.deepEqual(r.techpack.ignored.map((x) => x.desc), ['Knee', 'Mystery measure', 'Waist extended', '1/2 waist at top edge']);
  assert.match(r.techpack.ignored[3].why, /already read from 1\/2 waist relaxed/);
  // Code fallback is labelled.
  const byCode = plain(C.importText(csvOf(page({ poms: [['B', 'Taille (relâchée)', '1/2', '1', '', '17 1/2', ''], ['D', 'Entrejambe', '1/2', '0', '', '32', '']] })), BRAND));
  assert.deepEqual(byCode.techpack.poms.map((p) => [p.field, p.byCode]), [['waist', true], ['inseam', true]]);
});

test('header lines -> material, content, fit, category, colour, brand', () => {
  const r = build(page({ name: 'NL-9 Utility', head: [['Category', 'Trousers'], ['Colour', 'Olive'], ['Brand', 'Field Co'], ['Season: SS27']] }));
  const p = r.products[0];
  assert.equal(p.sub, 'trousers');
  assert.equal(p.material, 'cotton');
  assert.equal(p.content, '100% cotton');
  assert.equal(p.fit, 'regular');
  assert.equal(p.colorName, 'olive');
  assert.equal(p.brand, 'Field Co');
  const info = plain(C.importText(csvOf(page({ head: [['Season: SS27']] })), BRAND)).techpack;
  assert.equal(info.season, 'SS27');
  assert.equal(info.style, 'TP-1');
});

/* ---------- samples ---------- */
test('sample xlsx and csv give the same product; files match the generator; embedded copies match the files', async () => {
  assert.equal(read('samples/techpack-example.csv').replace(/\r\n/g, '\n'), sampleCsv());
  assert.deepEqual(readBytes('samples/techpack-example.xlsx'), new Uint8Array(sampleXlsx()));
  assert.equal(C.SAMPLES.techpack, read('samples/techpack-example.csv').replace(/\r\n/g, '\n'));
  const b64 = C.SAMPLES.techpackXlsx;
  assert.ok(b64.length < 40 * 1024, 'embedded xlsx under 40 KB');
  assert.deepEqual(new Uint8Array(Buffer.from(b64, 'base64')), readBytes('samples/techpack-example.xlsx'));

  const fromCsv = plain(C.importText(C.SAMPLES.techpack, BRAND));
  const wb = plain(await X.readTable(readBytes('samples/techpack-example.xlsx')));
  assert.deepEqual(wb.sheets.map((s) => s.name), ['BOM', 'Spec']);
  assert.equal(C.pickSheetIndex(wb.sheets), 1);
  const fromXlsx = plain(C.importText(X.toDelimited(wb.sheets[1].rows), BRAND));
  assert.deepEqual(fromXlsx.products, fromCsv.products);
  assert.deepEqual(fromXlsx.techpack, fromCsv.techpack);
  const p = fromCsv.products[0];
  assert.equal(fromCsv.errors.length + fromCsv.warnings.length, 0);
  assert.equal(p.name, 'Field Chino'); assert.equal(p.sub, 'chinos'); assert.equal(p.colorName, 'khaki'); assert.equal(p.brand, 'Northline Denim'); assert.equal(p.price, 88);
  assert.deepEqual(p.sizes, ['28', '30', '32', '34', '36', '38']);
  // Garment half waist 16 1/2 at 32 -> 33 - 3 in ease = 30 body; half hip 21 1/4 -> 42.5 - 3 = 39.5; graded 1 in (half) per size.
  assert.deepEqual(p.chart['32'], { waist: [29.5, 30.5], hip: [39, 40], inseam: 31 });
  assert.deepEqual(p.chart['28'].waist, [25.5, 26.5]);
  assert.deepEqual(p.chart['38'].hip, [45, 46]);
  assert.deepEqual(fromCsv.techpack.ignored.map((x) => x.desc), ['1/2 thigh 1in below crotch', 'Leg opening']);
  assert.deepEqual(fromCsv.techpack.graded, ['28', '30', '34', '36', '38']);
  assert.ok(C.validStored(p));
});

test('scoreSheet: points of measure down the first column count', () => {
  const rows = (pom) => [['Code', 'Description', 'S', 'M', 'L']].concat(pom.map((d, i) => [String.fromCharCode(65 + i), d, '1', '2', '3']));
  const tp = C.scoreSheet({ name: 'Sheet1', rows: rows(['Chest width', 'Body length HPS', 'Sleeve length from CB']) });
  const other = C.scoreSheet({ name: 'Sheet2', rows: rows(['Buttons', 'Labels', 'Hangtag']) });
  assert.ok(tp >= other + 3, `${tp} vs ${other}`);
  assert.equal(T.pomHits(rows(['Chest width', 'Seat', 'Knee'])), 2);
});

test('loads without catalog-import and never throws at load', () => {
  const v = load(['js/techpack.js']);
  assert.equal(v.techpack.detect(page()), null); // needs Vybe.catalog
});
