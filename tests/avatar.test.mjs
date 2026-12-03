// Physics garment geometry (js/avatar.js engine path) with real three.js in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const T = await import(new URL('../vendor/three/three.module.js', import.meta.url));

function sandbox() {
  const ctx = { console, Math, JSON };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['js/engine-boot.js', 'js/fabric.js', 'js/avatar.js']) vm.runInContext(read(f), ctx, { filename: f });
  ctx.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {} }) }) };
  ctx.Image = function () {};
  return ctx;
}
const pick = (a, b) => { const i = html.indexOf(a); return html.slice(i, html.indexOf(b, i) + b.length); };
const between = (a, b) => { const i = html.indexOf(a); return html.slice(i + a.length, html.indexOf(b, i + a.length)); };
const page = new Function([
  pick('const clamp=', '\n'), pick('const hexToRgb=', '\n'), pick('const rgbToHex=', '\n'), pick('const lum=', '\n'), pick('const shade=', '\n'),
  pick('const NEUTRAL=', '\n'), pick('const SEED=[', '\n];'), pick('const NL=', '}}};'),
  between('/*@@FIT_DATA_BEGIN@@*/', '/*@@FIT_DATA_END@@*/'), between('/*@@FIT_CORE_BEGIN@@*/', '/*@@FIT_CORE_END@@*/'),
].join('\n') + '\nreturn {lum,shade,SEED,NL,STORE,TEST_SHOPPER,fitRows,fitOutfit,matchCloset};')();
const closet = page.SEED.map(([id, name, cat, sub, color, colorName, material, pattern, warmth, formality, wp]) => ({ id, name, cat, sub, color, colorName, material, pattern, warmth, formality, waterproof: !!wp }));
const all = closet.concat([page.NL], page.STORE.products);
const getItem = (id) => (id == null ? null : all.find((i) => i.id === id) || null);
const CATS = ['top', 'outerwear', 'bottom', 'shoes', 'accessory'];
const SHOPPERS = [page.TEST_SHOPPER, { height: 150, chest: 78, waist: 62, hip: 84, shoulder: 35, inseam: 68 },
  { height: 188, chest: 112, waist: 100, hip: 116, shoulder: 49, inseam: 86 }];

function mkCtx(V, p, size, profile, extra) {
  const outfit = page.fitOutfit(p, page.matchCloset(p, closet, [['navy', 'black']]));
  return Object.assign({ V, TEX: {}, getItem, CATS, shade: page.shade, lum: page.lum, EX: 1.15, EZ: 0.82, NL: page.NL, skin: '#D6CFC7',
    hair: null, brandSize: 'M', profile, outfit, fitMap: false, reduceMotion: true,
    fit: { product: p, size, rows: page.fitRows(p, profile, size) } }, extra || {});
}
const garments = (V) => V._vy.garmentG.userData.vy;

test('every physics ring and vertex sits at or outside body + cloth thickness, no NaN', () => {
  const S = sandbox();
  const V = { T, root: new T.Group(), key: '' };
  let checked = 0;
  for (const profile of SHOPPERS) for (const p of page.STORE.products) for (const size of p.sizes) {
    const ctx = mkCtx(V, p, size, profile);
    assert.ok(S.Vybe.avatar.physicsTarget(ctx), 'physics path for ' + p.id);
    assert.equal(S.Vybe.avatar.sync(ctx), true);
    assert.equal(S.Vybe.avatar.sync(ctx), false);
    const info = garments(V);
    assert.ok(info.surfaces.length >= 1);
    V.root.traverse((m) => {
      if (!m.geometry) return;
      const a = m.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) throw new Error(`NaN in ${p.id} ${size} ${m.name}`);
    });
    for (const sf of info.surfaces) {
      const eps = 1e-6;
      // ring heights and 20 sampled heights, from the nominal profile
      const ys = info.rings.map((r) => r.y).filter((y) => y >= sf.y0 && y <= sf.y1);
      for (let i = 0; i < 20; i++) ys.push(sf.y0 + ((sf.y1 - sf.y0) * (i + 0.5)) / 20);
      for (const y of ys) {
        const a = sf.at(y);
        assert.ok(Number.isFinite(a.r));
        assert.ok(a.r >= a.bodyR + sf.thick - eps, `${p.id} ${size} ${sf.kind} y=${y.toFixed(3)} r=${a.r} body=${a.bodyR}`);
        checked++;
      }
      // every vertex of the built surface
      const mesh = V._vy.garmentG.children.find((m) => m.userData.vy === sf);
      const pos = mesh.geometry.attributes.position, P = sf.rows.length;
      for (let v = 0; v < pos.count; v++) {
        const row = sf.rows[v % P];
        // legs: true distance from the body limb axis; torso: in the body's own elliptical (EX, EZ) frame
        const d = row.bx != null ? Math.hypot(pos.getX(v) - row.bx, pos.getZ(v) - row.bz)
          : Math.hypot((pos.getX(v) - row.cx) / sf.ex, (pos.getZ(v) - row.cz) / sf.ez);
        assert.ok(d >= row.bodyR + sf.thick - eps, `${p.id} ${size} ${sf.kind} vertex below body+thickness at y=${row.y}`);
      }
    }
  }
  assert.ok(checked > 500);
});

