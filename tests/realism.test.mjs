// Realism (workstream E): cm UVs, lengths from the size chart, budget, no NaN. Real three.js in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(process.env.VYBE_HTML || new URL('../index.html', import.meta.url), 'utf8');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const T = await import(new URL('../vendor/three/three.module.js', import.meta.url));

// withMaterials: also load js/textures.js + js/materials.js (the shipped material path) when present.
function sandbox(withMaterials) {
  const ctx = { console, Math, JSON };
  ctx.window = ctx;
  vm.createContext(ctx);
  const fake2d = () => new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 300 }) : k === 'getImageData' || k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(4 * (w || 1) * (h || 1)), width: w, height: h }) : () => ({ addColorStop() {} })), set: () => true });
  ctx.document = { createElement: () => ({ width: 1, height: 1, getContext: fake2d, style: {} }) };
  ctx.Image = function () {};
  const files = ['js/engine-boot.js', 'js/fabric.js'];
  if (withMaterials) for (const f of ['js/textures.js', 'js/materials.js']) if (existsSync(new URL('../' + f, import.meta.url))) files.push(f);
  files.push('js/avatar.js');
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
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
const P = (id) => page.STORE.products.find((p) => p.id === id);
function mkCtx(V, p, size, extra) {
  const profile = (extra && extra.profile) || page.TEST_SHOPPER;
  const outfit = page.fitOutfit(p, page.matchCloset(p, closet, [['navy', 'black']]));
  return Object.assign({ V, TEX: {}, getItem, CATS, shade: page.shade, lum: page.lum, EX: 1.15, EZ: 0.82, NL: page.NL, skin: '#D6CFC7',
    hair: null, brandSize: 'M', profile, outfit, fitMap: false, reduceMotion: true, quality: 'high', tapeLines: false, units: 'us',
    fit: { product: p, size, rows: page.fitRows(p, profile, size) } }, extra || {});
}
const surfMesh = (V, sf) => V._vy.garmentG.children.find((m) => m.userData.vy === sf);

test('weave is the same physical size on every size: u and v are cm of real geometry', () => {
  const S = sandbox(false);
  const V = { T, root: new T.Group(), key: '' };
  const jean = P('nd-jean');
  let checked = 0;
  for (const size of jean.sizes) {
    S.Vybe.avatar.sync(mkCtx(V, jean, size));
    const info = V._vy.garmentG.userData.vy, cm = info.cmPerUnit;
    for (const sf of info.surfaces) {
      const g = surfMesh(V, sf).geometry, pos = g.attributes.position, uv = g.attributes.uv, Pn = sf.rows.length;
      const N = pos.count / Pn - 1;
      sf.rows.forEach((row, j) => {
        for (let i = 1; i <= N; i += 7) {
          const a = (i - 1) * Pn + j, b = i * Pn + j;
          const dist = Math.hypot(pos.getX(b) - pos.getX(a), pos.getZ(b) - pos.getZ(a)) * cm;
          if (dist < 1e-6) continue;
          const ratio = (uv.getX(b) - uv.getX(a)) / dist;
          if (row.strain > 0) assert.ok(ratio <= 1 + 1e-9 && ratio > 0.9, 'strained cloth: weave opens up');
          else { assert.ok(Math.abs(ratio - 1) < 1e-4, `u per cm ${ratio} on size ${size}`); checked++; }
        }
        assert.ok(Math.abs(uv.getY(j) - row.y * cm) < 1e-4, 'v is cm of height');
      });
    }
  }
  assert.ok(checked > 1000);
});

test('lengths: jeans hem and break from inseam vs the shopper', () => {
  const S = sandbox(false), A = S.Vybe.avatar, jean = P('nd-jean');
  const L32 = A.lengths(jean, '32', page.TEST_SHOPPER); // jean 31 in vs body 30.7 in
  assert.equal(L32.breakType, 'slight');
  assert.ok(Math.abs(L32.diffCm - 0.8) < 0.05);
  assert.equal(A.lengths(jean, '26', page.TEST_SHOPPER).breakType, 'none'); // 30 in: 1.8 cm short
  assert.equal(A.lengths(jean, '34', page.TEST_SHOPPER).breakType, 'pooling'); // 32 in: 3.3 cm long
  assert.ok(A.lengths(jean, '34', page.TEST_SHOPPER).stackCm > L32.stackCm);
  assert.ok(A.lengths(jean, '26', page.TEST_SHOPPER).hemCm > L32.hemCm, 'shorter inseam -> higher hem');
  // a taller shopper with the same jean: no break
  assert.equal(A.lengths(jean, '34', { ...page.TEST_SHOPPER, height: 188, inseam: 88 }).breakType, 'none');
  // imported rise moves the waistband
  const imp = { ...jean, id: 'x', lengths: { '32': { rise: 28 } } };
  assert.ok(A.lengths(imp, '32', page.TEST_SHOPPER).waistY > A.lengths(jean, '32', page.TEST_SHOPPER).waistY);
});

