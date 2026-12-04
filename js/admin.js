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
  const APP_NAV = [["install", "Install"], ["earnings", "Earnings"], ["returns", "Returns"], ["fitchecks", "Fit checks"], ["sizecharts", "Size charts"], ["settings", "Settings"]];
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

  const SECTIONS = ["install", "earnings", "returns", "fitchecks", "sizecharts"];
  const check = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 10.5 3.2 3L15 6.5"/></svg>';

  // Install: a Shopify app flow in four steps, plus a one-line script for any other site. Demo only, nothing connects.
  const INSTALL_STEPS = [
    ["Find Vybe Fit", "In the Shopify App Store"],
    ["Approve access", "Products, orders and returns"],
    ["Place the button", "On every product page, no code"],
    ["You're live", "Shoppers can find their size"],
  ];
  function installHTML(api, o) {
    const esc = api.esc, d = api.DASH;
    const st = Math.max(0, Math.min(4, +o.install || 0)); // steps finished
    const store = String(d.brand || "Store");
    const pos = o.placement === "cart" ? "cart" : "sizes";
    const stepper = `<ol class="ins-steps" aria-label="Install steps">${INSTALL_STEPS.map(([t, s], i) => {
      const cls = i < st ? "done" : i === st ? "now" : "";
      return `<li class="${cls}"${i === st ? ' aria-current="step"' : ""}><span class="ins-n">${i < st ? check : i + 1}</span><span><b>${t}</b><small>${s}</small></span></li>`;
    }).join("")}</ol>`;
    let body = "";
    if (st === 0) body = `
      <div class="ins-listing">
        <span class="ins-icon" aria-hidden="true">V</span>
        <div class="ins-l-main"><p class="adm-sub-t">Shopify App Store · Apparel</p><h2>Vybe Fit: size and fit for clothing</h2>
          <p>Shoppers scan once and get their size on every product, with a 3D preview and a plain reason. Cut size returns.</p>
          <ul class="ins-facts"><li><b>Free</b> to install</li><li>Plans from <b>$99/mo</b></li><li>Works with any Online Store 2.0 theme</li></ul></div>
        <button type="button" class="adm-btn primary" data-action="ins-next">Add app</button>
      </div>`;
    else if (st === 1) body = `
      <div class="ins-card"><h2>Vybe Fit wants to:</h2>
        <ul class="ins-perms">
          <li>${check}<span><b>Read products and variants</b><small>To match each size to your size chart</small></span></li>
          <li>${check}<span><b>Read orders and returns</b><small>To count the size returns Vybe avoids</small></span></li>
          <li>${check}<span><b>Add an app block to your theme</b><small>The "Find my size" button on product pages</small></span></li>
        </ul>
        <p class="ins-privacy">Shopper photos never reach your store or Vybe's servers. Only measurements are shared, and only when the shopper says yes.</p>
        <div class="ins-acts"><button type="button" class="adm-btn" data-action="ins-back">Back</button><button type="button" class="adm-btn primary" data-action="ins-next">Install app</button></div>
      </div>`;
    else if (st === 2) body = `
      <div class="ins-card"><h2>Where should the button go?</h2><p class="adm-muted">Theme editor · Product page. Drag it anywhere later.</p>
        <div class="ins-place" role="group" aria-label="Button placement">
          <button type="button" class="adm-chip" data-action="ins-place" data-p="sizes" aria-pressed="${pos === "sizes"}">Under the size picker</button>
          <button type="button" class="adm-chip" data-action="ins-place" data-p="cart" aria-pressed="${pos === "cart"}">Under Add to bag</button></div>
        <div class="ins-pdp" aria-label="Preview of your product page">
          <div class="ins-pdp-img" aria-hidden="true"></div>
          <div class="ins-pdp-info"><span class="ins-ln w60"></span><span class="ins-ln w30"></span>
            <div class="ins-sz"><i>28</i><i>30</i><i>32</i><i>34</i></div>
            ${pos === "sizes" ? '<span class="ins-vybe">Find my size with Vybe</span>' : ""}
            <span class="ins-add">Add to bag</span>
            ${pos === "cart" ? '<span class="ins-vybe">Find my size with Vybe</span>' : ""}</div>
        </div>
        <div class="ins-acts"><button type="button" class="adm-btn" data-action="ins-back">Back</button><button type="button" class="adm-btn primary" data-action="ins-next">Save and publish</button></div>
      </div>`;
    else body = `
      <div class="ins-card ins-live"><h2>${check} Vybe Fit is live on ${esc(store)}</h2>
        <ul class="ins-perms">
          <li>${check}<span><b>Button on 3 of 3 product pages</b><small>Straight Leg Jean, Wrap Midi Dress, Heavyweight Hoodie</small></span></li>
          <li>${check}<span><b>Sizes matched for 3 products</b><small>From sample charts. Add your own under Size charts</small></span></li>
          <li>${check}<span><b>Return tracking on</b><small>Your savings show up under Earnings and Returns</small></span></li>
        </ul>
        <div class="ins-acts"><button type="button" class="adm-btn" data-action="adm-nav" data-k="sizecharts">Import size charts</button><button type="button" class="adm-btn primary" data-action="ins-preview">See what shoppers see</button></div>
      </div>`;
    return `
      <div class="adm-title"><h1>Add Vybe Fit to your store</h1><span class="adm-badge" title="Nothing is connected in this demo">Demo install</span></div>
      <p class="adm-lead">About 5 minutes. No code, no developer.</p>
      ${stepper}
      ${body}
      <section class="adm-card ins-other" aria-labelledby="insOtherT">
        <h2 id="insOtherT">Not on Shopify?</h2>
        <p class="adm-muted">Any website can add Vybe with one line before <code>&lt;/body&gt;</code>. WooCommerce and BigCommerce apps are next.</p>
        <pre class="ins-code"><code>&lt;script src="https://cdn.vybe.example/fit.js" data-store="${esc(store.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}" defer&gt;&lt;/script&gt;</code></pre>
      </section>
      <div id="vyCatSlot" hidden></div>`;
  }

  // Why items come back, before and with Vybe. Only size returns go down; they drop by exactly m.avoided.
  const REASONS = [["Too small", 0.34, true], ["Too big", 0.26, true], ["Didn't like the style", 0.22, false], ["Damaged or other", 0.18, false]];
  function returnReasons(m) {
    const before = spread(m.returns, REASONS.map((r) => r[1]));
    const sizeIdx = REASONS.map((r, i) => (r[2] ? i : -1)).filter((i) => i >= 0);
    const cut = spread(m.avoided, sizeIdx.map((i) => before[i]));
    return REASONS.map((r, i) => {
      const k = sizeIdx.indexOf(i);
      return { name: r[0], size: r[2], before: before[i], after: before[i] - (k >= 0 ? cut[k] : 0) };
    });
  }
  function returnsHTML(api, M, o) {
    const { d, m, s, r } = M;
    const rows = returnReasons(m);
    const max = Math.max(...rows.map((x) => x.before), 1);
    const perMonth = spread(m.returns, s.map(() => 1));
    const bmax = Math.max(...perMonth, 1);
    const after = m.returns - m.avoided;
    const bars = s.map((x, i) => {
      const b = perMonth[i], a = b - x.avoided;
      return `<li title="${x.label}: ${fmtN(b)} before, ${fmtN(a)} with Vybe"><span class="rt-col"><i class="rt-b" style="height:${(b / bmax) * 100}%"></i><i class="rt-a" style="height:${(a / bmax) * 100}%"></i></span><span class="rt-m">${x.label}</span></li>`;
    }).join("");
    return `
      <div class="adm-title"><h1>Returns</h1><span class="adm-badge" title="Made-up numbers for a sample brand">Sample numbers</span></div>
      <section class="adm-card adm-strip" aria-label="Returns, last 12 months">
        <div class="adm-metric"><div class="adm-mk">Returns before Vybe</div><div class="adm-mv">${fmtN(m.returns)}</div><div class="adm-ms">${r.beforeText} of ${fmtN(m.orders)} orders</div></div>
        <div class="adm-metric"><div class="adm-mk">Returns with Vybe</div><div class="adm-mv pos">${fmtN(after)}</div><div class="adm-ms">${r.text} return rate</div></div>
        <div class="adm-metric"><div class="adm-mk">Returns avoided</div><div class="adm-mv pos">${fmtN(m.avoided)}</div><div class="adm-ms">All of them size returns</div></div>
        <div class="adm-metric"><div class="adm-mk">Cost per return</div><div class="adm-mv">${fmtUSD(d.costPerReturn)}</div><div class="adm-ms">Shipping, handling, resale loss</div></div>
      </section>
      <div class="adm-grid rt-grid">
        <section class="adm-card" aria-labelledby="rtWhyT">
          <div class="adm-card-h"><div><h2 id="rtWhyT">Why items come back</h2><p class="adm-sub-t">${fmtN(m.returns)} returns a year · grey before, blue with Vybe</p></div></div>
          <ul class="rt-why">${rows.map((x) => `<li><div class="rt-why-h"><b>${x.name}</b>${x.size ? '<span class="adm-status good">Size</span>' : ""}<span class="rt-why-n">${fmtN(x.before)}${x.after !== x.before ? ` → <b class="pos">${fmtN(x.after)}</b>` : ""}</span></div>
            <div class="rt-why-bar" role="img" aria-label="${x.name}: ${fmtN(x.before)} before, ${fmtN(x.after)} with Vybe"><i class="rt-b" style="width:${(x.before / max) * 100}%"></i><i class="rt-a" style="width:${(x.after / max) * 100}%"></i></div></li>`).join("")}</ul>
          <p class="adm-muted">${Math.round((REASONS.filter((x) => x[2]).reduce((t, x) => t + x[1], 0)) * 100)}% of clothing returns are about size. That is the part Vybe goes after.</p>
        </section>
        <section class="adm-card" aria-labelledby="rtMonT">
          <div class="adm-card-h"><div><h2 id="rtMonT">Returns by month</h2><p class="adm-sub-t">Before Vybe vs with Vybe</p></div></div>
          <ol class="rt-bars" aria-label="Returns each month, before and with Vybe">${bars}</ol>
          <ul class="adm-legend"><li><i class="rt-sw b"></i>Before Vybe</li><li><i class="rt-sw a"></i>With Vybe</li></ul>
        </section>
      </div>
      <div id="vyCatSlot" hidden></div>`;
  }
  function sizeChartsHTML(api) {
    return `
      <div class="adm-title"><h1>Size charts</h1><span class="adm-badge" title="Nothing you upload leaves this page">Stays in your browser</span></div>
      <p class="adm-lead">Use the size chart you already have. Upload a CSV or Excel file, paste from Google Sheets, or drop in a factory tech pack. Vybe reads it, even a messy one, and matches every size. Tap <b>Import size chart</b>, then try a sample file.</p>
      <div class="adm-catslot" id="vyCatSlot"></div>`;
  }

  function pageHTML(api, o) {
    o = o || {};
    const section = SECTIONS.includes(o.section) ? o.section : "earnings";
    const navOn = section === "fitchecks" ? "fitchecks" : section;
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
      <ul class="adm-nav adm-sub">${APP_NAV.map(([k, l]) => `<li><button type="button" data-action="adm-nav" data-k="${k}"${k === navOn ? ' aria-current="page" class="on"' : ""}><span>${l}</span></button></li>`).join("")}<li class="adm-more"><button type="button" data-action="adm-nav" data-k="more" aria-label="More admin pages"><span>More</span></button></li></ul>
      </div>
    </nav>
    <div class="adm-main">${section === "install" ? installHTML(api, o) : section === "returns" ? returnsHTML(api, M, o) : section === "sizecharts" ? sizeChartsHTML(api) : `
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
      <div class="adm-catslot" id="vyCatSlot"></div>`}
    </div>
  </div>
</div>`;
  }

  /* ---------- browser glue ---------- */
  const ui = { compare: false, section: "earnings", install: 0, placement: "sizes" };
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
    host.innerHTML = pageHTML(api, { compare: ui.compare, section: ui.section, install: ui.install, placement: ui.placement });
    drawChart(api);
    if (ro) ro.disconnect();
    const box = document.getElementById("admChart");
    if (G.ResizeObserver && box) {
      ro = new G.ResizeObserver(() => G.requestAnimationFrame(() => drawChart(api)));
      ro.observe(box);
    }
  }

  Vy.admin = { setSection: (k) => { if (SECTIONS.includes(k)) ui.section = k; }, resetUI: () => { ui.compare = false; ui.section = "earnings"; ui.install = 0; ui.placement = "sizes"; }, ui, SECTIONS, returnReasons, installHTML, returnsHTML, MONTH_SHAPE, LINE, GOOD, spread, monthLabels, series, checkSeries, rates, runsSmallText, statusOf, chartSVG, csv, model, pageHTML, fmtUSD, fmtN };

  const W = (Vy.wrapImpl = Vy.wrapImpl || {});
  W.renderDash = (orig) => function () {
    const api = Vy.api;
    if (!api || typeof document === "undefined") return orig.apply(this, arguments);
    try { render(api); } catch (e) { console.error("[vybe admin] render failed", e); return orig.apply(this, arguments); }
  };

  if (Vy.onBoot) Vy.onBoot((api) => {
    const soon = "Not part of this demo";
    const top = () => { const sc = document.getElementById("screen-dash"); if (sc) sc.scrollTop = 0; };
    const step = { install: 1, sizecharts: 2, returns: 4, earnings: 5 };
    const go = (k) => { ui.section = k; if (step[k]) api.state.activeStep = step[k]; api.renderAll(); top(); };
    Object.assign(api.A, {
      "adm-nav": (el) => {
        const k = el && el.dataset && el.dataset.k;
        if (k === "install" || k === "earnings" || k === "returns" || k === "sizecharts") { go(k); return; }
        if (k === "fitchecks") {
          go("earnings");
          const t = document.getElementById("admRunsT");
          if (t) t.scrollIntoView({ behavior: api.reduceMotion ? "auto" : "smooth", block: "start" });
          return;
        }
        api.toast(soon);
      },
      "ins-next": () => { ui.install = Math.min(3, ui.install + 1); api.renderAll(); top(); if (ui.install === 3) api.toast("Installed. The button is live on your product pages"); },
      "ins-back": () => { ui.install = Math.max(0, ui.install - 1); api.renderAll(); top(); },
      "ins-place": (el) => { ui.placement = el && el.dataset && el.dataset.p === "cart" ? "cart" : "sizes"; api.renderAll(); },
      "ins-preview": () => api.goStep(3),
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
