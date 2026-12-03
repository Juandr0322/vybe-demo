// Engine hooks: markers, script order, and the moved avatar code building in Node with real three.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('all markers are present exactly once', () => {
  for (const m of ['FIT_DATA', 'FIT_CORE', 'DASH_CORE', 'ENGINE_BRIDGE']) {
    for (const end of ['BEGIN', 'END']) {
      const tag = `/*@@${m}_${end}@@*/`;
      assert.equal(html.split(tag).length - 1, 1, tag);
    }
  }
});

test('engine scripts load in order, before the main script, plus engine.css', () => {
  const order = ['js/engine-boot.js', 'data/body-coeffs.js', 'js/fabric.js', 'js/textures.js', 'js/materials.js', 'js/avatar.js', 'js/body-estimate.js', 'js/catalog-import.js', 'js/scene.js'];
  const pos = order.map((f) => html.indexOf(`<script src="${f}"></script>`));
  pos.forEach((p, i) => assert.ok(p > 0, order[i] + ' missing'));
  for (let i = 1; i < pos.length; i++) assert.ok(pos[i] > pos[i - 1], 'order ' + order[i]);
  assert.ok(pos[pos.length - 1] < html.indexOf('<script>\n(function(){'), 'engine scripts precede the main script');
  assert.ok(html.includes('<link rel="stylesheet" href="css/engine.css">'));
  for (const f of order) assert.doesNotMatch(read(f), /^\s*(import|export)\s/m, f + ' must be a classic script');
});

test('avatar code was moved, not copied', () => {
  for (const fn of ['function buildAvatar', 'function bodyModel', 'function printTexture', 'function clearRoot']) {
    assert.ok(!html.includes(fn), fn + ' still in index.html');
  }
});

// Load the classic scripts into one sandbox like a browser would.
function sandbox() {
  const ctx = { console, Math, JSON };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['js/engine-boot.js', 'js/avatar.js']) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}

test('Vybe.store falls back to memory without localStorage', () => {
  const { Vybe } = sandbox();
  Vybe.store.set('x', { a: 1 });
  assert.deepEqual(Vybe.store.get('x'), { a: 1 });
  Vybe.store.clear();
  assert.equal(Vybe.store.get('x', 'none'), 'none');
});

test('wrappers are the identity when no module registers', () => {
  const { Vybe } = sandbox();
  const f = () => 1;
  assert.equal(Vybe.wrap.fitOutfit(f), f);
  let ran = 0;
  Vybe.onRender(() => ran++);
  assert.equal(Vybe.wrap.renderAll(() => 7)(), 7);
  assert.equal(ran, 1);
});

test('moved avatar builds every garment type with no NaN, in Node', async () => {
  const T = await import(new URL('../vendor/three/three.module.js', import.meta.url));
  const S = sandbox();
  // Page helpers and data, extracted from index.html.
  const pick = (startStr, endStr) => { const a = html.indexOf(startStr); return html.slice(a, html.indexOf(endStr, a) + endStr.length); };
  const helpers = [
    pick('const clamp=', '\n'), pick('const hexToRgb=', '\n'), pick('const rgbToHex=', '\n'), pick('const lum=', '\n'), pick('const shade=', '\n'),
    pick('const SEED=[', '\n];'), pick('const NL=', '}}};'),
    html.slice(html.indexOf('/*@@FIT_DATA_BEGIN@@*/'), html.indexOf('/*@@FIT_DATA_END@@*/')),
  ].join('\n');
  const page = new Function(helpers + '\nreturn {lum,shade,SEED,NL,STORE};')();
  const closet = page.SEED.map(([id, name, cat, sub, color, colorName, material, pattern, warmth, formality, wp]) => ({ id, name, cat, sub, color, colorName, material, pattern, warmth, formality, waterproof: !!wp }));
  const all = closet.concat([page.NL], page.STORE.products);
  const getItem = (id) => all.find((i) => i.id === id) || null;
  // printTexture draws on a canvas: give it a minimal fake.
  S.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {} }) }) };
  S.Image = function () {};
  const CATS = ['top', 'outerwear', 'bottom', 'shoes', 'accessory'];
  const profile = { height: 170, chest: 92, waist: 77, hip: 100, shoulder: 42, inseam: 78 };
  const outfits = [];
  for (const cat of CATS) for (const it of all.filter((i) => i.cat === cat)) {
    const o = { top: 't1', outerwear: null, bottom: 'b1', shoes: 's1', accessory: null };
    o[cat] = it.id;
    outfits.push(o);
  }
  for (const p of page.STORE.products) for (const size of p.sizes) {
    outfits.push({ top: p.cat === 'top' ? p.id : 't1', outerwear: null, bottom: p.cat === 'bottom' ? p.id : 'b1', shoes: 's1', accessory: null, _size: size, _p: p });
  }
  const V = { T, root: new T.Group(), key: '' };
  let builds = 0;
  for (const o of outfits) {
    const ctx = { V, TEX: {}, getItem, CATS, shade: page.shade, lum: page.lum, EX: 1.15, EZ: 0.82, NL: page.NL, skin: '#D6CFC7', brandSize: 'M', profile, outfit: o,
      fit: o._p ? { product: o._p, size: o._size, rows: [] } : null };
    assert.equal(S.Vybe.avatar.sync(ctx), true, 'rebuilds on a new outfit');
    assert.equal(S.Vybe.avatar.sync(ctx), false, 'same key does not rebuild');
    builds++;
    let meshes = 0;
    V.root.traverse((m) => {
      if (!m.geometry) return;
      meshes++;
      const a = m.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) throw new Error('NaN position in ' + JSON.stringify(o));
    });
    assert.ok(meshes > 20, 'built a body and garments');
  }
  assert.ok(builds > 30);
});
