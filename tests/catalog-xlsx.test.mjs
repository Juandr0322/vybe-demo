// Excel files in the catalog importer: js/xlsx-lite.js + js/catalog-import.js, driven through the real file-input
// change handler (fake document and FileReader, no DOM). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { makeXlsx } from './helpers/zip.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const CSV = read('samples/northline-catalog.csv').replace(/\r\n/g, '\n');

// One fresh app per test: boot hook captured, document listeners captured, sheet HTML rendered on demand.
function app({ xlsx = true } = {}) {
  const listeners = {};
  const document = { addEventListener: (t, fn) => (listeners[t] = listeners[t] || []).push(fn), getElementById: () => null, querySelector: () => null };
  class FileReader {
    readAsArrayBuffer(f) { Promise.resolve().then(() => { this.result = f.bytes.buffer.slice(f.bytes.byteOffset, f.bytes.byteOffset + f.bytes.byteLength); this.onload(); }); }
  }
  const ctx = { console, DecompressionStream, Blob, Response, TextDecoder, Uint8Array, ArrayBuffer, document, FileReader };
  ctx.window = ctx;
  let boot = null;
  ctx.Vybe = { onBoot: (fn) => { boot = fn; } };
  vm.createContext(ctx);
  if (xlsx) vm.runInContext(read('js/xlsx-lite.js'), ctx, { filename: 'js/xlsx-lite.js' });
  vm.runInContext(read('js/catalog-import.js'), ctx, { filename: 'js/catalog-import.js' });
  let sheet = null, toast = '';
  const api = {
    STORE: { brand: 'Northline Denim', products: [] }, A: {},
    esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    openSheet: (fn) => { sheet = fn; }, refreshSheet: () => {}, closeSheet: () => { sheet = null; }, renderAll: () => {}, toast: (t) => { toast = t; },
  };
  boot(api);
  api.A['cat-import']();
  const change = (target) => listeners.change.forEach((fn) => fn({ target }));
  return {
    api, C: ctx.Vybe.catalog, X: ctx.Vybe.xlsx,
    html: () => (sheet ? sheet() : ''),
    toast: () => toast,
    // Choose a file in the import sheet, then wait for the async read to settle.
    async choose(name, bytes) {
      change({ id: 'vyCatFile', files: [{ name, bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(Buffer.from(bytes)) }], value: name, dataset: {} });
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
    },
    pickRadio: (i) => change({ id: '', dataset: { catSheet: String(i) } }),
    act: (name, dataset = {}) => api.A[name]({ dataset }),
  };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const colName = (i) => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); } return s; };
