/* Vybe textures (engine-upgrade E1): procedural fabric textures. No image files, no canvas, no network.
   Classic script, so it also works from file://. Never throws at load.

   Pure part (no THREE): seeded, tileable generators -> height map (Float32Array) plus colour hints,
   then byte maps: colour (sRGB, tinted with the garment colour), normal (Sobel, linear), roughness (linear).
   THREE part: DataTexture (RGBA Uint8, RepeatWrapping, mipmaps), cached per (fabric, colour, quality).

   Physical scale contract: garments get UVs in centimetres (u = cm around the body, v = cm of height).
   Every texture has repeat = 1/cmPerTile, so one tile always covers cmPerTile cm of cloth.
   Normal and roughness maps do not depend on colour, so they are shared per (pattern, quality). */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});

  const SIZE = { low: 256, high: 512 };
  const ANISO = { low: 2, high: 8 };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const qual = (q) => (q === 'high' ? 'high' : 'low');

  // ---------- seeded PRNG + string hash ----------
  function mulberry32(a) {
    a >>>= 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    let h = 0x811c9dc5;
    s = String(s);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  // ---------- periodic noise (tiles over [0,1)^2 because lattice periods are integers) ----------
  // Value noise with periods px (across u) and py (along v).
  function noise2(rng, px, py) {
    const L = new Float32Array(px * py);
    for (let i = 0; i < L.length; i++) L[i] = rng();
    return function (u, v) {
      const x = u * px, y = v * py;
      let xi = Math.floor(x), yi = Math.floor(y);
      const fx = smooth(x - xi), fy = smooth(y - yi);
      xi = ((xi % px) + px) % px; yi = ((yi % py) + py) % py;
      const x1 = (xi + 1) % px, y1 = (yi + 1) % py;
      const a = L[yi * px + xi], b = L[yi * px + x1], c = L[y1 * px + xi], d = L[y1 * px + x1];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };
  }
  // Fractal sum, 0..1.
  function fbm(rng, p, oct, py) {
    const ns = [];
    for (let o = 0; o < oct; o++) ns.push(noise2(rng, p << o, (py || p) << o));
    return function (u, v) {
      let s = 0, w = 0.5, t = 0;
      for (let o = 0; o < oct; o++) { s += w * ns[o](u, v); t += w; w *= 0.5; }
      return s / t;
    };
  }
  // Periodic Worley noise: returns [F1, F2] in cell units.
  function worley(rng, g) {
    const P = new Float32Array(g * g * 2);
    for (let i = 0; i < P.length; i++) P[i] = rng();
    const out = [0, 0];
    return function (u, v) {
      const x = u * g, y = v * g, cx = Math.floor(x), cy = Math.floor(y);
      let f1 = 9, f2 = 9;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const gx = cx + dx, gy = cy + dy;
        const wx = ((gx % g) + g) % g, wy = ((gy % g) + g) % g, k = (wy * g + wx) * 2;
        const px = gx + P[k] - x, py = gy + P[k + 1] - y, d = Math.sqrt(px * px + py * py);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      out[0] = f1; out[1] = f2;
      return out;
    };
  }
  // Per-thread 1D noise: thread index i (0..n-1) and position t along the thread (0..1), period `per` along it.
  function threadNoise(rng, n, per) {
    const L = new Float32Array(n * per);
    for (let i = 0; i < L.length; i++) L[i] = rng();
    return function (i, t) {
      i = ((i % n) + n) % n;
      const x = t * per, xi = Math.floor(x), f = smooth(x - xi);
      const a = L[i * per + (((xi % per) + per) % per)], b = L[i * per + ((((xi + 1) % per) + per) % per)];
      return a + (b - a) * f;
    };
  }
  const bump = (f, p) => Math.pow(Math.max(0, Math.sin(Math.PI * f)), p || 0.7);
  const mod = (a, n) => ((a % n) + n) % n;

  // ---------- pattern generators ----------
  // Each: (N, rng) -> {h, tone, white, fleck}. h ~0..1 height. tone: brightness multiplier (~1).
  // white: blend toward an ecru/light thread (0..1). fleck: -1..1 blend toward tweed fleck colours.
  function buffers(N) {
    const n = N * N;
    return { h: new Float32Array(n), tone: new Float32Array(n).fill(1), white: new Float32Array(n), fleck: new Float32Array(n) };
  }
  // Generic woven cloth. up(i, j) -> true when the warp (vertical thread) is on top.
  function weave(N, rng, W, up, o) {
    const b = buffers(N);
    const warpSlub = threadNoise(rng, W, o.slubPer || 6), weftSlub = threadNoise(rng, W, o.slubPer || 6);
    const mottle = fbm(rng, 4, 3);
    for (let y = 0; y < N; y++) {
      const v = y / N, Y = v * W, j = Math.floor(Y), fy = Y - j;
      for (let x = 0; x < N; x++) {
        const u = x / N, X = u * W, i = Math.floor(X), fx = X - i, k = y * N + x;
        const ws = warpSlub(i, v), fs = weftSlub(j, u);
        const sw = 1 + (o.slub || 0) * (ws - 0.5) * 2, sf = 1 + (o.slub || 0) * (fs - 0.5) * 2;
        let h, tone, white;
        if (up(i, j)) {
          h = 0.5 + 0.5 * bump(fx, 0.6) * sw;
          tone = (1 + (o.warpVar || 0) * (ws - 0.5) * 2);
          white = o.warpWhite || 0;
        } else {
          h = 0.25 + 0.45 * bump(fy, 0.6) * sf;
          tone = (1 + (o.weftVar || 0) * (fs - 0.5) * 2);
          white = o.weftWhite || 0;
        }
        tone *= 1 + (o.mottle || 0) * (mottle(u, v) - 0.5) * 2;
        b.h[k] = clamp(h, 0, 1); b.tone[k] = tone; b.white[k] = white;
      }
    }
    return b;
  }

  const GEN = {
    // 3/1-look 2x1 right-hand twill: indigo warp, ecru weft, slubby warp, faint mottling.
    denim(N, rng) {
      return weave(N, rng, 24, (i, j) => mod(i - j, 3) !== 0, { slub: 0.25, slubPer: 5, warpVar: 0.16, weftVar: 0.04, weftWhite: 0.42, warpWhite: 0.02, mottle: 0.08 });
    },
    // 2/2 cotton twill (chino).
    twill(N, rng) {
      return weave(N, rng, 24, (i, j) => mod(i - j, 4) < 2, { slub: 0.08, warpVar: 0.04, weftVar: 0.04, weftWhite: 0.05, mottle: 0.04 });
    },
    // Plain-weave canvas, coarse.
    canvas(N, rng) {
      return weave(N, rng, 16, (i, j) => mod(i + j, 2) === 0, { slub: 0.12, warpVar: 0.05, weftVar: 0.05, weftWhite: 0.04, mottle: 0.05 });
    },
    // Plain weave with strong slubs (thick-thin threads) in both directions.
    linen(N, rng) {
      return weave(N, rng, 20, (i, j) => mod(i + j, 2) === 0, { slub: 0.55, slubPer: 4, warpVar: 0.12, weftVar: 0.12, weftWhite: 0.06, mottle: 0.06 });
    },
    // Satin: long warp floats (5-harness), very smooth.
    satin(N, rng) {
      const b = weave(N, rng, 30, (i, j) => mod(2 * j - i, 5) !== 0, { slub: 0.02, warpVar: 0.02, weftVar: 0.02 });
      for (let k = 0; k < b.h.length; k++) b.h[k] = 0.5 + 0.35 * (b.h[k] - 0.5);
      return b;
    },
    // Single jersey: columns of small V stitches.
    jersey(N, rng) { return knitV(N, rng, 10, 14, 0, 0.05); },
    // 2x2 rib: knit columns of V stitches, recessed purl columns.
    knit(N, rng) { return knitV(N, rng, 16, 16, 2, 0.06); },
    // Brushed fleece: soft low-frequency pile + heather speckle.
    fleece(N, rng) {
      const b = buffers(N);
      const pile = fbm(rng, 6, 3), fine = fbm(rng, 24, 2), heather = noise2(rng, 96, 32), heather2 = noise2(rng, 32, 96);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N, k = y * N + x;
        b.h[k] = clamp(0.5 + 0.55 * (pile(u, v) - 0.5) + 0.35 * (fine(u, v) - 0.5), 0, 1);
        const hv = Math.max(heather(u, v), heather2(u, v));
        b.white[k] = hv > 0.8 ? 0.35 * smooth((hv - 0.8) / 0.12) : 0;
        b.tone[k] = 1 + 0.08 * (fine(u, v) - 0.5) * 2 - (hv < 0.12 ? 0.12 : 0);
      }
      return b;
    },
    // Tweed: coarse fuzzy 2/2 twill with coloured flecks.
    wool(N, rng) {
      const b = weave(N, rng, 20, (i, j) => mod(i - j, 4) < 2, { slub: 0.35, slubPer: 3, warpVar: 0.14, weftVar: 0.14, weftWhite: 0.08, mottle: 0.06 });
      const fuzz = fbm(rng, 16, 3), fl = noise2(rng, 48, 48), fl2 = noise2(rng, 40, 40);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N, k = y * N + x;
        b.h[k] = clamp(0.7 * b.h[k] + 0.3 * fuzz(u, v), 0, 1);
        const a = fl(u, v), c = fl2(u, v);
        b.fleck[k] = a > 0.86 ? smooth((a - 0.86) / 0.08) : c > 0.88 ? -smooth((c - 0.88) / 0.08) : 0;
      }
      return b;
    },
    // Leather grain: Worley creases + pebble.
    leather(N, rng) {
      const b = buffers(N);
      const w = worley(rng, 16), w2 = worley(rng, 40), peb = fbm(rng, 8, 3);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N, k = y * N + x;
        const a = w(u, v), c1 = smooth((a[1] - a[0]) / 0.22);
        const c = w2(u, v), c2 = smooth((c[1] - c[0]) / 0.3);
        b.h[k] = clamp(0.2 + 0.35 * c1 + 0.3 * c2 + 0.25 * peb(u, v), 0, 1);
        b.tone[k] = 0.94 + 0.06 * c1 + 0.08 * (peb(u, v) - 0.5);
      }
      return b;
    },
    // Ripstop nylon: fine plain weave with a raised grid every 12 threads.
    nylon(N, rng) {
      const W = 48, R = 12;
      const b = weave(N, rng, W, (i, j) => mod(i + j, 2) === 0, { slub: 0.03, warpVar: 0.02, weftVar: 0.02 });
      for (let y = 0; y < N; y++) {
        const Y = (y / N) * W, j = Math.floor(Y), fy = Y - j;
        for (let x = 0; x < N; x++) {
          const X = (x / N) * W, i = Math.floor(X), fx = X - i, k = y * N + x;
          let h = 0.45 + 0.25 * (b.h[k] - 0.5);
          if (mod(i, R) < 2) h = Math.max(h, 0.55 + 0.45 * bump((mod(i, R) + fx) / 2, 0.5));
          if (mod(j, R) < 2) h = Math.max(h, 0.55 + 0.45 * bump((mod(j, R) + fy) / 2, 0.5));
          b.h[k] = h;
        }
      }
      return b;
    },
    // Polyester: near smooth, faint texture.
    polyester(N, rng) {
      const b = buffers(N);
      const n = fbm(rng, 8, 4);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const k = y * N + x, f = n(x / N, y / N);
        b.h[k] = 0.5 + 0.3 * (f - 0.5);
        b.tone[k] = 1 + 0.03 * (f - 0.5);
      }
      return b;
    },
    // Hair strands: highly anisotropic noise, strands run along v.
    hair(N, rng) {
      const b = buffers(N);
      const a = fbm(rng, 48, 3, 2), c = fbm(rng, 128, 2, 3);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N, k = y * N + x;
        b.h[k] = clamp(0.6 * a(u, v) + 0.4 * c(u, v), 0, 1);
        b.tone[k] = 0.85 + 0.3 * b.h[k];
      }
      return b;
    },
  };
  // V-stitch knit. cols x rows stitches; rib > 0 makes columns [rib knit, rib purl] alternate.
  function knitV(N, rng, cols, rows, rib, varT) {
    const b = buffers(N);
    const yarn = threadNoise(rng, rows, 5), mott = fbm(rng, 4, 2);
    for (let y = 0; y < N; y++) {
      const v = y / N, Y = v * rows, j = Math.floor(Y), fy = Y - j;
      for (let x = 0; x < N; x++) {
        const u = x / N, X = u * cols, i = Math.floor(X), fx = X - i, k = y * N + x;
        const purl = rib > 0 && mod(i, 2 * rib) >= rib;
        let h, tone;
        if (purl) {
          h = 0.12 + 0.28 * bump(fy, 1) * bump(fx, 1);
          tone = 0.86;
        } else {
          const cl = 0.5 - 0.3 * fy, cr = 0.5 + 0.3 * fy, w = 0.15;
          const g = (d) => Math.exp(-(d * d) / (w * w));
          h = 0.25 + 0.75 * Math.max(g(fx - cl), g(fx - cr)) * (0.55 + 0.45 * bump(fy, 0.8));
          tone = 1;
        }
        const yn = yarn(j, u);
        h *= 0.9 + 0.2 * yn;
        b.h[k] = clamp(h, 0, 1);
        b.tone[k] = tone * (1 + varT * ((yn - 0.5) * 2 + (mott(u, v) - 0.5)));
      }
    }
    return b;
  }

  // Per pattern: physical tile size (cm), normal strength, roughness base and variation.
  const PATTERN = {
    denim:     { cmPerTile: 2.0, depth: 3.0, rough: 0.86, roughVar: 0.10 },
    twill:     { cmPerTile: 1.5, depth: 2.0, rough: 0.88, roughVar: 0.08 },
    canvas:    { cmPerTile: 1.2, depth: 2.4, rough: 0.9,  roughVar: 0.08 },
    linen:     { cmPerTile: 1.6, depth: 2.6, rough: 0.9,  roughVar: 0.10 },
    satin:     { cmPerTile: 1.0, depth: 0.6, rough: 0.32, roughVar: 0.10 },
    jersey:    { cmPerTile: 1.0, depth: 1.6, rough: 0.88, roughVar: 0.06 },
    knit:      { cmPerTile: 4.0, depth: 3.5, rough: 0.95, roughVar: 0.05 },
    fleece:    { cmPerTile: 3.0, depth: 1.0, rough: 0.97, roughVar: 0.03 },
    wool:      { cmPerTile: 3.0, depth: 2.6, rough: 0.93, roughVar: 0.05 },
    leather:   { cmPerTile: 3.0, depth: 2.2, rough: 0.45, roughVar: 0.25 },
    nylon:     { cmPerTile: 2.4, depth: 1.2, rough: 0.42, roughVar: 0.12 },
    polyester: { cmPerTile: 4.0, depth: 0.4, rough: 0.6,  roughVar: 0.06 },
    hair:      { cmPerTile: 2.0, depth: 2.5, rough: 0.5,  roughVar: 0.2 },
  };
  // FABRIC key (js/fabric.js) -> pattern.
  const FABRIC_PATTERN = {
    denim: 'denim', stretch_denim: 'denim', cotton: 'twill', twill: 'twill', canvas: 'canvas', chambray: 'twill', linen: 'linen',
    wool: 'wool', tweed: 'wool', fleece: 'fleece', knit: 'knit', rib: 'knit', jersey: 'jersey', polyester: 'polyester',
    nylon: 'nylon', puffer: 'nylon', ripstop: 'nylon', leather: 'leather', satin: 'satin', silk: 'satin', hair: 'hair',
  };
  function patternOf(fabricKey) {
    const raw = fabricKey && typeof fabricKey === 'object' ? fabricKey.key : fabricKey;
    const s = String(raw == null ? '' : raw).toLowerCase().trim().replace(/[\s-]+/g, '_');
    if (FABRIC_PATTERN[s]) return FABRIC_PATTERN[s];
    try {
      const mk = Vy.fabric && Vy.fabric.materialKey ? Vy.fabric.materialKey(raw) : null;
      if (mk && FABRIC_PATTERN[mk]) return FABRIC_PATTERN[mk];
    } catch (e) { /* fall through */ }
    return 'twill';
  }
  const seedOf = (pattern) => hashStr('vybe-tex-' + pattern);

  // ---------- pure bake: pattern buffers ----------
  function bake(fabricKey, size, seed) {
    const pat = patternOf(fabricKey);
    const N = Math.max(8, size | 0);
    return GEN[pat](N, mulberry32(seed == null ? seedOf(pat) : seed >>> 0));
  }
  function heightMap(fabricKey, size, seed) { return bake(fabricKey, size, seed).h; }

  // ---------- pure byte maps ----------
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  // Lookup tables for the per-texel conversions (Math.pow per texel is the slow part).
  const S2L = new Float32Array(4096), L2S = new Uint8Array(16384);
  for (let i = 0; i < 4096; i++) S2L[i] = s2l(i / 4095);
  for (let i = 0; i < 16384; i++) L2S[i] = Math.round(clamp(l2s(i / 16383), 0, 1) * 255);
  function hexRGB(hex) {
    let s = String(hex == null ? '' : hex).trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(s)) s = '777777';
    const n = parseInt(s, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const ECRU = [0.88, 0.86, 0.80];
  const FLECK_A = [0.72, 0.38, 0.22], FLECK_B = [0.86, 0.80, 0.56];
  // sRGB colour map whose mean luminance (linear) matches the garment colour.
  function colorData(b, N, hex) {
    const base = hexRGB(hex);
    const lin = new Float32Array(N * N * 3);
    let sum = 0;
    const light = [0, 1, 2].map((c) => base[c] + (ECRU[c] - base[c]) * 0.8);
    for (let k = 0; k < N * N; k++) {
      const f = b.tone[k] * (0.8 + 0.3 * b.h[k]), w = b.white[k], fl = b.fleck[k];
      const fc = fl > 0 ? FLECK_A : FLECK_B, fa = Math.abs(fl) * 0.6;
      let L = 0;
      for (let c = 0; c < 3; c++) {
        let s = base[c] * f;
        s = s + (light[c] - s) * w;
        s = s + (fc[c] - s) * fa;
        const l = S2L[(clamp(s, 0, 1) * 4095 + 0.5) | 0];
        lin[k * 3 + c] = l;
        L += l * (c === 0 ? 0.2126 : c === 1 ? 0.7152 : 0.0722);
      }
      sum += L;
    }
    const target = s2l(base[0]) * 0.2126 + s2l(base[1]) * 0.7152 + s2l(base[2]) * 0.0722;
    const mean = sum / (N * N);
    const r = mean > 1e-6 ? clamp(target / mean, 0.5, 2) : 1;
    const out = new Uint8Array(N * N * 4);
    for (let k = 0; k < N * N; k++) {
      for (let c = 0; c < 3; c++) out[k * 4 + c] = L2S[(clamp(lin[k * 3 + c] * r, 0, 1) * 16383 + 0.5) | 0];
      out[k * 4 + 3] = 255;
    }
    return out;
  }
  // Tangent-space normal map (OpenGL convention, +Y = +v) by Sobel with wrap-around.
  function normalData(h, N, depth) {
    const out = new Uint8Array(N * N * 4);
    const s = depth * (N / 256);
    const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const gy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      let nx = -gx * s / 8, ny = -gy * s / 8, nz = 1;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= l; ny /= l; nz /= l;
      const k = (y * N + x) * 4;
      out[k] = Math.round((nx * 0.5 + 0.5) * 255);
      out[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[k + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[k + 3] = 255;
    }
    return out;
  }
  // Absolute roughness in every channel (three reads G). Peaks are a little smoother (worn).
  function roughnessData(h, N, rough, roughVar) {
    const out = new Uint8Array(N * N * 4);
    for (let k = 0; k < N * N; k++) {
      const r = Math.round(clamp(rough + roughVar * (0.5 - h[k]), 0.04, 1) * 255);
      out[k * 4] = out[k * 4 + 1] = out[k * 4 + 2] = r;
      out[k * 4 + 3] = 255;
    }
    return out;
  }

  // ---------- THREE textures + cache ----------
  const cache = new Map(); // set key -> {key, map, normalMap, roughnessMap, cmPerTile, pattern, quality}
  const shared = new Map(); // 'pattern|quality' -> {bake, normalMap, roughnessMap}
  const timings = [];
  const now = () => (G.performance && G.performance.now ? G.performance.now() : Date.now());
  const normHex = (hex) => '#' + hexRGB(hex).map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
  const key = (fabricKey, colorHex, quality) => patternOf(fabricKey) + '|' + normHex(colorHex) + '|' + qual(quality);

  function mkTex(T, data, N, sRGB, cm, q) {
    const t = new T.DataTexture(data, N, N, T.RGBAFormat, T.UnsignedByteType);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = ANISO[q];
    t.colorSpace = sRGB ? T.SRGBColorSpace : (T.NoColorSpace || '');
    t.repeat.set(1 / cm, 1 / cm);
    t.userData.vyCached = true;
    t.userData.vyBytes = Math.round((N * N * 4 * 4) / 3);
    t.needsUpdate = true;
    return t;
  }
  function sharedFor(T, pat, q) {
    const sk = pat + '|' + q;
    let s = shared.get(sk);
    if (s) return s;
    const P = PATTERN[pat], N = SIZE[q];
    const b = GEN[pat](N, mulberry32(seedOf(pat)));
    s = {
      key: sk, bake: b, N,
      normalMap: mkTex(T, normalData(b.h, N, P.depth), N, false, P.cmPerTile, q),
      roughnessMap: mkTex(T, roughnessData(b.h, N, P.rough, P.roughVar), N, false, P.cmPerTile, q),
    };
    s.normalMap.name = 'vy-normal-' + sk;
    s.roughnessMap.name = 'vy-rough-' + sk;
    shared.set(sk, s);
    return s;
  }
  function get(T, fabricKey, colorHex, quality) {
    if (!T || !T.DataTexture) return null;
    const k = key(fabricKey, colorHex, quality);
    let set = cache.get(k);
    if (set) return set;
    const t0 = now();
    const pat = patternOf(fabricKey), q = qual(quality), P = PATTERN[pat];
    const s = sharedFor(T, pat, q);
    const map = mkTex(T, colorData(s.bake, s.N, colorHex), s.N, true, P.cmPerTile, q);
    map.name = 'vy-color-' + k;
    set = { key: k, pattern: pat, quality: q, cmPerTile: P.cmPerTile, roughness: P.rough, map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, shared: s.key };
    cache.set(k, set);
    timings.push({ key: k, ms: now() - t0 });
    if (timings.length > 50) timings.shift();
    return set;
  }
  // Strand normal map for hair (no colour map: hair colour is the material colour).
  function hair(T, quality) {
    if (!T || !T.DataTexture) return null;
    const q = qual(quality), k = 'hair||' + q;
    let set = cache.get(k);
    if (set) return set;
    const s = sharedFor(T, 'hair', q);
    set = { key: k, pattern: 'hair', quality: q, cmPerTile: PATTERN.hair.cmPerTile, roughness: PATTERN.hair.rough, map: null,
      normalMap: s.normalMap, roughnessMap: s.roughnessMap, shared: s.key };
    cache.set(k, set);
    return set;
  }
  // Keeps the sets whose keys (or set objects) are listed; disposes the rest and any shared maps nobody uses.
  function retain(keysInUse) {
    const keep = new Set();
    (keysInUse || []).forEach((x) => { if (x) keep.add(typeof x === 'string' ? x : x.key); });
    let disposed = 0;
    for (const [k, set] of Array.from(cache)) {
      if (keep.has(k)) continue;
      if (set.map) { set.map.dispose(); disposed++; }
      cache.delete(k);
    }
    const used = new Set(Array.from(cache.values()).map((s) => s.shared));
    for (const [k, s] of Array.from(shared)) {
      if (used.has(k)) continue;
      s.normalMap.dispose(); s.roughnessMap.dispose(); disposed += 2;
      shared.delete(k);
    }
    return disposed;
  }
  function stats() {
    const texs = new Set();
    cache.forEach((s) => { if (s.map) texs.add(s.map); });
    shared.forEach((s) => { texs.add(s.normalMap); texs.add(s.roughnessMap); });
    let bytes = 0;
    texs.forEach((t) => { bytes += t.userData.vyBytes || 0; });
    return { sets: cache.size, textures: texs.size, bytes };
  }
  function clear() { return retain([]); }

  Vy.textures = {
    SIZE, PATTERN, FABRIC_PATTERN,
    get, hair, retain, stats, clear, key, patternOf,
    heightMap, bake, colorData, normalData, roughnessData, mulberry32, hashStr, hexRGB,
    cmPerTile: (fabricKey) => PATTERN[patternOf(fabricKey)].cmPerTile,
    get timings() { return timings.slice(); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
