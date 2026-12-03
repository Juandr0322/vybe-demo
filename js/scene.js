/* Vybe scene (E): offline three.js loader, studio lighting, contact shadow, floor grid,
   quality switch, budget meter and fps sampler. Classic script (no modules) so it works from file://.
   index.html calls Vybe.loadThree() in initThree, and Vybe.onScene(V) right before the first sync3D().
   ?engine=classic and ?engine=off leave the old scene untouched. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});

  const query = () => { try { return (G.location && G.location.search) || ''; } catch (e) { return ''; } };
  Vy.engineMode = () => { const m = /(?:^|[?&])engine=(\w+)/.exec(query()); return m ? m[1] : 'on'; };
  const sceneOn = () => { const m = Vy.engineMode(); return m !== 'off' && m !== 'classic'; };

  /* ---------------- 1. three.js, local only ---------------- */
  const VENDOR = 'vendor/three/';
  let three = null;   // {THREE, OrbitControls, RoomEnvironment} once loaded
  let loading = null;
  const fromGlobals = () => {
    const T = G.THREE, A = G.THREE_ADDONS || {};
    return T && A.OrbitControls && A.RoomEnvironment ? { THREE: T, OrbitControls: A.OrbitControls, RoomEnvironment: A.RoomEnvironment } : null;
  };
  const addScript = (doc, src) => new Promise((res, rej) => {
    const s = doc.createElement('script');
    s.src = src;
    s.async = false;
    s.dataset.vybe = 'three';
    s.onload = () => res();
    s.onerror = () => rej(new Error('could not load ' + src));
    (doc.head || doc.documentElement).appendChild(s);
  });
  // file://: classic scripts (ES modules are blocked there). Injected once, in order.
  async function loadClassic() {
    const have = fromGlobals();
    if (have) return have;
    const doc = G.document;
    if (!G.THREE) await addScript(doc, VENDOR + 'three.classic.js');
    const A = G.THREE_ADDONS || {};
    const todo = [];
    if (!A.OrbitControls) todo.push(addScript(doc, VENDOR + 'OrbitControls.classic.js'));
    if (!A.RoomEnvironment) todo.push(addScript(doc, VENDOR + 'RoomEnvironment.classic.js'));
    await Promise.all(todo);
    const got = fromGlobals();
    if (!got) throw new Error('three classic scripts did not register');
    return got;
  }
  // http(s): the vendored ES modules (one shared three instance), never the CDN.
  async function loadModules() {
    const base = (G.document && G.document.baseURI) || G.location.href;
    const url = (f) => new URL(VENDOR + f, base).href;
    const [THREE, oc, re] = await Promise.all([import(url('three.module.js')), import(url('OrbitControls.js')), import(url('RoomEnvironment.js'))]);
    return { THREE, OrbitControls: oc.OrbitControls, RoomEnvironment: re.RoomEnvironment };
  }
  Vy.loadThree = () => {
    if (!loading) {
      const file = G.location && G.location.protocol === 'file:';
      loading = (file ? loadClassic() : loadModules().catch((e) => { console.warn('[vybe] module three failed, using classic scripts', e); return loadClassic(); }))
        .then((r) => (three = r))
        .catch((e) => { loading = null; throw e; });
    }
    return loading;
  };

  /* ---------------- 3. quality switch ---------------- */
  const LEVELS = ['low', 'high'];
  function autoLevel() {
    try {
      const nav = G.navigator || {};
      const mm = (q) => !!(G.matchMedia && G.matchMedia(q).matches);
      const phoneUA = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '');
      const small = Math.min(G.innerWidth || 1e4, (G.screen && G.screen.width) || 1e4) < 700;
      const lowMem = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
      return phoneUA || mm('(pointer: coarse)') || small || lowMem ? 'low' : 'high';
    } catch (e) { return 'high'; }
  }
  const listeners = [];
  const readForced = () => { const f = Vy.store && Vy.store.get('quality', null); return LEVELS.includes(f) ? f : null; };
  Vy.quality = {
    auto: autoLevel(),
    forced: readForced(),
    get level() { return this.forced || this.auto; },
    // set('low'|'high') forces a level and remembers it; set(null) or set('auto') goes back to automatic.
    set(level) {
      const prev = this.level;
      this.forced = LEVELS.includes(level) ? level : null;
      if (Vy.store) { if (this.forced) Vy.store.set('quality', this.forced); else Vy.store.del('quality'); }
      applyPixelRatio();
      if (this.level !== prev) listeners.slice().forEach((fn) => { try { fn(this.level, prev); } catch (e) { console.error('[vybe] quality listener', e); } });
      return this.level;
    },
    onChange(fn) { if (typeof fn === 'function') listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    pixelRatio() { const d = G.devicePixelRatio || 1; return Math.min(d, this.level === 'low' ? 1.5 : 2); },
  };
  function applyPixelRatio() {
    const V = Vy.api && Vy.api.V;
    if (!V || !V.renderer || !V.renderer.setPixelRatio) return;
    const pr = Vy.quality.pixelRatio();
    if (Math.abs(V.renderer.getPixelRatio() - pr) > 1e-3) V.renderer.setPixelRatio(pr);
  }
  Vy.quality.onChange(() => { if (Vy.api && Vy.api.queue3D) Vy.api.queue3D(); });

  // H toggles forced High <-> automatic. Capture phase, so it runs before the bubbling presenter-keys listener.
  if (G.document && G.document.addEventListener && !Vy._sceneKeys) {
    Vy._sceneKeys = true;
    G.document.addEventListener('keydown', (e) => {
      const a = Vy.keyAction && Vy.keyAction(e);
      if (!a || !a.quality) return;
      e.preventDefault();
      const q = Vy.quality;
      q.set(q.forced === 'high' ? null : 'high');
      const msg = q.forced === 'high' ? 'Quality: High (forced)' : 'Quality: Auto (' + (q.level === 'high' ? 'High' : 'Low') + ')';
      if (Vy.api && Vy.api.toast) Vy.api.toast(msg);
    }, true);
  }

  /* ---------------- 2. studio lighting, contact shadow, floor grid ---------------- */
  const LOOK = {
    exposure: 1.0,
    env: 0.55,          // RoomEnvironment radiance scale, baked into the PMREM map (r160 has no scene.environmentIntensity)
    hemi: [0xffffff, 0x8a8f99, 0.45],
    key: [0xfff3e6, 2.1],
    rim: [0xdfe6ff, 1.1],
    fill: [0xeef2ff, 0.3],
  };
  let envTex = null;    // computed once per renderer
  let envFor = null;
  let shadowCanvas = null, gridCanvas = null, fadeCanvas = null;

  function makeCanvas(w, h) { const c = G.document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // Soft contact shadow: a dark core under the feet plus a wide falloff, blurred once.
  function contactShadowCanvas() {
    if (shadowCanvas) return shadowCanvas;
    const S = 256, c = makeCanvas(S, S), g = c.getContext('2d');
    const blob = (rx, ry, a, cx, cy) => {
      g.save();
      g.translate(cx, cy);
      g.scale(rx, ry);
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grd.addColorStop(0, 'rgba(0,0,0,' + a + ')');
      grd.addColorStop(0.45, 'rgba(0,0,0,' + a * 0.55 + ')');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    if ('filter' in g) g.filter = 'blur(6px)';
    blob(118, 92, 0.22, 128, 128);  // wide ambient occlusion
    blob(64, 46, 0.28, 128, 130);   // under the body
    blob(26, 34, 0.30, 104, 128);   // left foot
    blob(26, 34, 0.30, 152, 128);   // right foot
    if ('filter' in g) g.filter = 'none';
    return (shadowCanvas = c);
  }
  // One 10 cm cell; repeated across the plane. White lines, tinted by the material colour.
  function gridCellCanvas() {
    if (gridCanvas) return gridCanvas;
    const S = 64, c = makeCanvas(S, S), g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, S, 2);
    g.fillRect(0, 0, 2, S);
    return (gridCanvas = c);
  }
  // Radial fade for the grid edges (alphaMap reads the green channel).
  function gridFadeCanvas() {
    if (fadeCanvas) return fadeCanvas;
    const S = 128, c = makeCanvas(S, S), g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, '#fff');
    grd.addColorStop(0.35, '#fff');
    grd.addColorStop(1, '#000');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    return (fadeCanvas = c);
  }

  function inkColor() {
    try {
      const v = G.getComputedStyle(G.document.documentElement).getPropertyValue('--ink').trim();
      return v || '#14161B';
    } catch (e) { return '#14161B'; }
  }

  function buildEnv(T, RoomEnvironment, renderer) {
    if (envTex && envFor === renderer) return envTex;
    const pm = new T.PMREMGenerator(renderer);
    const room = new RoomEnvironment(renderer);
    // Scale every emitter: radiance is linear in them, so this tunes the overall env intensity.
    room.traverse((o) => {
      if (o.isLight) o.intensity *= LOOK.env;
      else if (o.isMesh && o.material && o.material.isMeshBasicMaterial) o.material.color.multiplyScalar(LOOK.env);
    });
    envTex = pm.fromScene(room, 0.04).texture;
    envFor = renderer;
    room.dispose();
    pm.dispose();
    return envTex;
  }

  let applied = null; // undo record for the classic fallback
  function apply(V) {
    const T = V.T, scene = V.scene, renderer = V.renderer;
    const RoomEnvironment = (three && three.RoomEnvironment) || (G.THREE_ADDONS && G.THREE_ADDONS.RoomEnvironment);
    if (!T || !scene || !renderer) throw new Error('scene not ready');
    if (!RoomEnvironment) throw new Error('RoomEnvironment missing');
    const undo = applied = { lights: [], added: [], env: scene.environment, ground: null, cs: renderer.outputColorSpace, exp: renderer.toneMappingExposure, pr: renderer.getPixelRatio() };

    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = LOOK.exposure;
    renderer.shadowMap.enabled = false;
    scene.environment = buildEnv(T, RoomEnvironment, renderer);
    applyPixelRatio();

    // Retune the four classic lights (hemisphere, key, rim, fill, in the order initThree adds them).
    const dirs = [];
    scene.children.forEach((o) => {
      if (!o.isLight) return;
      undo.lights.push([o, o.intensity, o.color.getHex(), o.groundColor ? o.groundColor.getHex() : null]);
      if (o.isHemisphereLight) { o.color.setHex(LOOK.hemi[0]); o.groundColor.setHex(LOOK.hemi[1]); o.intensity = LOOK.hemi[2]; }
      else if (o.isDirectionalLight) dirs.push(o);
    });
    [LOOK.key, LOOK.rim, LOOK.fill].forEach((l, i) => { if (dirs[i]) { dirs[i].color.setHex(l[0]); dirs[i].intensity = l[1]; } });

    // Contact shadow replaces the old ground texture (same mesh, bigger, softer).
    const ground = V.ground;
    if (ground && ground.material) {
      undo.ground = [ground, ground.material, ground.scale.clone()];
      const tex = new T.CanvasTexture(contactShadowCanvas());
      tex.colorSpace = T.SRGBColorSpace;
      ground.material = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
      ground.scale.set(1.0, 1.0, 1.0);
      ground.position.y = 0.002;
      ground.renderOrder = 2;
    }

    // Floor grid: 10 cm squares over 2.4 m, fading out at the edges. One draw call.
    const SIZE = 2.4, CELLS = Math.round(SIZE / 0.1);
    const cell = new T.CanvasTexture(gridCellCanvas());
    cell.wrapS = cell.wrapT = T.RepeatWrapping;
    cell.repeat.set(CELLS, CELLS);
    cell.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);
    const fade = new T.CanvasTexture(gridFadeCanvas());
    const grid = new T.Mesh(new T.PlaneGeometry(SIZE, SIZE), new T.MeshBasicMaterial({
      color: new T.Color(inkColor()), map: cell, alphaMap: fade, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false,
    }));
    grid.name = 'vybe-floor-grid';
    grid.rotation.x = -Math.PI / 2;
    grid.position.y = 0.001;
    grid.renderOrder = 1;
    scene.add(grid);
    undo.added.push(grid);
    V.grid = grid;
    V.sceneLook = 'studio';
  }

  function revert(V) {
    const u = applied;
    applied = null;
    if (!u || !V) return;
    try {
      const r = V.renderer, s = V.scene;
      if (s) s.environment = u.env;
      if (r) { r.outputColorSpace = u.cs; r.toneMappingExposure = u.exp; if (r.setPixelRatio) r.setPixelRatio(u.pr); }
      u.lights.forEach(([o, i, c, gc]) => { o.intensity = i; o.color.setHex(c); if (gc != null) o.groundColor.setHex(gc); });
      if (u.ground) { const [g, m, sc] = u.ground; g.material = m; g.scale.copy(sc); g.position.y = 0.001; g.renderOrder = 0; }
      u.added.forEach((o) => { if (o.parent) o.parent.remove(o); });
      delete V.grid;
      delete V.sceneLook;
    } catch (e) { console.error('[vybe] scene revert', e); }
  }

  Vy.onScene = (V) => {
    if (!V || !sceneOn()) return false;
    try { apply(V); return true; } catch (e) {
      console.error('[vybe] scene', e);
      revert(V);
      return false;
    }
  };
  Vy._sceneTest = { apply, revert, LOOK, autoLevel };

  // Grid colour follows the theme (renderAll runs after theme changes).
  if (Vy.onRender) Vy.onRender((api) => {
    const g = api && api.V && api.V.grid;
    if (g && g.material && g.material.color) g.material.color.set(inkColor());
  });

  /* ---------------- 5. budget meter and fps sampler ---------------- */
  function imageBytes(img) {
    if (!img) return 0;
    const w = img.width || 0, h = img.height || 0;
    return Math.round(w * h * 4 * 4 / 3); // RGBA8 + mip chain
  }
  Vy.budget = (V) => {
    V = V || (Vy.api && Vy.api.V);
    if (!V || !V.renderer || !V.scene) return null;
    const info = V.renderer.info;
    let tris = 0, meshes = 0;
    const geos = new Set(), texs = new Set();
    V.scene.traverseVisible((o) => {
      if (!o.geometry) return;
      geos.add(o.geometry);
      const g = o.geometry, n = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
      if (o.isMesh) { tris += Math.floor((g.drawRange && isFinite(g.drawRange.count) ? Math.min(n, g.drawRange.count) : n) / 3) * (o.count || 1); meshes++; }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => { if (!m) return; for (const k in m) { const v = m[k]; if (v && v.isTexture) texs.add(v); } });
    });
    if (V.scene.environment) texs.add(V.scene.environment);
    let textureBytes = 0;
    texs.forEach((t) => { textureBytes += t.isRenderTargetTexture ? 0 : imageBytes(t.image); });
    let extStats = null;
    if (Vy.textures && typeof Vy.textures.stats === 'function') { try { extStats = Vy.textures.stats(); } catch (e) { extStats = null; } }
    if (extStats && Number.isFinite(extStats.bytes)) textureBytes = Math.max(textureBytes, extStats.bytes);
    return {
      triangles: info.render.triangles || tris,
      drawCalls: info.render.calls,
      textures: info.memory.textures,
      textureBytes,
      geometries: info.memory.geometries,
      sceneTriangles: tris,
      meshes,
      pixelRatio: V.renderer.getPixelRatio(),
      quality: Vy.quality.level,
      textureStats: extStats,
    };
  };

  Vy.fps = {
    sample(ms) {
      ms = ms > 0 ? ms : 2000;
      const raf = G.requestAnimationFrame, now = () => (G.performance ? G.performance.now() : Date.now());
      if (!raf) return Promise.resolve(0);
      return new Promise((res) => {
        let frames = 0, t0 = 0;
        const tick = (t) => {
          t = t || now();
          if (!t0) { t0 = t; raf(tick); return; }
          frames++;
          if (t - t0 >= ms) res(Math.round((frames * 1000 / (t - t0)) * 10) / 10);
          else raf(tick);
        };
        raf(tick);
      });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
