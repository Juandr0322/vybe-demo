// Catalog import tests (pure core only). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');

// Load js/catalog-import.js the way a browser would, with no DOM.
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('js/catalog-import.js'), ctx, { filename: 'js/catalog-import.js' });
const C = ctx.Vybe.catalog;
const plain = (x) => JSON.parse(JSON.stringify(x)); // cross-realm objects -> this realm, for deepEqual

// FIT_DATA and FIT_CORE from index.html, like tests/fit.test.mjs.
function between(a, b) {
  const i = html.indexOf(a); assert.ok(i >= 0, a);
  const j = html.indexOf(b, i + a.length); assert.ok(j >= 0, b);
  return html.slice(i + a.length, j);
}
const lineFrom = (a) => { const i = html.indexOf(a); assert.ok(i >= 0, a); return html.slice(i, html.indexOf('\n', i)); };
const F = new Function([
  lineFrom('const NEUTRAL='),
  between('/*@@FIT_DATA_BEGIN@@*/', '/*@@FIT_DATA_END@@*/'),
  between('/*@@FIT_CORE_BEGIN@@*/', '/*@@FIT_CORE_END@@*/'),
].join('\n') + '\nreturn {TEST_SHOPPER,STORE,recommendSize,fitRows,fitOutfit};')();
const { TEST_SHOPPER, STORE, recommendSize, fitRows } = F;

const build = (text, opts) => C.importText(text, Object.assign({ brand: 'Northline Denim' }, opts));
const byName = (res, n) => res.products.find((p) => p.name === n);
const msgs = (list) => plain(list).map((e) => e.msg);
const cm = (x) => Math.round((x / 2.54) * 10) / 10;

/* ---------- samples ---------- */
test('embedded samples match samples/*.csv', () => {
  assert.equal(C.SAMPLES.clean, read('samples/northline-catalog.csv').replace(/\r\n/g, '\n'));
  assert.equal(C.SAMPLES.messy, read('samples/messy-catalog.csv').replace(/\r\n/g, '\n'));
});

