// The same jean four ways: CSV text, the "Add product by hand" form, an .xlsx, and a flat tech pack.
// All must give the same stored product (ignoring id, source, entry and the tech pack's measured:'flat' marker)
// and the same size pick for the test shopper. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { makeXlsx } from './helpers/zip.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

const ctx = { console, DecompressionStream, Blob, Response, TextDecoder, Uint8Array, ArrayBuffer };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['js/xlsx-lite.js', 'js/catalog-import.js', 'js/techpack.js']) vm.runInContext(read(f), ctx, { filename: f });
const { catalog: C, xlsx: X } = ctx.Vybe;

function between(a, b) { const i = html.indexOf(a); assert.ok(i >= 0, a); const j = html.indexOf(b, i + a.length); assert.ok(j >= 0, b); return html.slice(i + a.length, j); }
const lineFrom = (a) => { const i = html.indexOf(a); assert.ok(i >= 0, a); return html.slice(i, html.indexOf('\n', i)); };
const F = new Function([lineFrom('const NEUTRAL='), between('/*@@FIT_DATA_BEGIN@@*/', '/*@@FIT_DATA_END@@*/'), between('/*@@FIT_CORE_BEGIN@@*/', '/*@@FIT_CORE_END@@*/')].join('\n') +
  '\nreturn {TEST_SHOPPER,recommendSize,fitRows};')();

const OPT = { brand: 'Northline Denim' };
// Body measurements (in): size -> [waist, hip, inseam, rise]. Regular fit (3 in ease).
const JEAN = { 30: [30, 38, 32, 10], 32: [32, 40, 32, 10.25], 34: [34, 42, 32, 10.5] };
const SIZES = Object.keys(JEAN);

// (a) CSV
const HEAD = ['Product', 'Category', 'Size', 'Waist (in)', 'Hips (in)', 'Inseam (in)', 'Rise (in)', 'Material', 'Content', 'Fit', 'Color', 'Price'];
const ROWS = SIZES.map((s) => ['Straight Jean', 'Jeans', s, ...JEAN[s].map(String), 'denim', '99% cotton 1% elastane', 'regular', 'indigo', '98']);
const CSV = [HEAD, ...ROWS].map((r) => r.join(',')).join('\n') + '\n';

// (b) the form
const ENTRY = {
  name: 'Straight Jean', sub: 'jeans', material: 'denim', content: '99% cotton 1% elastane', fit: 'regular', color: '#2B3A5C', price: '98',
  unit: 'in', measured: 'body', extras: { rise: true },
  sizes: SIZES.map((s) => { const [w, h, i, r] = JEAN[s]; return { size: s, chest: '', waist: String(w), hip: String(h), inseam: String(i), rise: String(r), sleeve: '', body: '' }; }),
};

// (d) a tech pack: garment half measurements = (body + ease) / 2, only the base size filled, graded per size.
const TECHPACK = [
  ['Style no', 'SJ-30'], ['Style name', 'Straight Jean'], ['Category', 'Jeans'], ['Fabric', 'denim'], ['Composition', '99% cotton 1% elastane'],
  ['Fit', 'Regular'], ['Colour', 'indigo'], ['Retail price', '$98'], ['Base size', '32'], [],
  ['Code', 'Point of measure', 'Tol (+/-)', 'Grade', '30', '32', '34'],
  ['A', '1/2 waist relaxed', '1/2', '1', '', '17 1/2', ''],
  ['B', '1/2 hip 3in below waist', '1/2', '1', '', '21 1/2', ''],
  ['C', 'Inseam', '1/2', '0', '', '32', ''],
  ['D', 'Front rise', '1/4', '1/4', '', '10 1/4', ''],
  ['E', 'Knee', '1/4', '1/4', '', '9', ''],
].map((r) => r.join(',')).join('\n') + '\n';

const strip = (p) => { const q = plain(p); ['id', 'source', 'entry', 'imported', 'measured'].forEach((k) => delete q[k]); return q; };

test('one jean four ways: CSV, form, .xlsx and tech pack give the same product and size pick', async () => {
  const a = plain(C.importText(CSV, OPT));
  assert.equal(a.errors.length, 0);
  const csvP = a.products[0];

  const check = C.checkEntry(ENTRY, OPT);
  assert.ok(check.ok, JSON.stringify(plain(check.form)));
  const formP = plain(C.manualProduct(check, ENTRY));

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const xml = [HEAD, ...ROWS].map((r, i) => `<row r="${i + 1}">` + r.map((v, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}"` +
    (/^\d+(\.\d+)?$/.test(v) ? `><v>${v}</v></c>` : ` t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('') + '</row>').join('');
  const wb = plain(await X.readTable(makeXlsx([{ name: 'Size chart', xml }], { opts: { deflate: true } })));
  const xlsxP = plain(C.importText(X.toDelimited(wb.sheets[0].rows), OPT)).products[0];

  const t = plain(C.importText(TECHPACK, OPT));
  assert.ok(t.techpack, 'detected as a tech pack');
  assert.equal(t.errors.length + t.warnings.length, 0, JSON.stringify(t.warnings));
  const tpP = t.products[0];
  assert.equal(tpP.measured, 'flat');

  // CSV, form and xlsx: identical apart from id/source/entry.
  assert.deepEqual(strip(formP), strip(csvP));
  assert.deepEqual(xlsxP, csvP);
  // Tech pack: the grading and the flat rule land exactly on the same body numbers here, so this is exact too
  // (not just within 0.25 in).
  assert.deepEqual(strip(tpP), strip(csvP));

  for (const p of [csvP, formP, xlsxP, tpP]) {
    const rec = plain(F.recommendSize(p, F.TEST_SHOPPER));
    assert.deepEqual(rec, plain(F.recommendSize(csvP, F.TEST_SHOPPER)));
    assert.deepEqual(plain(F.fitRows(p, F.TEST_SHOPPER, rec.size)), plain(F.fitRows(csvP, F.TEST_SHOPPER, rec.size)));
  }
});
