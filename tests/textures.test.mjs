// Procedural fabric textures (js/textures.js) and physical materials (js/materials.js) with real three.js in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const T = await import(new URL('../vendor/three/three.module.js', import.meta.url));

function sandbox(files) {
  const ctx = { console, Math, JSON };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of files || ['js/engine-boot.js', 'js/fabric.js', 'js/textures.js', 'js/materials.js']) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}
const S = sandbox();
const X = S.Vybe.textures, M = S.Vybe.materials;
const FABRICS = ['denim', 'jersey', 'fleece', 'cotton', 'twill', 'canvas', 'knit', 'wool', 'linen', 'leather', 'nylon', 'polyester', 'satin', 'hair'];
const N = 64;
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

test('scripts load in any context without throwing (no THREE, no fabric)', () => {
  const c = sandbox(['js/textures.js', 'js/materials.js']);
  assert.equal(c.Vybe.textures.get(null, 'denim', '#000', 'low'), null);
  assert.equal(c.Vybe.textures.patternOf('denim'), 'denim');
  assert.equal(c.Vybe.materials.strainTint('denim', 1), 1.12);
});

test('same seed gives identical bytes, a different seed different bytes', () => {
  for (const f of ['denim', 'jersey', 'fleece', 'leather']) {
    const a = X.heightMap(f, N, 7), b = X.heightMap(f, N, 7), c = X.heightMap(f, N, 8);
    assert.ok(same(a, b), f + ' deterministic');
    assert.ok(!same(a, c), f + ' seed changes it');
    const ca = X.colorData(X.bake(f, N, 7), N, '#2f3e5c'), cb = X.colorData(X.bake(f, N, 7), N, '#2f3e5c');
    assert.ok(same(ca, cb), f + ' colour map deterministic');
  }
});

