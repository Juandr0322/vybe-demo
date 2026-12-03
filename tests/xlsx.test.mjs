// xlsx-lite tests: fixtures are zips written in-test (tests/helpers/zip.mjs). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { writeZip, makeXlsx } from './helpers/zip.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

function load(extra = {}) {
  const ctx = Object.assign({ console, DecompressionStream, Blob, Response, TextDecoder, Uint8Array, ArrayBuffer }, extra);
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('js/xlsx-lite.js'), ctx, { filename: 'js/xlsx-lite.js' });
  return ctx;
}
const X = load().Vybe.xlsx;
const table = async (bytes) => plain(await X.readTable(bytes));
const rejects = (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code); assert.equal(e.message, X.MESSAGES[code]); return true; });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); } return s; };
// rows of strings/numbers -> sheetData XML (inline strings, numbers as <v>)
const sheetXml = (rows) => rows.map((row, r) => `<row r="${r + 1}">` + row.map((v, c) => {
  if (v === '' || v == null) return '';
  const ref = colName(c) + (r + 1);
  return typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}).join('') + '</row>').join('');

/* ---------- load ---------- */
test('loads without DecompressionStream and attaches Vybe.xlsx', () => {
  const ctx = load({ DecompressionStream: undefined });
  for (const k of ['sniff', 'readTable', 'toDelimited', 'pickSheet', 'MESSAGES']) assert.ok(ctx.Vybe.xlsx[k], k);
});

test('deflated entries without DecompressionStream reject with nodecomp; stored entries still work', async () => {
  const ctx = load({ DecompressionStream: undefined });
  const sheets = [{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></c></row>' }];
  await assert.rejects(ctx.Vybe.xlsx.readTable(makeXlsx(sheets, { opts: { deflate: true } })), (e) => e.code === 'nodecomp');
  assert.deepEqual(plain(await ctx.Vybe.xlsx.readTable(makeXlsx(sheets))).sheets[0].rows, [['1']]);
});

/* ---------- sniff ---------- */
const ole = (extra = '') => { const b = new Uint8Array(1024); b.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]); b.set(Buffer.from(extra, 'utf16le'), 600); return b; };
test('sniff', () => {
  assert.equal(X.sniff(ole()), 'xls');
  assert.equal(X.sniff(ole('EncryptionInfo')), 'encrypted');
  assert.equal(X.sniff(Buffer.from('%PDF-1.7\n')), 'pdf');
  assert.equal(X.sniff(writeZip({ a: 'x' })), 'zip');
  assert.equal(X.sniff(Buffer.from('Product,Size\n')), 'text');
  assert.equal(X.sniff(new Uint8Array(0)), 'text');
  assert.equal(X.sniff(writeZip({ a: 'x' }).buffer), 'zip'); // ArrayBuffer
});

/* ---------- cells ---------- */
const shared = ['<t>Size</t>', '<t>Chest &amp; Bust (in)</t>', '<r><rPr><b/></rPr><t>Wai</t></r><r><t xml:space="preserve">st </t></r><r><t>(in)</t></r>',
  '<t>Slim &lt;Taper&gt; &#233;&#x20AC; line_x000D_two</t><rPh sb="0" eb="1"><t>IGNORED</t></rPh>', '<t xml:space="preserve">  padded  </t>'];
const mainXml =
  '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="inlineStr"><is><t>Note &quot;x&quot;</t></is></c></row>' +
  '<row r="2"><c r="A2"><v>28</v></c><c r="B2"><v>32.499999999999993</v></c><c r="C2"><f>B2-4</f><v>28.499999999999993</v></c><c r="D2" t="str"><f>"a"&amp;"b"</f><v>ab</v></c></row>' +
  // gap: B3 and C3 missing, E3 beyond the header
  '<row r="3"><c r="A3"><v>30</v></c><c r="D3" t="b"><v>1</v></c><c r="E3" t="b"><v>0</v></c></row>' +
  // row 4 missing entirely; row 5: formula without cached value, error, date serial, shared strings 3 and 4
  '<row r="5"><c r="A5"><f>A3+2</f></c><c r="B5" t="e"><v>#DIV/0!</v></c><c r="C5" s="1"><v>45992</v></c><c r="D5" t="s"><v>3</v></c><c r="E5" t="s"><v>4</v></c></row>' +
  '<row r="6"><c r="A6" t="d"><v>2026-12-03T00:00:00Z</v></c><c r="B6"/><c r="C6"><v>1E-3</v></c><c r="D6"><v>-2.5</v></c></row>';
const expected = [
  ['Size', 'Chest & Bust (in)', 'Waist (in)', 'Note "x"', ''],
  ['28', '32.5', '28.5', 'ab', ''],
  ['30', '', '', 'TRUE', 'FALSE'],
  ['', '', '', '', ''],
  ['', '', '45992', 'Slim <Taper> é€ line\rtwo', '  padded  '],
  ['2026-12-03T00:00:00Z', '', '0.001', '-2.5', ''],
];

