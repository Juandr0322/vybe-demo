/* Vybe techpack: reads the measurement page of a tech pack (points of measure down the side, sizes across the top)
   and turns it into the importer's long table (one row per size), so buildProducts and the column check are reused.
   See docs/plans/catalog-v2.md, Part 3. Classic script, loaded after catalog-import.js. Pure: no DOM, nothing runs at load. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});

  // Points of measure -> fields. Ordered, first match wins; null = known but not used (listed as ignored, never mapped by code).
  const POM_SYN = [
    [/\b(sleeve|leg|hem|cuff|bicep|neck|armhole)s?\s+(opening|width|drop|depth)\b|\bbiceps?\b|\bcuffs?\b|\bknee\b|\bthigh\b|\bback rise\b|\bwaist\w*\s*\(?\s*(extended|stretched)|\bwaistband\b|\bneck|\bcollar|\bpocket|\bzip|\bfly\b|\byoke|\bplacket|\bshoulder\s*(width|slope|seam|to shoulder)|\bacross (shoulder|back)/, null],
    [/\bchest\b|\bbust\b|pit to pit/, 'chest'],
    [/\bhips?\b|\bseat\b/, 'hip'],
    [/\bwaist\b/, 'waist'],
    [/\binseam\b|\binside leg\b|\binner leg\b/, 'inseam'],
    [/\bfront rise\b|^rise\b/, 'rise'],
    [/\bsleeve\b/, 'sleeve'],
    [/\b(body|back|front|cb|center back|centre back|garment|total)\s+length\b|\blength\b.*\bhps\b|\bhps\b.*\blength\b/, 'body'],
    [/shoulder|armhole|across|sweep|\bhem\b|\brise\b|\bneck\b|\bleg\b|\bopening\b/, null],
  ];
  // Fallback only, when the description says nothing we know. Codes differ by factory, so the preview labels these "(by code)".
  const CODE_SYN = { A: 'chest', B: 'waist', C: 'hip', D: 'inseam', E: 'rise', F: 'sleeve', G: 'body' };
  const CIRC = ['chest', 'waist', 'hip'];
  const ORDER = ['chest', 'waist', 'hip', 'inseam', 'rise', 'sleeve', 'body'];
  const LABEL = { chest: 'Chest', waist: 'Waist', hip: 'Hips', inseam: 'Inseam', rise: 'Rise', sleeve: 'Sleeve', body: 'Body length' };

  const str = (v) => String(v == null ? '' : v).trim();
  const isHalf = (desc) => /^\s*(1\/2|½|half)(?![a-z])/i.test(desc) || /\bwidth\b|\bacross\b|\bflat\b|pit to pit/i.test(desc);

  // {field, byCode, known}: field null = ignored.
  function mapPom(desc, code) {
    const s = str(desc).toLowerCase();
    if (s) for (const [re, f] of POM_SYN) if (re.test(s)) return { field: f, byCode: false, known: true };
    const c = str(code).toUpperCase();
    if (CODE_SYN[c]) return { field: CODE_SYN[c], byCode: true, known: false };
    return { field: null, byCode: false, known: false };
  }

  // "21", "21.5", "21,5", "21 1/2", "21-1/2", "21½", "1/2", "+/- 1/4", "±0.5" -> number, else null.
  const VULGAR = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875, '⅓': 1 / 3, '⅔': 2 / 3 };
  function parseVal(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = str(v).replace(/^(\+\s*\/\s*-|±|\+-)\s*/, '').replace(/\s*(cm|in|inch|inches|")$/i, '').trim();
    if (!s) return null;
    let sign = 1;
    if (/^[-+]/.test(s) && !/^[-+]\s*$/.test(s)) { if (s[0] === '-') sign = -1; s = s.slice(1).trim(); }
    let m = /^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅛⅜⅝⅞⅓⅔])$/.exec(s);
    if (m) return sign * ((m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + VULGAR[m[2]]);
    m = /^(?:(\d+)(?:\s+|\s*-\s*))?(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m && +m[3]) return sign * ((m[1] ? +m[1] : 0) + m[2] / m[3]);
    m = /^\d+(?:[.,]\d+)?$/.exec(s);
    return m ? sign * parseFloat(s.replace(',', '.')) : null;
  }

  // A size label in a header cell: "M", "XL", "32", "32 base", "32 (sample)". Returns {label, base} or null.
  const LETTERS = /^(x{0,4}s|m|x{0,5}l|\d?x[sl]|small|medium|large|one size|os)$/i;
  function sizeCell(cell) {
    let s = str(cell), base = false;
    const m = /^(.*?)\s*[([]?\s*\b(base|sample|bs)\b\s*(size)?\s*[)\]]?\s*$/i.exec(s) || /^(?:base|sample)\s*(?:size)?\s*[:\-]?\s*(.+)$/i.exec(s);
    if (m && m[1]) { s = m[1].trim(); base = true; }
    if (LETTERS.test(s)) return { label: s.toUpperCase(), base };
    if (/^\d{1,2}(\.5)?$/.test(s) && +s <= 60) return { label: s, base };
    return null;
  }

  // Lines above the table: "Key: value" in one cell, or key and value in neighbouring cells.
  const HEAD_KEYS = [
    ['styleName', /style name|product name|^name$|^product$|^description$|^style description$/],
    ['style', /^style\b|^sku$|article|^item (no|number|#)/],
    ['season', /season/], ['brand', /^brand|^vendor/], ['color', /^colou?r/], ['price', /price|msrp|^rrp/],
    ['content', /composition|content/], ['material', /fabric|material/],
    ['fit', /^fit/], ['category', /category|product type|^type$|garment/],
    ['base', /base|sample size/], ['units', /^units?\b|unit of measure|^uom$/],
  ];
  function headerLines(rows) {
    const info = {};
    const put = (k, v) => {
      const key = str(k).toLowerCase().replace(/[:\s]+$/, ''), val = str(v);
      if (!key || !val) return;
      for (const [f, re] of HEAD_KEYS) if (re.test(key)) { if (info[f] == null) info[f] = val; return; }
    };
    rows.forEach((r) => {
      const cells = r.map(str).filter(Boolean);
      cells.forEach((c) => {
        const u = /\b(?:all )?measurements?\b.*\bin\s+(cm|centimet\w*|inch\w*)/i.exec(c);
        if (u && !info.units) info.units = u[1];
      });
      if (cells.length === 1 || (cells.length && /:\s*\S/.test(cells[0]))) {
        const m = /^([^:]+):\s*(.+)$/.exec(cells[0]);
        if (m) put(m[1], m[2]);
        if (cells.length === 1) return;
      }
      for (let i = 0; i + 1 < cells.length; i += 2) put(cells[i], cells[i + 1]);
    });
    if (info.units) info.units = /cm|centi/i.test(info.units) ? 'cm' : /in/i.test(info.units) ? 'in' : null;
    return info;
  }

  const r4 = (x) => Math.round(x * 10000) / 10000;
  const fmtNum = (x) => String(r4(x));

  // rows: string[][] (header row included). Returns null for a regular chart, else
  // {table, mapping, info}: table/mapping go to buildProducts; info is the preview data.
  function detect(rows, opt) {
    const C = Vy.catalog;
    if (!C || !Array.isArray(rows) || !rows.length) return null;
    const R = rows.map((r) => (r || []).map(str));
    if (C.autoMap(R[0]).some((m) => m.field === 'size')) return null; // a regular chart wins
    for (let h = 0; h < Math.min(30, R.length); h++) {
      const head = R[h];
      const sizeCols = [];
      head.forEach((c, j) => { const s = sizeCell(c); if (s) sizeCols.push({ j, label: s.label, base: s.base }); });
      if (sizeCols.length < 3 || C.autoMap(head).some((m) => m.field === 'size')) continue;
      const res = readTable(R, h, sizeCols, opt || {});
      if (res) return res;
    }
    return null;
  }

  function readTable(R, h, sizeCols, opt) {
    const C = Vy.catalog;
    const head = R[h], below = R.slice(h + 1);
    const isSize = new Set(sizeCols.map((s) => s.j));
    let gc = -1, tc = -1, cc = -1, dc = -1;
    head.forEach((c, j) => {
      if (isSize.has(j) || !c) return;
      const s = c.toLowerCase();
      if (gc < 0 && /grade|per size|increment/.test(s)) gc = j;
      else if (tc < 0 && /\btol|±|^\+\s*\/\s*-$/.test(s)) tc = j;
      else if (cc < 0 && /\bcode\b|^pom\s*(#|no\.?|code)$|^ref\.?$|^#$|^id$/.test(s)) cc = j;
      else if (dc < 0 && /\bpom\b|point|description|measurement|^name$/.test(s)) dc = j;
    });
    const free = head.map((_, j) => j).filter((j) => !isSize.has(j) && ![gc, tc, cc, dc].includes(j));
    if (cc < 0) cc = free.find((j) => { const v = below.map((r) => r[j]).filter(Boolean); return v.length >= 2 && v.filter((x) => /^[A-Z]{1,2}\d{0,2}$/.test(x)).length >= v.length * 0.6; }) ?? -1;
    if (dc < 0) dc = free.find((j) => j !== cc && below.some((r) => r[j] && parseVal(r[j]) == null)) ?? -1;
    if (dc < 0 && cc < 0) return null;

    const poms = [];
    below.forEach((r) => {
      const desc = dc >= 0 ? r[dc] : '', code = cc >= 0 ? r[cc] : '';
      if (!desc && !code) return;
      const vals = sizeCols.map((s) => parseVal(r[s.j]));
      const grade = gc >= 0 ? parseVal(r[gc]) : null;
      if (vals.every((v) => v == null)) return; // a note or a second header, not a measurement
      poms.push(Object.assign({ desc, code, vals, grade, tol: tc >= 0 ? parseVal(r[tc]) : null, tolText: tc >= 0 ? r[tc] : '' }, mapPom(desc, code)));
    });
    if (poms.filter((p) => p.field).length < 2) return null;

    const info = headerLines(R.slice(0, h));
    // Base size: header line, else the column marked base/sample, else the column with the most numbers.
    let b = -1;
    if (info.base) { const want = (sizeCell(info.base) || { label: str(info.base).toUpperCase() }).label; b = sizeCols.findIndex((s) => s.label === want); }
    if (b < 0) b = sizeCols.findIndex((s) => s.base);
    if (b < 0) {
      let best = -1;
      sizeCols.forEach((s, k) => { const n = poms.filter((p) => p.vals[k] != null).length; if (n > best) { best = n; b = k; } });
    }
    const baseLabel = sizeCols[b].label;

    // Grading: empty cells = base + steps × grade. Filled cells always win.
    const graded = new Set();
    poms.forEach((p) => {
      p.base = p.vals[b];
      if (p.grade == null || p.base == null) return;
      p.vals = p.vals.map((v, k) => { if (v != null) return v; graded.add(sizeCols[k].label); return r4(p.base + (k - b) * p.grade); });
    });

    // Units: header line, a unit in the size header row, else the size of the numbers (cm when anything is over 55).
    let unit = info.units || (head.some((c) => /\bcm\b|centimet/i.test(c)) ? 'cm' : head.some((c) => /\binch|\(in\)/i.test(c)) ? 'in' : null);
    if (!unit) {
      const all = []; poms.forEach((p) => { if (p.field) p.vals.forEach((v) => { if (v != null) all.push(v); }); });
      unit = all.length && Math.max.apply(null, all) > 55 ? 'cm' : 'in';
    }

    const used = {}, ignored = [], notes = [];
    poms.forEach((p) => {
      if (!p.field) { ignored.push({ desc: p.desc || p.code, code: p.code, why: p.known ? 'not used for sizing' : 'not recognised' }); return; }
      if (used[p.field]) { ignored.push({ desc: p.desc || p.code, code: p.code, why: `${LABEL[p.field].toLowerCase()} is already read from ${used[p.field].desc || used[p.field].code}` }); p.field = null; return; }
      used[p.field] = p;
      p.half = CIRC.includes(p.field) && isHalf(p.desc);
      // User decision: a waist under 22 in (56 cm) without a half marker is a half measurement.
      const ref = p.base != null ? p.base : p.vals.find((v) => v != null);
      if (p.field === 'waist' && !p.half && ref != null && ref < (unit === 'cm' ? 56 : 22)) {
        p.half = true; p.halfAssumed = true;
        notes.push(`${p.desc || 'Waist'} is ${fmtNum(ref)} ${unit}, too small for a full waist, so it was read as half the waist and doubled.`);
      }
    });
    const fields = ORDER.filter((f) => used[f]);

    const name = info.styleName || info.style || 'Tech pack style';
    let category = info.category || '';
    if (!category && C.mapSub(name) === undefined) category = used.chest ? (used.sleeve ? 'shirt' : 'tee') : used.inseam || used.rise ? 'trousers' : '';
    const HEAD = ['Product', 'Style', 'Category', 'Size'].concat(fields.map((f) => LABEL[f] + ' (' + unit + ')'), ['Material', 'Content', 'Fit', 'Color', 'Price', 'Brand', 'Measured']);
    const FIELDS = ['name', 'handle', 'category', 'size'].concat(fields, ['material', 'content', 'fit', 'color', 'price', 'brand', 'measured']);
    const out = [], lines = [], empty = [];
    sizeCols.forEach((s, k) => {
      const vals = fields.map((f) => {
        const v = used[f].vals[k];
        if (v == null) return '';
        return fmtNum(CIRC.includes(f) && !used[f].half ? v / 2 : v); // every circumference goes in as a flat (half) value
      });
      if (vals.every((v) => v === '')) { empty.push(s.label); return; }
      out.push([name, info.style || '', category, s.label].concat(vals, [info.material || '', info.content || '', info.fit || '', info.color || '', info.price || '', info.brand || '', 'flat']));
      lines.push('Size ' + s.label);
    });
    if (empty.length) notes.push(`No measurements for size${empty.length > 1 ? 's' : ''} ${empty.join(', ')}, so ${empty.length > 1 ? 'they were' : 'it was'} left out.`);
    const mapping = HEAD.map((hd, i) => ({ header: hd, field: FIELDS[i], unit: ORDER.includes(FIELDS[i]) ? unit : null }));
    const fit = C.mapFit(info.fit) || 'regular';
    const ease = (C.FIT_EASE_IN || {})[fit] || 3;
    return {
      table: { header: HEAD, rows: out, lines, comments: [] },
      mapping,
      info: {
        name, style: info.style || '', season: info.season || '', material: info.material || '', content: info.content || '', fit: info.fit || '', category,
        base: baseLabel, unit, sizes: sizeCols.map((s) => s.label),
        poms: poms.filter((p) => p.field).map((p) => ({ desc: p.desc, code: p.code, field: p.field, label: LABEL[p.field], byCode: p.byCode, half: p.half, halfAssumed: !!p.halfAssumed,
          base: p.base, tol: p.tol, tolText: p.tolText, grade: p.grade })),
        ignored, graded: sizeCols.map((s) => s.label).filter((l) => graded.has(l)), notes,
        garmentNote: `Tech packs measure the garment. Half measurements were doubled and ${ease} in of fit ease taken off (${fit} fit) to estimate body sizes.`,
      },
    };
  }

  // Rows whose first cells name a point of measure we map: a hint that a sheet is a tech pack's measurement page.
  function pomHits(rows) {
    let n = 0;
    (rows || []).slice(0, 60).forEach((r) => {
      const cells = (r || []).slice(0, 3).map(str).filter((c) => c && parseVal(c) == null);
      if (cells.some((c) => mapPom(c).field && mapPom(c).known)) n++;
    });
    return n;
  }

  Vy.techpack = { POM_SYN, CODE_SYN, mapPom, parseVal, sizeCell, headerLines, detect, pomHits, isHalf };
})(typeof window !== 'undefined' ? window : globalThis);
