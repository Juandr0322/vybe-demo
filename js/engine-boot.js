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
    set(k, v) {
      mem[k] = v;
      const s = ls();
      try { if (s) s.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) { /* memory only */ }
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
  ['fitOutfit', 'fitRowHTML', 'stChart', 'renderOnboard', 'activeStageId'].forEach((n) => {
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
})(typeof window !== 'undefined' ? window : globalThis);
