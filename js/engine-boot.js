/* Vybe engine boot: namespace, storage, units, hook wrappers.
   Classic script (no modules) so it also works from file://.
   index.html calls Vybe.boot(api) once, at the end of its main script, then wraps a few functions
   through Vybe.wrap.*. Every wrapper is the identity unless a module registers an implementation
   in Vybe.wrapImpl, so a missing module never breaks the page. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});
  const boots = [];
  const renders = [];

  // Selectors the injectors rely on. Re-check these after merging the UI refresh.
  Vy.ANCHORS = {
    dashBody: '#dashBody',
    stageFit: '#stageFit',
    fitBody: '#fitBody',
    obBody: '#obBody',
    obSkip: '[data-action="ob-skip"]',
    storeBody: '#storeBody',
    fitHead: '#fitHead',
  };

  Vy.api = null;
  Vy.onBoot = (fn) => boots.push(fn);
  Vy.onRender = (fn) => renders.push(fn);
  Vy.boot = (api) => {
    Vy.api = api;
    boots.forEach((fn) => {
      try { fn(api); } catch (e) { console.error('[vybe] boot hook failed', e); }
    });
  };
  Vy.runRender = () => {
    renders.forEach((fn) => {
      try { fn(Vy.api); } catch (e) { console.error('[vybe] render hook failed', e); }
    });
  };

  // localStorage with a memory fallback (file:// and private modes can throw). Keys are versioned.
  const PREFIX = 'vybe.v1.';
  const mem = {};
  const ls = () => { try { return G.localStorage || null; } catch (e) { return null; } };
  Vy.store = {
    get(k, d) {
      const s = ls();
      try { if (s) { const v = s.getItem(PREFIX + k); return v == null ? d : JSON.parse(v); } } catch (e) { /* fall through */ }
      return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : d;
    },
    // Returns true when the value reached localStorage, false when it is kept in memory only (quota full, private mode).
    set(k, v) {
      mem[k] = v;
      const s = ls();
      try { if (s) { s.setItem(PREFIX + k, JSON.stringify(v)); return true; } } catch (e) { /* memory only */ }
      return false;
    },
    del(k) {
      delete mem[k];
      const s = ls();
      try { if (s) s.removeItem(PREFIX + k); } catch (e) { /* ignore */ }
    },
    clear() {
      Object.keys(mem).forEach((k) => delete mem[k]);
      const s = ls();
      try {
        if (!s) return;
        const keys = [];
        for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); }
        keys.forEach((k) => s.removeItem(k));
      } catch (e) { /* ignore */ }
    },
  };

  Vy.units = {
    inToCm: (x) => x * 2.54,
    cmToIn: (x) => Math.round((x / 2.54) * 10) / 10,
  };

  // Hook wrappers. Modules set Vybe.wrapImpl[name] = orig => replacement.
  const W = (Vy.wrapImpl = Vy.wrapImpl || {});
  Vy.wrap = {};
  ['fitOutfit', 'fitRowHTML', 'stChart', 'renderOnboard', 'activeStageId', 'renderDash'].forEach((n) => {
    Vy.wrap[n] = (orig) => (W[n] ? W[n](orig) : orig);
  });
  // renderAll always runs the onRender hooks afterwards (DOM injection, persistence).
  Vy.wrap.renderAll = (orig) => {
    const inner = W.renderAll ? W.renderAll(orig) : orig;
    return function () {
      const r = inner.apply(this, arguments);
      Vy.runRender();
      return r;
    };
  };

  /* ======================================================================
     D: quality of life. Persistence, presenter keys, in/cm toggle and
     converters, camera views. Everything below runs from hooks only.
     ====================================================================== */
  const KEYS = ['profile', 'units', 'hair'];

  // ---- unit converters (pure; tested in tests/qol.test.mjs) ----
  const NUM = '\\d+(?:\\.\\d+)?';
  const fmtCm = (inch) => {
    const v = Math.round(inch * 2.54 * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  };
  // "29.5–30.5 in" -> "74.9–77.5 cm", "31 in" -> "78.7 cm". Only numbers followed by " in" change.
  const IN_RE = new RegExp('(' + NUM + ')(?:(\\s*[–-]\\s*)(' + NUM + '))?\\s*in\\b', 'g');
  Vy.units.fmtCm = fmtCm;
  Vy.units.textInToCm = (t) => String(t).replace(IN_RE, (m, a, sep, b) => fmtCm(+a) + (b != null ? sep + fmtCm(+b) : '') + ' cm');
  // Fit row: only the measurement detail (span.mono) changes; labels and pills stay.
  Vy.units.fitRowToCm = (html) => String(html).replace(/(<span class="mono">)([^<]*)(<\/span>)/g, (m, a, b, c) => a + Vy.units.textInToCm(b) + c);
  // Store chart: title and <td> measurement cells change; size names live in <th> and stay.
  Vy.units.chartToCm = (html) => String(html)
    .replace('Size chart (inches)', 'Size chart (cm)')
    .replace(/<td>([^<]*)<\/td>/g, (m, b) => '<td>' + b.replace(new RegExp(NUM, 'g'), (n) => fmtCm(+n)) + '</td>');

  const isMetric = () => { const a = Vy.api; return !!(a && a.state && a.state.units === 'metric'); };
  const prevRow = W.fitRowHTML;
  W.fitRowHTML = (orig) => {
    const base = prevRow ? prevRow(orig) : orig;
    return function (r, p) { const h = base.apply(this, arguments); return isMetric() ? Vy.units.fitRowToCm(h) : h; };
  };
  const prevChart = W.stChart;
  W.stChart = (orig) => {
    const base = prevChart ? prevChart(orig) : orig;
    return function (p) { const h = base.apply(this, arguments); return isMetric() ? Vy.units.chartToCm(h) : h; };
  };

  // ---- presenter keys (pure decision; the listener below acts on it) ----
  Vy.keyAction = (e) => {
    if (!e || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return null;
    const t = e.target;
    if (t) {
      const tag = String(t.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || t.isContentEditable) return null;
    }
    const k = e.key;
    if (k && k.length === 1 && k >= '1' && k <= '5') return { step: +k };
    if (k === 'r' || k === 'R') return { reset: true };
    if (k === 'h' || k === 'H') return { quality: true }; // forced High quality on/off (js/scene.js acts on it)
    return null;
  };

  // ---- persistence ----
  const snap = (st) => JSON.stringify([st.profile || null, st.units || null, st.hair == null ? null : st.hair]);
  const okProfile = (p) => p && typeof p === 'object' && ['height', 'chest', 'waist', 'hip'].every((k) => Number.isFinite(+p[k]) && +p[k] > 0);
  let lastSnap = null;
  let quiet = false;
  Vy.qol = {
    clear() { KEYS.forEach((k) => Vy.store.del(k)); },
    restore(st) {
      const p = Vy.store.get('profile', null), u = Vy.store.get('units', null), h = Vy.store.get('hair', null);
      if (okProfile(p)) { st.profile = Object.assign({}, st.profile, p); if (st.ob) st.ob.height = st.profile.height; }
      if (u === 'us' || u === 'metric') st.units = u;
      if (h && typeof h === 'object') st.hair = h;
    },
    persist(st) {
      if (quiet || !st) return false;
      const s = snap(st);
      if (s === lastSnap) return false;
      lastSnap = s;
      Vy.store.set('profile', st.profile);
      Vy.store.set('units', st.units);
      if (st.hair == null) Vy.store.del('hair'); else Vy.store.set('hair', st.hair);
      return true;
    },
    mark(st) { lastSnap = snap(st); },
  };

  // ---- in | cm toggle ----
  const unitBar = (metric) => '<div class="vy-units" role="group" aria-label="Measurement units">' +
    '<button type="button" data-action="vy-units" data-u="us" aria-pressed="' + !metric + '" title="Inches">in</button>' +
    '<button type="button" data-action="vy-units" data-u="metric" aria-pressed="' + metric + '" title="Centimeters">cm</button></div>';
  function injectUnits(api) {
    const doc = G.document;
    if (!doc || !api) return;
    const metric = api.state.units === 'metric';
    [[(Vy.ANCHORS.storeBody || '#storeBody'), '.st-top'], [(Vy.ANCHORS.fitHead || '#fitHead'), '.ft-head']].forEach(([sel, inner]) => {
      const host = doc.querySelector(sel);
      if (!host || !host.firstElementChild) return;
      const at = host.querySelector(inner) || host;
      const old = at.querySelector(':scope > .vy-units');
      if (old) {
        old.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.u === 'metric') === metric)));
        return;
      }
      at.classList.add('vy-has-units');
      at.insertAdjacentHTML('afterbegin', unitBar(metric));
    });
  }

  // ---- camera views on the Fit stage ----
  const VIEWS = [['front', 'Front', 0], ['side', 'Side', Math.PI / 2], ['back', 'Back', Math.PI]];
  let camView = null;
  let tween = 0;
  function setView(api, name) {
    const V = api && api.V, view = VIEWS.find((v) => v[0] === name);
    if (!V || !V.camera || !V.controls || !view) return false;
    const c = V.controls, cam = V.camera, t = c.target;
    c.autoRotate = false;
    const dx = cam.position.x - t.x, dz = cam.position.z - t.z, dy = cam.position.y - t.y;
    const r = Math.hypot(dx, dz) || 4.1;
    const from = Math.atan2(dx, dz);
    let d = view[2] - from;
    d = Math.atan2(Math.sin(d), Math.cos(d)); // shortest way round
    const place = (az) => { cam.position.set(t.x + r * Math.sin(az), t.y + dy, t.z + r * Math.cos(az)); c.update(); };
    camView = name;
    const id = ++tween;
    const raf = G.requestAnimationFrame;
    if (api.reduceMotion || !raf || Math.abs(d) < 1e-3) { place(view[2]); return true; }
    const t0 = (G.performance ? G.performance.now() : Date.now()), dur = 420;
    const step = (now) => {
      if (id !== tween) return;
      const k = Math.min(1, ((now || Date.now()) - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      place(from + d * e);
      if (k < 1) raf(step);
    };
    raf(step);
    return true;
  }
  // One toolbar right after the Fit stage, so no control covers the avatar. Shared with js/avatar.js (fit map, Look).
  Vy.fitTools = (doc, stage) => {
    let bar = doc.getElementById('vyFitTools');
    if (!bar) {
      bar = doc.createElement('div');
      bar.id = 'vyFitTools';
      bar.className = 'vy-tools';
      bar.innerHTML = '<div class="vy-tools-row"></div>';
      stage.insertAdjacentElement('afterend', bar);
    }
    return bar;
  };
  function injectCamera(api) {
    const doc = G.document;
    if (!doc || !api) return;
    const stage = doc.querySelector(Vy.ANCHORS.stageFit || '#stageFit');
    if (!stage) return;
    const bar = Vy.fitTools(doc, stage);
    let box = bar.querySelector('.vy-cam');
    if (!box) {
      box = doc.createElement('div');
      box.className = 'vy-cam';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', 'Camera view');
      box.innerHTML = VIEWS.map(([k, l]) => '<button type="button" class="vy-cambtn" data-action="vy-cam" data-view="' + k + '" aria-pressed="false" aria-label="' + l + ' view">' + l + '</button>').join('');
      bar.querySelector('.vy-tools-row').appendChild(box);
    }
    // Dragging leaves the preset view: clear the pressed state.
    const c = api.V && api.V.controls;
    if (c && !c._vyCam) {
      c._vyCam = true;
      c.addEventListener('start', () => { tween++; camView = null; syncCam(); });
    }
    syncCam();
  }
  function syncCam() {
    const doc = G.document;
    if (!doc) return;
    doc.querySelectorAll('.vy-cambtn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === camView)));
  }

  // ---- registration ----
  Vy.onBoot((api) => {
    try { Vy.qol.restore(api.state); } catch (e) { console.error('[vybe] restore failed', e); }
    Vy.qol.mark(api.state);

    const A = api.A;
    const chain = (name) => {
      const prev = A[name];
      if (!prev) return;
      A[name] = function (el, e) {
        Vy.qol.clear();
        quiet = true;
        try { return prev.call(this, el, e); } finally { quiet = false; Vy.qol.mark(api.state); }
      };
    };
    chain('reset');
    chain('confirm-delete');
    Object.assign(A, {
      'vy-units': (el) => {
        const u = el && el.dataset && el.dataset.u;
        if (u !== 'us' && u !== 'metric') return;
        api.state.units = u;
        Vy.qol.persist(api.state);
        api.renderAll();
        api.queue3D();
      },
      'vy-cam': (el) => { if (setView(api, el && el.dataset && el.dataset.view)) syncCam(); },
    });

    const doc = G.document;
    if (doc && !Vy._qolListeners) {
      Vy._qolListeners = true;
      doc.addEventListener('keydown', (e) => {
        const a = Vy.keyAction(e);
        if (!a) return;
        e.preventDefault();
        if (a.step) api.goStep(a.step);
        else if (a.reset && api.A.reset) api.A.reset();
      });
      // renderFit (size chips, item chips) rewrites #fitHead without a renderAll: put the toggle back.
      if (G.MutationObserver) {
        const mo = new G.MutationObserver(() => { try { injectUnits(api); } catch (e) { console.error('[vybe] units toggle', e); } });
        [Vy.ANCHORS.storeBody || '#storeBody', Vy.ANCHORS.fitHead || '#fitHead'].forEach((s) => { const el = doc.querySelector(s); if (el) mo.observe(el, { childList: true }); });
      }
    }
  });
  Vy.onRender((api) => {
    if (!api || !api.state) return;
    Vy.qol.persist(api.state);
    injectUnits(api);
    injectCamera(api);
  });
})(typeof window !== 'undefined' ? window : globalThis);
