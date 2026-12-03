/* Vybe materials (engine-upgrade E2): physical materials for garments, skin and hair.
   Classic script, so it also works from file://. Never throws at load.
   Uses Vybe.textures (js/textures.js) for maps and Vybe.fabric.FABRIC for cloth values.

   Colour: hex -> new T.Color(hex). three r160 has ColorManagement.enabled = true, so the sRGB hex is
   converted to linear. Colour maps are SRGBColorSpace, data maps (normal, roughness) are NoColorSpace.
   The renderer must use outputColorSpace = SRGBColorSpace (the r160 default).
   Materials are cached and shared: userData.vyCached = true, so a scene clear must not dispose them
   (use Vybe.materials.retain instead). Do not mutate a cached material per mesh. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fin = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const qual = (q) => (q === 'high' || q === 'low' ? q : q === 'none' || q === false ? 'none' : 'low');

  const SHEEN = { fleece: [0.9, 0.85], knit: [0.75, 0.75], jersey: [0.5, 0.7], wool: [0.8, 0.8] }; // [sheen, sheenRoughness]
  const CLEARCOAT = { leather: [0.35, 0.45], nylon: [0.25, 0.35], puffer: [0.3, 0.3] }; // [clearcoat, clearcoatRoughness]
  const SATIN = { satin: 1, silk: 1 };
  const STRAIN_TINT = { denim: 0.12, stretch_denim: 0.12, jersey: 0.04, knit: 0.05, leather: 0.03 };

  function fabricOf(fabric) {
    const F = (Vy.fabric && Vy.fabric.FABRIC) || {};
    if (fabric && typeof fabric === 'object') {
      const k = fabric.key || (Vy.fabric && Vy.fabric.materialKey && Vy.fabric.materialKey(fabric.material)) || 'cotton';
      return Object.assign({}, F[k] || {}, fabric, { key: k });
    }
    let k = String(fabric == null ? '' : fabric).toLowerCase().trim();
    if (!F[k] && Vy.fabric && Vy.fabric.materialKey) k = Vy.fabric.materialKey(k) || k;
    return Object.assign({ stretch: 0.05, stiff: 0.5, weight: 0.5, thickMm: 0.5, sheen: 0.05 }, F[k] || {}, { key: k || 'cotton' });
  }
  // '#ABC' / 'abc123' -> '#aabbcc' without THREE; other CSS colours go through T.Color when T is given.
  function hexOf(T, hex) {
    let s = String(hex == null ? '#777777' : hex).trim().toLowerCase().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/.test(s)) s = s.split('').map((c) => c + c).join('');
    if (/^[0-9a-f]{6}$/.test(s)) return '#' + s;
    try { return T ? '#' + new T.Color(hex).getHexString() : '#777777'; } catch (e) { return '#777777'; }
  }
  // Lighter, slightly desaturated version of a colour for sheen.
  function sheenCol(T, hex, toward, amt) {
    const c = new T.Color(hex);
    return c.lerp(new T.Color(toward || '#ffffff'), amt == null ? 0.5 : amt);
  }

  const cache = new Map();
  const key = (kind, a, b, q) => kind + '|' + a + '|' + b + '|' + qual(q);
  function stamp(m, k, texKeys) {
    m.userData.vyCached = true;
    m.userData.vyKey = k;
    m.userData.vyTex = texKeys;
    m.name = 'vy-' + k;
    cache.set(k, m);
    return m;
  }
  const texApi = () => (Vy.textures && Vy.textures.get ? Vy.textures : null);

  // opts: {fabric: key or fabricFor() result, color: hex, quality: 'low'|'high'|'none'}
  function garment(T, opts) {
    const o = opts || {};
    const fab = fabricOf(o.fabric);
    const hex = hexOf(T, o.color);
    const q = qual(o.quality);
    const k = key('g', fab.key, hex, q);
    const hit = cache.get(k);
    if (hit) return hit;
    const X = q === 'none' ? null : texApi();
    let tex = null;
    try { tex = X ? X.get(T, fab.key, hex, q) : null; } catch (e) { console.error('[vybe] textures', e); tex = null; }
    const pat = X && X.PATTERN ? X.PATTERN[X.patternOf(fab.key)] : null;
    const baseRough = pat ? pat.rough : clamp(0.9 - fin(fab.sheen, 0.05) * 0.6, 0.25, 0.98);
    const P = {
      color: tex ? new T.Color(0xffffff) : new T.Color(hex),
      roughness: tex ? 1 : baseRough, // with a map, the map holds the absolute roughness
      metalness: 0,
      vertexColors: true,
      side: T.DoubleSide,
    };
    if (tex) {
      P.map = tex.map;
      P.normalMap = tex.normalMap;
      P.roughnessMap = tex.roughnessMap;
      const ns = 0.6 + 0.6 * clamp(fin(fab.weight, 0.5), 0, 1);
      P.normalScale = new T.Vector2(ns, ns);
    }
    const sh = SHEEN[fab.key];
    if (sh) {
      P.sheen = sh[0];
      P.sheenRoughness = sh[1];
      P.sheenColor = sheenCol(T, hex, '#ffffff', 0.45);
    }
    const cc = CLEARCOAT[fab.key];
    if (cc) { P.clearcoat = cc[0]; P.clearcoatRoughness = cc[1]; }
    if (SATIN[fab.key] || fin(fab.sheen, 0) >= 0.8) {
      P.sheen = 1;
      P.sheenRoughness = 0.25;
      P.sheenColor = sheenCol(T, hex, '#ffffff', 0.6);
      if (!tex) P.roughness = 0.3;
    }
    const m = new T.MeshPhysicalMaterial(P);
    m.userData.fabric = fab.key;
    m.userData.color = hex;
    m.userData.cmPerTile = tex ? tex.cmPerTile : null;
    return stamp(m, k, tex ? [tex.key] : []);
  }

  function skin(T, hex, quality) {
    const h = hexOf(T, hex || '#D6CFC7');
    const k = key('skin', h, '', quality);
    const hit = cache.get(k);
    if (hit) return hit;
    const m = new T.MeshPhysicalMaterial({
      color: new T.Color(h), roughness: 0.55, metalness: 0,
      sheen: 0.25, sheenRoughness: 0.5, sheenColor: sheenCol(T, h, '#ffb08a', 0.5),
    });
    return stamp(m, k, []);
  }

  function hair(T, hex, quality) {
    const h = hexOf(T, hex || '#3B2A20');
    const q = qual(quality);
    const k = key('hair', h, '', q);
    const hit = cache.get(k);
    if (hit) return hit;
    const X = q === 'none' ? null : texApi();
    let tex = null;
    try { tex = X && X.hair ? X.hair(T, q) : null; } catch (e) { console.error('[vybe] hair texture', e); tex = null; }
    const P = {
      color: new T.Color(h), roughness: tex ? 1 : 0.5, metalness: 0, side: T.DoubleSide,
      sheen: 0.6, sheenRoughness: 0.35, sheenColor: sheenCol(T, h, '#ffffff', 0.35),
    };
    if (tex) { P.normalMap = tex.normalMap; P.roughnessMap = tex.roughnessMap; P.normalScale = new T.Vector2(0.8, 0.8); }
    const m = new T.MeshPhysicalMaterial(P);
    m.userData.cmPerTile = tex ? tex.cmPerTile : null;
    return stamp(m, k, tex ? [tex.key] : []);
  }

  // Pure. Colour multiplier for stretched cloth (vertex colour > 1 lightens). denim 1..1.12.
  function strainTint(fabric, strain) {
    const k = fabric && typeof fabric === 'object' ? fabric.key : String(fabric == null ? '' : fabric).toLowerCase();
    const s = clamp(fin(strain, 0), 0, 1);
    const a = STRAIN_TINT[k] != null ? STRAIN_TINT[k] : 0.02;
    return 1 + a * s;
  }
  // Pure. UV scale for stretched cloth: the weave opens up, 1..1.06.
  function strainUVScale(strain) { return 1 + 0.06 * clamp(fin(strain, 0), 0, 1); }

  // Keeps the materials whose keys (or material objects) are listed; disposes the rest.
  // By default also retains exactly the textures those materials use (opts.textures = false to skip).
  function retain(keysInUse, opts) {
    const keep = new Set();
    (keysInUse || []).forEach((x) => { if (x) keep.add(typeof x === 'string' ? x : x.userData && x.userData.vyKey); });
    let disposed = 0;
    for (const [k, m] of Array.from(cache)) {
      if (keep.has(k)) continue;
      m.dispose();
      cache.delete(k);
      disposed++;
    }
    if (!(opts && opts.textures === false) && Vy.textures && Vy.textures.retain) {
      const tk = [];
      cache.forEach((m) => (m.userData.vyTex || []).forEach((t) => tk.push(t)));
      Vy.textures.retain(tk);
    }
    return disposed;
  }
  function stats() { return { materials: cache.size }; }

  Vy.materials = {
    garment, skin, hair, strainTint, strainUVScale, retain, stats, fabricOf,
    clear: () => retain([]),
    key: (fabric, color, quality) => key('g', fabricOf(fabric).key, hexOf(null, color), quality),
  };
})(typeof window !== 'undefined' ? window : globalThis);
