/* Vybe body estimate (workstream B). Pure: no DOM, no storage. Classic script.
   Vybe.bodyEstimate.estimate(input, ranges) turns height + weight (+ optional age, shape pickers, a size that
   fits, and numbers the shopper typed in) into a full body profile in cm, with a ± (1 SD) for each number.
   Model: per-sex linear fits on ANSUR II (data/body-coeffs.js, see docs/body-model.md). */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});

  const KEYS = ['chest', 'waist', 'hip', 'shoulder', 'inseam', 'thigh'];
  const OUT_KEYS = ['height'].concat(KEYS);
  const PICK = 0.75; // a picker step moves its measurement by 0.75 SD (about the 23rd/77th percentile)
  const EXTRA_RANGES = { thigh: [40, 85] }; // thigh has no MEAS row in the app
  const IN = 2.54;

  // Age chips: the mid value of each range goes to the model (ages outside the sample are clamped later).
  const AGE_CHIPS = [['18-29', 24], ['30-44', 37], ['45-59', 52], ['60+', 65]];

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const num = (x) => typeof x === 'number' && Number.isFinite(x);

  function coeffs() {
    const C = Vy.bodyCoeffs;
    if (!C || !C.men || !C.women) throw new Error('Vybe.bodyCoeffs missing: load data/body-coeffs.js first');
    return C;
  }

  // One sex: means, SDs and the residual covariance (cm²) over KEYS.
  function predictSex(S, h, w, age) {
    const a = clamp(num(age) ? age : S.ageMean, S.ageRange[0], S.ageRange[1]);
    const x = [1, h, w, w / Math.pow(h / 100, 2), a];
    const mean = {}, sd = {};
    KEYS.forEach((k) => {
      const t = S.targets[k];
      mean[k] = t.coef.reduce((s, c, j) => s + c * x[j], 0);
      sd[k] = t.sd;
    });
    const R = S.residualCorr;
    const cov = KEYS.map((ki) => KEYS.map((kj) => {
      const i = R.keys.indexOf(ki), j = R.keys.indexOf(kj);
      const r = i >= 0 && j >= 0 ? R.R[i][j] : (ki === kj ? 1 : 0);
      return r * sd[ki] * sd[kj];
    }));
    return { mean, sd, cov };
  }

  function predict(sizing, h, w, age) {
    const C = coeffs();
    if (sizing === 'men' || sizing === 'women') return predictSex(C[sizing], h, w, age);
    // 'avg' (not sure): average the two predictions, their SDs and their covariances.
    const m = predictSex(C.men, h, w, age), f = predictSex(C.women, h, w, age);
    const mean = {}, sd = {};
    KEYS.forEach((k) => { mean[k] = (m.mean[k] + f.mean[k]) / 2; sd[k] = (m.sd[k] + f.sd[k]) / 2; });
    const cov = KEYS.map((_, i) => KEYS.map((__, j) => (m.cov[i][j] + f.cov[i][j]) / 2));
    // keep the diagonal equal to the averaged SD squared
    KEYS.forEach((k, i) => { cov[i][i] = sd[k] * sd[k]; });
    return { mean, sd, cov };
  }

  // Small dense solve (Gaussian elimination), for conditioning on locked numbers.
  function solve(A, B) {
    const n = A.length, m = B[0].length;
    const M = A.map((row, i) => row.concat(B[i]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      const tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      const d = M[c][c] || 1e-9;
      for (let k = c; k < n + m; k++) M[c][k] /= d;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c];
        if (f) for (let k = c; k < n + m; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((row) => row.slice(n));
  }

  // Pull charted numbers toward the middle of a size that fits. Halfway = equal weight to the chart and to the
  // estimate, so the SD shrinks by √2. Only [min,max] body ranges are used (a jeans "inseam: 30" is a garment length).
  function applyRef(mean, sd, cov, ref) {
    if (!ref || !ref.product || !ref.product.chart || ref.size == null) return;
    const row = ref.product.chart[ref.size];
    if (!row) return;
    Object.keys(row).forEach((dim) => {
      const v = row[dim], i = KEYS.indexOf(dim);
      if (i < 0 || !Array.isArray(v) || v.length !== 2) return;
      const mid = ((v[0] + v[1]) / 2) * IN;
      mean[dim] = mean[dim] + (mid - mean[dim]) / 2;
      sd[dim] = sd[dim] / Math.SQRT2;
      // scale the row/column of the covariance the same way
      for (let j = 0; j < KEYS.length; j++) { cov[i][j] /= Math.SQRT2; cov[j][i] /= Math.SQRT2; }
    });
  }

  function rangeMap(ranges) {
    const out = {};
    (ranges || []).forEach((r) => { if (Array.isArray(r) && r.length >= 4) out[r[0]] = [r[2], r[3]]; });
    Object.keys(EXTRA_RANGES).forEach((k) => { if (!out[k]) out[k] = EXTRA_RANGES[k]; });
    return out;
  }

  function estimate(input, ranges) {
    const o = input || {};
    const locked = {};
    if (o.locked) Object.keys(o.locked).forEach((k) => {
      if (OUT_KEYS.includes(k) && num(+o.locked[k])) locked[k] = +o.locked[k];
    });
    const lim = rangeMap(ranges);
    const hRaw = num(locked.height) ? locked.height : +o.heightCm;
    const wRaw = +o.weightKg;
    if (!num(hRaw) || !num(wRaw) || hRaw <= 0 || wRaw <= 0) throw new Error('estimate needs heightCm and weightKg');
    // The model only knows adults of ordinary build: keep its inputs inside a sane window.
    const h = clamp(hRaw, 140, 210), w = clamp(wRaw, 38, 160);
    const sizing = o.sizing === 'men' || o.sizing === 'women' ? o.sizing : 'avg';
    const P = predict(sizing, h, w, o.age);
    const mean = P.mean, sd = P.sd, cov = P.cov;

    // Shape pickers. Stomach moves waist 0.75 SD; chest and hips follow by their residual correlation with the
    // waist in ANSUR (what people with that waist, at the same height and weight, have on average).
    const st = clamp(Math.round(+o.stomach || 0), -1, 1);
    if (st) {
      const C = coeffs(), cs = sizing === 'avg' ? null : C[sizing].residualCorr;
      const rho = (k) => {
        const one = (R) => R.R[R.keys.indexOf('waist')][R.keys.indexOf(k)];
        return cs ? one(cs) : (one(C.men.residualCorr) + one(C.women.residualCorr)) / 2;
      };
      const dz = st * PICK;
      mean.waist += dz * sd.waist;
      mean.chest += dz * rho('chest') * sd.chest;
      mean.hip += dz * rho('hip') * sd.hip;
    }
    const hp = clamp(Math.round(+o.hips || 0), -1, 1);
    if (hp) { mean.hip += hp * PICK * sd.hip; mean.thigh += hp * PICK * sd.thigh; }

    applyRef(mean, sd, cov, o.ref);

    // Numbers the shopper knows: keep them exactly, and move the others to what is most likely given them
    // (Gaussian conditioning on the residual covariance).
    const L = KEYS.filter((k) => num(locked[k]));
    const F = KEYS.filter((k) => !num(locked[k]));
    if (L.length && F.length) {
      const li = L.map((k) => KEYS.indexOf(k)), fi = F.map((k) => KEYS.indexOf(k));
      const Sll = li.map((i) => li.map((j) => cov[i][j]));
      const Sfl = fi.map((i) => li.map((j) => cov[i][j]));
      const d = L.map((k) => [locked[k] - mean[k]]);
      const X = solve(Sll, d); // Sll^-1 d
      const Y = solve(Sll, Sfl[0].map((_, c) => Sfl.map((r) => r[c]))); // Sll^-1 Slf  (|L| x |F|)
      F.forEach((k, a) => {
        mean[k] += Sfl[a].reduce((s, v, b) => s + v * X[b][0], 0);
        const reduce = Sfl[a].reduce((s, v, b) => s + v * Y[b][a], 0);
        sd[k] = Math.sqrt(Math.max(0.05, sd[k] * sd[k] - reduce));
      });
    }

    const values = {}, sdOut = {};
    values.height = num(locked.height) ? locked.height : Math.round(clamp(hRaw, lim.height ? lim.height[0] : 0, lim.height ? lim.height[1] : 1e9));
    sdOut.height = 0;
    KEYS.forEach((k) => {
      if (num(locked[k])) { values[k] = locked[k]; sdOut[k] = 0; return; }
      const r = lim[k];
      values[k] = Math.round(r ? clamp(mean[k], r[0], r[1]) : mean[k]);
      sdOut[k] = Math.round(sd[k] * 10) / 10;
    });
    return { values, sd: sdOut, locked: OUT_KEYS.filter((k) => num(locked[k])), source: 'Quick estimate' };
  }

  Vy.bodyEstimate = { estimate, KEYS: OUT_KEYS.slice(), AGE_CHIPS, PICK, EXTRA_RANGES };

  /* ---------- Quick fit onboarding path (steps q-basics, q-shape, q-result) ----------
     Everything below only runs from hooks (onBoot / onRender / wrapped renderOnboard), never at load time. */
  if (!Vy.onBoot || !Vy.wrapImpl) return;

  const LB = 0.45359237;
  const LABELS = { height: 'Height', chest: 'Chest', waist: 'Waist', hip: 'Hips', shoulder: 'Shoulders', inseam: 'Inseam', thigh: 'Thigh' };
  const SIZING = [['women', "Women's"], ['men', "Men's"], ['avg', 'Not sure']];
  let api = null;

  const isQ = (st) => !!(st && st.obOpen && st.ob && typeof st.ob.step === 'string' && st.ob.step.indexOf('q-') === 0);
  const q = () => api.state.ob.q;
  const doc = () => G.document;
  const $ = (s) => doc().querySelector(s);
  const fmt1 = (x) => (Math.round(x * 10) / 10).toFixed(1);

  function newQ(st) {
    const h = st.profile && Number.isFinite(+st.profile.height) ? +st.profile.height : 170;
    return { heightCm: h, weightKg: null, sizing: null, age: null, stomach: 0, hips: 0, refId: '', refSize: '', locked: {}, editing: null, est: null };
  }

  function rangesFor(k) {
    const m = api.MEAS.find((r) => r[0] === k);
    return m ? [m[2], m[3]] : EXTRA_RANGES[k] || [0, 1e9];
  }

  function runEstimate() {
    const Q = q();
    const p = Q.refId && api.getProduct ? api.getProduct(Q.refId) : null;
    const ref = p && Q.refSize && p.chart && p.chart[Q.refSize] ? { product: p, size: Q.refSize } : undefined;
    Q.est = estimate({ heightCm: Q.heightCm, weightKg: Q.weightKg, sizing: Q.sizing || 'avg', age: Q.age, stomach: Q.stomach, hips: Q.hips, ref, locked: Q.locked }, api.MEAS);
    const v = Q.est.values;
    // Every key the app reads must be a finite number, or the 3D body gets NaN.
    const prof = { height: v.height, chest: v.chest, waist: v.waist, hip: v.hip, shoulder: v.shoulder, inseam: v.inseam, thigh: v.thigh,
      source: 'Quick estimate', measured: Q.est.locked.slice() };
    ['height', 'chest', 'waist', 'hip', 'shoulder', 'inseam', 'thigh'].forEach((k) => {
      if (!Number.isFinite(prof[k])) prof[k] = (api.TEST_SHOPPER && api.TEST_SHOPPER[k]) || 60;
    });
    api.state.profile = prof;
    api.state.ob.height = prof.height;
  }

  // ---- small renderers ----
  const chip = (action, v, label, on, extra) => `<button type="button" class="chip vyq-chip" data-action="${action}" data-v="${api.esc(v)}" aria-pressed="${on}"${extra || ''}>${api.esc(label)}</button>`;

  function silStomach(level) {
    const b = [36, 41, 47][level + 1];
    return `<svg viewBox="0 0 60 100" aria-hidden="true"><circle cx="29" cy="10" r="7"/><path d="M32 18 Q39 22 38 30 Q37 36 36 38 Q${b} 48 36 60 L34 96 L26 96 L27 64 Q21 58 23 44 Q21 30 24 18 Z"/></svg>`;
  }
  function silHips(level) {
    const H = [41, 44, 47.5][level + 1];
    return `<svg viewBox="0 0 60 100" aria-hidden="true"><circle cx="30" cy="11" r="7"/><path d="M17 24 L43 24 Q42 34 39 44 Q${H + 1} 52 ${H} 60 L${H - 5} 96 L32 96 L30 68 L28 96 L${65 - H} 96 L${60 - H} 60 Q${59 - H} 52 21 44 Q18 34 17 24 Z"/></svg>`;
  }
  function picker(name, action, cur, labels, sil) {
    return `<div class="vyq-pick" role="group" aria-label="${name}">${[-1, 0, 1].map((lv, i) =>
      `<button type="button" class="vyq-sil" data-action="${action}" data-v="${lv}" aria-pressed="${cur === lv}">${sil(lv)}<span>${labels[i]}</span></button>`).join('')}</div>`;
  }

  function basicsHTML() {
    const Q = q(), U = api.us();
    const tIn = Q.heightCm / 2.54, ft = Math.floor(Math.round(tIn) / 12), inch = Math.round(tIn) - ft * 12;
    const hIn = U
      ? `<div class="vyq-row"><label class="vyq-in"><input id="qHft" type="number" inputmode="numeric" min="4" max="7" value="${ft}" aria-label="Height, feet"><span>ft</span></label>
         <label class="vyq-in"><input id="qHin" type="number" inputmode="numeric" min="0" max="11" value="${inch}" aria-label="Height, inches"><span>in</span></label></div>`
      : `<div class="vyq-row"><label class="vyq-in"><input id="qHcm" type="number" inputmode="numeric" min="140" max="210" value="${Math.round(Q.heightCm)}" aria-label="Height in centimeters"><span>cm</span></label></div>`;
    const wv = Q.weightKg == null ? '' : U ? Math.round(Q.weightKg / LB) : Math.round(Q.weightKg);
    return `<div><p class="eyebrow">Quick fit</p><h1 class="h1">Start with two numbers.</h1></div>
      <div class="vyq-card">
        <div class="vyq-head"><span class="vyq-lab">Height</span><div class="seg vyq-units" role="group" aria-label="Units"><button type="button" data-action="units" data-u="us" aria-pressed="${U}">ft · lb</button><button type="button" data-action="units" data-u="metric" aria-pressed="${!U}">cm · kg</button></div></div>
        ${hIn}
        <span class="vyq-lab">Weight</span>
        <div class="vyq-row"><label class="vyq-in"><input id="qW" type="number" inputmode="decimal" min="${U ? 80 : 35}" max="${U ? 440 : 200}" value="${wv}" placeholder="${U ? '150' : '68'}" aria-label="Weight in ${U ? 'pounds' : 'kilograms'}"><span>${U ? 'lb' : 'kg'}</span></label></div>
        <span class="vyq-lab">You usually shop</span>
        <div class="chips vyq-chips">${SIZING.map(([v, l]) => chip('q-sizing', v, l, Q.sizing === v)).join('')}</div>
        <span class="vyq-lab">Age <em>optional</em></span>
        <div class="chips vyq-chips">${AGE_CHIPS.map(([l, v]) => chip('q-age', v, l.replace('-', '–'), Q.age === v)).join('')}</div>
      </div>
      <button type="button" class="btn primary block vyq-go" data-action="q-next">Continue</button>
      <button type="button" class="btn ghost block" data-action="q-back">Back</button>`;
  }

  function shapeHTML() {
    const Q = q(), prods = (api.STORE && api.STORE.products) || [];
    const p = Q.refId ? prods.find((x) => x.id === Q.refId) : null;
    return `<div><p class="eyebrow">Quick fit</p><h1 class="h1">Which looks most like you?</h1></div>
      <div class="vyq-card">
        <span class="vyq-lab">Stomach</span>${picker('Stomach', 'q-stomach', Q.stomach, ['Flatter', 'Average', 'Rounder'], silStomach)}
        <span class="vyq-lab">Hips</span>${picker('Hips', 'q-hips', Q.hips, ['Narrower', 'Average', 'Curvier'], silHips)}
      </div>
      <div class="vyq-card">
        <span class="vyq-lab">A size that fits you well <em>optional</em></span>
        <div class="vyq-row">
          <select id="qRefP" class="vyq-sel" aria-label="Product"><option value="">Pick an item</option>${prods.filter((x) => x.chart).map((x) => `<option value="${api.esc(x.id)}"${x.id === Q.refId ? ' selected' : ''}>${api.esc(x.name)}</option>`).join('')}</select>
          <select id="qRefS" class="vyq-sel vyq-size" aria-label="Size"${p ? '' : ' disabled'}><option value="">Size</option>${p ? p.sizes.map((s) => `<option${s === Q.refSize ? ' selected' : ''}>${api.esc(s)}</option>`).join('') : ''}</select>
        </div>
      </div>
      <button type="button" class="btn primary block vyq-go" data-action="q-calc">See my numbers</button>
      <button type="button" class="btn ghost block" data-action="q-skip">Skip</button>`;
  }

  function cellHTML(k) {
    const Q = q(), v = Q.est.values[k], sd = Q.est.sd[k], U = api.us();
    const measured = Q.est.locked.indexOf(k) >= 0;
    if (Q.editing === k) {
      const [lo, hi] = rangesFor(k);
      const cur = U ? fmt1(v / 2.54) : Math.round(v);
      return `<div class="vyq-cell editing"><label class="k" for="qEdit">${LABELS[k]} · I know this one</label>
        <div class="vyq-editrow"><input id="qEdit" type="number" inputmode="decimal" step="${U ? 0.5 : 1}" min="${U ? fmt1(lo / 2.54) : lo}" max="${U ? fmt1(hi / 2.54) : hi}" value="${cur}" data-k="${k}"><span>${U ? 'in' : 'cm'}</span></div>
        <div class="vyq-editbtns"><button type="button" class="btn primary sm" data-action="q-save" data-k="${k}">Save</button><button type="button" class="btn ghost sm" data-action="q-cancel">Cancel</button></div></div>`;
    }
    const shown = k === 'height' && U ? api.heightStr(v) : api.len(v);
    const pm = sd > 0 ? (U ? fmt1(sd / 2.54) : String(Math.max(1, Math.round(sd)))) : '';
    const tag = measured ? '<span class="vyq-tag yours">measured</span>' : (k === 'height' ? '<span class="vyq-tag yours">yours</span>' : '<span class="vyq-tag">estimated</span>');
    return `<button type="button" class="vyq-cell${measured ? ' measured' : ''}" data-action="q-edit" data-k="${k}" aria-label="${LABELS[k]} ${api.esc(shown)}${pm ? ', plus or minus ' + pm : ''}. Tap to type your own.">
      <span class="k">${LABELS[k]}</span><span class="v">${api.esc(shown)}${pm ? `<small> ± ${pm}</small>` : ''}</span>${tag}</button>`;
  }

  function resultHTML() {
    return `<div><p class="eyebrow">Your measurements</p><h1 class="h1">Here's you, estimated.</h1></div>
      <p class="muted vyq-note">Estimated from people with your height and weight. You can refine any number: tap it.</p>
      <div class="vyq-grid">${OUT_KEYS.map(cellHTML).join('')}</div>
      <button type="button" class="btn primary block vyq-go" data-action="ob-done">Go shopping</button>
      <button type="button" class="btn ghost block" data-action="q-back">Change my answers</button>`;
  }

  function renderQ() {
    const st = api.state, ob = st.ob;
    if (!ob.q) ob.q = newQ(st);
    const el = $('#onboard'), body = $('#obBody'), stage = $('#stageOnboard'), prog = $('#obProgress');
    if (el) { el.hidden = false; el.classList.toggle('ob-result', ob.step === 'q-result'); }
    if (stage && stage.parentElement) stage.parentElement.hidden = ob.step !== 'q-result';
    if (prog) prog.textContent = { 'q-basics': 'Quick fit · 1 of 3', 'q-shape': 'Quick fit · 2 of 3', 'q-result': 'Quick fit · 3 of 3' }[ob.step] || 'Quick fit';
    if (!body) return;
    if (ob.step === 'q-result' && !ob.q.est) runEstimate();
    body.innerHTML = ob.step === 'q-shape' ? shapeHTML() : ob.step === 'q-result' ? resultHTML() : basicsHTML();
    body.classList.add('vyq');
    if (ob.q.editing) { const i = $('#qEdit'); if (i) { i.focus(); i.select(); } }
  }

  function injectQuickButton() {
    const st = api.state;
    if (!st.obOpen || !st.ob || st.ob.step !== 'welcome') return;
    const body = $('#obBody');
    if (!body || body.querySelector('[data-action="q-start"]')) return;
    const skip = body.querySelector(Vy.ANCHORS ? Vy.ANCHORS.obSkip : '[data-action="ob-skip"]');
    if (!skip) return;
    const b = doc().createElement('button');
    b.type = 'button';
    b.className = 'btn block vyq-start';
    b.setAttribute('data-action', 'q-start');
    b.textContent = 'Quick fit: 30 seconds';
    skip.parentNode.insertBefore(b, skip);
  }

  Vy.wrapImpl.renderOnboard = (orig) => function () {
    if (api && isQ(api.state)) { renderQ(); return; }
    if (api && api.state.ob) delete api.state.ob.q; // leaving the Quick path; a fresh start next time
    const obb = G.document && G.document.getElementById('obBody'); if (obb) obb.classList.remove('vyq');
    const r = orig.apply(this, arguments);
    if (api) { try { injectQuickButton(); } catch (e) { console.error('[vybe] quick button', e); } }
    return r;
  };
  Vy.wrapImpl.activeStageId = (orig) => function () {
    const st = api && api.state;
    return st && st.obOpen && st.ob && st.ob.step === 'q-result' ? 'stageOnboard' : orig.apply(this, arguments);
  };
  if (Vy.onRender) Vy.onRender(() => injectQuickButton());

  // ---- reading inputs ----
  function readBasics() {
    const Q = q(), U = api.us();
    const n = (id) => { const e = $(id); return e && e.value !== '' ? +e.value : NaN; };
    let h;
    if (U) { const ft = n('#qHft'), inch = n('#qHin'); h = Number.isFinite(ft) ? (ft * 12 + (Number.isFinite(inch) ? inch : 0)) * 2.54 : NaN; }
    else h = n('#qHcm');
    if (Number.isFinite(h)) Q.heightCm = Math.round(h * 10) / 10;
    const w = n('#qW');
    Q.weightKg = Number.isFinite(w) && w > 0 ? Math.round((U ? w * LB : w) * 10) / 10 : null;
  }
  function onQInput(e) {
    if (!api || !isQ(api.state)) return;
    const t = e.target;
    if (t && /^(qHft|qHin|qHcm|qW)$/.test(t.id)) readBasics();
  }
  function onQChange(e) {
    if (!api || !isQ(api.state)) return;
    const t = e.target, Q = q();
    if (t.id === 'qRefP') { Q.refId = t.value; Q.refSize = ''; renderQ(); }
    else if (t.id === 'qRefS') Q.refSize = t.value;
  }
  function onQKey(e) {
    if (!api || !isQ(api.state) || e.key !== 'Enter') return;
    const t = e.target;
    if (t.id === 'qEdit') { e.preventDefault(); api.A['q-save']({ dataset: { k: t.dataset.k } }); }
    else if (/^(qHft|qHin|qHcm|qW)$/.test(t.id)) { e.preventDefault(); api.A['q-next'](); }
  }

  function goQ(step) {
    api.state.ob.step = step;
    api.renderAll();
  }
  function commit() { runEstimate(); api.queue3D(); api.renderAll(); }

  Vy.onBoot((a) => {
    api = a;
    const d = doc();
    if (d && !Vy._quickListeners) {
      Vy._quickListeners = true;
      d.addEventListener('input', onQInput);
      d.addEventListener('change', onQChange);
      d.addEventListener('keydown', onQKey);
    }
    Object.assign(a.A, {
      'q-start': () => { const st = a.state; st.obOpen = true; st.ob.q = newQ(st); goQ('q-basics'); },
      'q-back': () => {
        const s = a.state.ob.step;
        if (s === 'q-result') { q().editing = null; goQ('q-shape'); }
        else if (s === 'q-shape') goQ('q-basics');
        else goQ('welcome');
      },
      'q-sizing': (el) => { readBasics(); q().sizing = el.dataset.v; renderQ(); },
      'q-age': (el) => { readBasics(); const v = +el.dataset.v; q().age = q().age === v ? null : v; renderQ(); },
      'q-next': () => {
        readBasics();
        const Q = q();
        if (!(Q.heightCm >= 140 && Q.heightCm <= 210)) { a.toast(a.us() ? 'Enter a height between 4′8″ and 6′10″' : 'Enter a height between 140 and 210 cm'); return; }
        if (!(Q.weightKg >= 35 && Q.weightKg <= 200)) { a.toast(a.us() ? 'Enter your weight in pounds' : 'Enter your weight in kilograms'); return; }
        if (!Q.sizing) Q.sizing = 'avg';
        Q.est = null;
        goQ('q-shape');
      },
      'q-stomach': (el) => { q().stomach = +el.dataset.v; renderQ(); },
      'q-hips': (el) => { q().hips = +el.dataset.v; renderQ(); },
      'q-skip': () => { const Q = q(); Q.stomach = 0; Q.hips = 0; Q.refId = ''; Q.refSize = ''; Q.editing = null; a.state.ob.step = 'q-result'; commit(); },
      'q-calc': () => { q().editing = null; a.state.ob.step = 'q-result'; commit(); },
      'q-edit': (el) => { q().editing = el.dataset.k; renderQ(); },
      'q-cancel': () => { q().editing = null; renderQ(); },
      'q-save': (el) => {
        const Q = q(), k = el.dataset.k, inp = $('#qEdit');
        const raw = inp && inp.value !== '' ? +inp.value : NaN;
        if (!Number.isFinite(raw) || raw <= 0) { a.toast('Type a number first'); return; }
        const cm = a.us() ? raw * 2.54 : raw;
        const [lo, hi] = rangesFor(k);
        const c = Math.round(clamp(cm, lo, hi) * 10) / 10;
        if (c !== Math.round(cm * 10) / 10) a.toast(`${LABELS[k]} kept between ${a.len(lo)} and ${a.len(hi)}`);
        Q.locked[k] = c;
        if (k === 'height') Q.heightCm = c;
        Q.editing = null;
        commit();
      },
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