test('lengths: sleeves, dropped shoulder, top and dress hems', () => {
  const S = sandbox(false), A = S.Vybe.avatar;
  const hoodie = P('nd-hoodie'), dress = P('nd-dress');
  const H = A.lengths(hoodie, 'M', page.TEST_SHOPPER);
  assert.equal(H.fit, 'relaxed'); assert.equal(H.dropCm, 4.5);
  assert.equal(H.cuff, 'bunched'); assert.ok(H.pastWristCm > 2);
  assert.ok(Math.abs(H.sleeveEndCm - (H.dropCm + H.sleeveCm)) < 0.11);
  assert.ok(A.lengths(hoodie, 'XL', page.TEST_SHOPPER).hemY < A.lengths(hoodie, 'XS', page.TEST_SHOPPER).hemY, 'bigger size, longer body');
  const D = A.lengths(dress, 'L', page.TEST_SHOPPER);
  assert.equal(D.shortSleeve, true); assert.equal(D.cuff, 'short');
  assert.ok(D.hemY > 0.3 && D.hemY < 0.5, 'below the knee');
  // a regular long sleeve lands at the wrist; size-chart lengths win over defaults
  const shirt = { id: 's', cat: 'top', sub: 'shirt', sizes: ['M'], chart: { M: { chest: [36, 38] } } };
  assert.equal(A.lengths(shirt, 'M', page.TEST_SHOPPER).cuff, 'at wrist');
  const shirt2 = { ...shirt, lengths: { M: { sleeve: 46, body: 70 } } };
  const L2 = A.lengths(shirt2, 'M', page.TEST_SHOPPER);
  assert.equal(L2.cuff, 'above wrist'); assert.equal(L2.bodyCm, 70); assert.equal(L2.source.body, 'lengths');
});

test('budget at high quality, with materials and tape lines: under 150k triangles and 60 draw calls, no NaN', () => {
  const S = sandbox(true);
  const V = { T, root: new T.Group(), key: '' };
  const out = {};
  for (const [id, size] of [['nd-jean', '30'], ['nd-jean', '34'], ['nd-dress', 'L'], ['nd-hoodie', 'M']]) {
    for (const fitMap of [false, true]) {
      V.key = '';
      S.Vybe.avatar.sync(mkCtx(V, P(id), size, { fitMap, tapeLines: true }));
      const b = S.Vybe.avatar.budget(V.root);
      out[id + size + (fitMap ? 'm' : '')] = b;
      assert.ok(b.tris < 150000, `${id} ${size}: ${b.tris} triangles`);
      assert.ok(b.draws < 45, `${id} ${size}: ${b.draws} draw calls (scene adds a few)`);
      V.root.traverse((m) => {
        if (!m.geometry) return;
        for (const name of ['position', 'normal', 'uv', 'color']) {
          const a = m.geometry.attributes[name];
          if (!a) { if (m.isMesh && m.material && m.material.vertexColors && name === 'color') throw new Error('vertexColors without color: ' + m.name); continue; }
          for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) throw new Error(`NaN ${name} in ${id} ${size} ${m.name}`);
        }
      });
    }
  }
  console.log('[budget]', JSON.stringify(out));
});