test('every fabric: finite height maps and unit normals', () => {
  for (const f of FABRICS) {
    const h = X.heightMap(f, N);
    assert.equal(h.length, N * N);
    let lo = Infinity, hi = -Infinity;
    for (const v of h) { assert.ok(Number.isFinite(v), f + ' finite'); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    assert.ok(lo >= 0 && hi <= 1 && hi > lo, `${f} height in 0..1 with detail (${lo}..${hi})`);
    const P = X.PATTERN[X.patternOf(f)];
    const nm = X.normalData(h, N, P.depth);
    for (let k = 0; k < N * N; k++) {
      const n = [0, 1, 2].map((c) => (nm[k * 4 + c] / 255) * 2 - 1);
      const len = Math.hypot(n[0], n[1], n[2]);
      assert.ok(Math.abs(len - 1) <= 0.05, `${f} normal length ${len}`);
      assert.ok(n[2] > 0, f + ' normal faces out');
    }
  }
});

test('textures tile: the wrap-around seam is no rougher than any interior column or row', () => {
  for (const f of FABRICS) {
    const n = 128, h = X.heightMap(f, n);
    const colDiff = (x0, x1) => { let s = 0; for (let y = 0; y < n; y++) s += Math.abs(h[y * n + x0] - h[y * n + x1]); return s / n; };
    const rowDiff = (y0, y1) => { let s = 0; for (let x = 0; x < n; x++) s += Math.abs(h[y0 * n + x] - h[y1 * n + x]); return s / n; };
    let maxC = 0, maxR = 0;
    for (let i = 0; i < n - 1; i++) { maxC = Math.max(maxC, colDiff(i, i + 1)); maxR = Math.max(maxR, rowDiff(i, i + 1)); }
    assert.ok(colDiff(n - 1, 0) <= maxC * 1.05 + 1e-6, `${f} u seam ${colDiff(n - 1, 0)} vs ${maxC}`);
    assert.ok(rowDiff(n - 1, 0) <= maxR * 1.05 + 1e-6, `${f} v seam ${rowDiff(n - 1, 0)} vs ${maxR}`);
  }
});

test('texture sets: cmPerTile, repeat, colour spaces, wrapping, mipmaps, cache flag', () => {
  X.clear();
  for (const f of ['denim', 'jersey', 'fleece', 'cotton', 'leather']) {
    const s = X.get(T, f, '#445566', 'low');
    assert.ok(s.cmPerTile > 0);
    assert.equal(s.cmPerTile, X.cmPerTile(f));
    for (const t of [s.map, s.normalMap, s.roughnessMap]) {
      assert.ok(t.isDataTexture);
      assert.equal(t.image.width, X.SIZE.low);
      assert.ok(Math.abs(t.repeat.x - 1 / s.cmPerTile) < 1e-9 && Math.abs(t.repeat.y - 1 / s.cmPerTile) < 1e-9);
      assert.equal(t.wrapS, T.RepeatWrapping);
      assert.equal(t.wrapT, T.RepeatWrapping);
      assert.equal(t.generateMipmaps, true);
      assert.equal(t.minFilter, T.LinearMipmapLinearFilter);
      assert.equal(t.userData.vyCached, true);
      assert.ok(t.version > 0, 'needsUpdate set');
    }
    assert.equal(s.map.colorSpace, T.SRGBColorSpace);
    assert.equal(s.normalMap.colorSpace, T.NoColorSpace);
    assert.equal(s.roughnessMap.colorSpace, T.NoColorSpace);
  }
  assert.equal(X.get(T, 'denim', '#000', 'high').map.image.width, X.SIZE.high);
  assert.ok(X.SIZE.low >= 256 && X.SIZE.low <= 512 && X.SIZE.high <= 1024);
  X.clear();
});

test('colour map mean matches the garment colour (linear luminance within 3%)', () => {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = (r, g, b) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
  for (const [f, hex] of [['denim', '#2f3e5c'], ['jersey', '#c0392b'], ['fleece', '#6b6f78'], ['cotton', '#b89c74']]) {
    const d = X.colorData(X.bake(f, N), N, hex);
    let s = 0;
    for (let k = 0; k < N * N; k++) s += lum(d[k * 4], d[k * 4 + 1], d[k * 4 + 2]);
    const c = parseInt(hex.slice(1), 16), want = lum(c >> 16, (c >> 8) & 255, c & 255);
    assert.ok(Math.abs(s / (N * N) / want - 1) < 0.03, `${f} ${s / (N * N)} vs ${want}`);
  }
});

test('cache returns the same object; retain disposes the rest', () => {
  X.clear();
  const a = X.get(T, 'denim', '#2f3e5c', 'low'), b = X.get(T, 'denim', '#2F3E5C', 'low'), c = X.get(T, 'jersey', '#c0392b', 'low');
  const d = X.get(T, 'stretch_denim', '#aa0000', 'low');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(d.normalMap, a.normalMap, 'normal map shared per pattern');
  let gone = [];
  for (const t of [a.map, a.normalMap, c.map, c.normalMap, c.roughnessMap, d.map]) t.addEventListener('dispose', () => gone.push(t));
  X.retain([a.key, d]);
  assert.ok(gone.includes(c.map) && gone.includes(c.normalMap) && gone.includes(c.roughnessMap));
  assert.ok(!gone.includes(a.map) && !gone.includes(a.normalMap) && !gone.includes(d.map));
  assert.equal(X.stats().sets, 2);
  assert.equal(X.stats().textures, 4);
  X.clear();
  assert.deepEqual(JSON.parse(JSON.stringify(X.stats())), { sets: 0, textures: 0, bytes: 0 });
});

test('GPU memory for a typical scene: < 48 MB at high, < 12 MB at low', () => {
  for (const [q, cap] of [['high', 48], ['low', 12]]) {
    X.clear(); M.clear();
    [['denim', '#2f3e5c'], ['jersey', '#ffffff'], ['fleece', '#6b6f78'], ['cotton', '#b89c74'], ['leather', '#3a2a20']]
      .forEach(([fabric, color]) => M.garment(T, { fabric, color, quality: q }));
    M.skin(T, '#D6CFC7', q);
    M.hair(T, '#3b2a20', q);
    const st = X.stats();
    assert.equal(st.sets, 6);
    assert.ok(st.bytes < cap * 1024 * 1024, `${q}: ${(st.bytes / 1048576).toFixed(1)} MB`);
  }
  X.clear(); M.clear();
});

test('materials: physical, cached, fabric-specific, colour managed', () => {
  M.clear();
  assert.equal(T.ColorManagement.enabled, true);
  assert.ok(Math.abs(new T.Color('#808080').r - 0.2158605) < 1e-4, 'sRGB hex converts to linear');
  const den = M.garment(T, { fabric: 'denim', color: '#2f3e5c', quality: 'low' });
  assert.ok(den.isMeshPhysicalMaterial);
  assert.equal(den, M.garment(T, { fabric: 'denim', color: '#2F3E5C', quality: 'low' }));
  assert.equal(den.vertexColors, true);
  assert.equal(den.userData.vyCached, true);
  assert.ok(den.map && den.normalMap && den.roughnessMap);
  assert.equal(den.userData.cmPerTile, 2);
  const fab = S.Vybe.fabric.fabricFor({ id: 'nd-hoodie' });
  const fl = M.garment(T, { fabric: fab, color: '#6b6f78', quality: 'low' });
  assert.ok(fl.sheen > 0.5 && fl.sheenRoughness > 0 && fl.sheenColor.r > 0);
  for (const k of ['knit', 'jersey', 'wool']) assert.ok(M.garment(T, { fabric: k, color: '#888', quality: 'low' }).sheen > 0, k + ' sheen');
  const le = M.garment(T, { fabric: 'leather', color: '#3a2a20', quality: 'low' });
  assert.ok(le.clearcoat > 0);
  assert.ok(M.garment(T, { fabric: 'nylon', color: '#1f2a44', quality: 'low' }).clearcoat > 0);
  const sat = M.garment(T, { fabric: 'satin', color: '#7a1f3d', quality: 'none' });
  assert.ok(sat.sheen === 1 && sat.roughness <= 0.35 && !sat.map);
  // Without textures the material carries the exact garment colour.
  const plain = M.garment(T, { fabric: 'cotton', color: '#b89c74', quality: 'none' });
  assert.equal('#' + plain.color.getHexString(), '#b89c74');
  const sk = M.skin(T, '#D6CFC7', 'low');
  assert.ok(sk.isMeshPhysicalMaterial && Math.abs(sk.roughness - 0.55) < 1e-9 && sk.sheen > 0);
  assert.ok(sk.sheenColor.r > sk.sheenColor.b, 'warm sheen');
  const hr = M.hair(T, '#3b2a20', 'low');
  assert.ok(hr.normalMap && hr.sheen > 0);
  assert.equal(hr.normalMap.userData.vyCached, true);
  M.clear();
});

test('materials.retain disposes unused materials and their textures', () => {
  M.clear(); X.clear();
  const a = M.garment(T, { fabric: 'denim', color: '#2f3e5c', quality: 'low' });
  const b = M.garment(T, { fabric: 'fleece', color: '#6b6f78', quality: 'low' });
  let gone = [];
  a.addEventListener('dispose', () => gone.push('a'));
  b.addEventListener('dispose', () => gone.push('b'));
  b.map.addEventListener('dispose', () => gone.push('bmap'));
  assert.equal(M.retain([a.userData.vyKey]), 1);
  assert.deepEqual(gone, ['b', 'bmap']);
  assert.equal(X.stats().sets, 1);
  assert.equal(M.key('denim', '#2F3E5C', 'low'), a.userData.vyKey);
  M.clear(); X.clear();
});

test('strain helpers', () => {
  assert.equal(M.strainTint('denim', 0), 1);
  assert.ok(Math.abs(M.strainTint('denim', 1) - 1.12) < 1e-9);
  assert.ok(Math.abs(M.strainTint({ key: 'stretch_denim' }, 0.5) - 1.06) < 1e-9);
  assert.ok(M.strainTint('fleece', 1) <= 1.03);
  assert.equal(M.strainTint('denim', 5), M.strainTint('denim', 1));
  assert.equal(M.strainTint('denim', NaN), 1);
  assert.equal(M.strainUVScale(0), 1);
  assert.ok(Math.abs(M.strainUVScale(1) - 1.06) < 1e-9);
  assert.equal(M.strainUVScale(-1), 1);
});