const sheetXml = (rows) => rows.map((row, r) => `<row r="${r + 1}">` + row.map((v, c) => v === '' ? '' : (/^-?\d+(\.\d+)?$/.test(v)
  ? `<c r="${colName(c)}${r + 1}"><v>${v}</v></c>` : `<c r="${colName(c)}${r + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('') + '</row>').join('');
const csvRows = (C) => { const p = plain(C.parseDelimited(CSV)); return [p.header, ...p.rows]; };
const strip = (ps) => plain(ps).map(({ id, source, imported, ...rest }) => rest);

test('the file picker says CSV, TSV or Excel and no longer asks to save as CSV', () => {
  const a = app();
  const h = a.html();
  assert.match(h, /Choose a CSV or Excel file/);
  assert.match(h, /CSV, TSV or Excel \(\.xlsx\)/);
  assert.match(h, /accept="[^"]*\.xlsx/);
  assert.doesNotMatch(h, /Save it as CSV first/);
});

test('a CSV file still goes straight to the column check', async () => {
  const a = app();
  await a.choose('northline.csv', '﻿' + CSV);
  assert.match(a.html(), /Check the columns/);
  assert.match(a.html(), /northline\.csv/);
  a.act('cat-confirm');
  const csvProducts = a.C.importText(CSV, { brand: 'Northline Denim' }).products;
  assert.deepEqual(strip(a.api.STORE.products), strip(csvProducts));
});

test('a one-sheet .xlsx skips the picker and imports the same products as the CSV', async () => {
  const a = app();
  await a.choose('northline.xlsx', makeXlsx([{ name: 'Sheet1', xml: sheetXml(csvRows(a.C)) }], { opts: { deflate: true } }));
  const h = a.html();
  assert.match(h, /Check the columns/);
  assert.doesNotMatch(h, /Choose a sheet/);
  a.act('cat-confirm');
  assert.match(a.toast(), /^Imported \d+ products/);
  assert.deepEqual(strip(a.api.STORE.products), strip(a.C.importText(CSV, { brand: 'Northline Denim' }).products));
});

test('a multi-sheet .xlsx shows the picker with the size chart pre-selected; choosing another sheet works', async () => {
  const a = app();
  const sheets = [
    { name: 'Cover', xml: sheetXml([['Northline FW26 line sheet'], ['Confidential']]) },
    { name: 'Sheet2', xml: sheetXml(csvRows(a.C)) }, // neutral name: picked by its headers (autoMap hits)
    { name: 'BOM', xml: sheetXml([['Item', 'Supplier', 'Qty'], ['Zipper', 'YKK', '1']]) },
  ];
  await a.choose('northline.xlsx', makeXlsx(sheets, { opts: { deflate: true } }));
  let h = a.html();
  assert.match(h, /Choose a sheet/);
  assert.match(h, /northline\.xlsx has 3 sheets/);
  assert.match(h, /data-cat-sheet="1" checked/);
  assert.doesNotMatch(h, /data-cat-sheet="0" checked/);
  assert.match(h, /<b>Sheet2<\/b><span class="vy-muted small">\d+ rows · looks like a size chart/);

  // Pick the BOM sheet: it loads, finds no products; back returns to the picker.
  a.pickRadio(2); a.act('cat-pick');
  h = a.html();
  assert.match(h, /Check the columns/);
  assert.match(h, /northline\.xlsx · BOM/);
  assert.match(h, /Import 0 products/);
  a.act('cat-back');
  assert.match(a.html(), /Choose a sheet/);

  // Back to the suggested sheet and import.
  a.pickRadio(1); a.act('cat-pick');
  assert.match(a.html(), /northline\.xlsx · Sheet2/);
  a.act('cat-confirm');
  assert.deepEqual(strip(a.api.STORE.products), strip(a.C.importText(CSV, { brand: 'Northline Denim' }).products));

  // Back from the picker goes to the file step.
  const b = app();
  await b.choose('northline.xlsx', makeXlsx(sheets));
  b.act('cat-back');
  assert.match(b.html(), /Import a size chart/);
});

test('scoreSheet: names and measurement headers both count', () => {
  const { C } = app();
  assert.ok(C.scoreSheet({ name: 'Size chart', rows: [['a']] }) > C.scoreSheet({ name: 'Notes', rows: [['a']] }));
  assert.ok(C.scoreSheet({ name: 'Sheet1', rows: [['Product', 'Size', 'Chest (in)', 'Waist (in)']] }) > C.scoreSheet({ name: 'Sheet2', rows: [['Item', 'Qty']] }));
  assert.equal(C.pickSheetIndex([{ name: 'A', rows: [['x']] }, { name: 'Spec', rows: [['Size', 'Waist']] }]), 1);
});

const ole = (extra = '') => { const b = new Uint8Array(1024); b.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]); b.set(Buffer.from(extra, 'utf16le'), 600); return b; };

test('unreadable files show the xlsx-lite message inline and stay on the file step', async () => {
  const a = app();
  const cases = [
    ['old.xls', ole(), 'xls'],
    ['locked.xlsx', ole('EncryptionInfo'), 'encrypted'],
    ['techpack.pdf', '%PDF-1.7\n...', 'pdf'],
    ['notes.xlsx', makeXlsx([]).slice(0, 10), 'notxlsx'],
  ];
  for (const [name, bytes, code] of cases) {
    await a.choose(name, bytes);
    const h = a.html();
    assert.match(h, /Import a size chart/, name);
    assert.ok(h.includes(`role="alert">${a.api.esc(a.X.MESSAGES[code])}</p>`), `${name}: ${code}`);
  }
  assert.match(a.html(), /isn&#39;t|isn't an Excel workbook/);
});

test('without xlsx-lite, an .xlsx says to save as CSV and CSV still works', async () => {
  const a = app({ xlsx: false });
  await a.choose('northline.xlsx', makeXlsx([{ name: 'S', xml: sheetXml([['a']]) }]));
  assert.match(a.html(), /This browser can&#39;t open \.xlsx\. Save as CSV\.|This browser can't open \.xlsx\. Save as CSV\./);
  await a.choose('northline.csv', CSV);
  assert.match(a.html(), /Check the columns/);
});

test('readImportFile: text, workbook, error shapes', async () => {
  const { C } = app();
  assert.deepEqual(plain(await C.readImportFile(new TextEncoder().encode('a,b\n1,2\n'), 'x.csv')), { text: 'a,b\n1,2\n' });
  const wb = plain(await C.readImportFile(makeXlsx([{ name: 'S', xml: sheetXml([['Size', 'Waist'], ['30', '30']]) }]), 'x.xlsx'));
  assert.deepEqual(wb, { sheets: [{ name: 'S', rows: [['Size', 'Waist'], ['30', '30']] }], pick: 0 });
  const bad = plain(await C.readImportFile(new TextEncoder().encode('just text'), 'x.xlsx'));
  assert.equal(bad.error, 'notxlsx');
  const empty = plain(await C.readImportFile(makeXlsx([{ name: 'S', xml: '' }]), 'x.xlsx'));
  assert.equal(empty.error, 'empty');
});
