// E: offline three.js classic build, scene hooks, quality switch, budget meter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseSpecifiers, convertCore, convertAddon } from '../scripts/build-three-classic.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');

test('export specifiers handle "X as Y"', () => {
  assert.deepEqual(parseSpecifiers(' A, B as C ,D '), [['A', 'A'], ['C', 'B'], ['D', 'D']]);
  const out = convertCore('/** @license MIT */\nconst a = 1, b = 2;\nexport { a, b as Bee };\n');
  assert.match(out, /^\/\*\* @license MIT \*\//);
  const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(out, ctx);
  assert.deepEqual({ ...ctx.THREE }, { a: 1, Bee: 2 });
  assert.deepEqual(Object.keys(ctx).sort(), ['THREE', 'window']);
  const add = convertAddon("import { a as x } from './three.module.js';\nclass K { v() { return x; } }\nexport { K };\n", 'K.js');
  vm.runInContext(add, ctx);
  assert.equal(new ctx.THREE_ADDONS.K().v(), 1);
});

test('generated classic files match the vendored modules', () => {
  assert.equal(read('vendor/three/three.classic.js'), convertCore(read('vendor/three/three.module.js')));
  assert.equal(read('vendor/three/OrbitControls.classic.js'), convertAddon(read('vendor/three/OrbitControls.js'), 'OrbitControls.js'));
  assert.equal(read('vendor/three/RoomEnvironment.classic.js'), convertAddon(read('vendor/three/RoomEnvironment.js'), 'RoomEnvironment.js'));
});

test('classic three loads into window.THREE and THREE_ADDONS only', () => {
  const ctx = { console }; ctx.window = ctx; vm.createContext(ctx);
  for (const f of ['three', 'OrbitControls', 'RoomEnvironment']) vm.runInContext(read(`vendor/three/${f}.classic.js`), ctx, { filename: f });
  assert.equal(ctx.THREE.REVISION, '160');
  assert.equal(typeof ctx.THREE.WebGLRenderer, 'function');
  assert.equal(typeof ctx.THREE_ADDONS.OrbitControls, 'function');
  assert.ok(new ctx.THREE_ADDONS.RoomEnvironment().children.length > 5);
  assert.deepEqual(Object.keys(ctx).sort(), ['THREE', 'THREE_ADDONS', '__THREE__', 'console', 'window']); // __THREE__ is set by three itself
});

test('nothing local points at the CDN; RoomEnvironment imports the local module', () => {
  for (const f of ['js/scene.js', 'vendor/three/RoomEnvironment.js', 'vendor/three/RoomEnvironment.classic.js', 'vendor/three/OrbitControls.classic.js']) {
    assert.doesNotMatch(read(f), /cdn\.jsdelivr|unpkg\.com/, f);
  }
  assert.match(read('vendor/three/RoomEnvironment.js'), /from '\.\/three\.module\.js'/);
  assert.doesNotMatch(read('vendor/three/RoomEnvironment.js'), /from 'three'/);
});

test('index.html hook lines are present', () => {
  assert.ok(html.includes("if(window.Vybe&&Vybe.loadThree)try{({THREE,OrbitControls}=await Vybe.loadThree())}"));
  assert.ok(html.includes('if(window.Vybe&&Vybe.onScene)Vybe.onScene(V);\n    sync3D();'));
  assert.ok(html.includes('Object.assign(V,{renderer,scene,camera,controls,root,ground,ready:true});'));
});

// Sandbox with engine-boot + scene.js, like a browser page.
function sandbox({ search = '', width = 1366, ua = 'Desktop', coarse = false, store = {} } = {}) {
  const listeners = [];
  const ls = { _d: { ...store }, getItem(k) { return k in this._d ? this._d[k] : null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
  const ctx = {
    console: { ...console, error: (...a) => ctx.errors.push(a.join(' ')), warn: () => {} },
    errors: [], Math, JSON, Promise, URL,
    location: { search, protocol: 'file:', href: 'file:///x/index.html' },
    innerWidth: width, screen: { width }, devicePixelRatio: 3,
    navigator: { userAgent: ua },
    matchMedia: (q) => ({ matches: coarse && /coarse/.test(q) }),
    localStorage: ls,
    document: { addEventListener: (t, fn, cap) => listeners.push([t, fn, cap]), documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '#14161B' }),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['js/engine-boot.js', 'js/scene.js']) vm.runInContext(read(f), ctx, { filename: f });
  ctx.listeners = listeners;
  return ctx;
}

test('quality: auto picks low on phones and small screens, high on desktop', () => {
  assert.equal(sandbox().Vybe.quality.level, 'high');
  assert.equal(sandbox({ width: 390 }).Vybe.quality.level, 'low');
  assert.equal(sandbox({ coarse: true }).Vybe.quality.level, 'low');
  assert.equal(sandbox({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile' }).Vybe.quality.level, 'low');
});

test('quality: set, persist, onChange, pixel ratio cap', () => {
  const S = sandbox({ width: 390 });
  const q = S.Vybe.quality;
  assert.equal(q.pixelRatio(), 1.5);
  const seen = [];
  q.onChange((l) => seen.push(l));
  q.set('high');
  assert.equal(q.level, 'high');
  assert.equal(q.pixelRatio(), 2);
  assert.equal(S.localStorage.getItem('vybe.v1.quality'), '"high"');
  q.set(null);
  assert.equal(q.level, 'low');
  assert.equal(S.localStorage.getItem('vybe.v1.quality'), null);
  assert.deepEqual(seen, ['high', 'low']);
  // persisted level is read back on load
  assert.equal(sandbox({ width: 390, store: { 'vybe.v1.quality': '"high"' } }).Vybe.quality.level, 'high');
});

test('key H toggles forced High, ignored while typing', () => {
  const S = sandbox({ width: 390 });
  const { keyAction } = S.Vybe;
  assert.deepEqual({ ...keyAction({ key: 'h' }) }, { quality: true });
  assert.equal(keyAction({ key: 'h', target: { tagName: 'INPUT' } }), null);
  assert.equal(keyAction({ key: 'h', ctrlKey: true }), null);
  const [, fn, capture] = S.listeners.find(([t]) => t === 'keydown');
  assert.equal(capture, true);
  let toasts = [];
  S.Vybe.api = { toast: (m) => toasts.push(m) };
  const ev = { key: 'h', preventDefault() { this.defaultPrevented = true; } };
  fn(ev);
  assert.equal(S.Vybe.quality.level, 'high');
  assert.deepEqual(toasts, ['Quality: High (forced)']);
  fn({ key: 'h', preventDefault() {} });
  assert.equal(S.Vybe.quality.level, 'low');
  assert.deepEqual(toasts[1], 'Quality: Auto (Low)');
});

test('loadThree on file:// resolves from the classic globals, never imports', async () => {
  const S = sandbox();
  S.THREE = { REVISION: '160' };
  S.THREE_ADDONS = { OrbitControls: function OC() {}, RoomEnvironment: function RE() {} };
  const r = await S.Vybe.loadThree();
  assert.equal(r.THREE, S.THREE);
  assert.equal(r.RoomEnvironment, S.THREE_ADDONS.RoomEnvironment);
  assert.equal(S.Vybe.loadThree(), S.Vybe.loadThree(), 'cached promise');
});

async function realScene(S) {
  const T = await import(new URL('../vendor/three/three.module.js', import.meta.url));
  const scene = new T.Scene();
  const hemi = new T.HemisphereLight(0xffffff, 0x7d828c, 1.15), key = new T.DirectionalLight(0xffffff, 1.7);
  scene.add(hemi, key);
  const ground = new T.Mesh(new T.PlaneGeometry(1.3, 1.3), new T.MeshBasicMaterial());
  scene.add(ground);
  scene.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial()));
  const renderer = { // no WebGL in Node: PMREMGenerator will throw, which exercises the fallback
    outputColorSpace: T.SRGBColorSpace, toneMappingExposure: 1.05, shadowMap: {}, capabilities: {},
    getPixelRatio: () => 2, setPixelRatio() {},
    info: { render: { triangles: 0, calls: 3 }, memory: { textures: 1, geometries: 3 } },
  };
  S.THREE_ADDONS = { RoomEnvironment: class extends T.Scene {} };
  return { T, V: { T, scene, renderer, ground }, hemi, key, ground };
}

test('engine=classic and engine=off leave the scene alone', async () => {
  for (const search of ['?engine=classic', '?engine=off']) {
    const S = sandbox({ search });
    const { V, hemi } = await realScene(S);
    assert.equal(S.Vybe.onScene(V), false);
    assert.equal(hemi.intensity, 1.15);
    assert.equal(V.scene.children.length, 4);
  }
});

test('onScene failure logs [vybe] scene and restores the classic scene', async () => {
  const S = sandbox();
  const { V, hemi, key, ground } = await realScene(S);
  const mat = ground.material;
  assert.equal(S.Vybe.onScene(V), false);
  assert.ok(S.errors.some((e) => e.startsWith('[vybe] scene')), S.errors.join('\n'));
  assert.equal(hemi.intensity, 1.15);
  assert.equal(key.intensity, 1.7);
  assert.equal(ground.material, mat);
  assert.equal(V.scene.children.length, 4);
  assert.equal(V.scene.environment, null);
});

test('budget counts triangles, draw calls and textures', async () => {
  const S = sandbox();
  const { V } = await realScene(S);
  S.Vybe.textures = { stats: () => ({ bytes: 1234, count: 1 }) };
  const b = S.Vybe.budget(V);
  assert.equal(b.drawCalls, 3);
  assert.equal(b.sceneTriangles, 2 + 12);
  assert.equal(b.triangles, 14);
  assert.equal(b.textures, 1);
  assert.equal(b.geometries, 3);
  assert.equal(b.textureBytes, 1234);
});