test('a size switch keeps the body group and rebuilds only the garment', () => {
  const S = sandbox();
  const V = { T, root: new T.Group(), key: '' };
  const p = page.STORE.products.find((x) => x.id === 'nd-jean');
  S.Vybe.avatar.sync(mkCtx(V, p, '32', page.TEST_SHOPPER));
  const body = V._vy.bodyG.uuid, comp = V._vy.compG.uuid, gar = V._vy.garmentG.uuid;
  assert.equal(S.Vybe.avatar.sync(mkCtx(V, p, '30', page.TEST_SHOPPER)), true);
  assert.equal(S.Vybe.avatar.stats.rebuilt, 'garment');
  assert.equal(V._vy.bodyG.uuid, body);
  assert.equal(V._vy.compG.uuid, comp);
  assert.notEqual(V._vy.garmentG.uuid, gar);
  assert.equal(V.root.children.length, 3);
  // fit map toggle: garment only
  S.Vybe.avatar.sync(mkCtx(V, p, '30', page.TEST_SHOPPER, { fitMap: true }));
  assert.equal(V._vy.bodyG.uuid, body);
  // reset drops everything
  V.key = '';
  S.Vybe.avatar.sync(mkCtx(V, p, '30', page.TEST_SHOPPER));
  assert.notEqual(V._vy.bodyG.uuid, body);
  // hair change rebuilds the body
  const b2 = V._vy.bodyG.uuid;
  S.Vybe.avatar.sync(mkCtx(V, p, '30', page.TEST_SHOPPER, { hair: { style: 'bun', color: '#B88A4A' } }));
  assert.notEqual(V._vy.bodyG.uuid, b2);
});

test('non-Fit outfits and engine=off use the legacy builder', () => {
  const S = sandbox();
  const V = { T, root: new T.Group(), key: '' };
  const p = page.STORE.products[0];
  const ctx = mkCtx(V, p, '32', page.TEST_SHOPPER, { fit: null });
  assert.equal(S.Vybe.avatar.physicsTarget(ctx), null);
  S.Vybe.avatar.sync(ctx);
  assert.equal(S.Vybe.avatar.stats.path, 'legacy');
  assert.equal(V._vy, null);
  S.location = { search: '?engine=off' };
  assert.equal(S.Vybe.avatar.physicsTarget(mkCtx(V, p, '32', page.TEST_SHOPPER)), null);
});

test('fit-map colours equal STATUS_COLOR of the matching row status', () => {
  const S = sandbox();
  const F = S.Vybe.fabric;
  const V = { T, root: new T.Group(), key: '' };
  let n = 0;
  for (const profile of SHOPPERS) for (const p of page.STORE.products) for (const size of p.sizes) {
    const ctx = mkCtx(V, p, size, profile, { fitMap: true });
    S.Vybe.avatar.sync(ctx);
    const info = garments(V);
    const byDim = Object.fromEntries(ctx.fit.rows.map((r) => [r.dim, r.status]));
    for (const r of info.rings) if (byDim[r.name]) { assert.equal(r.status, byDim[r.name], `${p.id} ${size} ${r.name}`); n++; }
    for (const sf of info.surfaces) {
      const mesh = V._vy.garmentG.children.find((m) => m.userData.vy === sf);
      const col = mesh.geometry.attributes.color, P = sf.rows.length;
      sf.rows.forEach((row, j) => {
        if (byDim[row.region]) assert.equal(row.status, byDim[row.region]);
        if (row.region === 'lower' && byDim.inseam) assert.equal(row.status, byDim.inseam);
        const c = new T.Color(F.STATUS_COLOR[row.status]);
        for (const v of [j, j + 17 * P]) {
          assert.ok(Math.abs(col.getX(v) - c.r) < 1e-6 && Math.abs(col.getY(v) - c.g) < 1e-6 && Math.abs(col.getZ(v) - c.b) < 1e-6, `${p.id} ${size} colour at y=${row.y}`);
        }
      });
    }
  }
  assert.ok(n > 50);
});
