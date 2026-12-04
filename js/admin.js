/* Brand admin (earnings) page: replaces renderDash through Vybe.wrapImpl.renderDash.
   A generic store-admin look for the made-up brand in DASH. Every number comes from dashMath(DASH).
   Pure helpers live on Vybe.admin so tests/admin.test.mjs can check them without a browser. */
(function (G) {
  "use strict";
  const Vy = (G.Vybe = G.Vybe || {});

  /* ---------- pure helpers ---------- */
  // Shape of the 12 monthly "returns avoided" (sums to 600 for the sample brand). Scaled to any total.
  const MONTH_SHAPE = [30, 35, 40, 45, 48, 50, 52, 54, 56, 60, 62, 68];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LINE = "#1F6FEB";
  const GOOD = "#0C7A43";

  const fmtN = (n) => Math.round(n).toLocaleString("en-US");
  const fmtUSD = (n) => (n < 0 ? "−$" : "$") + fmtN(Math.abs(n));
  const fmtPct1 = (x) => (Math.round(x * 1000) / 10).toFixed(1) + "%";
  const fmtPct = (x) => { const v = Math.round(x * 1000) / 10; return (Number.isInteger(v) ? String(v) : v.toFixed(1)) + "%"; };

  // Split an integer total over weights, rounding so the parts always add up to the total exactly.
  function spread(total, weights) {
    total = Math.round(total);
    const W = weights.reduce((a, b) => a + b, 0);
    if (!W) return weights.map((_, i) => (i === weights.length - 1 ? total : 0));
    const raw = weights.map((w) => (total * w) / W);
    const out = raw.map(Math.floor);
    let left = total - out.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || b[1] - a[1])
      .forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }

  // The last 12 complete months before `now`, oldest first.
  function monthLabels(now) {
    const d = now instanceof Date && !isNaN(now.getTime()) ? now : new Date();
    let y = d.getFullYear(), m = d.getMonth() - 12;
    const out = [];
    for (let i = 0; i < 12; i++, m++) {
      const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
      out.push({ label: MONTHS[mm], year: yy, month: mm });
    }
    return out;
  }

  // Monthly returns avoided and dollars saved. Sums equal m.avoided and m.saved exactly.
  function series(m, now) {
    const avoided = spread(m.avoided, MONTH_SHAPE);
    const saved = spread(m.saved, avoided.some((x) => x > 0) ? avoided : MONTH_SHAPE);
    return monthLabels(now).map((l, i) => Object.assign({}, l, { avoided: avoided[i], saved: saved[i] }));
  }
  function checkSeries(s, m) {
    const a = s.reduce((t, x) => t + x.avoided, 0), d = s.reduce((t, x) => t + x.saved, 0);
    return a === m.avoided && d === m.saved;
  }

  // Return rate before and after Vybe.
  function rates(d) {
    const before = d.returnRate, after = d.returnRate * (1 - d.returnCut);
    return { before, after, text: fmtPct1(after), beforeText: fmtPct1(before) };
  }

  // "Hips run small", "Waist runs small".
  function runsSmallText(where) {
    const w = String(where || "").trim();
    const plural = /s$/i.test(w) && !/(ss|us|is)$/i.test(w);
    return w + (plural ? " run small" : " runs small");
  }
  const statusOf = (pct) => (pct >= 30 ? { text: "Needs review", cls: "warn" } : { text: "Size note added", cls: "good" });

  function niceStep(max) {
    const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const f = [1, 2, 2.5, 5, 10].find((k) => k * p >= raw) || 10;
    return f * p;
  }

  // Inline SVG line chart. Only blue is LINE; everything else is grey.
  function chartSVG(s, d, o) {
    o = o || {};
    const w = Math.max(280, Math.round(o.w || 640)), h = Math.round(o.h || (w < 420 ? 220 : 260));
    const narrow = w < 420; // phone: wide right margin keeps the plot clear of the floating Demo button
    const L = narrow ? 46 : 56, R = narrow ? 52 : 16, T = 14, B = 28;
    const plan = d.planPerMonth;
    const top = Math.max(plan, ...s.map((x) => x.saved), 1);
    const step = niceStep(top);
    const ymax = Math.ceil((top * 1.05) / step) * step;
    const X = (i) => L + ((w - L - R) * (i + 0.5)) / s.length;
    const Y = (v) => T + (h - T - B) * (1 - v / ymax);
    const r1 = (v) => Math.round(v * 10) / 10;
    let g = "";
    for (let v = 0; v <= ymax + 1e-9; v += step) {
      g += `<line x1="${L}" x2="${w - R}" y1="${r1(Y(v))}" y2="${r1(Y(v))}" stroke="#E3E3E3" stroke-width="1"/>`;
      g += `<text x="${L - 8}" y="${r1(Y(v) + 4)}" text-anchor="end" class="adm-ax">${fmtUSD(v)}</text>`;
    }
    const xl = s.map((x, i) => (narrow && i % 2 ? "" : `<text x="${r1(X(i))}" y="${h - 8}" text-anchor="middle" class="adm-ax">${x.label}</text>`)).join("");
    const pts = s.map((x, i) => `${r1(X(i))},${r1(Y(x.saved))}`);
    const area = `M${r1(X(0))},${r1(Y(0))} L${pts.join(" L")} L${r1(X(s.length - 1))},${r1(Y(0))} Z`;
    const py = r1(Y(plan));
    const before = o.compare
      ? `<line x1="${L}" x2="${w - R}" y1="${r1(Y(0)) - 1}" y2="${r1(Y(0)) - 1}" stroke="#8A8A8A" stroke-width="2" stroke-dasharray="2 3"/>` +
        `<text x="${r1((L + w - R) / 2)}" y="${r1(Y(0)) - 7}" text-anchor="middle" class="adm-ax">Before Vybe: $0</text>`
      : "";
    const dots = s.map((x, i) => `<circle cx="${r1(X(i))}" cy="${r1(Y(x.saved))}" r="3" fill="#FFFFFF" stroke="${LINE}" stroke-width="2"/>`).join("");
    const first = s[0], last = s[s.length - 1];
    const total = s.reduce((t, x) => t + x.saved, 0);
    const label = `Line chart: money saved on returns each month, ${first.label} ${first.year} to ${last.label} ${last.year}. ` +
      `It rises from ${fmtUSD(first.saved)} to ${fmtUSD(last.saved)}, ${fmtUSD(total)} in total. ` +
      `A dashed line marks the ${fmtUSD(plan)} monthly Vybe plan, which every month clears.`;
    return `<svg class="adm-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}">` +
      g + xl +
      `<path d="${area}" fill="${LINE}" fill-opacity="0.08" stroke="none"/>` +
      `<line x1="${L}" x2="${w - R}" y1="${py}" y2="${py}" stroke="#6D6D6D" stroke-width="1.5" stroke-dasharray="6 5"/>` +
      `<text x="${L + 6}" y="${r1(py - 6)}" class="adm-ax adm-ax-plan">Plan ${fmtUSD(plan)}/mo</text>` +
      before +
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` +
      dots + `</svg>`;
  }

  function csv(s, d) {
    const rows = [["Month", "Returns avoided", "Saved on returns (USD)", "Vybe plan (USD)", "Net (USD)"]];
    s.forEach((x) => rows.push([`${x.label} ${x.year}`, x.avoided, x.saved, d.planPerMonth, x.saved - d.planPerMonth]));
    const A = s.reduce((t, x) => t + x.avoided, 0), S = s.reduce((t, x) => t + x.saved, 0), P = d.planPerMonth * s.length;
    rows.push(["Total", A, S, P, S - P]);
    return rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
  }

  const NAV = [["home", "Home"], ["orders", "Orders"], ["products", "Products"], ["customers", "Customers"], ["analytics", "Analytics"], ["marketing", "Marketing"]];
  const APP_NAV = [["earnings", "Earnings"], ["fitchecks", "Fit checks"], ["sizecharts", "Size charts"], ["settings", "Settings"]];
  const ICON = {
    home: '<path d="M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1z"/>',
    orders: '<path d="M4 4h12v12H4z"/><path d="M7 8h6M7 11h6"/>',
    products: '<path d="M10 3 17 6.5v7L10 17l-7-3.5v-7z"/><path d="M3 6.5 10 10l7-3.5M10 10v7"/>',
    customers: '<circle cx="10" cy="7" r="3"/><path d="M4 17c.8-3.2 3.2-4.8 6-4.8s5.2 1.6 6 4.8"/>',
    analytics: '<path d="M4 16V9M10 16V4M16 16v-5"/>',
    marketing: '<path d="M4 8v4l9 4V4zM13 7h3v6h-3"/>',
    apps: '<rect x="3.5" y="3.5" width="5" height="5" rx="1"/><rect x="11.5" y="3.5" width="5" height="5" rx="1"/><rect x="3.5" y="11.5" width="5" height="5" rx="1"/><rect x="11.5" y="11.5" width="5" height="5" rx="1"/>',
  };
  const icon = (k) => `<svg class="adm-ic" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[k] || ""}</svg>`;

  // Everything the page shows, computed from DASH. Exposed for tests.
  function model(d, dashMath, now) {
    const m = dashMath(d);
    const s = series(m, now);
    const r = rates(d);
    return { d, m, s, r, ok: checkSeries(s, m), net: m.saved - m.planPerYear };
  }

  function pageHTML(api, o) {
    o = o || {};
    const esc = api.esc, d = api.DASH;
    const M = model(d, api.dashMath, o.now);
    const { m, s, r, net } = M;
    if (!M.ok) console.error("[vybe admin] monthly numbers do not add up to dashMath", s, m);
    const store = String(d.brand || "Store").split(/\s+/)[0];
    const drop = r.before - r.after;
    const cmp = !!o.compare;
    const was = (t) => (cmp ? `<span class="adm-was">Before Vybe: ${t}</span>` : "");
    const metric = (k, v, sub, good, extra) => `<div class="adm-metric"><div class="adm-mk">${k}</div><div class="adm-mv${good ? " pos" : ""}">${v}</div><div class="adm-ms">${sub}</div>${extra || ""}</div>`;
    const steps = [
      `${fmtUSD(d.salesPerYear)} online sales ÷ ${fmtUSD(d.avgOrder)} per order = <b>${fmtN(m.orders)} orders</b>`,
      `${fmtN(m.orders)} orders × ${fmtPct(d.returnRate)} return rate = <b>${fmtN(m.returns)} returns</b>`,
      `${fmtN(m.returns)} returns × ${fmtPct(d.returnCut)} fewer (right size first time) = <b>${fmtN(m.avoided)} returns avoided</b>`,
      `${fmtN(m.avoided)} × ${fmtUSD(d.costPerReturn)} per return = <b class="pos">${fmtUSD(m.saved)} saved</b>`,
      `${fmtN(m.avoided)} × ${fmtUSD(d.avgOrder)} kept = <b class="pos">${fmtUSD(m.salesKept)} in sales kept</b>`,
    ];
    const first = s[0], last = s[s.length - 1];
    const period = `${first.label} ${first.year} – ${last.label} ${last.year}`;
    const salesShort = d.salesPerYear >= 1e6 ? "$" + Math.round(d.salesPerYear / 1e5) / 10 + "M" : fmtUSD(d.salesPerYear);
    return `<div class="adm${cmp ? " cmp" : ""}">
  <header class="adm-top">
    <button type="button" class="adm-back" data-action="dash-back" aria-label="Back to the store">← Store</button>
    <div class="adm-store"><span class="adm-logo" aria-hidden="true">${esc(store.charAt(0))}</span><span>${esc(store)}</span></div>
    <label class="adm-search"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 3.3 3.3"/></svg><input type="search" id="admSearch" placeholder="Search" aria-label="Search the store admin" autocomplete="off"></label>
    <span class="adm-me" aria-hidden="true">${esc(String(d.brand || store).split(/\s+/).map((w) => w.charAt(0)).join("").slice(0, 2).toUpperCase())}</span>
  </header>
  <div class="adm-body">
    <nav class="adm-side" aria-label="Store admin">
      <div class="adm-side-in">
      <ul class="adm-nav adm-nav-store">${NAV.map(([k, l]) => `<li><button type="button" data-action="adm-nav" data-k="${k}">${icon(k)}<span>${l}</span></button></li>`).join("")}</ul>
      <p class="adm-side-h">Apps</p>
      <div class="adm-app">${icon("apps")}<span>Vybe Fit</span></div>
      <ul class="adm-nav adm-sub">${APP_NAV.map(([k, l]) => `<li><button type="button" data-action="adm-nav" data-k="${k}"${k === "earnings" ? ' aria-current="page" class="on"' : ""}><span>${l}</span></button></li>`).join("")}<li class="adm-more"><button type="button" data-action="adm-nav" data-k="more" aria-label="More admin pages"><span>More</span></button></li></ul>
      </div>
    </nav>
    <div class="adm-main">
      <div class="adm-title"><h1>Vybe Fit earnings</h1><span class="adm-badge" title="Made-up numbers for a sample brand">Sample numbers</span></div>
      <div class="adm-chips" role="group" aria-label="Report options">
        <button type="button" class="adm-chip" data-action="adm-range"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="4.5" width="13" height="12" rx="1.5"/><path d="M3.5 8.5h13M7 3v3M13 3v3"/></svg>Last 12 months</button>
        <button type="button" class="adm-chip" data-action="adm-compare" aria-pressed="${cmp}">Compare: before Vybe</button>
        <button type="button" class="adm-chip" data-action="adm-export"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 3v9M6.5 8.5 10 12l3.5-3.5M4 15.5h12"/></svg>Export</button>
      </div>

      <section class="adm-card adm-strip" aria-label="Key numbers, ${esc(period)}">
        ${metric("Returns avoided", fmtN(m.avoided), `${fmtPct(d.returnCut)} fewer size returns`, true, was("0"))}
        ${metric("Saved on returns", fmtUSD(m.saved), `${fmtUSD(d.costPerReturn)} per return`, true, was("$0"))}
        ${metric("Sales kept", fmtUSD(m.salesKept), "Orders that stay sold", true, was("$0"))}
        ${metric("Return rate", r.text, `<span class="adm-down pos" aria-label="down ${fmtPct1(drop).replace("%", "")} points">↓ ${fmtPct1(drop).replace("%", "")} pts</span> from ${r.beforeText}`, false, was(r.beforeText))}
      </section>

      <div class="adm-grid">
        <section class="adm-card adm-chartcard" aria-labelledby="admChartT">
          <div class="adm-card-h"><div><h2 id="admChartT">Money saved on returns</h2><p class="adm-sub-t">${esc(period)} · by month</p></div>
            <div class="adm-total"><span class="pos">${fmtUSD(m.saved)}</span><span class="adm-muted">total</span></div></div>
          <ul class="adm-legend" aria-hidden="true"><li><i class="sw-line"></i>Saved on returns</li><li><i class="sw-plan"></i>Vybe plan, ${fmtUSD(d.planPerMonth)}/mo</li>${cmp ? '<li><i class="sw-before"></i>Before Vybe</li>' : ""}</ul>
          <div class="adm-chart" id="admChart">${chartSVG(s, d, { w: o.chartW || 640, compare: cmp })}</div>
        </section>
        <section class="adm-card adm-pay" aria-labelledby="admPayT">
          <h2 id="admPayT">Payback</h2>
          <dl class="adm-pay-l">
            <div><dt>Saved on returns</dt><dd class="pos">${fmtUSD(m.saved)}</dd></div>
            <div><dt>Vybe plan (${fmtUSD(d.planPerMonth)} × 12)</dt><dd>−${fmtUSD(m.planPerYear)}</dd></div>
            <div class="adm-net"><dt>Net a year</dt><dd class="pos">${fmtUSD(net)}</dd></div>
          </dl>
          <p class="adm-muted adm-pay-n">Return savings alone cover the plan ${m.payback.toFixed(1)}×. Sales kept (${fmtUSD(m.salesKept)}) is revenue, not profit, so it is not counted here.</p>
        </section>
      </div>

      <section class="adm-card adm-tablecard" aria-labelledby="admRunsT">
        <div class="adm-card-h"><div><h2 id="admRunsT">Products that run small</h2><p class="adm-sub-t">Where shoppers size up after a Vybe fit check</p></div></div>
        <table class="adm-table">
          <thead><tr><th scope="col">Product</th><th scope="col" class="adm-c-where">Where it runs small</th><th scope="col" class="adm-num">Sized up</th><th scope="col">Status</th></tr></thead>
          <tbody>${d.runsSmall.map((x) => { const st = statusOf(x.pct); return `<tr>
            <th scope="row"><span class="adm-pname">${esc(x.name)}</span><span class="adm-where-m">${esc(runsSmallText(x.where))}</span></th>
            <td class="adm-c-where">${esc(runsSmallText(x.where))}</td>
            <td class="adm-num">${fmtN(x.pct)}%</td>
            <td><span class="adm-status ${st.cls}">${st.text}</span></td></tr>`; }).join("")}</tbody>
        </table>
      </section>

      <section class="adm-card" aria-labelledby="admHowT">
        <h2 id="admHowT">How these numbers work</h2>
        <ol class="adm-steps">${steps.map((t) => `<li>${t}</li>`).join("")}</ol>
        <p class="adm-muted">Sample numbers for a made-up brand with ${salesShort} a year in online sales.</p>
      </section>

      <h2 class="adm-sec" id="admSizeCharts">Size charts</h2>
      <div class="adm-catslot" id="vyCatSlot"></div>
    </div>
  </div>
</div>`;
  }

  /* ---------- browser glue ---------- */
  const ui = { compare: false };
  let ro = null;

  function download(name, text) {
    const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.style.display = "none";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  function drawChart(api) {
    const box = document.getElementById("admChart");
    if (!box) return;
    const w = Math.round(box.clientWidth);
    if (!w || Math.abs(w - (+box.dataset.w || 0)) < 4) return;
    box.dataset.w = String(w);
    const d = api.DASH, m = api.dashMath(d);
    box.innerHTML = chartSVG(series(m), d, { w, compare: ui.compare });
  }

  function render(api) {
    const host = document.querySelector((Vy.ANCHORS && Vy.ANCHORS.dashBody) || "#dashBody");
    if (!host) return;
    host.classList.add("adm-host");
    host.innerHTML = pageHTML(api, { compare: ui.compare });
    drawChart(api);
    if (ro) ro.disconnect();
    const box = document.getElementById("admChart");
    if (G.ResizeObserver && box) {
      ro = new G.ResizeObserver(() => G.requestAnimationFrame(() => drawChart(api)));
      ro.observe(box);
    }
  }

  Vy.admin = { MONTH_SHAPE, LINE, GOOD, spread, monthLabels, series, checkSeries, rates, runsSmallText, statusOf, chartSVG, csv, model, pageHTML, fmtUSD, fmtN };

  const W = (Vy.wrapImpl = Vy.wrapImpl || {});
  W.renderDash = (orig) => function () {
    const api = Vy.api;
    if (!api || typeof document === "undefined") return orig.apply(this, arguments);
    try { render(api); } catch (e) { console.error("[vybe admin] render failed", e); return orig.apply(this, arguments); }
  };

  if (Vy.onBoot) Vy.onBoot((api) => {
    const soon = "Sample admin: only Earnings is live";
    Object.assign(api.A, {
      "adm-nav": (el) => {
        const k = el && el.dataset && el.dataset.k;
        if (k === "earnings") { const sc = document.getElementById("screen-dash"); if (sc) sc.scrollTop = 0; return; }
        if (k === "sizecharts") {
          const sec = document.getElementById("admSizeCharts");
          if (sec) sec.scrollIntoView({ behavior: api.reduceMotion ? "auto" : "smooth", block: "start" });
          if (api.A["cat-import"]) api.A["cat-import"]();
          return;
        }
        api.toast(soon);
      },
      "adm-range": () => api.toast("Sample data covers the last 12 months only"),
      "adm-compare": () => { ui.compare = !ui.compare; api.renderAll(); },
      "adm-export": () => {
        const d = api.DASH;
        download(String(d.brand || "store").toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-vybe-earnings.csv", csv(series(api.dashMath(d)), d));
        api.toast("Exported monthly earnings (CSV)");
      },
    });
    if (typeof document !== "undefined") {
      document.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.target && e.target.id === "admSearch") { e.preventDefault(); api.toast(soon); }
      });
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