test('tape lines use exactly the fit-row numbers, in inches or cm', () => {
  const S = sandbox(false);
  const V = { T, root: new T.Group(), key: '' };
  const jean = P('nd-jean');
  const ctx = mkCtx(V, jean, '30', { tapeLines: true });
  S.Vybe.avatar.sync(ctx);
  const tape = V._vy.garmentG.userData.vy.tape;
  assert.deepEqual([...tape.map((t) => t.dim)].sort(), ['hip', 'waist']);
  for (const t of tape) {
    const r = ctx.fit.rows.find((x) => x.dim === t.dim);
    assert.equal(t.status, r.status);
    assert.equal(t.text, `${r.dim} ${r.body} · ${r.min}–${r.max} in`);
  }
  S.Vybe.units.fmtCm = S.Vybe.units.fmtCm || ((x) => String(x));
  if (S.Vybe.units.textInToCm) {
    S.Vybe.avatar.sync(mkCtx(V, jean, '30', { tapeLines: true, units: 'metric' }));
    const hip = V._vy.garmentG.userData.vy.tape.find((t) => t.dim === 'hip');
    const r = ctx.fit.rows.find((x) => x.dim === 'hip'), f = S.Vybe.units.fmtCm;
    assert.equal(hip.text, `hip ${f(r.body)} · ${f(r.min)}–${f(r.max)} cm`);
    // the fit rows' own metric text has the same numbers
    assert.ok(S.Vybe.units.textInToCm(`you ${r.body} in`).includes(f(r.body) + ' cm'));
  }
  // off: no tape
  S.Vybe.avatar.sync(mkCtx(V, jean, '30', { tapeLines: false }));
  assert.equal(V._vy.garmentG.userData.vy.tape.length, 0);
});

test('?engine=classic forces the legacy avatar; quality low builds fewer triangles', () => {
  const S = sandbox(false);
  const V = { T, root: new T.Group(), key: '' };
  const jean = P('nd-jean');
  S.Vybe.avatar.sync(mkCtx(V, jean, '32', { quality: 'high' }));
  const hi = S.Vybe.avatar.budget(V.root).tris;
  V.key = '';
  S.Vybe.avatar.sync(mkCtx(V, jean, '32', { quality: 'low' }));
  assert.ok(S.Vybe.avatar.budget(V.root).tris < hi * 0.7);
  S.location = { search: '?engine=classic' };
  assert.equal(S.Vybe.avatar.physicsTarget(mkCtx(V, jean, '32')), null);
  S.Vybe.avatar.sync(mkCtx(V, jean, '32'));
  assert.equal(S.Vybe.avatar.stats.path, 'legacy');
});

test('engine failure falls back to the classic avatar and stays there', () => {
  const S = sandbox(false);
  const errs = [];
  S.console = { ...console, error: (...a) => errs.push(a.join(' ')) };
  const V = { T, root: new T.Group(), key: '' };
  const jean = P('nd-jean');
  S.Vybe.avatar.sync(mkCtx(V, jean, '32'));
  assert.equal(S.Vybe.avatar.stats.path, 'engine');
  const real = S.Vybe.fabric.fabricFor;
  S.Vybe.fabric.fabricFor = () => { throw new Error('boom'); };
  assert.equal(S.Vybe.avatar.sync(mkCtx(V, jean, '34')), true);
  assert.equal(S.Vybe.avatar.stats.path, 'legacy');
  assert.equal(S.Vybe.avatar.engineBroken, true);
  assert.equal(V._vy, null);
  assert.ok(V.root.children.length > 0, 'classic avatar built');
  assert.ok(errs.some((e) => e.includes('engine avatar failed')));
  S.Vybe.fabric.fabricFor = real;
  S.Vybe.avatar.sync(mkCtx(V, jean, '30'));
  assert.equal(S.Vybe.avatar.stats.path, 'legacy', 'stays classic for the session');
});

test('boots stay inside a long trouser hem: no boot ring between the feet, hem wider than the shaft', () => {
  const S = sandbox(false);
  const V = { T, root: new T.Group(), key: '' };
  const jean = P('nd-jean');
  const ctx = mkCtx(V, jean, '34');
  ctx.outfit = { ...ctx.outfit, shoes: 's3' }; // black Chelsea boots
  assert.equal(getItem('s3').sub, 'boots');
  S.Vybe.avatar.sync(ctx);
  assert.ok(V._vy.comp.boots, 'boots detected');
  V._vy.compG.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.12 && p.getY(i) < 0.17) assert.ok(Math.abs(p.getX(i)) > 0.03, `shoe geometry between the feet at x=${p.getX(i)}`);
  });
  const info = V._vy.garmentG.userData.vy;
  for (const sf of info.surfaces.filter((x) => x.kind === 'leg')) for (const row of sf.rows) if (row.y < 0.165) assert.ok(row.r >= 0.064 + info.thick, `hem r ${row.r} at y ${row.y}`);
});