for (const [label, opts] of [['stored', {}], ['deflated', { deflate: true }], ['mixed + data descriptors', { deflate: (n) => n.includes('sheet'), descriptor: true }]]) {
  test(`cells: shared/inline/rich strings, formulas, gaps, entities, booleans (${label})`, async () => {
    const t = await table(makeXlsx([{ name: 'Spec', xml: mainXml }], { shared, opts }));
    assert.equal(t.sheets.length, 1);
    assert.equal(t.sheets[0].name, 'Spec');
    assert.deepEqual(t.sheets[0].rows, expected);
  });
}

test('namespace-prefixed XML', async () => {
  const xml = '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="C1"><x:v>7</x:v></x:c></x:row>';
  const t = await table(makeXlsx([{ name: 'P', xml }], { shared: ['<x:t>Hi</x:t>'], prefix: 'x' }));
  assert.deepEqual(t.sheets[0].rows, [['Hi', '', '7']]);
});

test('cells without r refs fall in sequence', async () => {
  const t = await table(makeXlsx([{ name: 'S', xml: '<row><c><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>' }]));
  assert.deepEqual(t.sheets[0].rows, [['1', '2'], ['3', '']]);
});

/* ---------- sheets ---------- */
test('workbook order, rels targets (not sheetN), empty sheets dropped, pickSheet', async () => {
  const sheets = [
    { name: 'Cover', xml: sheetXml([['Northline FW26'], ['Line sheet']]), path: 'worksheets/sheet9.xml' },
    { name: 'Empty', xml: '' },
    { name: 'BOM', xml: sheetXml([['Item', 'Supplier', 'Qty'], ['Zipper', 'YKK', 1]]), path: '/xl/worksheets/../worksheets/bom.xml' },
    { name: 'Measurements', xml: sheetXml([['Product', 'Size', 'Chest', 'Waist', 'Hip', 'Inseam'], ['Tee', 'M', 40, 34, 40, '']]), path: 'worksheets/sheet1.xml' },
  ];
  const t = await table(makeXlsx(sheets, { opts: { deflate: true } }));
  assert.deepEqual(t.sheets.map((s) => s.name), ['Cover', 'BOM', 'Measurements']);
  assert.deepEqual(t.sheets[0].rows, [['Northline FW26'], ['Line sheet']]);
  assert.deepEqual(t.sheets[1].rows[1], ['Zipper', 'YKK', '1']);
  assert.deepEqual(t.sheets[2].rows[1], ['Tee', 'M', '40', '34', '40', '']);
  assert.equal(X.pickSheet(t.sheets), 2);
  // a measurement-looking name alone wins over a plain sheet
  assert.equal(X.pickSheet([{ name: 'Notes', rows: [['a']] }, { name: 'Size chart', rows: [['a']] }]), 1);
  // headers alone, with a neutral name
  assert.equal(X.pickSheet([{ name: 'Sheet1', rows: [['Item', 'Qty']] }, { name: 'Sheet2', rows: [['', ''], ['Size', 'Waist', 'Inseam']] }]), 1);
  assert.equal(X.pickSheet([]), 0);
  assert.equal(X.pickSheet([{ name: 'A', rows: [['x']] }, { name: 'B', rows: [['y']] }]), 0);
});

/* ---------- errors ---------- */
test('errors: xls, encrypted, pdf, garbage, docx-like zip, truncated zip, encrypted zip entry', async () => {
  await rejects(X.readTable(ole()), 'xls');
  await rejects(X.readTable(ole('EncryptionInfo')), 'encrypted');
  await rejects(X.readTable(Buffer.from('%PDF-1.4\n%...')), 'pdf');
  await rejects(X.readTable(Buffer.from('hello, this is not a workbook')), 'notxlsx');
  await rejects(X.readTable(new Uint8Array(0)), 'notxlsx');
  await rejects(X.readTable(writeZip({ 'word/document.xml': '<w:document/>' }, { deflate: true })), 'notxlsx');
  const good = makeXlsx([{ name: 'S', xml: sheetXml([['a', 1]]) }], { opts: { deflate: true } });
  await rejects(X.readTable(good.slice(0, good.length - 40)), 'notxlsx'); // EOCD cut off
  const badCd = good.slice(); const eocd = badCd.length - 22; badCd[eocd + 16] ^= 0x55; // central dir offset wrong
  await rejects(X.readTable(badCd), 'corrupt');
  const badData = good.slice(); const at = Buffer.from(badData).indexOf('xl/worksheets/sheet1.xml') + 24;
  badData.fill(0xFF, at, at + 12); // garbage at the start of the sheet's deflate data
  await assert.rejects(X.readTable(badData), (e) => ['corrupt', 'notxlsx'].includes(e.code));
  const enc = makeXlsx([{ name: 'S', xml: '' }]); // set the encrypted flag in every CD entry
  for (let i = 0; i < enc.length - 4; i++) if (enc[i] === 0x50 && enc[i + 1] === 0x4B && enc[i + 2] === 1 && enc[i + 3] === 2) enc[i + 8] |= 1;
  await rejects(X.readTable(enc), 'encrypted');
  for (const code of ['xls', 'encrypted', 'pdf', 'notxlsx', 'zip64', 'nodecomp', 'corrupt']) assert.match(X.MESSAGES[code], /\S/, code);
  assert.match(X.MESSAGES.xls, /old \.xls.*Save as \.xlsx or CSV/);
  assert.match(X.MESSAGES.pdf, /Export the measurement page from your tech pack tool to Excel or CSV/);
});

