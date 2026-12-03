/* Vybe fabric (workstream A): pure fit-physics math. No DOM, no THREE, no state.
   Classic script, so it also works from file://.
   Sizes are still picked by FIT_CORE in index.html; nothing here changes a size pick.
   Units: profile and ease in cm, charts in inches (BODY measurements), radii in avatar group units. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});

  const EASE_IN = 0.5; // same as index.html: a body may sit 0.5 in over the chart max and still fit
  const IN = 2.54;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fin = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

  // stretch: how far the cloth gives (0..0.6 of circumference). stiff: 0 drapes, 1 stands.
  // weight: relative drape weight 0..1. thickMm: cloth thickness. sheen: 0 matte, 1 glossy.
  const FABRIC = {
    denim:         { stretch: 0.08, stiff: 0.8,  weight: 0.8,  thickMm: 0.8, sheen: 0.05 },
    stretch_denim: { stretch: 0.2,  stiff: 0.75, weight: 0.75, thickMm: 0.8, sheen: 0.05 },
    cotton:        { stretch: 0.05, stiff: 0.6,  weight: 0.5,  thickMm: 0.4, sheen: 0.05 },
    linen:         { stretch: 0.02, stiff: 0.55, weight: 0.5,  thickMm: 0.4, sheen: 0.05 },
    wool:          { stretch: 0.1,  stiff: 0.6,  weight: 0.7,  thickMm: 1.2, sheen: 0.05 },
    fleece:        { stretch: 0.15, stiff: 0.5,  weight: 0.6,  thickMm: 2.5, sheen: 0.0 },
    knit:          { stretch: 0.35, stiff: 0.25, weight: 0.5,  thickMm: 1.5, sheen: 0.0 },
    jersey:        { stretch: 0.4,  stiff: 0.2,  weight: 0.35, thickMm: 0.5, sheen: 0.05 },
    polyester:     { stretch: 0.1,  stiff: 0.3,  weight: 0.35, thickMm: 0.3, sheen: 0.2 },
    nylon:         { stretch: 0.05, stiff: 0.4,  weight: 0.3,  thickMm: 0.3, sheen: 0.3 },
    leather:       { stretch: 0.02, stiff: 0.9,  weight: 0.9,  thickMm: 1.2, sheen: 0.5 },
    satin:         { stretch: 0.05, stiff: 0.1,  weight: 0.3,  thickMm: 0.2, sheen: 0.9 },
    silk:          { stretch: 0.05, stiff: 0.1,  weight: 0.2,  thickMm: 0.2, sheen: 0.9 },
    puffer:        { stretch: 0.05, stiff: 0.7,  weight: 0.4,  thickMm: 15,  sheen: 0.3 },
  };
  const MATERIAL_SYN = {
    'stretch denim': 'stretch_denim', 'stretch-denim': 'stretch_denim', jean: 'denim', jeans: 'denim',
    twill: 'cotton', poplin: 'cotton', canvas: 'cotton', chambray: 'cotton', fleece: 'fleece', sweatshirt: 'fleece',
    'french terry': 'fleece', terry: 'fleece', jersey: 'jersey', 'cotton jersey': 'jersey', rib: 'knit', ribbed: 'knit',
    sweater: 'knit', poly: 'polyester', down: 'puffer', quilted: 'puffer', suede: 'leather', 'faux leather': 'leather',
  };
  // Fibre stretch (elastane is handled separately by its percentage).
  const FIBER = {
    cotton: 0.05, linen: 0.02, wool: 0.1, cashmere: 0.1, polyester: 0.1, nylon: 0.05, viscose: 0.08, modal: 0.08,
    lyocell: 0.06, silk: 0.05, acrylic: 0.1, hemp: 0.02, leather: 0.02, elastane: 0,
  };
  const FIBER_SYN = {
    spandex: 'elastane', lycra: 'elastane', elastane: 'elastane', elasthane: 'elastane', elastan: 'elastane',
    poly: 'polyester', polyester: 'polyester', pes: 'polyester', rayon: 'viscose', viscose: 'viscose',
    polyamide: 'nylon', nylon: 'nylon', merino: 'wool', wool: 'wool', lambswool: 'wool', flax: 'linen', linen: 'linen',
    tencel: 'lyocell', lyocell: 'lyocell', cotton: 'cotton', silk: 'silk', acrylic: 'acrylic', modal: 'modal',
    cashmere: 'cashmere', hemp: 'hemp', leather: 'leather',
  };
  const FIT_EASE_IN = { slim: 1.5, regular: 3, relaxed: 5 };
  const DEMO_FABRIC = {
    'nd-jean': { material: 'denim', content: '98% cotton 2% elastane', fit: 'regular' },
    'nd-dress': { material: 'cotton', content: '100% cotton', fit: 'regular' },
    'nd-hoodie': { material: 'fleece', content: '80% cotton 20% polyester', fit: 'relaxed' },
  };
  const STATUS_COLOR = {
    good: '#2F7A4F', snug: '#C98A1B', short: '#C98A1B', long: '#C98A1B',
    tight: '#B3261E', roomy: '#2F55D4', info: '#9A9A9A',
  };

  function materialKey(m) {
    const s = String(m == null ? '' : m).toLowerCase().trim().replace(/_/g, ' ');
    if (!s) return null;
    if (FABRIC[s.replace(/ /g, '_')]) return s.replace(/ /g, '_');
    if (MATERIAL_SYN[s]) return MATERIAL_SYN[s];
    const w = s.split(/[^a-z]+/).filter(Boolean);
    for (const x of w) { if (FABRIC[x]) return x; if (MATERIAL_SYN[x]) return MATERIAL_SYN[x]; }
    return null;
  }
  const fiberKey = (name) => {
    const w = String(name).toLowerCase().split(/[^a-z]+/).filter(Boolean);
    for (let i = w.length - 1; i >= 0; i--) if (FIBER_SYN[w[i]]) return FIBER_SYN[w[i]];
    return null;
  };

  // "98% cotton 2% elastane" -> {fibers:{cotton:98,elastane:2}, elastane:2, stretch}
  // Junk -> {fibers:null, elastane:0, stretch: material stretch (or null without one)}.
  function parseContent(text, material) {
    const mk = materialKey(material);
    const base = mk ? FABRIC[mk].stretch : null;
    const out = { fibers: null, elastane: 0, stretch: base };
    if (typeof text !== 'string' || !text.trim()) return out;
    const t = text.toLowerCase();
    const fibers = {};
    let found = false;
    const add = (pct, name) => {
      const k = fiberKey(name);
      const v = parseFloat(pct);
      if (!k || !Number.isFinite(v) || v <= 0 || v > 100) return;
      fibers[k] = (fibers[k] || 0) + v;
      found = true;
    };
    let m;
    const pctFirst = /(\d+(?:\.\d+)?)\s*%\s*([a-z][a-z\-]*(?:\s+[a-z][a-z\-]*)?)/g;
    while ((m = pctFirst.exec(t))) add(m[1], m[2]);
    if (!found) {
      const nameFirst = /([a-z][a-z\-]*)\s*:?\s*(\d+(?:\.\d+)?)\s*%/g;
      while ((m = nameFirst.exec(t))) add(m[2], m[1]);
    }
    if (!found) {
      // "100% cotton" style handled above; a bare "cotton" with no numbers counts as 100%.
      const k = /\d/.test(t) ? null : fiberKey(t);
      if (k && t.split(/[^a-z]+/).filter(Boolean).length <= 2) { fibers[k] = 100; found = true; }
    }
    if (!found) return out;
    const total = Object.values(fibers).reduce((a, b) => a + b, 0) || 100;
    const el = fibers.elastane || 0;
    let weighted = 0;
    for (const [k, v] of Object.entries(fibers)) if (k !== 'elastane') weighted += (v / total) * (FIBER[k] || 0);
    const elPct = (el / total) * 100;
    const stretch = clamp(Math.max(base == null ? 0 : base, weighted) + 0.075 * elPct, 0, 0.6);
    return { fibers, elastane: Math.round(elPct * 10) / 10, stretch: Math.round(stretch * 1000) / 1000 };
  }

  // Never mutates the product.
  function fabricFor(product) {
    const p = product || {};
    const d = DEMO_FABRIC[p.id] || {};
    const material = d.material || p.material || null;
    const content = d.content || p.content || null;
    const fitRaw = String(d.fit || p.fit || 'regular').toLowerCase();
    const fit = FIT_EASE_IN[fitRaw] != null ? fitRaw : 'regular';
    let key = materialKey(material);
    if (!key) key = (p.sub === 'hoodie' || p.sub === 'sweatshirt') ? 'fleece' : p.sub === 'puffer' ? 'puffer' : 'cotton';
    const base = FABRIC[key];
    const parsed = parseContent(content, key);
    return Object.assign({}, base, {
      key, material, content, fit, fitEase: FIT_EASE_IN[fit],
      fibers: parsed.fibers, elastane: parsed.elastane,
      stretch: parsed.stretch == null ? base.stretch : parsed.stretch,
    });
  }

  const RING_DIM = { chest: 'chest', waist: 'waist', hip: 'hip' };
  const isChartDim = (c, d) => !!(c && Array.isArray(c[d]) && c[d].length === 2 && Number.isFinite(c[d][1]));
  const toIn = (cm) => Math.round((cm / IN) * 10) / 10; // same rounding as FIT_CORE

  function defaultBodyCm(product, profileCm, ring) {
    const p = profileCm || {};
    if (RING_DIM[ring]) return fin(p[ring], null);
    if (ring === 'thigh') return p.hip != null ? p.hip * 0.6 : null;
    if (ring === 'hem') {
      if (product && product.cat === 'bottom') return p.height != null ? p.height * 0.13 : null; // ankle
      return fin(p.hip, null);
    }
    return null;
  }

  // ringEase -> {ring, bodyCm, garmentCm, easeCm, ratio, strain, mode, charted, from}
  // Decision 1: physics ease = garment - body - (fitEase - EASE_IN)*2.54 = (chartMax + EASE_IN)*2.54 - body,
  // so strain starts exactly where fitStatus says 'tight'.
  function ringEase(product, size, profileCm, ring, opts) {
    const o = opts || {};
    const fab = o.fab || fabricFor(product);
    const chart = product && product.chart ? product.chart[size] : null;
    if (!chart) return null;
    const fitEase = fab.fitEase;
    const soft = (ease) => (fab.stiff >= 0.6 ? 'stand' : 'drape');
    const dim = RING_DIM[ring];
    if (dim && isChartDim(chart, dim)) {
      const raw = o.bodyCm != null ? o.bodyCm : profileCm && profileCm[dim];
      if (raw == null || !Number.isFinite(raw)) return regular(ring, null);
      const bodyIn = toIn(raw);
      const max = chart[dim][1];
      const garmentCm = (max + fitEase) * IN;
      const bodyCm = bodyIn * IN;
      let easeCm = (max + EASE_IN - bodyIn) * IN; // == garment - body - (fitEase - EASE_IN)*2.54
      if (Math.abs(easeCm) < 1e-7) easeCm = 0;
      return finish({ ring, bodyCm, garmentCm, easeCm, charted: true, from: dim });
    }
    if (ring === 'thigh' || ring === 'hem') {
      const order = product.cat === 'bottom' ? ['hip', 'waist'] : ['hip', 'waist', 'chest'];
      const src = order.find((d) => isChartDim(chart, d));
      const bodyCm = o.bodyCm != null ? o.bodyCm : defaultBodyCm(product, profileCm, ring);
      if (src && bodyCm != null) {
        const s = ringEase(product, size, profileCm, src, { fab });
        if (s && s.bodyCm > 0) {
          const ratio = s.easeCm / s.bodyCm;
          return { ring, bodyCm, garmentCm: bodyCm * (s.garmentCm / s.bodyCm), easeCm: ratio * bodyCm, ratio,
            strain: s.strain, mode: s.mode, charted: false, from: src };
        }
      }
      return regular(ring, bodyCm);
    }
    return regular(ring, o.bodyCm != null ? o.bodyCm : defaultBodyCm(product, profileCm, ring));

    // Rings absent from the chart: a regular fit (garment = body + the product's own fit ease).
    function regular(r, bodyCm) {
      const b = bodyCm != null && Number.isFinite(bodyCm) ? bodyCm : 0;
      const easeCm = EASE_IN * IN;
      return { ring: r, bodyCm: b, garmentCm: b + fitEase * IN, easeCm, ratio: b > 0 ? easeCm / b : 0,
        strain: 0, mode: soft(easeCm), charted: false, from: null };
    }
    function finish(x) {
      x.ratio = x.bodyCm > 0 ? x.easeCm / x.bodyCm : 0;
      if (x.easeCm < 0) {
        const give = fab.stretch * x.garmentCm;
        if (give > 0 && give >= -x.easeCm) { x.mode = 'hug'; x.strain = clamp(-x.easeCm / give, 0, 1); }
        else { x.mode = 'overtight'; x.strain = 1; }
      } else { x.mode = soft(x.easeCm); x.strain = 0; }
      return x;
    }
  }

  // Vertical folds where cloth hangs free. amp in cm.
  function foldParams(easeCm, fab) {
    const e = Math.max(0, fin(easeCm, 0)), st = clamp(fin(fab && fab.stiff, 0.5), 0, 1);
    return { amp: Math.min(3, 0.15 * e * (1 - st)), count: Math.round(4 + 8 * (1 - st)) };
  }
  // Horizontal pull lines on hug/overtight rings. amp in cm.
  // Any tight ring shows some pull (a 1 cm squeeze on 24 cm of give is still visible), growing with strain.
  function pullParams(strain) {
    const s = clamp(fin(strain, 0), 0, 1);
    const v = s > 0 ? 0.35 + 0.65 * s : 0;
    return { amp: 0.25 * v, count: s > 0 ? Math.round(2 + 4 * s) : 0, darken: 0.35 * v, spacingCm: 1.6 };
  }
  // Extra hem radius as a fraction of the hem radius.
  function hemFlare(easeCm, fab) {
    const e = Math.max(0, fin(easeCm, 0)), st = clamp(fin(fab && fab.stiff, 0.5), 0, 1);
    return clamp((0.06 + 0.01 * e) * (1.2 - st), 0, 0.3);
  }
  // Garment radius (group units). Always >= body + cloth thickness.
  function ringRadius(bodyR, easeCm, fab, s) {
    const sc = fin(s, 1) > 0 ? fin(s, 1) : 1;
    const t = Math.max(0.0001, fin(fab && fab.thickMm, 0.5)) / 1000 / sc;
    const extra = Math.max(0, fin(easeCm, 0)) / 100 / (2 * Math.PI) / sc;
    return fin(bodyR, 0) + t + extra;
  }
  function fitMapStatus(rows) {
    const out = {};
    (rows || []).forEach((r) => { if (r && r.dim) out[r.dim] = r.status || 'info'; });
    return out;
  }
  // Damped spring. st={x,v}; drive pushes the bob (e.g. camera azimuth change per second).
  function pendulumStep(st, dt, drive) {
    const k = 30, c = 4;
    const h = clamp(fin(dt, 0), 0, 0.05);
    const x = fin(st && st.x, 0), v = fin(st && st.v, 0);
    const a = -k * x - c * v - fin(drive, 0);
    const nv = v + a * h;
    return { x: clamp(x + nv * h, -1, 1), v: nv };
  }

  Vy.fabric = {
    FABRIC, FIBER, FIT_EASE_IN, DEMO_FABRIC, STATUS_COLOR, EASE_IN,
    materialKey, parseContent, fabricFor, ringEase, foldParams, pullParams, hemFlare, ringRadius,
    fitMapStatus, pendulumStep,
  };
})(typeof window !== 'undefined' ? window : globalThis);