test('clean sample: 8 products, no errors, no warnings', () => {
  const r = build(read('samples/northline-catalog.csv'));
  assert.equal(r.products.length, 8);
  assert.deepEqual(plain(r.errors), []);
  assert.deepEqual(plain(r.warnings), []);
  assert.equal(r.skipped, 0);
  const subs = Object.fromEntries(r.products.map((p) => [p.name, p.cat + '/' + p.sub]));
  assert.deepEqual(subs, {
    'Slim Taper Jean': 'bottom/jeans', 'Relaxed Carpenter Jean': 'bottom/jeans', 'Classic Denim Jacket': 'outerwear/jacket',
    'Everyday Pocket Tee': 'top/tee', 'Oxford Button-Up Shirt': 'top/shirt', 'Merino Crew Sweater': 'top/sweater',
    'Chambray Shirt Dress': 'top/dress', 'Chino Short': 'bottom/shorts',
  });
  const jean = byName(r, 'Slim Taper Jean');
  assert.equal(jean.id, 'imp-slim-taper-jean');
  assert.deepEqual(plain(jean.sizes), ['26', '28', '30', '32', '34', '36']);
  assert.deepEqual(plain(jean.sizeDims), ['waist', 'hip']);
  assert.deepEqual(plain(jean.chart['30']), { waist: [29.5, 30.5], hip: [37.5, 39.5], inseam: 31 });
  assert.equal(jean.content, '98% cotton 2% elastane');
  assert.equal(jean.fit, 'slim');
  assert.equal(jean.price, 98);
  assert.equal(jean.imported, true);
  assert.match(jean.color, /^#[0-9A-F]{6}$/);
  for (const p of r.products) {
    for (const k of ['id', 'name', 'cat', 'sub', 'color', 'colorName', 'material', 'pattern', 'warmth', 'formality', 'waterproof', 'brand', 'price', 'blurb', 'sizes', 'sizeDims', 'chart']) {
      assert.ok(p[k] !== undefined, `${p.name}.${k}`);
    }
    assert.ok(p.warmth >= 1 && p.warmth <= 5 && p.formality >= 1 && p.formality <= 5);
    assert.equal(p.brand, 'Northline Denim');
  }
});

test('messy sample: cm to inches, ranges, flat x2 minus ease, exactly one row error', () => {
  const r = build(read('samples/messy-catalog.csv'));
  assert.deepEqual(plain(r.errors), [{ row: 8, msg: 'Waist “9O-92” isn\'t a number.' }]);
  assert.equal(r.skipped, 1);
  assert.equal(r.products.length, 4);
  assert.deepEqual(plain(r.units), { chest: 'cm', waist: 'cm', hip: 'cm', inseam: 'cm' });
  const tr = byName(r, 'Wide Leg Trouser');
  assert.equal(tr.sub, 'trousers'); // "Pants"
  assert.deepEqual(plain(tr.sizes), ['26', '28', '30', '32', '34']);
  assert.deepEqual(plain(tr.chart['26'].waist), [cm(68), cm(72)]); // 68-72
  assert.deepEqual(plain(tr.chart['28'].waist), [cm(72), cm(76)]); // 72/76
  assert.deepEqual(plain(tr.chart['30'].waist), [29.9, 31.5]); // 76-80
  assert.deepEqual(plain(tr.chart['32'].waist), [cm(80), cm(84)]); // 80 – 84
  assert.deepEqual(plain(tr.chart['34'].hip), [cm(108), cm(112)]); // 108 to 112
  assert.equal(tr.chart['30'].inseam, cm(81));
  assert.equal(tr.content, '70% wool, 30% polyester');
  assert.equal(tr.price, 118);
  const polo = byName(r, 'Ribbed Knit Polo');
  assert.deepEqual(plain(polo.chart.M), { chest: [cm(90), cm(96)], waist: [cm(74), cm(80)] }); // "to" and em dash
  // Flat garment measurements: cm -> in, x2, minus 3 in regular ease.
  const shirt = byName(r, 'Linen Camp Shirt');
  const flat = (v) => Math.round(((v / 2.54) * 2 - 3) * 10) / 10;
  assert.deepEqual(plain(shirt.chart.S.chest), [flat(48), flat(51)]);
  assert.deepEqual(plain(shirt.chart.XL.chest), [flat(57), flat(60)]);
  assert.ok(msgs(r.notes).some((m) => /Linen Camp Shirt: flat measurements were doubled, then 3 in/.test(m)));
  // Single numbers become ±0.5 in, with a note.
  const coat = byName(r, 'Waxed Field Coat');
  assert.deepEqual(plain(coat.chart.S.chest), [cm(92) - 0.5, cm(92) + 0.5]);
  assert.ok(msgs(r.notes).some((m) => /±0\.5 in/.test(m)));
});

/* ---------- reading text ---------- */
test('parseDelimited: comma, tab, quotes, escaped quotes, CRLF, BOM, comments', () => {
  const t = C.parseDelimited('﻿Name,Size,Note\r\n"Tee, white",M,"say ""hi"""\r\n# a comment\r\n\r\nJean,30,"two\nlines"\r\n');
  assert.equal(t.delimiter, ',');
  assert.deepEqual(plain(t.header), ['Name', 'Size', 'Note']);
  assert.deepEqual(plain(t.rows), [['Tee, white', 'M', 'say "hi"'], ['Jean', '30', 'two\nlines']]);
  assert.deepEqual(plain(t.lines), [2, 5]);
  assert.deepEqual(plain(t.comments), ['a comment']);
  const tab = C.parseDelimited('Product\tSize\tWaist\nJean, slim\t30\t29.5-30.5\n');
  assert.equal(tab.delimiter, '\t');
  assert.deepEqual(plain(tab.rows[0]), ['Jean, slim', '30', '29.5-30.5']);
  const semi = C.parseDelimited('Product;Size;Waist\nJean;30;76,5\n');
  assert.equal(semi.delimiter, ';');
  assert.deepEqual(plain(semi.rows[0]), ['Jean', '30', '76,5']);
});

test('header synonyms map to fields, ignoring case and punctuation', () => {
  const cases = {
    product: 'name', 'Product Name': 'name', TITLE: 'name', handle: 'handle', ID: 'handle', sku: 'handle',
    Category: 'category', type: 'category', 'Product Type': 'category', size: 'size', 'Option1 Value': 'size',
    chest: 'chest', BUST: 'chest', 'Chest/Bust': 'chest', waist: 'waist', hip: 'hip', Hips: 'hip', seat: 'hip',
    inseam: 'inseam', 'Inside Leg': 'inseam', leg: 'inseam', material: 'material', Fabric: 'material',
    content: 'content', Composition: 'content', 'Fabric content': 'content', fit: 'fit', 'Fit type': 'fit', fit_type: 'fit',
    color: 'color', Colour: 'color', 'Option2 Value': 'color', price: 'price', 'Variant Price': 'price', 'Tags': '',
  };
  for (const [h, f] of Object.entries(cases)) assert.equal(C.autoMap([h])[0].field, f, h);
});

test('units by header suffix', () => {
  const m = C.autoMap(['Waist (in)', 'waist_cm', 'Hips (cm)', 'Chest', 'Inseam inches', 'Inside leg (CM)']);
  assert.deepEqual(plain(m.map((x) => [x.field, x.unit])), [['waist', 'in'], ['', null], ['hip', 'cm'], ['chest', 'auto'], ['inseam', 'in'], ['', null]]);
  assert.deepEqual(plain(C.headerKey('waist_cm')), { key: 'waist', unit: 'cm' });
  // The suffix wins over the size of the numbers.
  const r = build('Product,Category,Size,Waist (cm)\nJean,jeans,30,40-42\nJean,jeans,32,42-44\n');
  assert.equal(r.units.waist, 'cm');
  assert.deepEqual(plain(r.products[0].chart['30'].waist), [cm(40), cm(42)]);
});

test('units by size of the numbers', () => {
  const inch = build('Product,Category,Size,Waist,Inseam\nJean,jeans,30,29.5-30.5,31\nJean,jeans,32,31.5-32.5,31\n');
  assert.deepEqual(plain(inch.units), { waist: 'in', inseam: 'in' });
  assert.deepEqual(plain(inch.products[0].chart['30']), { waist: [29.5, 30.5], inseam: 31 });
  const metric = build('Product,Category,Size,Waist,Inseam\nJean,jeans,30,75-78,79\nJean,jeans,32,80-83,80\n');
  assert.deepEqual(plain(metric.units), { waist: 'cm', inseam: 'cm' });
  assert.deepEqual(plain(metric.products[0].chart['30']), { waist: [cm(75), cm(78)], inseam: cm(79) });
  assert.equal(C.guessUnit([60, 70, 120], 'waist'), 'cm');
  assert.equal(C.guessUnit([24, 30, 48], 'waist'), 'in');
  assert.equal(C.guessUnit([70, 80, 90], 'inseam'), 'cm');
  assert.equal(C.guessUnit([26, 30, 36], 'inseam'), 'in');
  // A unit typed in the cell wins.
  assert.deepEqual(plain(C.parseRange('76 cm')), { min: 76, max: 76, single: true, unit: 'cm' });
});

test('every range form', () => {
  for (const s of ['30-31', '30 – 31', '30—31', '30/31', '30 to 31', '30 TO 31', '31-30', '30 - 31', '30–31']) {
    const v = C.parseRange(s);
    assert.equal(v.min, 30, s); assert.equal(v.max, 31, s); assert.equal(v.single, false, s);
  }
  assert.deepEqual(plain(C.parseRange('30.5')), { min: 30.5, max: 30.5, single: true, unit: null });
  assert.deepEqual(plain(C.parseRange('76,5')), { min: 76.5, max: 76.5, single: true, unit: null });
  assert.equal(C.parseRange(''), null);
  assert.equal(C.parseRange('abc').bad, true);
  assert.equal(C.parseRange('9O-92').bad, true);
  // A single value becomes [v-0.5, v+0.5] with a note.
  const r = build('Product,Category,Size,Chest (in)\nTee,tee,S,35\nTee,tee,M,37\n');
  assert.deepEqual(plain(r.products[0].chart.S.chest), [34.5, 35.5]);
  assert.ok(msgs(r.notes).some((m) => /±0\.5 in/.test(m)));
});

test('Shopify export: Title carried forward by Handle, Option1 = Size', () => {
  const csv = [
    'Handle,Title,Body (HTML),Vendor,Product Category,Type,Tags,Option1 Name,Option1 Value,Option2 Name,Option2 Value,Variant SKU,Variant Price,Image Src,Chest (in),Waist (in)',
    'harbor-tee,Harbor Tee,<p>Soft <b>jersey</b> tee.</p>,Northline Denim,Apparel & Accessories > Clothing > Shirts & Tops,T-Shirts,basics,Size,S,Color,Navy,HT-S,32.00,https://x/1.jpg,34-36,28-30',
    'harbor-tee,,,,,,,,M,,Navy,HT-M,32.00,,36-38,30-32',
    'harbor-tee,,,,,,,,L,,Navy,HT-L,32.00,,38-41,32-35',
    'harbor-tee,,,,,,,,,,,,,https://x/2.jpg,,',
    'dock-pant,Dock Pant,,Northline Denim,,Pants,,Color,Khaki,Size,30,DP-30,78.00,,,29.5-30.5',
    'dock-pant,,,,,,,,Khaki,,32,DP-32,78.00,,,31.5-32.5',
  ].join('\n');
  const r = build(csv);
  assert.deepEqual(plain(r.errors), []);
  assert.equal(r.products.length, 2);
  const tee = r.products[0];
  assert.equal(tee.name, 'Harbor Tee');
  assert.equal(tee.sub, 'tee');
  assert.deepEqual(plain(tee.sizes), ['S', 'M', 'L']);
  assert.equal(tee.price, 32);
  assert.equal(tee.colorName, 'navy');
  assert.equal(tee.blurb, 'Soft jersey tee.');
  assert.deepEqual(plain(tee.chart.L), { chest: [38, 41], waist: [32, 35] });
  const pant = r.products[1];
  assert.equal(pant.name, 'Dock Pant');
  assert.equal(pant.sub, 'trousers');
  assert.deepEqual(plain(pant.sizes), ['30', '32']); // Option1 is Color here, so Option2 is the size
  assert.equal(pant.colorName, 'khaki');
});

test('category synonyms; unsupported types are skipped with a warning', () => {
  assert.equal(C.mapSub('Pants'), 'trousers');
  assert.equal(C.mapSub('T-shirt'), 'tee');
  assert.equal(C.mapSub('Sweatshirt'), 'sweatshirt');
  assert.equal(C.mapSub('Cardigan'), 'sweater');
  assert.equal(C.mapSub('Denim jacket'), 'jacket');
  assert.equal(C.mapSub('Shirt dress'), 'dress');
  assert.equal(C.mapSub('Chino shorts'), 'shorts');
  assert.equal(C.mapSub('Hooded sweatshirt'), 'hoodie');
  assert.equal(C.mapSub('Skirt'), null);
  const r = build('Product,Category,Size,Waist (in)\nPleated Skirt,Skirt,S,26-28\nPleated Skirt,Skirt,M,28-30\nJean,Jeans,30,29.5-30.5\n');
  assert.equal(r.products.length, 1);
  assert.equal(r.skipped, 2);
  assert.deepEqual(msgs(r.warnings), ['Skirt isn\'t supported yet, so “Pleated Skirt” was skipped.']);
});

test('colours map to hex, unknown colours fall back to gray; warmth and formality default by type', () => {
  assert.deepEqual(plain(C.mapColor('Navy')), { color: '#24314F', colorName: 'navy' });
  assert.equal(C.mapColor('washed indigo').colorName, 'denim');
  assert.deepEqual(plain(C.mapColor('seafoam sparkle')), { color: '#8C9099', colorName: 'gray' });
  const r = build('Product,Category,Size,Chest (in)\nPuff,Puffer jacket,S,34-36\nPuff,Puffer jacket,M,36-38\n');
  assert.equal(r.products[0].sub, 'puffer');
  assert.equal(r.products[0].warmth, 5);
});

/* ---------- validation ---------- */
const V = (rows) => build('Product,Category,Size,Chest (in),Waist (in)\n' + rows.join('\n') + '\n');

test('validation: sizes that do not get bigger', () => {
  const r = V(['Tee,tee,S,36-38,28-30', 'Tee,tee,M,34-36,30-32', 'Tee,tee,L,38-40,32-34']);
  assert.deepEqual(plain(r.products[0].sizes), ['S', 'M', 'L']);
  assert.ok(msgs(r.warnings).includes('Sizes of Tee don\'t get bigger in order: M (chest 34–36) isn\'t bigger than S (36–38).'));
});

test('validation: a gap and an overlap between neighbouring sizes', () => {
  const r = V(['Tee,tee,S,32-34,26-28', 'Tee,tee,M,36-38,27-29.5', 'Tee,tee,L,38-40,29.5-31.5']);
  const w = msgs(r.warnings);
  assert.ok(w.includes('Chest: a gap of 2 in between S and M of Tee.'), w.join('\n'));
  assert.ok(w.includes('Waist: S and M of Tee overlap by 1 in.') === false); // exactly 1 in is allowed
  const r2 = V(['Tee,tee,S,32-35,26-28', 'Tee,tee,M,33.5-37,28-30']);
  assert.ok(msgs(r2.warnings).includes('Chest: S and M of Tee overlap by 1.5 in.'));
});

test('validation: an outlier', () => {
  const r = V(['Tee,tee,S,34-36,28-30', 'Tee,tee,M,36-38,75-78']);
  assert.ok(r.warnings.some((w) => w.row === 3 && w.msg === 'Waist 75–78 in for Tee M is outside the usual body range (18–60 in). Check the units.'));
});

test('validation: a duplicate size, a missing size, a missing name, a non-number', () => {
  const r = V(['Tee,tee,S,34-36,28-30', 'Tee,tee,S,35-37,29-31', 'Tee,tee,,36-38,30-32', 'Tee,tee,M,abc,30-32', 'Tee,tee,L,,']);
  assert.deepEqual(plain(r.errors), [
    { row: 3, msg: 'Size S of Tee is listed twice (first on row 2). Kept the first one.' },
    { row: 4, msg: 'Tee has no size.' },
    { row: 5, msg: 'Chest “abc” isn\'t a number.' },
    { row: 6, msg: 'Tee size L has no chest, waist or hips.' },
  ]);
  assert.equal(r.products.length, 1);
  const n = build('Product,Category,Size,Chest (in)\n,tee,S,34-36\n');
  assert.deepEqual(plain(n.errors), [{ row: 2, msg: 'No product name.' }]);
  const none = build('Product,Category,Size,Color\nTee,tee,S,red\n');
  assert.deepEqual(msgs(none.errors), ['Pick at least one column for chest, waist or hips.']);
  assert.equal(none.products.length, 0);
});

test('sizes follow the known order, else the measurements', () => {
  const r = V(['Tee,tee,XL,42-44,34-36', 'Tee,tee,xs,32-34,26-28', 'Tee,tee,M,36-39,29-31', 'Tee,tee,S,34-36,27-29', 'Tee,tee,L,39-42,31-34']);
  assert.deepEqual(plain(r.products[0].sizes), ['xs', 'S', 'M', 'L', 'XL']);
  const n = V(['Tee,tee,10,36-38,29-31', 'Tee,tee,2,32-34,26-28', 'Tee,tee,6,34-36,27-29']);
  assert.deepEqual(plain(n.products[0].sizes), ['2', '6', '10']);
  const odd = V(['Tee,tee,Tall,36-38,29-31', 'Tee,tee,Petite,32-34,26-28', 'Tee,tee,Regular,34-36,27-29']);
  assert.deepEqual(plain(odd.products[0].sizes), ['Petite', 'Regular', 'Tall']);
});

test('flat (garment) measurements: x2 minus fit ease, inseam not doubled', () => {
  const csv = 'Product,Category,Size,Waist (in),Inseam (in),Fit\nJean,jeans,30,16-16.5,31,slim\nJean,jeans,32,17-17.5,31,slim\nTee,tee,M,18,,\nTee,tee,L,19,,\n';
  const body = build(csv);
  assert.equal(body.products.length, 2);
  const r = build(csv, { flat: true });
  const jean = r.products[0];
  assert.deepEqual(plain(jean.chart['30']), { waist: [16 * 2 - 1.5, 16.5 * 2 - 1.5], inseam: 31 });
  const tee = r.products[1];
  assert.deepEqual(plain(tee.chart.M.waist), [18 * 2 - 3 - 0.5, 18 * 2 - 3 + 0.5]); // regular by default
  assert.deepEqual(plain(C.FIT_EASE_IN), { slim: 1.5, regular: 3, relaxed: 5 });
});

test('ids are imp-<slug>, unique, and never collide with existing ids', () => {
  const r = build('Product,Handle,Category,Size,Chest (in)\nCafé Tee,a,tee,S,34-36\nCafé Tee,b,tee,S,34-36\n', { existingIds: ['imp-cafe-tee', 'nd-jean'] });
  assert.deepEqual(plain(r.products).map((p) => p.id), ['imp-cafe-tee-2', 'imp-cafe-tee-3']);
  const m = C.mergeImported([{ id: 'imp-x', name: 'X', brand: 'B' }], [{ id: 'imp-x-2', name: 'x', brand: 'b', price: 5 }, { id: 'imp-y', name: 'Y', brand: 'B' }]);
  assert.deepEqual(plain(m.list.map((p) => p.id)), ['imp-x', 'imp-y']);
  assert.equal(m.list[0].price, 5);
});

test('Google Sheets links become CSV download links', () => {
  assert.equal(C.sheetsCsvUrl('https://docs.google.com/spreadsheets/d/1AbC_d-9/edit?usp=sharing#gid=123'),
    'https://docs.google.com/spreadsheets/d/1AbC_d-9/export?format=csv&gid=123');
  assert.equal(C.sheetsCsvUrl('https://docs.google.com/spreadsheets/d/1AbC/edit'), 'https://docs.google.com/spreadsheets/d/1AbC/export?format=csv&gid=0');
  assert.equal(C.sheetsCsvUrl('https://example.com/x.csv'), null);
});

/* ---------- round trip with the app's fit core ---------- */
test('export -> import round trip of the 3 store products: same charts and same answers', () => {
  const csv = C.exportCSV(STORE.products);
  assert.match(csv, /^Product,Handle,Category,Size,Chest \(in\),Waist \(in\),Hips \(in\),Inseam \(in\)/);
  const r = build(csv, { existingIds: STORE.products.map((p) => p.id) });
  assert.deepEqual(plain(r.errors), []);
  assert.equal(r.products.length, 3);
  STORE.products.forEach((orig, i) => {
    const p = r.products[i];
    assert.equal(p.name, orig.name);
    assert.equal(p.cat, orig.cat);
    assert.equal(p.sub, orig.sub);
    assert.deepEqual(plain(p.sizes), orig.sizes);
    assert.deepEqual(plain(p.sizeDims), orig.sizeDims);
    assert.deepEqual(plain(p.chart), orig.chart);
    assert.deepEqual(plain(recommendSize(plain(p), TEST_SHOPPER)), recommendSize(orig, TEST_SHOPPER));
  });
  const sizes = plain(r.products).map((p) => recommendSize(p, TEST_SHOPPER).size);
  assert.deepEqual(sizes, ['32', 'L', 'M']);
  // And again: imported products export and import to the same charts.
  const again = build(C.exportCSV(r.products));
  assert.deepEqual(plain(again.products.map((p) => p.chart)), plain(r.products.map((p) => p.chart)));
});

test('imported products work with recommendSize for the test shopper', () => {
  for (const f of ['samples/northline-catalog.csv', 'samples/messy-catalog.csv']) {
    for (const p0 of build(read(f)).products) {
      const p = plain(p0);
      const rec = recommendSize(p, TEST_SHOPPER);
      assert.ok(p.sizes.includes(rec.size), `${p.name}: ${rec.size}`);
      assert.ok(rec.why && !/NaN|undefined/.test(rec.why + rec.note), p.name);
      for (const s of p.sizes) {
        for (const row of fitRows(p, TEST_SHOPPER, s)) {
          assert.ok(Number.isFinite(row.min) && Number.isFinite(row.max) && Number.isFinite(row.body), `${p.name} ${s} ${row.dim}`);
        }
      }
    }
  }
});

test('an imported jacket goes on the avatar as outerwear', () => {
  const wrapped = ctx.Vybe.wrapImpl.fitOutfit(F.fitOutfit);
  const jacket = build(read('samples/northline-catalog.csv')).products.find((p) => p.cat === 'outerwear');
  const matches = [{ id: 't1', cat: 'top' }, { id: 'b1', cat: 'bottom' }, { id: 's1', cat: 'shoes' }];
  assert.deepEqual(plain(wrapped(jacket, matches)), { top: 't1', outerwear: jacket.id, bottom: 'b1', shoes: 's1', accessory: null });
  // Everything else is unchanged.
  const jean = STORE.products[0];
  assert.deepEqual(wrapped(jean, matches), F.fitOutfit(jean, matches));
});

test('template imports cleanly', () => {
  const r = build(C.TEMPLATE_CSV);
  assert.deepEqual(plain(r.errors), []);
  assert.equal(r.products.length, 2);
});

/* ---------- E3: garment lengths (rise, sleeve, body length) ---------- */
test('length headers map to rise, sleeve and body', () => {
  const cases = {
    rise: 'rise', 'Front Rise': 'rise', 'front_rise_cm': 'rise', 'Rise (in)': 'rise',
    sleeve: 'sleeve', 'Sleeve Length': 'sleeve', 'sleeve length (cm)': 'sleeve', 'Sleeve (in)': 'sleeve',
    length: 'body', 'Body length': 'body', 'Back Length': 'body', 'HPS length': 'body', 'Length (cm)': 'body', 'Body length (in)': 'body',
    'Leg length': 'inseam', 'Inseam length': 'inseam',
  };
  for (const [h, f] of Object.entries(cases)) assert.equal(C.autoMap([h])[0].field, f, h);
  const m = C.autoMap(['Front rise (cm)', 'Sleeve length', 'HPS length "']);
  assert.deepEqual(plain(m.map((x) => [x.field, x.unit])), [['rise', 'cm'], ['sleeve', 'auto'], ['body', 'in']]);
  assert.ok(plain(C.FIELDS).some(([f]) => f === 'sleeve'));
});

test('lengths are stored per size in cm, only the present ones, never in the chart', () => {
  const r = build('Product,Category,Size,Chest (in),Waist (in),Sleeve length,Body length,Front rise\n' +
    'Tee,tee,S,34-36,28-30,8,27,\nTee,tee,M,36-39,30-33,8.5-9,28,\nTee,tee,L,39-42,33-36,,,\n');
  assert.deepEqual(plain(r.errors), []);
  const p = r.products[0];
  assert.deepEqual(plain(p.lengths), { S: { sleeve: 20.3, body: 68.6 }, M: { sleeve: 22.2, body: 71.1 } });
  assert.deepEqual(plain(p.chart.S), { chest: [34, 36], waist: [28, 30] });
  assert.equal(r.units.sleeve, 'in', 'follows the inch columns');
  // cm columns: lengths follow; a bare length column in a cm sheet is cm too.
  const m = build('Product,Category,Size,Waist,Hips,Rise,Length\nJean,jeans,30,75-78,96-100,26,104\nJean,jeans,32,80-83,100-104,27,105\n');
  assert.deepEqual(plain(m.units), { waist: 'cm', hip: 'cm', rise: 'cm', body: 'cm' });
  assert.deepEqual(plain(m.products[0].lengths), { 30: { rise: 26, body: 104 }, 32: { rise: 27, body: 105 } });
  // Header unit wins; flat sheets never double lengths.
  const f = build('Product,Category,Size,Chest,Sleeve (cm),Measured\nShirt,shirt,M,51-54,62,flat\nShirt,shirt,L,54-57,63,flat\n');
  assert.deepEqual(plain(f.products[0].lengths), { M: { sleeve: 62 }, L: { sleeve: 63 } });
  // No length columns: no lengths key at all.
  assert.equal(build('Product,Category,Size,Waist\nJean,jeans,30,29.5-30.5\nJean,jeans,32,31.5-32.5\n').products[0].lengths, undefined);
});

test('length values: bad numbers are row errors, odd ones warnings', () => {
  const r = build('Product,Category,Size,Chest (in),Sleeve (in)\nTee,tee,S,34-36,long\nTee,tee,M,36-39,80\nTee,tee,L,39-42,9\n');
  assert.ok(msgs(r.errors).some((m) => /Sleeve "long"|Sleeve .*isn't a number/.test(m)), msgs(r.errors).join('|'));
  assert.ok(msgs(r.warnings).some((m) => /Sleeve 80 in .* outside the usual range/.test(m)), msgs(r.warnings).join('|'));
});

test('lengths survive export and re-import; the clean sample carries them', () => {
  const r = build(read('samples/northline-catalog.csv'));
  const tee = byName(r, 'Everyday Pocket Tee'), jean = byName(r, 'Slim Taper Jean');
  assert.deepEqual(plain(tee.lengths.M), { sleeve: 21.6, body: 73.7 });
  assert.deepEqual(plain(jean.lengths['30']), { rise: 25.4 });
  assert.equal(byName(r, 'Classic Denim Jacket').lengths, undefined);
  const again = build(C.exportCSV(r.products));
  for (const p of r.products) {
    const q = byName(again, p.name);
    assert.deepEqual(Object.keys(q.lengths || {}), Object.keys(p.lengths || {}), p.name);
    for (const s of Object.keys(p.lengths || {})) for (const d of Object.keys(p.lengths[s])) assert.ok(Math.abs(q.lengths[s][d] - p.lengths[s][d]) <= 0.2, `${p.name} ${s} ${d}`);
  }
  const t = build(C.TEMPLATE_CSV);
  assert.deepEqual(plain(t.products[1].lengths.S), { sleeve: 20.3, body: 69.9 });
  assert.equal(C.TEMPLATE_CSV.split('\r\n')[0].split(',').slice(0, 14).join(','), 'Product,Handle,Category,Size,Chest (in),Waist (in),Hips (in),Inseam (in),Material,Content,Fit,Color,Price,Description');
});