/* ---------- toDelimited + the CSV importer ---------- */
let C = null;
try {
  const ctx = { console }; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(read('js/catalog-import.js'), ctx, { filename: 'js/catalog-import.js' });
  C = ctx.Vybe.catalog;
} catch (e) { console.warn('catalog-import.js did not load:', e.message); }

test('toDelimited -> parseDelimited round trip (tabs, quotes, newlines, #)', { skip: !C && 'catalog-import.js not loadable' }, () => {
  const rows = [['Product', 'Size', 'Note'], ['#1 "Tee"', 'M', 'a\tb'], ['Jean', '32', 'line1\nline2'], ['', '', '']];
  const text = X.toDelimited(rows);
  assert.ok(text.startsWith('sep=\t\n'));
  const t = plain(C.parseDelimited(text));
  assert.equal(t.delimiter, '\t');
  assert.deepEqual(t.header, rows[0]);
  assert.deepEqual(t.rows.slice(0, 2), rows.slice(1, 3));
  assert.equal(t.lines[0], 3); // row numbers line up with the sheet (header is line 2 after sep=)
});

test('the clean sample as .xlsx imports to the same products as the CSV', { skip: !C && 'catalog-import.js not loadable' }, async () => {
  const csv = read('samples/northline-catalog.csv').replace(/\r\n/g, '\n');
  const p = plain(C.parseDelimited(csv));
  const rows = [p.header, ...p.rows].map((r) => r.map((v) => (/^-?\d+(\.\d+)?$/.test(v) ? +v : v)));
  const t = await table(makeXlsx([{ name: 'BOM', xml: sheetXml([['x']]) }, { name: 'Size chart', xml: sheetXml(rows) }], { opts: { deflate: true } }));
  const s = t.sheets[X.pickSheet(t.sheets)];
  assert.equal(s.name, 'Size chart');
  const strip = (res) => plain(res.products).map(({ id, source, ...rest }) => rest);
  const opts = { brand: 'Northline Denim' };
  assert.deepEqual(strip(C.importText(X.toDelimited(s.rows), opts)), strip(C.importText(csv, opts)));
});

/* ---------- limits (reviewer: hostile or broken files) ---------- */
test('a row number past Excel\'s last row (1048576) is rejected as corrupt', async () => {
  await rejects(X.readTable(makeXlsx([{ name: 'S', xml: '<row r="1048577"><c r="A1048577"><v>1</v></c></row>' }])), 'corrupt');
  // The last real row is still fine to name (an empty one is dropped).
  const ok = await table(makeXlsx([{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></c></row><row r="1048576"/>' }]));
  assert.deepEqual(ok.sheets[0].rows, [['1']]);
});

test('a column past XFD (16384) is rejected as corrupt', async () => {
  await rejects(X.readTable(makeXlsx([{ name: 'S', xml: '<row r="1"><c r="XFE1"><v>1</v></c></row>' }])), 'corrupt');
  await rejects(X.readTable(makeXlsx([{ name: 'S', xml: '<row r="1"><c r="ZZZZ1"><v>1</v></c></row>' }])), 'corrupt');
  const ok = await table(makeXlsx([{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></c><c r="C1"><v>3</v></c></row>' }]));
  assert.deepEqual(ok.sheets[0].rows, [['1', '', '3']]);
});

test('decompression is capped at 50 MB per workbook (zip bomb) with the toolarge message', async () => {
  // ~51 MB of spaces inside the sheet XML deflates to ~50 KB.
  const pad = ' '.repeat(51 * 1024 * 1024);
  const bomb = makeXlsx([{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></c></row>' + pad }], { opts: { deflate: true } });
  assert.ok(bomb.length < 1024 * 1024);
  await rejects(X.readTable(bomb), 'toolarge');
  assert.match(X.MESSAGES.toolarge, /too large.*Save just the size chart sheet/);
  // A large but sane sheet still reads.
  const big = makeXlsx([{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></c></row>' + ' '.repeat(2 * 1024 * 1024) }], { opts: { deflate: true } });
  assert.deepEqual((await table(big)).sheets[0].rows, [['1']]);
});
