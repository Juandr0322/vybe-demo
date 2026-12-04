/* Vybe catalog import (workstream C): brands import size charts from CSV, pasted cells or a Google Sheets link.
   Classic script (no modules) so it works from file://. Nothing touches the DOM or storage at load time.
   Vybe.catalog holds a pure core (parseDelimited, autoMap, buildProducts, exportCSV) that tests run in Node,
   plus the UI glue that registers with Vybe.onBoot / Vybe.onRender. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});

  /* ================= pure core ================= */

  const r1 = (x) => Math.round(x * 10) / 10;
  const CM = 2.54;
  const MEAS_DIMS = ['chest', 'waist', 'hip'];
  // Garment lengths (optional): stored per size in cm as p.lengths[size] = {rise, sleeve, body}.
  const LEN_DIMS = ['rise', 'sleeve', 'body'];
  const ALL_DIMS = ['chest', 'waist', 'hip', 'inseam'].concat(LEN_DIMS);
  const DIM_LABEL = { chest: 'Chest', waist: 'Waist', hip: 'Hips', inseam: 'Inseam', rise: 'Rise', sleeve: 'Sleeve', body: 'Body length' };
  const FIT_EASE_IN = { slim: 1.5, regular: 3, relaxed: 5 };
  // Plausible BODY measurements in inches (inseam is the garment's inside leg).
  const PLAUSIBLE = { chest: [24, 64], waist: [18, 60], hip: [26, 66], inseam: [20, 40] };
  // Plausible garment lengths in inches (rise: crotch to waistband; sleeve: shoulder or centre back to cuff; body: HPS to hem).
  const PLAUSIBLE_LEN = { rise: [5, 18], sleeve: [3, 40], body: [12, 62] };
  // Without a unit in the header, a length column follows the other measurement columns' unit; else the size of the numbers.
  const LEN_LINE = { rise: 18, sleeve: 40, body: 45 };

  /* ---------- reading delimited text ---------- */
  function countOutsideQuotes(line, ch) {
    let n = 0, q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') q = !q;
      else if (!q && c === ch) n++;
    }
    return n;
  }

  // Returns {delimiter, header, rows, lines, comments}. rows are data rows (string arrays, padded to the header),
  // lines are their 1-based line numbers in the source, comments are lines that start with '#'.
  function parseDelimited(text) {
    let s = String(text == null ? '' : text);
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    let delimiter = null;
    let startLine = 1;
    const sep = /^sep=(.)\r?\n/i.exec(s);
    if (sep) { delimiter = sep[1]; s = s.slice(sep[0].length); startLine = 2; }
    if (!delimiter) {
      // Look at the first line that is neither empty nor a comment.
      const first = s.split(/\r\n|\n|\r/).find((l) => l.trim() && !/^\s*#/.test(l)) || '';
      const counts = [['\t', countOutsideQuotes(first, '\t')], [',', countOutsideQuotes(first, ',')], [';', countOutsideQuotes(first, ';')]];
      counts.sort((a, b) => b[1] - a[1]);
      delimiter = counts[0][1] > 0 ? counts[0][0] : ',';
    }
    const raw = []; // {cells, line, quotedFirst}
    let cells = [], cell = '', q = false, line = startLine, rowLine = startLine, quotedFirst = false, cellQuoted = false;
    const endCell = () => { if (cells.length === 0) quotedFirst = cellQuoted; cells.push(cell); cell = ''; cellQuoted = false; };
    const endRow = () => { endCell(); raw.push({ cells, line: rowLine, quotedFirst }); cells = []; quotedFirst = false; };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === '"') {
          if (s[i + 1] === '"') { cell += '"'; i++; } else q = false;
        } else {
          if (c === '\n' || (c === '\r' && s[i + 1] !== '\n')) line++;
          cell += c;
        }
        continue;
      }
      if (c === '"' && cell.trim() === '') { q = true; cellQuoted = true; cell = ''; continue; }
      if (c === delimiter) { endCell(); continue; }
      if (c === '\r' || c === '\n') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        endRow(); line++; rowLine = line; continue;
      }
      cell += c;
    }
    if (cell !== '' || cells.length) endRow();
    const comments = [];
    const kept = [];
    raw.forEach((r) => {
      const cs = r.cells.map((x) => x.trim());
      if (!r.quotedFirst && cs[0] && cs[0].charAt(0) === '#') {
        comments.push(r.cells.join(delimiter === '\t' ? ' ' : delimiter + ' ').replace(/^\s*#+\s*/, '').replace(/[,;\s]+$/, '').trim());
        return;
      }
      if (cs.every((x) => x === '')) return;
      kept.push({ cells: cs, line: r.line });
    });
    const head = kept.shift();
    const header = head ? head.cells : [];
    const width = Math.max(header.length, ...kept.map((r) => r.cells.length), 0);
    while (header.length < width) header.push('');
    const rows = kept.map((r) => { const c = r.cells.slice(); while (c.length < width) c.push(''); return c; });
    return { delimiter, header, rows, lines: kept.map((r) => r.line), comments };
  }

  /* ---------- header mapping ---------- */
  const FIELDS = [
    ['', "Don't use"],
    ['name', 'Product name'],
    ['handle', 'Product ID'],
    ['category', 'Category'],
    ['category2', 'Category (extra)'],
    ['size', 'Size'],
    ['chest', 'Chest'],
    ['waist', 'Waist'],
    ['hip', 'Hips'],
    ['inseam', 'Inseam'],
    ['rise', 'Rise'],
    ['sleeve', 'Sleeve length'],
    ['body', 'Body length'],
    ['material', 'Material'],
    ['content', 'Fabric content'],
    ['fit', 'Fit'],
    ['color', 'Color'],
    ['price', 'Price'],
    ['brand', 'Brand'],
    ['blurb', 'Description'],
    ['measured', 'Measured (body or flat)'],
    ['opt1name', 'Option 1 name'],
    ['opt2name', 'Option 2 name'],
  ];
  const FIELD_LABEL = Object.fromEntries(FIELDS);
  const SYN = {
    name: ['product', 'name', 'title', 'product name', 'product title', 'item', 'item name', 'style name'],
    handle: ['handle', 'id', 'sku', 'product id', 'style', 'style id', 'style number', 'style no', 'product handle'],
    category: ['category', 'type', 'product type', 'garment type', 'garment', 'kind', 'item type'],
    category2: ['product category', 'google product category'],
    size: ['size', 'option1 value', 'size label', 'variant size', 'sizes'],
    chest: ['chest', 'bust', 'chest bust', 'bust chest', 'chest girth', 'bust girth', 'chest circumference', 'bust circumference', 'pit to pit', 'chest width'],
    waist: ['waist', 'waist girth', 'waist circumference', 'waist width'],
    hip: ['hip', 'hips', 'seat', 'hip seat', 'hips seat', 'hip girth', 'hip circumference', 'hip width'],
    inseam: ['inseam', 'inside leg', 'leg', 'inner leg', 'leg length', 'inseam length'],
    rise: ['rise', 'front rise', 'rise length', 'front rise length'],
    sleeve: ['sleeve', 'sleeves', 'sleeve length', 'arm length', 'sleeve from shoulder', 'cb sleeve', 'center back sleeve', 'centre back sleeve'],
    body: ['length', 'body length', 'back length', 'hps length', 'length from hps', 'front length', 'garment length', 'total length',
      'cb length', 'center back length', 'centre back length', 'shirt length', 'top length', 'dress length', 'jacket length', 'full length'],
    material: ['material', 'fabric', 'main fabric', 'main material', 'fabric type'],
    content: ['content', 'composition', 'fabric content', 'fibre content', 'fiber content', 'fabric composition', 'material content'],
    fit: ['fit', 'fit type', 'cut'],
    color: ['color', 'colour', 'option2 value', 'color name', 'colour name', 'variant color'],
    price: ['price', 'variant price', 'retail price', 'price usd', 'msrp'],
    brand: ['brand', 'vendor', 'brand name'],
    blurb: ['description', 'body html', 'blurb', 'product description'],
    measured: ['measured', 'measurement type', 'measurements', 'chart type', 'measured as', 'measure type'],
    opt1name: ['option1 name'],
    opt2name: ['option2 name'],
  };
  const SYN_INDEX = {};
  Object.entries(SYN).forEach(([f, l]) => l.forEach((k) => { SYN_INDEX[k] = f; }));

  // Splits a header into {key, unit}: "Waist (in)" -> waist/in, "waist_cm" -> waist/cm, "Hips (cm)" -> hips/cm.
  function headerKey(h) {
    let s = String(h || '').toLowerCase().trim();
    let unit = null;
    const unitRe = [
      [/\(\s*(cm|cms|centimet(?:er|re)s?)\s*\)/, 'cm'],
      [/\(\s*(in|ins|inch|inches|")\s*\)/, 'in'],
      [/[\s_\-]+(cm|cms|centimet(?:er|re)s?)\s*$/, 'cm'],
      [/[\s_\-]+(in|ins|inch|inches)\s*$/, 'in'],
      [/[\s_\-]+in\s+(cm|centimet(?:er|re)s)\s*$/, 'cm'],
      [/[\s_\-]+in\s+(inch|inches)\s*$/, 'in'],
      [/"\s*$/, 'in'],
    ];
    for (const [re, u] of unitRe) {
      if (re.test(s)) { unit = u; s = s.replace(re, ' '); break; }
    }
    const key = s.replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
    return { key, unit };
  }

  function fieldForKey(key) {
    if (SYN_INDEX[key]) return SYN_INDEX[key];
    // Looser match for measurement headers like "Body chest" or "Waist measurement".
    const words = key.split(' ');
    const hits = [];
    if (words.some((w) => w === 'chest' || w === 'bust')) hits.push('chest');
    if (words.includes('waist')) hits.push('waist');
    if (words.some((w) => w === 'hip' || w === 'hips' || w === 'seat')) hits.push('hip');
    if (words.includes('inseam') || /\binside leg\b/.test(key)) hits.push('inseam');
    if (words.includes('rise')) hits.push('rise');
    if (words.includes('sleeve') || words.includes('sleeves')) hits.push('sleeve');
    if (!hits.length && words.includes('length') && !words.includes('leg') && !words.includes('inseam') &&
      words.some((w) => ['body', 'back', 'hps', 'front', 'garment', 'total', 'cb'].includes(w))) hits.push('body');
    return hits.length === 1 ? hits[0] : '';
  }

  // One entry per column: {header, field, unit:'in'|'cm'|'auto'}. A field goes to the first column that matches it.
  function autoMap(header) {
    const used = new Set();
    return (header || []).map((h) => {
      const { key, unit } = headerKey(h);
      let field = fieldForKey(key);
      if (field && used.has(field)) field = '';
      if (field) used.add(field);
      return { header: h, field, unit: ALL_DIMS.includes(field) ? unit || 'auto' : null };
    });
  }

  /* ---------- values ---------- */
  const NUM = '(\\d+(?:[.,]\\d+)?|[.,]\\d+)';
  const RANGE_RE = new RegExp('^' + NUM + '\\s*(?:-|–|—|‒|―|/|to)\\s*' + NUM + '$', 'i');
  const SINGLE_RE = new RegExp('^' + NUM + '$');
  const toNum = (t) => parseFloat(t.replace(',', '.'));
  // Parses "30-31", "30 – 31", "30—31", "30/31", "30 to 31" or "30". A unit on the value ("76 cm", 30") wins over the column's.
  function parseRange(text) {
    let s = String(text == null ? '' : text).trim();
    if (!s) return null;
    let unit = null;
    const um = /\s*(cm|cms|in|ins|inch|inches|")\s*$/i.exec(s);
    if (um) { unit = /cm/i.test(um[1]) ? 'cm' : 'in'; s = s.slice(0, um.index).trim(); }
    s = s.replace(/(\d)\s*(cm|in|")\s*(?=(-|–|—|\/|to))/gi, '$1 ');
    let m = RANGE_RE.exec(s);
    if (m) {
      const a = toNum(m[1]), b = toNum(m[2]);
      return { min: Math.min(a, b), max: Math.max(a, b), single: false, unit };
    }
    m = SINGLE_RE.exec(s);
    if (m) { const v = toNum(m[1]); return { min: v, max: v, single: true, unit }; }
    return { bad: true };
  }

  function median(a) {
    if (!a.length) return null;
    const s = a.slice().sort((x, y) => x - y);
    const k = s.length >> 1;
    return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
  }

  // cm or in, from the size of the numbers. Body circumferences in inches stay under 50; in cm they are above.
  // Flat (half) circumferences are smaller, so a column of only flat values uses a lower line.
  function guessUnit(values, dim, allFlat) {
    const m = median(values);
    if (m == null) return 'in';
    const line = dim !== 'inseam' && allFlat ? 30 : 50;
    return m > line ? 'cm' : 'in';
  }

  /* ---------- categories, colours, materials ---------- */
  const SUB_CAT = {
    tee: 'top', long_sleeve: 'top', shirt: 'top', polo: 'top', sweater: 'top', hoodie: 'top', sweatshirt: 'top', dress: 'top',
    jacket: 'outerwear', rain_jacket: 'outerwear', puffer: 'outerwear', coat: 'outerwear', blazer: 'outerwear',
    jeans: 'bottom', chinos: 'bottom', trousers: 'bottom', joggers: 'bottom', shorts: 'bottom',
  };
  const SUB_NAME = {
    tee: 'T-shirt', long_sleeve: 'long sleeve top', shirt: 'shirt', polo: 'polo', sweater: 'sweater', hoodie: 'hoodie', sweatshirt: 'sweatshirt', dress: 'dress',
    jacket: 'jacket', rain_jacket: 'rain jacket', puffer: 'puffer', coat: 'coat', blazer: 'blazer',
    jeans: 'jeans', chinos: 'chinos', trousers: 'trousers', joggers: 'joggers', shorts: 'shorts',
  };
  // Checked in order, most specific first ("shirt dress" is a dress, "denim jacket" is a jacket, "chino shorts" are shorts).
  const SUB_RULES = [
    [/\b(skirts?|skorts?|leggings?|tights|jumpsuits?|overalls?|rompers?|swim\w*|bikinis?|bras?|underwear|boxers?|briefs|socks?|shoes?|sneakers?|boots?|bags?|hats?|caps?|beanies?|scarf|scarves|belts?|gloves?)\b/, null],
    [/\bdress(es)?\b|\bgowns?\b/, 'dress'],
    [/\brain ?(jacket|coat|shell)s?\b|\braincoats?\b|\banoraks?\b|\bwindbreakers?\b|\bshell jackets?\b/, 'rain_jacket'],
    [/\bpuff(er|y)s?\b|\bdown (jacket|coat)s?\b|\bquilted\b/, 'puffer'],
    [/\bblazers?\b|\bsuit jackets?\b|\bsport ?coats?\b/, 'blazer'],
    [/\bjackets?\b|\btruckers?\b|\bbombers?\b|\bshackets?\b|\bgilets?\b|\bvests?\b/, 'jacket'],
    [/\bcoats?\b|\bovercoats?\b|\btrench\w*\b|\bparkas?\b|\bpeacoats?\b/, 'coat'],
    [/\bsweat ?pants?\b|\bjoggers?\b|\btrack ?pants?\b|\bjogging\b/, 'joggers'],
    [/\bshorts\b/, 'shorts'],
    [/\bhood(ie|y|ies|ed)\b/, 'hoodie'],
    [/\bsweat ?shirts?\b|\bcrew ?neck sweat\b|\bsweats\b/, 'sweatshirt'],
    [/\bsweaters?\b|\bcardigans?\b|\bjumpers?\b|\bpullovers?\b|\bknitwear\b|\bknit tops?\b/, 'sweater'],
    [/\bpolos?\b/, 'polo'],
    [/\blong ?sleeves?\b|\bhenleys?\b|\bturtlenecks?\b|\bthermals?\b/, 'long_sleeve'],
    [/\btees?\b|\bt ?shirts?\b|\btanks?( tops?)?\b|\bcamis?\b/, 'tee'],
    [/\bshirts?\b|\bbutton ?(up|down)s?\b|\boxfords?\b|\bblouses?\b|\bflannels?\b|\bovershirts?\b/, 'shirt'],
    [/\btops?\b/, 'tee'],
    [/\bchinos?\b|\bkhakis\b/, 'chinos'],
    [/\bjeans?\b|\bdenim\b/, 'jeans'],
    [/\bpants?\b|\btrousers?\b|\bslacks\b|\bbottoms?\b/, 'trousers'],
    [/\bouterwear\b/, 'jacket'],
  ];
  // Returns a sub, null for a known unsupported type, or undefined if the text says nothing.
  function mapSub(text) {
    const s = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!s) return undefined;
    if (SUB_CAT[s.replace(/ /g, '_')]) return s.replace(/ /g, '_');
    for (const [re, sub] of SUB_RULES) if (re.test(s)) return sub;
    return undefined;
  }

  const COLORS = [
    ['white', '#F2F2EF'], ['cream', '#E6DCC8'], ['beige', '#D6C3A0'], ['khaki', '#C4AE84'], ['tan', '#A87A4E'], ['camel', '#B08960'],
    ['brown', '#5E3B24'], ['black', '#1A1A1D'], ['charcoal', '#3A3D44'], ['gray', '#8C9099'], ['navy', '#24314F'], ['denim', '#2B3A5C'],
    ['light denim', '#7F9CC2'], ['light blue', '#A9C4E2'], ['blue', '#3F63B8'], ['green', '#3F7A4A'], ['olive', '#5E6B4A'], ['red', '#B5352B'],
    ['burgundy', '#6E2433'], ['rust', '#9A3F2A'], ['orange', '#D9782D'], ['yellow', '#E2C044'], ['pink', '#E3A3B5'], ['purple', '#6B4FA0'],
  ];
  const COLOR_HEX = Object.fromEntries(COLORS);
  // The closest named colour to a hex (plain RGB distance), so the stylist's colour rules work for any picked colour.
  function nearestColorName(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return 'gray';
    const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.replace('#', '').slice(i, i + 2), 16));
    const [r, g, b] = rgb(m[1]);
    let best = 'gray', bd = Infinity;
    COLORS.forEach(([name, h]) => {
      const [r2, g2, b2] = rgb(h);
      const dd = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
      if (dd < bd) { bd = dd; best = name; }
    });
    return best;
  }
  const COLOR_SYN = [
    [/\b(light|pale|bleach\w*|stone ?wash\w*|vintage) (wash|denim|indigo)\b|\blight wash\b/, 'light denim'],
    [/\bindigo\b|\braw denim\b|\bdark wash\b|\brinse\b|\bdenim\b|\bmid wash\b/, 'denim'],
    [/\b(off white|ivory|ecru|natural|oat\w*|bone|sand|stone)\b/, 'cream'],
    [/\b(grey|gray|heather\w*|ash|silver|slate)\b/, 'gray'],
    [/\b(charcoal|graphite|anthracite)\b/, 'charcoal'],
    [/\b(black|onyx|jet)\b/, 'black'],
    [/\b(navy|midnight|ink)\b/, 'navy'],
    [/\b(sky|light blue|powder blue|chambray)\b/, 'light blue'],
    [/\b(blue|cobalt|royal)\b/, 'blue'],
    [/\b(olive|army|moss|sage)\b/, 'olive'],
    [/\b(green|forest|emerald|bottle)\b/, 'green'],
    [/\b(khaki)\b/, 'khaki'],
    [/\b(camel|toffee)\b/, 'camel'],
    [/\b(tan|caramel|cognac)\b/, 'tan'],
    [/\b(brown|chocolate|coffee|espresso|mocha)\b/, 'brown'],
    [/\b(beige|taupe|nude)\b/, 'beige'],
    [/\b(cream|vanilla)\b/, 'cream'],
    [/\b(white|optic)\b/, 'white'],
    [/\b(burgundy|wine|maroon|oxblood|plum)\b/, 'burgundy'],
    [/\b(rust|terracotta|brick)\b/, 'rust'],
    [/\b(red|scarlet|cherry)\b/, 'red'],
    [/\b(orange|tangerine)\b/, 'orange'],
    [/\b(yellow|mustard|gold)\b/, 'yellow'],
    [/\b(pink|rose|blush)\b/, 'pink'],
    [/\b(purple|lilac|lavender|violet)\b/, 'purple'],
  ];
  function mapColor(text) {
    const raw = String(text || '').trim();
    const hex = /^#?([0-9a-f]{6})$/i.exec(raw);
    if (hex) { const h = '#' + hex[1].toUpperCase(); return { color: h, colorName: nearestColorName(h) }; }
    const s = raw.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
    if (COLOR_HEX[s]) return { color: COLOR_HEX[s], colorName: s };
    for (const [re, name] of COLOR_SYN) if (re.test(s)) return { color: COLOR_HEX[name], colorName: name };
    return { color: COLOR_HEX.gray, colorName: 'gray' };
  }

  const MATERIALS = ['denim', 'fleece', 'leather', 'nylon', 'wool', 'linen', 'polyester', 'knit', 'cotton'];
  const MATERIAL_SYN = [[/merino|cashmere|alpaca|mohair|tweed|flannel wool/, 'wool'], [/jersey|rib|knit/, 'knit'], [/twill|canvas|chambray|oxford|poplin|corduroy|cord/, 'cotton'], [/polyamide/, 'nylon'], [/suede/, 'leather'], [/hemp/, 'linen']];
  const SUB_MATERIAL = { jeans: 'denim', hoodie: 'fleece', sweatshirt: 'fleece', sweater: 'knit', puffer: 'nylon', rain_jacket: 'nylon', coat: 'wool' };
  function mapMaterial(material, content, sub) {
    const s = String(material || '').toLowerCase();
    for (const m of MATERIALS) if (s.includes(m)) return m;
    for (const [re, m] of MATERIAL_SYN) if (re.test(s)) return m;
    // The biggest fibre in the content line: "70% wool, 30% polyester" -> wool.
    const parts = [];
    String(content || '').toLowerCase().replace(/(\d+(?:\.\d+)?)\s*%\s*([a-z ]+)/g, (_, p, f) => { parts.push([+p, f.trim()]); return ''; });
    parts.sort((a, b) => b[0] - a[0]);
    for (const [, f] of parts) {
      for (const m of MATERIALS) if (f.includes(m)) return m;
      for (const [re, m] of MATERIAL_SYN) if (re.test(f)) return m;
    }
    return SUB_MATERIAL[sub] || 'cotton';
  }

  function mapFit(text) {
    const s = String(text || '').toLowerCase();
    if (!s.trim()) return null;
    if (/slim|skinny|tailored|fitted|tight|muscle|athletic/.test(s)) return 'slim';
    if (/relax|loose|oversiz|wide|baggy|boxy|roomy|easy/.test(s)) return 'relaxed';
    if (/regular|straight|classic|standard|true|original|normal/.test(s)) return 'regular';
    return null;
  }

  const WARMTH_FORMALITY = {
    tee: [1, 1], long_sleeve: [2, 1], shirt: [2, 3], polo: [1, 2], sweater: [3, 3], hoodie: [3, 2], sweatshirt: [3, 1], dress: [2, 3],
    jacket: [3, 2], rain_jacket: [3, 2], puffer: [5, 1], coat: [4, 4], blazer: [2, 4],
    jeans: [2, 2], chinos: [2, 3], trousers: [2, 4], joggers: [2, 1], shorts: [1, 1],
  };

  /* ---------- sizes ---------- */
  const LETTER_ORDER = {
    xxxs: 0, '3xs': 0, xxs: 1, '2xs': 1, xxsmall: 1, xs: 2, xsmall: 2, extrasmall: 2, s: 3, sm: 3, small: 3,
    m: 4, med: 4, medium: 4, l: 5, lg: 5, large: 5, xl: 6, xlarge: 6, extralarge: 6, xxl: 7, '2xl': 7, xxlarge: 7,
    xxxl: 8, '3xl': 8, '4xl': 9, xxxxl: 9, '5xl': 10,
  };
  const letterRank = (s) => {
    const k = String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
    return Object.prototype.hasOwnProperty.call(LETTER_ORDER, k) ? LETTER_ORDER[k] : null;
  };
  const numRank = (s) => (/^\d+(\.\d+)?$/.test(String(s).trim()) ? parseFloat(s) : null);
  // Known order (XXS…XXL, 0–20, 24–40), else by measurement.
  function orderSizes(sizes, chart, dims) {
    const lr = sizes.map(letterRank);
    if (lr.every((x) => x != null)) return { sizes: sizes.slice().sort((a, b) => letterRank(a) - letterRank(b)), known: true };
    const nr = sizes.map(numRank);
    if (nr.every((x) => x != null)) return { sizes: sizes.slice().sort((a, b) => numRank(a) - numRank(b)), known: true };
    const d = dims[0];
    return { sizes: sizes.slice().sort((a, b) => chart[a][d][1] - chart[b][d][1] || chart[a][d][0] - chart[b][d][0]), known: false };
  }

  const subLabel = (sub) => { const t = SUB_NAME[sub] || sub || ''; return t.charAt(0).toUpperCase() + t.slice(1); };
  const slugify = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'product';
  const fmt = (x) => String(r1(x));
  const quote = (s) => '“' + s + '”';

  function parsePrice(text) {
    const s = String(text || '').replace(/[^0-9.,]/g, '');
    if (!s) return null;
    let t = s;
    if (/,\d{2}$/.test(t) && !/\./.test(t)) t = t.replace(',', '.');
    t = t.replace(/,/g, '');
    const v = parseFloat(t);
    if (!isFinite(v)) return null;
    return Math.round(v * 100) / 100;
  }

  const isFlatText = (t) => /flat|garment|laid|half/i.test(String(t || ''));
  const isBodyText = (t) => /body/i.test(String(t || ''));

  /* ---------- building products ---------- */
  // table: the result of parseDelimited (or a plain array of string rows). mapping: from autoMap (fields and units can be edited).
  // options: {flat, brand, existingIds}. Returns {products, errors, warnings, notes, units, skipped, usedRows}.
  function buildProducts(table, mapping, options) {
    const opt = options || {};
    const rows = Array.isArray(table) ? table : table.rows || [];
    const lines = (!Array.isArray(table) && table.lines) || rows.map((_, i) => i + 2);
    const errors = [], warnings = [], notes = [];
    const col = {};
    (mapping || []).forEach((m, i) => { if (m && m.field && col[m.field] == null) col[m.field] = i; });
    const get = (r, f) => (col[f] == null ? '' : String(r[col[f]] == null ? '' : r[col[f]]).trim());
    const out = { products: [], errors, warnings, notes, units: {}, skipped: 0, usedRows: 0 };
    // Where each issue sits, for the form's inline marks: issue -> {dim, sizes, short}. Kept off the issue objects themselves.
    const where = (out.where = new Map());
    const at = (issue, w) => { where.set(issue, w); return issue; };

    if (col.size == null) errors.push({ row: null, msg: 'Pick the column that has the size.' });
    if (col.name == null && col.handle == null) errors.push({ row: null, msg: 'Pick the column that has the product name.' });
    if (!MEAS_DIMS.some((d) => col[d] != null)) errors.push({ row: null, msg: 'Pick at least one column for chest, waist or hips.' });
    if (errors.length) { out.skipped = rows.length; return out; }

    // 1. Group rows by product (handle if there is one, else name). Product-level fields carry forward within a group,
    //    because Shopify exports fill Title, Type and Option names only on a product's first row.
    const groups = new Map();
    const order = [];
    let lastKey = null;
    rows.forEach((r, i) => {
      const handle = get(r, 'handle'), name = get(r, 'name');
      let key = handle ? 'h:' + handle.toLowerCase() : name ? 'n:' + name.toLowerCase() : lastKey;
      const anyMeas = ALL_DIMS.some((d) => get(r, d) !== '');
      if (!key) {
        if (!anyMeas && !get(r, 'size')) return;
        errors.push({ row: lines[i], msg: 'No product name.' });
        out.skipped++;
        return;
      }
      lastKey = key;
      if (!groups.has(key)) { groups.set(key, { key, rows: [] }); order.push(key); }
      groups.get(key).rows.push({ r, line: lines[i] });
    });

    // 2. Resolve per-group product fields.
    const first = (g, f) => { for (const x of g.rows) { const v = get(x.r, f); if (v) return v; } return ''; };
    const plan = order.map((k) => {
      const g = groups.get(k);
      const name = first(g, 'name') || first(g, 'handle');
      let sizeField = 'size', colorField = 'color';
      const o1 = first(g, 'opt1name').toLowerCase(), o2 = first(g, 'opt2name').toLowerCase();
      if (col.opt1name != null && /colou?r/.test(o1) && /size/.test(o2) && col.color != null) { sizeField = 'color'; colorField = 'size'; }
      const measured = first(g, 'measured');
      const flat = measured ? isFlatText(measured) && !isBodyText(measured) : !!opt.flat;
      return { g, name, sizeField, colorField, flat };
    });

    // 3. Units per measurement column: the header's unit, else the size of the numbers.
    ALL_DIMS.forEach((d) => {
      if (col[d] == null) return;
      const m = mapping[col[d]];
      if (m.unit === 'in' || m.unit === 'cm') { out.units[d] = m.unit; return; }
      const body = [], flatV = [];
      plan.forEach((p) => p.g.rows.forEach((x) => {
        const v = parseRange(get(x.r, d));
        if (v && !v.bad && !v.unit) ((p.flat && d !== 'inseam') ? flatV : body).push((v.min + v.max) / 2);
      }));
      if (LEN_DIMS.includes(d)) {
        const sys = new Set(['chest', 'waist', 'hip', 'inseam'].filter((x) => out.units[x]).map((x) => out.units[x]));
        if (sys.size === 1) { out.units[d] = Array.from(sys)[0]; return; }
        const m = median(body.concat(flatV));
        out.units[d] = m != null && m > LEN_LINE[d] ? 'cm' : 'in';
        return;
      }
      out.units[d] = body.length ? guessUnit(body, d, false) : guessUnit(flatV, d, true);
    });

    const existing = new Set(opt.existingIds || []);
    const singles = new Set();
    plan.forEach((p) => {
      const { g, name } = p;
      const label = name || 'This product';
      const catText = first(g, 'category');
      let sub = mapSub(catText);
      if (sub === undefined) { const c2 = first(g, 'category2'); sub = mapSub(c2.split('>').pop()); }
      if (sub === undefined) sub = mapSub(name);
      if (!sub) {
        const what = catText || first(g, 'category2').split('>').pop().trim() || 'This type';
        warnings.push({ product: label, msg: sub === null
          ? `${what.charAt(0).toUpperCase() + what.slice(1)} isn't supported yet, so ${quote(label)} was skipped.`
          : `Couldn't tell what kind of clothing ${quote(label)} is, so it was skipped. Add a category like jeans, tee or jacket.` });
        out.skipped += g.rows.length;
        return;
      }
      const fitText = first(g, 'fit');
      const fit = mapFit(fitText);
      const ease = FIT_EASE_IN[fit || 'regular'];

      // Rows -> sizes.
      const chart = {}, sizeRow = {}, sizesSeen = [], lengths = {};
      g.rows.forEach((x) => {
        const size = get(x.r, p.sizeField);
        const vals = {};
        let bad = null, badDim = null;
        ALL_DIMS.forEach((d) => {
          if (bad || col[d] == null) return;
          const cell = get(x.r, d);
          if (!cell) return;
          const v = parseRange(cell);
          if (v.bad) { bad = `${DIM_LABEL[d]} ${quote(cell)} isn't a number.`; badDim = d; return; }
          vals[d] = v;
        });
        const hasMeas = MEAS_DIMS.some((d) => vals[d]);
        if (!size && !hasMeas && !vals.inseam && !LEN_DIMS.some((d) => vals[d]) && !bad) return; // a blank or image-only row (Shopify), not a size
        if (bad) { errors.push(at({ row: x.line, msg: bad }, { dim: badDim, short: "Not a number. Try 34-36 or 34." })); out.skipped++; return; }
        if (!size) { errors.push(at({ row: x.line, msg: `${label} has no size.` }, { dim: 'size', short: 'Add a size.' })); out.skipped++; return; }
        if (!hasMeas) { errors.push(at({ row: x.line, msg: `${label} size ${size} has no chest, waist or hips.` }, { dim: 'size', short: 'Fill in this size or remove it.' })); out.skipped++; return; }
        if (chart[size]) {
          errors.push(at({ row: x.line, msg: `Size ${size} of ${label} is listed twice (first on row ${sizeRow[size]}). Kept the first one.` }, { dim: 'size', short: 'This size is listed twice.' }));
          out.skipped++; return;
        }
        const c = {}, len = {};
        Object.entries(vals).forEach(([d, v]) => {
          const unit = v.unit || out.units[d];
          if (LEN_DIMS.includes(d)) { // garment lengths: never doubled, a range becomes its middle, stored in cm
            const mid = (v.min + v.max) / 2, cmv = unit === 'cm' ? mid : mid * CM, inch = cmv / CM;
            const [a, b] = PLAUSIBLE_LEN[d];
            if (inch < a || inch > b) warnings.push(at({ row: x.line, msg: `${DIM_LABEL[d]} ${r1(inch)} in for ${label} ${size} is outside the usual range (${a}–${b} in). Check the units.` }, { dim: d, sizes: [size], short: `Usually ${a}–${b} in. Check the units.` }));
            len[d] = r1(cmv);
            return;
          }
          let lo = unit === 'cm' ? v.min / CM : v.min, hi = unit === 'cm' ? v.max / CM : v.max;
          if (d === 'inseam') { c.inseam = r1((lo + hi) / 2); return; }
          if (p.flat) { lo = lo * 2 - ease; hi = hi * 2 - ease; }
          if (v.single) { const m = r1(lo); lo = m - 0.5; hi = m + 0.5; singles.add(label); }
          c[d] = [r1(lo), r1(hi)];
        });
        // Outliers, after units and flat are applied.
        Object.entries(c).forEach(([d, v]) => {
          const [a, b] = PLAUSIBLE[d];
          const vs = Array.isArray(v) ? v : [v];
          if (vs.some((n) => n < a || n > b)) {
            warnings.push(at({ row: x.line, msg: `${DIM_LABEL[d]} ${Array.isArray(v) ? v[0] + '–' + v[1] : v} in for ${label} ${size} is outside the usual body range (${a}–${b} in). Check the units.` }, { dim: d, sizes: [size], short: `Usually ${a}–${b} in on the body. Check the units.` }));
          }
        });
        chart[size] = c; sizeRow[size] = x.line; sizesSeen.push(size);
        if (Object.keys(len).length) lengths[size] = len;
        out.usedRows++;
      });
      if (!sizesSeen.length) { warnings.push({ product: label, msg: `${quote(label)} has no usable sizes, so it was skipped.` }); return; }

      // Size dims = chest/waist/hips present in every size.
      const sizeDims = MEAS_DIMS.filter((d) => sizesSeen.every((s) => chart[s][d]));
      MEAS_DIMS.forEach((d) => {
        if (!sizeDims.includes(d) && sizesSeen.some((s) => chart[s][d])) {
          warnings.push(at({ product: label, msg: `${DIM_LABEL[d]} is missing for some sizes of ${label}, so it isn't used.` }, { dim: d, short: 'Fill this in for every size.' }));
          sizesSeen.forEach((s) => delete chart[s][d]);
        }
      });
      if (!sizeDims.length) {
        warnings.push({ product: label, msg: `${quote(label)} has no measurement that every size shares, so it was skipped.` });
        out.skipped += sizesSeen.length; out.usedRows -= sizesSeen.length;
        return;
      }
      // keepOrder: the form's own row order (the brand can reorder sizes). The order warnings still apply.
      const ord = opt.keepOrder ? { sizes: sizesSeen.slice(), known: true } : orderSizes(sizesSeen, chart, sizeDims);
      const sizes = ord.sizes;
      const d0 = sizeDims[0];
      for (let i = 1; i < sizes.length; i++) {
        const a = chart[sizes[i - 1]][d0], b = chart[sizes[i]][d0];
        if (!(b[1] > a[1])) {
          warnings.push(at({ product: label, msg: `Sizes of ${label} don't get bigger in order: ${sizes[i]} (${DIM_LABEL[d0].toLowerCase()} ${b[0]}–${b[1]}) isn't bigger than ${sizes[i - 1]} (${a[0]}–${a[1]}).` },
            { dim: d0, sizes: [sizes[i]], short: `Not bigger than ${sizes[i - 1]}.` }));
          break;
        }
      }
      sizeDims.forEach((d) => {
        for (let i = 1; i < sizes.length; i++) {
          const a = chart[sizes[i - 1]][d], b = chart[sizes[i]][d];
          const gap = r1(b[0] - a[1]);
          const pair = [sizes[i - 1], sizes[i]];
          if (gap > 1) warnings.push(at({ product: label, msg: `${DIM_LABEL[d]}: a gap of ${gap} in between ${sizes[i - 1]} and ${sizes[i]} of ${label}.` }, { dim: d, sizes: pair, gap: true, short: `Gap of ${gap} in between ${pair.join(' and ')}.` }));
          else if (gap < -1) warnings.push(at({ product: label, msg: `${DIM_LABEL[d]}: ${sizes[i - 1]} and ${sizes[i]} of ${label} overlap by ${-gap} in.` }, { dim: d, sizes: pair, gap: true, short: `${pair.join(' and ')} overlap by ${-gap} in.` }));
        }
      });
      if (p.flat) notes.push({ product: label, msg: `${label}: flat measurements were doubled, then ${ease} in was taken off for a ${fit || 'regular'} fit.` });

      const content = first(g, 'content');
      const material = mapMaterial(first(g, 'material'), content, sub);
      const { color, colorName } = mapColor(first(g, p.colorField));
      const price = parsePrice(first(g, 'price'));
      const [warmth, formality] = WARMTH_FORMALITY[sub];
      let id = 'imp-' + slugify(name || first(g, 'handle'));
      if (existing.has(id)) { let n = 2; while (existing.has(id + '-' + n)) n++; id = id + '-' + n; }
      existing.add(id);
      const blurb = first(g, 'blurb').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() ||
        `${fit ? fit.charAt(0).toUpperCase() + fit.slice(1) + ' fit ' : ''}${fit ? SUB_NAME[sub] : SUB_NAME[sub].charAt(0).toUpperCase() + SUB_NAME[sub].slice(1)}${content ? ' in ' + content : ''}.`;
      const product = {
        id, name: name || id, cat: SUB_CAT[sub], sub, color, colorName, material, pattern: 'solid', warmth, formality, waterproof: sub === 'rain_jacket',
        brand: first(g, 'brand') || opt.brand || 'Imported', price: price == null ? 0 : price, blurb,
        sizes, sizeDims, chart: Object.fromEntries(sizes.map((s) => [s, chart[s]])),
      };
      if (content) product.content = content;
      if (fit) product.fit = fit;
      if (p.flat) product.measured = 'flat'; // so Edit can say the body sizes were converted from flat measurements
      const lenSizes = sizes.filter((s) => lengths[s]);
      if (lenSizes.length) product.lengths = Object.fromEntries(lenSizes.map((s) => [s, lengths[s]]));
      product.imported = true;
      out.products.push(product);
    });
    if (singles.size) notes.push({ product: null, msg: `Single numbers were turned into ranges of ±0.5 in (${Array.from(singles).join(', ')}).` });
    return out;
  }

  // Parse + map. A tech pack's measurement page (js/techpack.js, if loaded) becomes a long table with its own mapping,
  // and techpack holds its preview data; anything else is a regular chart.
  function prepareTable(text) {
    const table = parseDelimited(text);
    const tp = Vy.techpack && table.header.length ? Vy.techpack.detect([table.header].concat(table.rows)) : null;
    if (tp) return { table: tp.table, mapping: tp.mapping, techpack: tp.info };
    return { table, mapping: autoMap(table.header), techpack: null };
  }

  // Parse + map + build in one step.
  function importText(text, options) {
    const t = prepareTable(text);
    return Object.assign(t, buildProducts(t.table, t.mapping, options));
  }

  /* ---------- manual entry (the "Add product by hand" form) ---------- */
  // An entry is plain strings, the way the brand typed them:
  // {name, sub, material, content, fit, color, price, unit:'in'|'cm', measured:'body'|'flat', extras:{rise,sleeve,body}, sizes:[{size, chest, waist, ...}]}
  // It goes through formToTable -> buildProducts, so hand-made products follow exactly the importer's rules.
  const FORM_DIMS = { top: ['chest', 'waist'], outerwear: ['chest', 'waist'], bottom: ['waist', 'hip', 'inseam'], dress: ['chest', 'waist', 'hip'] };
  const FORM_EXTRAS = { top: ['sleeve', 'body'], outerwear: ['sleeve', 'body'], bottom: ['rise'], dress: ['body'] }; // suggested first; any can be turned on
  const SIZE_PRESETS = { letters: ['XS', 'S', 'M', 'L', 'XL'], waist: ['26', '28', '30', '32', '34', '36'], numeric: ['0', '2', '4', '6', '8', '10', '12', '14'] };
  const PRESET_LABEL = { letters: 'XS–XL', waist: '26–36', numeric: '0–14' };
  const FORM_HEAD = ['Product', 'Category', 'Size', 'Chest', 'Waist', 'Hips', 'Inseam', 'Rise', 'Sleeve', 'Body length', 'Material', 'Content', 'Fit', 'Color', 'Price', 'Measured'];
  const FORM_FIELDS = ['name', 'category', 'size', 'chest', 'waist', 'hip', 'inseam', 'rise', 'sleeve', 'body', 'material', 'content', 'fit', 'color', 'price', 'measured'];
  const str = (v) => String(v == null ? '' : v).trim();
  const dimGroup = (sub) => (sub === 'dress' ? 'dress' : SUB_CAT[sub] || null);
  const blankRow = (size) => { const r = { size: size || '' }; ALL_DIMS.forEach((d) => { r[d] = ''; }); return r; };

  // The measurement columns the form shows (and sends) for this entry's category, plus any optional lengths turned on.
  function formDims(entry) {
    const g = dimGroup(entry && entry.sub);
    if (!g) return [];
    const x = (entry && entry.extras) || {};
    return FORM_DIMS[g].concat(LEN_DIMS.filter((d) => x[d]));
  }

  function newEntry(unit) {
    return { name: '', sub: '', material: '', content: '', fit: 'regular', color: COLOR_HEX.navy, price: '', unit: unit === 'cm' ? 'cm' : 'in',
      measured: 'body', extras: {}, sizes: SIZE_PRESETS.letters.map(blankRow) };
  }

  // One row per size, product fields repeated on every row, mapping built directly (every measurement in entry.unit).
  function formToTable(entry, ctx) {
    const e = entry || {};
    const dims = formDims(e);
    const rows = (e.sizes || []).map((r) => FORM_FIELDS.map((f) => {
      if (ALL_DIMS.includes(f)) return dims.includes(f) ? str(r[f]) : '';
      if (f === 'category') return str(e.sub);
      if (f === 'size') return str(r.size);
      if (f === 'measured') return e.measured === 'flat' ? 'flat' : 'body';
      return str(e[f]);
    }));
    const unit = e.unit === 'cm' ? 'cm' : 'in';
    const mapping = FORM_HEAD.map((h, i) => ({ header: h, field: FORM_FIELDS[i], unit: ALL_DIMS.includes(FORM_FIELDS[i]) ? unit : null }));
    const c = ctx || {};
    return {
      table: { header: FORM_HEAD.slice(), rows, lines: rows.map((_, i) => i + 1), comments: [] },
      mapping,
      options: { brand: c.brand, existingIds: c.existingIds || [], keepOrder: true },
    };
  }

  // Runs buildProducts on the entry and routes every issue to where the brand can fix it:
  // cells[row][dim] (dim 'size' = the size label), form[field] for product fields, cols[dim] for a whole column.
  // Each issue is {level:'bad'|'warn', msg, short}. ok = a product came out and nothing is 'bad'.
  function checkEntry(entry, ctx) {
    const e = entry || {};
    const sizes = e.sizes || [];
    const cells = sizes.map(() => ({}));
    const form = {}, cols = {};
    const addCell = (i, d, x) => { if (i >= 0 && cells[i]) (cells[i][d] = cells[i][d] || []).push(x); };
    const addForm = (f, x) => (form[f] = form[f] || []).push(x);
    if (!str(e.name)) addForm('name', { level: 'bad', msg: 'Add a product name.', short: 'Add a product name.' });
    if (!e.sub || !SUB_CAT[e.sub]) addForm('sub', { level: 'bad', msg: 'Choose a category.', short: 'Choose a category.' });
    if (!sizes.length) addForm('sizes', { level: 'bad', msg: 'Add at least one size.', short: 'Add at least one size.' });
    if (str(e.price) && parsePrice(e.price) == null) addForm('price', { level: 'bad', msg: 'Price should be a number, like 98.', short: 'Use a number, like 98.' });
    const out = { result: null, product: null, cells, form, cols, notes: [], ok: false };
    if (form.sub || form.sizes) return out;

    const named = Object.assign({}, e, { name: str(e.name) || 'This product' });
    const t = formToTable(named, ctx);
    const res = buildProducts(t.table, t.mapping, t.options);
    out.result = res;
    out.product = res.products[0] || null;
    const idxOf = (label) => sizes.findIndex((r) => str(r.size) === label);
    const route = (x, level) => {
      const w = (res.where && res.where.get(x)) || {};
      const issue = { level, msg: x.msg, short: w.short || x.msg };
      if (x.row != null) { addCell(x.row - 1, w.dim || 'size', issue); return; }
      if (w.dim && w.sizes) { w.sizes.forEach((s) => addCell(idxOf(s), w.dim, issue)); return; }
      if (w.dim) { // a column filled for some sizes only: mark the empty cells
        (cols[w.dim] = cols[w.dim] || []).push(issue);
        sizes.forEach((r, i) => { if (!str(r[w.dim])) addCell(i, w.dim, issue); });
        return;
      }
      addForm('general', issue);
    };
    res.errors.forEach((x) => route(x, 'bad'));
    // A size with an invalid cell is left out of the build, so the sizes either side of it look like a gap or overlap.
    // That is the same typo, not a second problem: hide gap/overlap marks until every cell reads.
    const rowBad = res.errors.some((x) => x.row != null);
    res.warnings.forEach((x) => { if (rowBad && (res.where.get(x) || {}).gap) return; route(x, out.product || x.row != null ? 'warn' : 'bad'); });
    out.notes = res.notes.map((n) => n.msg.replace('This product: ', ''));
    if (!out.product && !form.general && !res.errors.length) addForm('general', { level: 'bad', msg: 'Fill in at least one size.', short: 'Fill in at least one size.' });
    const anyBad = (list) => (list || []).some((x) => x.level === 'bad');
    out.ok = !!out.product && !Object.values(form).some(anyBad) && !cells.some((c) => Object.values(c).some(anyBad));
    return out;
  }

  // An entry to edit. Hand-made products reopen exactly as typed (p.entry). Imported ones open as body measurements
  // from the stored chart (inches, or cm ×2.54 to 1 decimal); lengths come from p.lengths (cm).
  function productToEntry(p, unit) {
    if (p.entry) return JSON.parse(JSON.stringify(p.entry));
    const u = unit === 'cm' ? 'cm' : 'in';
    const conv = (x) => fmt(u === 'cm' ? x * CM : x);
    const extras = {};
    const sizes = (p.sizes || []).map((s) => {
      const c = (p.chart || {})[s] || {};
      const r = blankRow(s);
      MEAS_DIMS.forEach((d) => {
        if (!Array.isArray(c[d]) || !(p.sizeDims || []).includes(d)) return;
        r[d] = c[d][0] === c[d][1] ? conv(c[d][0]) : conv(c[d][0]) + '-' + conv(c[d][1]);
      });
      if (typeof c.inseam === 'number') r.inseam = conv(c.inseam);
      const L = (p.lengths && p.lengths[s]) || {};
      LEN_DIMS.forEach((d) => { if (typeof L[d] === 'number') { r[d] = fmt(u === 'cm' ? L[d] : L[d] / CM); extras[d] = true; } });
      return r;
    });
    const e = { name: p.name || '', sub: p.sub || '', material: p.material || '', content: p.content || '', fit: p.fit || 'regular', color: p.color || COLOR_HEX.gray,
      price: p.price ? String(p.price) : '', unit: u, measured: 'body', extras, sizes };
    if (p.measured === 'flat') e.note = 'Converted from flat measurements. These are the body sizes Vybe worked out from them.';
    return e;
  }

  // Converts every filled cell between in and cm (to 1 decimal). Cells that aren't numbers, or carry their own unit, stay as typed.
  function convertEntryUnits(entry, to) {
    const e = JSON.parse(JSON.stringify(entry));
    const from = e.unit === 'cm' ? 'cm' : 'in';
    const target = to === 'cm' ? 'cm' : 'in';
    if (from === target) return e;
    const k = target === 'cm' ? CM : 1 / CM;
    e.sizes.forEach((r) => ALL_DIMS.forEach((d) => {
      const v = parseRange(r[d]);
      if (!v || v.bad || v.unit) return;
      r[d] = v.single ? fmt(v.min * k) : fmt(v.min * k) + '-' + fmt(v.max * k);
    }));
    e.unit = target;
    return e;
  }

  // Replaces the size list with a preset, keeping the values of sizes with the same label.
  function applyPreset(entry, key) {
    const e = JSON.parse(JSON.stringify(entry));
    const labels = SIZE_PRESETS[key];
    if (!labels) return e;
    const old = new Map(e.sizes.map((r) => [str(r.size).toLowerCase(), r]));
    e.sizes = labels.map((s) => Object.assign(blankRow(s), old.get(s.toLowerCase()) || {}, { size: s }));
    return e;
  }

  // Replaces the product with id editId in place, else appends. Returns the index.
  function upsertProduct(list, p, editId) {
    const i = editId ? list.findIndex((q) => q.id === editId) : -1;
    if (i >= 0) { list[i] = Object.assign({}, p, { id: editId }); return i; }
    list.push(p);
    return list.length - 1;
  }

  // The stored product for a checked entry: the built product plus the entry, so Edit reopens it exactly as typed.
  function manualProduct(check, entry, editId) {
    if (!check || !check.ok) return null;
    const ent = JSON.parse(JSON.stringify(entry));
    delete ent.note;
    const p = Object.assign({}, check.product, { imported: true, source: 'manual', entry: ent });
    if (editId) p.id = editId;
    return p;
  }

  /* ---------- writing CSV ---------- */
  const csvCell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // a spreadsheet would run it as a formula
    return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  // Length columns go last, so the first 14 columns are the same as before.
  const EXPORT_HEAD = ['Product', 'Handle', 'Category', 'Size', 'Chest (in)', 'Waist (in)', 'Hips (in)', 'Inseam (in)', 'Material', 'Content', 'Fit', 'Color', 'Price', 'Description',
    'Rise (in)', 'Sleeve (in)', 'Body length (in)'];
  function exportCSV(products) {
    const lines = [EXPORT_HEAD.join(',')];
    (products || []).forEach((p) => {
      (p.sizes || []).forEach((s, i) => {
        const c = (p.chart || {})[s] || {};
        const rng = (d) => (p.sizeDims.includes(d) && Array.isArray(c[d]) ? fmt(c[d][0]) + '-' + fmt(c[d][1]) : '');
        const L = (p.lengths && p.lengths[s]) || {};
        const len = (d) => (typeof L[d] === 'number' && Number.isFinite(L[d]) ? fmt(r1(L[d] / CM)) : '');
        lines.push([
          p.name, p.id, p.sub, s, rng('chest'), rng('waist'), rng('hip'), typeof c.inseam === 'number' ? fmt(c.inseam) : '',
          p.material || '', p.content || '', p.fit || '', p.colorName || '', p.price == null ? '' : p.price, i === 0 ? p.blurb || '' : '',
          len('rise'), len('sleeve'), len('body'),
        ].map(csvCell).join(','));
      });
    });
    return lines.join('\r\n') + '\r\n';
  }
  const TEMPLATE_CSV = [
    EXPORT_HEAD.join(','),
    'Example Straight Jean,example-straight-jean,jeans,28,,27.5-28.5,35-37,30,denim,98% cotton 2% elastane,regular,indigo,98,Body measurements in inches. One row per size. Rise / sleeve / body length are optional garment lengths.,10.5,,',
    'Example Straight Jean,example-straight-jean,jeans,30,,29.5-30.5,37-39,31,denim,98% cotton 2% elastane,regular,indigo,98,,10.75,,',
    'Example Crew Tee,example-crew-tee,tee,S,34-36,28-30,,,cotton,100% cotton,regular,white,32,Use a range like 34-36 or one number.,,8,27.5',
    'Example Crew Tee,example-crew-tee,tee,M,36-39,30-33,,,cotton,100% cotton,regular,white,32,,,8.25,28.5',
    '',
  ].join('\r\n');

  // Google Sheets: any /spreadsheets/d/<id>/... link -> its CSV download link.
  function sheetsCsvUrl(url) {
    const s = String(url || '').trim();
    const m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(s);
    if (!m) return null;
    if (/\/d\/e\//.test(s)) return /output=csv/.test(s) ? s : s.replace(/\/pub(html)?.*$/, '/pub?output=csv');
    const g = /[#&?]gid=(\d+)/.exec(s);
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${g ? g[1] : 0}`;
  }

  // Merge new imports into the current list: a product with the same name and brand replaces the old one and keeps its id.
  function mergeImported(current, incoming) {
    const list = (current || []).slice();
    const replaced = [];
    (incoming || []).forEach((p) => {
      const k = (p.name + '|' + p.brand).toLowerCase();
      const i = list.findIndex((q) => (q.name + '|' + q.brand).toLowerCase() === k);
      if (i >= 0) { replaced.push({ from: p.id, to: list[i].id }); list[i] = Object.assign({}, p, { id: list[i].id }); }
      else list.push(p);
    });
    return { list, replaced };
  }

  function validStored(p) {
    return p && typeof p.id === 'string' && Array.isArray(p.sizes) && p.sizes.length && Array.isArray(p.sizeDims) && p.sizeDims.length &&
      p.chart && p.sizes.every((s) => p.chart[s] && p.sizeDims.every((d) => Array.isArray(p.chart[s][d]))) && SUB_CAT[p.sub] === p.cat &&
      typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) && !p.img;
  }

  /* ---------- samples (copies of samples/*.csv; fetch of local files fails on file://) ---------- */
  /*@@SAMPLES_BEGIN@@*/
  const SAMPLES = {
    clean: "Product,Handle,Category,Size,Chest (in),Waist (in),Hips (in),Inseam (in),Material,Content,Fit,Color,Price,Description,Rise (in),Sleeve (in),Body length (in)\nSlim Taper Jean,slim-taper-jean,Jeans,26,,25.5-26.5,34-35.5,30,denim,98% cotton 2% elastane,slim,indigo,98,\"Slim through the hip and thigh, tapered to the ankle. Stretch denim.\",9.5,,\nSlim Taper Jean,slim-taper-jean,Jeans,28,,27.5-28.5,35.5-37.5,30,denim,98% cotton 2% elastane,slim,indigo,98,,9.75,,\nSlim Taper Jean,slim-taper-jean,Jeans,30,,29.5-30.5,37.5-39.5,31,denim,98% cotton 2% elastane,slim,indigo,98,,10,,\nSlim Taper Jean,slim-taper-jean,Jeans,32,,31.5-32.5,39.5-41.5,31,denim,98% cotton 2% elastane,slim,indigo,98,,10.25,,\nSlim Taper Jean,slim-taper-jean,Jeans,34,,33.5-34.5,41.5-43.5,32,denim,98% cotton 2% elastane,slim,indigo,98,,10.5,,\nSlim Taper Jean,slim-taper-jean,Jeans,36,,35.5-36.5,43.5-45.5,32,denim,98% cotton 2% elastane,slim,indigo,98,,10.75,,\nRelaxed Carpenter Jean,relaxed-carpenter-jean,Jeans,26,,25-27,35-37,30,denim,100% cotton,relaxed,light blue,108,\"Roomy through the seat and leg, with a hammer loop. Rigid cotton denim.\",,,\nRelaxed Carpenter Jean,relaxed-carpenter-jean,Jeans,28,,27-29,37-39,30,denim,100% cotton,relaxed,light blue,108,,,,\nRelaxed Carpenter Jean,relaxed-carpenter-jean,Jeans,30,,29-31,39-41,31,denim,100% cotton,relaxed,light blue,108,,,,\nRelaxed Carpenter Jean,relaxed-carpenter-jean,Jeans,32,,31-33,41-43,31,denim,100% cotton,relaxed,light blue,108,,,,\nRelaxed Carpenter Jean,relaxed-carpenter-jean,Jeans,34,,33-35,43-45,32,denim,100% cotton,relaxed,light blue,108,,,,\nRelaxed Carpenter Jean,relaxed-carpenter-jean,Jeans,36,,35-37,45-47,32,denim,100% cotton,relaxed,light blue,108,,,,\nClassic Denim Jacket,classic-denim-jacket,Denim jacket,XS,32-34,26-28,,,denim,100% cotton,regular,denim,138,\"The trucker jacket: chest pockets, button front, sits at the hip.\",,,\nClassic Denim Jacket,classic-denim-jacket,Denim jacket,S,34-36,28-30,,,denim,100% cotton,regular,denim,138,,,,\nClassic Denim Jacket,classic-denim-jacket,Denim jacket,M,36-39,30-33,,,denim,100% cotton,regular,denim,138,,,,\nClassic Denim Jacket,classic-denim-jacket,Denim jacket,L,39-42,33-36,,,denim,100% cotton,regular,denim,138,,,,\nClassic Denim Jacket,classic-denim-jacket,Denim jacket,XL,42-45,36-39,,,denim,100% cotton,regular,denim,138,,,,\nEveryday Pocket Tee,everyday-pocket-tee,T-shirt,XS,31-33,25-27,,,cotton,100% cotton,regular,white,32,\"Midweight jersey with a chest pocket.\",,8,27\nEveryday Pocket Tee,everyday-pocket-tee,T-shirt,S,33-35.5,27-29.5,,,cotton,100% cotton,regular,white,32,,,8.25,28\nEveryday Pocket Tee,everyday-pocket-tee,T-shirt,M,35.5-38.5,29.5-32.5,,,cotton,100% cotton,regular,white,32,,,8.5,29\nEveryday Pocket Tee,everyday-pocket-tee,T-shirt,L,38.5-41.5,32.5-35.5,,,cotton,100% cotton,regular,white,32,,,8.75,30\nEveryday Pocket Tee,everyday-pocket-tee,T-shirt,XL,41.5-44.5,35.5-38.5,,,cotton,100% cotton,regular,white,32,,,9,31\nOxford Button-Up Shirt,oxford-button-up,Button-up shirt,XS,31.5-33.5,25.5-27.5,,,cotton,100% cotton,regular,light blue,78,\"Washed oxford cloth with a button-down collar.\",,,\nOxford Button-Up Shirt,oxford-button-up,Button-up shirt,S,33.5-35.5,27.5-29.5,,,cotton,100% cotton,regular,light blue,78,,,,\nOxford Button-Up Shirt,oxford-button-up,Button-up shirt,M,35.5-38,29.5-32,,,cotton,100% cotton,regular,light blue,78,,,,\nOxford Button-Up Shirt,oxford-button-up,Button-up shirt,L,38-41,32-35,,,cotton,100% cotton,regular,light blue,78,,,,\nOxford Button-Up Shirt,oxford-button-up,Button-up shirt,XL,41-44,35-38,,,cotton,100% cotton,regular,light blue,78,,,,\nMerino Crew Sweater,merino-crew-sweater,Sweater,XS,31-33,25-27,,,knit,100% merino wool,regular,cream,94,\"Fine-gauge merino with ribbed cuffs and hem.\",,24,25.5\nMerino Crew Sweater,merino-crew-sweater,Sweater,S,33-35,27-29,,,knit,100% merino wool,regular,cream,94,,,24.5,26.5\nMerino Crew Sweater,merino-crew-sweater,Sweater,M,35-38,29-32,,,knit,100% merino wool,regular,cream,94,,,25,27.5\nMerino Crew Sweater,merino-crew-sweater,Sweater,L,38-41,32-35,,,knit,100% merino wool,regular,cream,94,,,25.5,28.5\nMerino Crew Sweater,merino-crew-sweater,Sweater,XL,41-44,35-38,,,knit,100% merino wool,regular,cream,94,,,26,29.5\nChambray Shirt Dress,chambray-shirt-dress,Shirt dress,XS,31-32.5,24-25.5,34-35.5,,cotton,100% cotton,regular,navy,118,\"Button-front chambray with a tie belt. Falls to the knee.\",,,\nChambray Shirt Dress,chambray-shirt-dress,Shirt dress,S,32.5-34.5,25.5-27.5,35.5-37.5,,cotton,100% cotton,regular,navy,118,,,,\nChambray Shirt Dress,chambray-shirt-dress,Shirt dress,M,34.5-36.5,27.5-29.5,37.5-39.5,,cotton,100% cotton,regular,navy,118,,,,\nChambray Shirt Dress,chambray-shirt-dress,Shirt dress,L,36.5-38.5,29.5-31.5,39.5-41.5,,cotton,100% cotton,regular,navy,118,,,,\nChambray Shirt Dress,chambray-shirt-dress,Shirt dress,XL,38.5-40.5,31.5-33.5,41.5-43.5,,cotton,100% cotton,regular,navy,118,,,,\nChino Short,chino-short,Chino shorts,28,,27.5-28.5,35-37,,cotton,97% cotton 3% elastane,regular,khaki,58,\"A 7-inch chino short in stretch twill.\",,,\nChino Short,chino-short,Chino shorts,30,,29.5-30.5,37-39,,cotton,97% cotton 3% elastane,regular,khaki,58,,,,\nChino Short,chino-short,Chino shorts,32,,31.5-32.5,39-41,,cotton,97% cotton 3% elastane,regular,khaki,58,,,,\nChino Short,chino-short,Chino shorts,34,,33.5-34.5,41-43,,cotton,97% cotton 3% elastane,regular,khaki,58,,,,\nChino Short,chino-short,Chino shorts,36,,35.5-36.5,43-45,,cotton,97% cotton 3% elastane,regular,khaki,58,,,,\n",
    messy: "# Northline Denim factory sheet. Body measurements in cm. The Camp Shirt was measured FLAT across the garment (see the Measured column), so Vybe doubles it and takes off the fit ease.\nProduct name,Type,Size,Bust,Waist,Hips (cm),Inside leg,Fabric,Composition,Fit type,Colour,Price,Measured\nWide Leg Trouser,Pants,26,,68-72,92-96,80,wool,\"70% wool, 30% polyester\",relaxed,charcoal,$118.00,body\nWide Leg Trouser,Pants,28,,72/76,96 – 100,80,wool,\"70% wool, 30% polyester\",relaxed,charcoal,$118.00,body\nWide Leg Trouser,Pants,30,,76-80,100 – 104,81,wool,\"70% wool, 30% polyester\",relaxed,charcoal,$118.00,body\nWide Leg Trouser,Pants,32,,80 – 84,104/108,81,wool,\"70% wool, 30% polyester\",relaxed,charcoal,$118.00,body\nWide Leg Trouser,Pants,34,,84/88,108 to 112,82,wool,\"70% wool, 30% polyester\",relaxed,charcoal,$118.00,body\nWide Leg Trouser,Pants,36,,9O-92,112 to 116,82,wool,\"70% wool, 30% polyester\",relaxed,charcoal,$118.00,body\nRibbed Knit Polo,polo shirt,XS,80 to 84,64—68,,,knit,\"95% cotton, 5% elastane\",slim,olive,$64.00,body\nRibbed Knit Polo,polo shirt,S,84 to 90,68—74,,,knit,\"95% cotton, 5% elastane\",slim,olive,$64.00,body\nRibbed Knit Polo,polo shirt,M,90 to 96,74—80,,,knit,\"95% cotton, 5% elastane\",slim,olive,$64.00,body\nRibbed Knit Polo,polo shirt,L,96 to 102,80—86,,,knit,\"95% cotton, 5% elastane\",slim,olive,$64.00,body\nRibbed Knit Polo,polo shirt,XL,102 to 108,86—92,,,knit,\"95% cotton, 5% elastane\",slim,olive,$64.00,body\nWaxed Field Coat,Coat,S,92,,,,cotton,100% waxed cotton,regular,khaki,$210.00,body\nWaxed Field Coat,Coat,M,98,,,,cotton,100% waxed cotton,regular,khaki,$210.00,body\nWaxed Field Coat,Coat,L,104,,,,cotton,100% waxed cotton,regular,khaki,$210.00,body\nWaxed Field Coat,Coat,XL,110,,,,cotton,100% waxed cotton,regular,khaki,$210.00,body\nLinen Camp Shirt,shirt,S,48-51,,,,linen,100% linen,regular,cream,$72.00,flat (garment)\nLinen Camp Shirt,shirt,M,51-54,,,,linen,100% linen,regular,cream,$72.00,flat (garment)\nLinen Camp Shirt,shirt,L,54-57,,,,linen,100% linen,regular,cream,$72.00,flat (garment)\nLinen Camp Shirt,shirt,XL,57-60,,,,linen,100% linen,regular,cream,$72.00,flat (garment)\n",
    techpack: "Style no,NL-2041\nStyle name,Field Chino\nBrand,Northline Denim\nSeason,FW26\nCategory,Chinos\nFabric,Stretch cotton twill\nComposition,98% cotton 2% elastane\nColour,Khaki\nFit,Regular\nRetail price,$88\nBase size,32\nUnits,All measurements in inches\n\nCode,Point of measure,Tol (+/-),Grade (+/- per size),28,30,32 base,34,36,38\nA,1/2 waist relaxed,1/2,1,,,16 1/2,,,\nB,1/2 hip 3in below waist,1/2,1,,,21 1/4,,,\nC,Front rise,1/4,1/4,,,10 1/2,,,\nD,Inseam,1/2,0,,,31,,,\nE,1/2 thigh 1in below crotch,1/4,1/2,,,12 3/4,,,\nF,Leg opening,1/4,1/4,,,7 1/2,,,\n\nComments,\"Measure garment flat, relaxed. Grade rules apply per size step.\"\n",
    techpackXlsx: "UEsDBBQAAAAAAAAAAABVhN9suAMAALgDAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04IiBzdGFuZGFsb25lPSJ5ZXMiPz4KPFR5cGVzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L2NvbnRlbnQtdHlwZXMiPjxEZWZhdWx0IEV4dGVuc2lvbj0icmVscyIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1wYWNrYWdlLnJlbGF0aW9uc2hpcHMreG1sIi8+PERlZmF1bHQgRXh0ZW5zaW9uPSJ4bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi94bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii94bC93b3JrYm9vay54bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtb2ZmaWNlZG9jdW1lbnQuc3ByZWFkc2hlZXRtbC5zaGVldC5tYWluK3htbCIvPjxPdmVycmlkZSBQYXJ0TmFtZT0iL3hsL3dvcmtzaGVldHMvc2hlZXQxLnhtbCIgQ29udGVudFR5cGU9ImFwcGxpY2F0aW9uL3ZuZC5vcGVueG1sZm9ybWF0cy1vZmZpY2Vkb2N1bWVudC5zcHJlYWRzaGVldG1sLndvcmtzaGVldCt4bWwiLz48T3ZlcnJpZGUgUGFydE5hbWU9Ii94bC93b3Jrc2hlZXRzL3NoZWV0Mi54bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtb2ZmaWNlZG9jdW1lbnQuc3ByZWFkc2hlZXRtbC53b3Jrc2hlZXQreG1sIi8+PE92ZXJyaWRlIFBhcnROYW1lPSIveGwvc2hhcmVkU3RyaW5ncy54bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtb2ZmaWNlZG9jdW1lbnQuc3ByZWFkc2hlZXRtbC5zaGFyZWRTdHJpbmdzK3htbCIvPjxPdmVycmlkZSBQYXJ0TmFtZT0iL3hsL3N0eWxlcy54bWwiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtb2ZmaWNlZG9jdW1lbnQuc3ByZWFkc2hlZXRtbC5zdHlsZXMreG1sIi8+PC9UeXBlcz5QSwMEFAAAAAAAAAAAAAZZx4IoAQAAKAEAAAsAAABfcmVscy8ucmVsczw/eG1sIHZlcnNpb249IjEuMCIgZW5jb2Rpbmc9IlVURi04IiBzdGFuZGFsb25lPSJ5ZXMiPz4KPFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ4bC93b3JrYm9vay54bWwiLz48L1JlbGF0aW9uc2hpcHM+UEsDBBQAAAAAAAAAAABypfBVRQEAAEUBAAAPAAAAeGwvd29ya2Jvb2sueG1sPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9InllcyI/Pgo8d29ya2Jvb2sgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9zcHJlYWRzaGVldG1sLzIwMDYvbWFpbiIgeG1sbnM6cj0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcyI+PHNoZWV0cz48c2hlZXQgbmFtZT0iQk9NIiBzaGVldElkPSIxIiByOmlkPSJySWQxIi8+PHNoZWV0IG5hbWU9IlNwZWMiIHNoZWV0SWQ9IjIiIHI6aWQ9InJJZDIiLz48L3NoZWV0cz48L3dvcmtib29rPlBLAwQUAAAAAAAAAAAAze+sGMICAADCAgAAGgAAAHhsL19yZWxzL3dvcmtib29rLnhtbC5yZWxzPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9InllcyI/Pgo8UmVsYXRpb25zaGlwcyB4bWxucz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3BhY2thZ2UvMjAwNi9yZWxhdGlvbnNoaXBzIj48UmVsYXRpb25zaGlwIElkPSJySWQxIiBUeXBlPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvb2ZmaWNlRG9jdW1lbnQvMjAwNi9yZWxhdGlvbnNoaXBzL3dvcmtzaGVldCIgVGFyZ2V0PSJ3b3Jrc2hlZXRzL3NoZWV0MS54bWwiLz48UmVsYXRpb25zaGlwIElkPSJySWQyIiBUeXBlPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvb2ZmaWNlRG9jdW1lbnQvMjAwNi9yZWxhdGlvbnNoaXBzL3dvcmtzaGVldCIgVGFyZ2V0PSJ3b3Jrc2hlZXRzL3NoZWV0Mi54bWwiLz48UmVsYXRpb25zaGlwIElkPSJySWQzIiBUeXBlPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvb2ZmaWNlRG9jdW1lbnQvMjAwNi9yZWxhdGlvbnNoaXBzL3N0eWxlcyIgVGFyZ2V0PSJzdHlsZXMueG1sIi8+PFJlbGF0aW9uc2hpcCBJZD0icklkNCIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9zaGFyZWRTdHJpbmdzIiBUYXJnZXQ9InNoYXJlZFN0cmluZ3MueG1sIi8+PC9SZWxhdGlvbnNoaXBzPlBLAwQUAAAAAAAAAAAA/N08/gACAAAAAgAADQAAAHhsL3N0eWxlcy54bWw8P3htbCB2ZXJzaW9uPSIxLjAiIGVuY29kaW5nPSJVVEYtOCIgc3RhbmRhbG9uZT0ieWVzIj8+CjxzdHlsZVNoZWV0IHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvc3ByZWFkc2hlZXRtbC8yMDA2L21haW4iPjxmb250cyBjb3VudD0iMSI+PGZvbnQ+PHN6IHZhbD0iMTEiLz48bmFtZSB2YWw9IkNhbGlicmkiLz48L2ZvbnQ+PC9mb250cz48ZmlsbHMgY291bnQ9IjEiPjxmaWxsPjxwYXR0ZXJuRmlsbCBwYXR0ZXJuVHlwZT0ibm9uZSIvPjwvZmlsbD48L2ZpbGxzPjxib3JkZXJzIGNvdW50PSIxIj48Ym9yZGVyLz48L2JvcmRlcnM+PGNlbGxTdHlsZVhmcyBjb3VudD0iMSI+PHhmIG51bUZtdElkPSIwIiBmb250SWQ9IjAiIGZpbGxJZD0iMCIgYm9yZGVySWQ9IjAiLz48L2NlbGxTdHlsZVhmcz48Y2VsbFhmcyBjb3VudD0iMSI+PHhmIG51bUZtdElkPSIwIiBmb250SWQ9IjAiIGZpbGxJZD0iMCIgYm9yZGVySWQ9IjAiIHhmSWQ9IjAiLz48L2NlbGxYZnM+PC9zdHlsZVNoZWV0PlBLAwQUAAAAAAAAAAAAaPQZOP4MAAD+DAAAFAAAAHhsL3NoYXJlZFN0cmluZ3MueG1sPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9InllcyI/Pgo8c3N0IHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvc3ByZWFkc2hlZXRtbC8yMDA2L21haW4iIGNvdW50PSI2OCIgdW5pcXVlQ291bnQ9IjY4Ij48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+SXRlbTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5EZXNjcmlwdGlvbjwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5TdXBwbGllcjwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5RdHk8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+U2hlbGwgZmFicmljPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPlN0cmV0Y2ggY290dG9uIHR3aWxsLCA5OCUgY290dG9uIDIlIGVsYXN0YW5lPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPk1pbGwgMTI8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+MS40IG08L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+QnV0dG9uPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPjIwTCBzaGFuaywgYW50aXF1ZSBicmFzczwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5UcmltcyBDbzwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5aaXBwZXI8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+Tm8uIDQgYnJhc3MgZmx5IHppcDwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5MYWJlbDwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5Xb3ZlbiBtYWluIGxhYmVsPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkxhYmVscyBMdGQ8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+U3R5bGUgbm88L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+TkwtMjA0MTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5TdHlsZSBuYW1lPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkZpZWxkIENoaW5vPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkJyYW5kPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPk5vcnRobGluZSBEZW5pbTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5TZWFzb248L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+RlcyNjwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5DYXRlZ29yeTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5DaGlub3M8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+RmFicmljPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPlN0cmV0Y2ggY290dG9uIHR3aWxsPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkNvbXBvc2l0aW9uPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPjk4JSBjb3R0b24gMiUgZWxhc3RhbmU8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+Q29sb3VyPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPktoYWtpPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkZpdDwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5SZWd1bGFyPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPlJldGFpbCBwcmljZTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj4kODg8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+QmFzZSBzaXplPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPjMyPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPlVuaXRzPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkFsbCBtZWFzdXJlbWVudHMgaW4gaW5jaGVzPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkNvZGU8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+UG9pbnQgb2YgbWVhc3VyZTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5Ub2wgKCsvLSk8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+R3JhZGUgKCsvLSBwZXIgc2l6ZSk8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+Mjg8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+MzA8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+MzIgYmFzZTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj4zNDwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj4zNjwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj4zODwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5BPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPjEvMiB3YWlzdCByZWxheGVkPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPjEvMjwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj4xPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkI8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+MS8yIGhpcCAzaW4gYmVsb3cgd2Fpc3Q8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+QzwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5Gcm9udCByaXNlPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPjEvNDwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5EPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkluc2VhbTwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj4wPC90Pjwvc2k+PHNpPjx0IHhtbDpzcGFjZT0icHJlc2VydmUiPkU8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+MS8yIHRoaWdoIDFpbiBiZWxvdyBjcm90Y2g8L3Q+PC9zaT48c2k+PHQgeG1sOnNwYWNlPSJwcmVzZXJ2ZSI+RjwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5MZWcgb3BlbmluZzwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5Db21tZW50czwvdD48L3NpPjxzaT48dCB4bWw6c3BhY2U9InByZXNlcnZlIj5NZWFzdXJlIGdhcm1lbnQgZmxhdCwgcmVsYXhlZC4gR3JhZGUgcnVsZXMgYXBwbHkgcGVyIHNpemUgc3RlcC48L3Q+PC9zaT48L3NzdD5QSwMEFAAAAAAAAAAAAM0Ptk8iAwAAIgMAABgAAAB4bC93b3Jrc2hlZXRzL3NoZWV0MS54bWw8P3htbCB2ZXJzaW9uPSIxLjAiIGVuY29kaW5nPSJVVEYtOCIgc3RhbmRhbG9uZT0ieWVzIj8+Cjx3b3Jrc2hlZXQgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9zcHJlYWRzaGVldG1sLzIwMDYvbWFpbiI+PHNoZWV0RGF0YT48cm93IHI9IjEiPjxjIHI9IkExIiB0PSJzIj48dj4wPC92PjwvYz48YyByPSJCMSIgdD0icyI+PHY+MTwvdj48L2M+PGMgcj0iQzEiIHQ9InMiPjx2PjI8L3Y+PC9jPjxjIHI9IkQxIiB0PSJzIj48dj4zPC92PjwvYz48L3Jvdz48cm93IHI9IjIiPjxjIHI9IkEyIiB0PSJzIj48dj40PC92PjwvYz48YyByPSJCMiIgdD0icyI+PHY+NTwvdj48L2M+PGMgcj0iQzIiIHQ9InMiPjx2PjY8L3Y+PC9jPjxjIHI9IkQyIiB0PSJzIj48dj43PC92PjwvYz48L3Jvdz48cm93IHI9IjMiPjxjIHI9IkEzIiB0PSJzIj48dj44PC92PjwvYz48YyByPSJCMyIgdD0icyI+PHY+OTwvdj48L2M+PGMgcj0iQzMiIHQ9InMiPjx2PjEwPC92PjwvYz48YyByPSJEMyI+PHY+MTwvdj48L2M+PC9yb3c+PHJvdyByPSI0Ij48YyByPSJBNCIgdD0icyI+PHY+MTE8L3Y+PC9jPjxjIHI9IkI0IiB0PSJzIj48dj4xMjwvdj48L2M+PGMgcj0iQzQiIHQ9InMiPjx2PjEwPC92PjwvYz48YyByPSJENCI+PHY+MTwvdj48L2M+PC9yb3c+PHJvdyByPSI1Ij48YyByPSJBNSIgdD0icyI+PHY+MTM8L3Y+PC9jPjxjIHI9IkI1IiB0PSJzIj48dj4xNDwvdj48L2M+PGMgcj0iQzUiIHQ9InMiPjx2PjE1PC92PjwvYz48YyByPSJENSI+PHY+MTwvdj48L2M+PC9yb3c+PC9zaGVldERhdGE+PC93b3Jrc2hlZXQ+UEsDBBQAAAAAAAAAAAAxIrgNvAkAALwJAAAYAAAAeGwvd29ya3NoZWV0cy9zaGVldDIueG1sPD94bWwgdmVyc2lvbj0iMS4wIiBlbmNvZGluZz0iVVRGLTgiIHN0YW5kYWxvbmU9InllcyI/Pgo8d29ya3NoZWV0IHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvc3ByZWFkc2hlZXRtbC8yMDA2L21haW4iPjxzaGVldERhdGE+PHJvdyByPSIxIj48YyByPSJBMSIgdD0icyI+PHY+MTY8L3Y+PC9jPjxjIHI9IkIxIiB0PSJzIj48dj4xNzwvdj48L2M+PC9yb3c+PHJvdyByPSIyIj48YyByPSJBMiIgdD0icyI+PHY+MTg8L3Y+PC9jPjxjIHI9IkIyIiB0PSJzIj48dj4xOTwvdj48L2M+PC9yb3c+PHJvdyByPSIzIj48YyByPSJBMyIgdD0icyI+PHY+MjA8L3Y+PC9jPjxjIHI9IkIzIiB0PSJzIj48dj4yMTwvdj48L2M+PC9yb3c+PHJvdyByPSI0Ij48YyByPSJBNCIgdD0icyI+PHY+MjI8L3Y+PC9jPjxjIHI9IkI0IiB0PSJzIj48dj4yMzwvdj48L2M+PC9yb3c+PHJvdyByPSI1Ij48YyByPSJBNSIgdD0icyI+PHY+MjQ8L3Y+PC9jPjxjIHI9IkI1IiB0PSJzIj48dj4yNTwvdj48L2M+PC9yb3c+PHJvdyByPSI2Ij48YyByPSJBNiIgdD0icyI+PHY+MjY8L3Y+PC9jPjxjIHI9IkI2IiB0PSJzIj48dj4yNzwvdj48L2M+PC9yb3c+PHJvdyByPSI3Ij48YyByPSJBNyIgdD0icyI+PHY+Mjg8L3Y+PC9jPjxjIHI9IkI3IiB0PSJzIj48dj4yOTwvdj48L2M+PC9yb3c+PHJvdyByPSI4Ij48YyByPSJBOCIgdD0icyI+PHY+MzA8L3Y+PC9jPjxjIHI9IkI4IiB0PSJzIj48dj4zMTwvdj48L2M+PC9yb3c+PHJvdyByPSI5Ij48YyByPSJBOSIgdD0icyI+PHY+MzI8L3Y+PC9jPjxjIHI9IkI5IiB0PSJzIj48dj4zMzwvdj48L2M+PC9yb3c+PHJvdyByPSIxMCI+PGMgcj0iQTEwIiB0PSJzIj48dj4zNDwvdj48L2M+PGMgcj0iQjEwIiB0PSJzIj48dj4zNTwvdj48L2M+PC9yb3c+PHJvdyByPSIxMSI+PGMgcj0iQTExIiB0PSJzIj48dj4zNjwvdj48L2M+PGMgcj0iQjExIiB0PSJzIj48dj4zNzwvdj48L2M+PC9yb3c+PHJvdyByPSIxMiI+PGMgcj0iQTEyIiB0PSJzIj48dj4zODwvdj48L2M+PGMgcj0iQjEyIiB0PSJzIj48dj4zOTwvdj48L2M+PC9yb3c+PHJvdyByPSIxMyI+PC9yb3c+PHJvdyByPSIxNCI+PGMgcj0iQTE0IiB0PSJzIj48dj40MDwvdj48L2M+PGMgcj0iQjE0IiB0PSJzIj48dj40MTwvdj48L2M+PGMgcj0iQzE0IiB0PSJzIj48dj40Mjwvdj48L2M+PGMgcj0iRDE0IiB0PSJzIj48dj40Mzwvdj48L2M+PGMgcj0iRTE0IiB0PSJzIj48dj40NDwvdj48L2M+PGMgcj0iRjE0IiB0PSJzIj48dj40NTwvdj48L2M+PGMgcj0iRzE0IiB0PSJzIj48dj40Njwvdj48L2M+PGMgcj0iSDE0IiB0PSJzIj48dj40Nzwvdj48L2M+PGMgcj0iSTE0IiB0PSJzIj48dj40ODwvdj48L2M+PGMgcj0iSjE0IiB0PSJzIj48dj40OTwvdj48L2M+PC9yb3c+PHJvdyByPSIxNSI+PGMgcj0iQTE1IiB0PSJzIj48dj41MDwvdj48L2M+PGMgcj0iQjE1IiB0PSJzIj48dj41MTwvdj48L2M+PGMgcj0iQzE1IiB0PSJzIj48dj41Mjwvdj48L2M+PGMgcj0iRDE1IiB0PSJzIj48dj41Mzwvdj48L2M+PGMgcj0iRzE1Ij48dj4xNi41PC92PjwvYz48L3Jvdz48cm93IHI9IjE2Ij48YyByPSJBMTYiIHQ9InMiPjx2PjU0PC92PjwvYz48YyByPSJCMTYiIHQ9InMiPjx2PjU1PC92PjwvYz48YyByPSJDMTYiIHQ9InMiPjx2PjUyPC92PjwvYz48YyByPSJEMTYiIHQ9InMiPjx2PjUzPC92PjwvYz48YyByPSJHMTYiPjx2PjIxLjI1PC92PjwvYz48L3Jvdz48cm93IHI9IjE3Ij48YyByPSJBMTciIHQ9InMiPjx2PjU2PC92PjwvYz48YyByPSJCMTciIHQ9InMiPjx2PjU3PC92PjwvYz48YyByPSJDMTciIHQ9InMiPjx2PjU4PC92PjwvYz48YyByPSJEMTciIHQ9InMiPjx2PjU4PC92PjwvYz48YyByPSJHMTciPjx2PjEwLjU8L3Y+PC9jPjwvcm93Pjxyb3cgcj0iMTgiPjxjIHI9IkExOCIgdD0icyI+PHY+NTk8L3Y+PC9jPjxjIHI9IkIxOCIgdD0icyI+PHY+NjA8L3Y+PC9jPjxjIHI9IkMxOCIgdD0icyI+PHY+NTI8L3Y+PC9jPjxjIHI9IkQxOCIgdD0icyI+PHY+NjE8L3Y+PC9jPjxjIHI9IkcxOCI+PHY+MzE8L3Y+PC9jPjwvcm93Pjxyb3cgcj0iMTkiPjxjIHI9IkExOSIgdD0icyI+PHY+NjI8L3Y+PC9jPjxjIHI9IkIxOSIgdD0icyI+PHY+NjM8L3Y+PC9jPjxjIHI9IkMxOSIgdD0icyI+PHY+NTg8L3Y+PC9jPjxjIHI9IkQxOSIgdD0icyI+PHY+NTI8L3Y+PC9jPjxjIHI9IkcxOSI+PHY+MTIuNzU8L3Y+PC9jPjwvcm93Pjxyb3cgcj0iMjAiPjxjIHI9IkEyMCIgdD0icyI+PHY+NjQ8L3Y+PC9jPjxjIHI9IkIyMCIgdD0icyI+PHY+NjU8L3Y+PC9jPjxjIHI9IkMyMCIgdD0icyI+PHY+NTg8L3Y+PC9jPjxjIHI9IkQyMCIgdD0icyI+PHY+NTg8L3Y+PC9jPjxjIHI9IkcyMCI+PHY+Ny41PC92PjwvYz48L3Jvdz48cm93IHI9IjIxIj48L3Jvdz48cm93IHI9IjIyIj48YyByPSJBMjIiIHQ9InMiPjx2PjY2PC92PjwvYz48YyByPSJCMjIiIHQ9InMiPjx2PjY3PC92PjwvYz48L3Jvdz48L3NoZWV0RGF0YT48L3dvcmtzaGVldD5QSwECFAAUAAAAAAAAAAAAVYTfbLgDAAC4AwAAEwAAAAAAAAAAAAAAAAAAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUABQAAAAAAAAAAAAGWceCKAEAACgBAAALAAAAAAAAAAAAAAAAAOkDAABfcmVscy8ucmVsc1BLAQIUABQAAAAAAAAAAABypfBVRQEAAEUBAAAPAAAAAAAAAAAAAAAAADoFAAB4bC93b3JrYm9vay54bWxQSwECFAAUAAAAAAAAAAAAze+sGMICAADCAgAAGgAAAAAAAAAAAAAAAACsBgAAeGwvX3JlbHMvd29ya2Jvb2sueG1sLnJlbHNQSwECFAAUAAAAAAAAAAAA/N08/gACAAAAAgAADQAAAAAAAAAAAAAAAACmCQAAeGwvc3R5bGVzLnhtbFBLAQIUABQAAAAAAAAAAABo9Bk4/gwAAP4MAAAUAAAAAAAAAAAAAAAAANELAAB4bC9zaGFyZWRTdHJpbmdzLnhtbFBLAQIUABQAAAAAAAAAAADND7ZPIgMAACIDAAAYAAAAAAAAAAAAAAAAAAEZAAB4bC93b3Jrc2hlZXRzL3NoZWV0MS54bWxQSwECFAAUAAAAAAAAAAAAMSK4DbwJAAC8CQAAGAAAAAAAAAAAAAAAAABZHAAAeGwvd29ya3NoZWV0cy9zaGVldDIueG1sUEsFBgAAAAAIAAgACAIAAEsmAAAAAA==",
  };
  /*@@SAMPLES_END@@*/

  /* ---------- files: CSV/TSV text or an Excel workbook (js/xlsx-lite.js) ---------- */
  const NO_XLSX = "This browser can't open .xlsx. Save as CSV.";
  const MAX_FILE = 20 * 1024 * 1024;
  const TOO_BIG = 'That file is over 20 MB. Save just the size chart sheet as .xlsx or CSV.';
  // How much a sheet looks like a size chart: xlsx-lite's name/header score plus columns autoMap knows as measurements.
  function scoreSheet(sheet) {
    const X = Vy.xlsx;
    const rows = (sheet && sheet.rows) || [];
    let hits = 0;
    rows.slice(0, 15).forEach((r) => { hits = Math.max(hits, autoMap(r).filter((m) => ALL_DIMS.includes(m.field)).length); });
    const pom = Vy.techpack ? Vy.techpack.pomHits(rows) : 0; // points of measure down the first column: a tech pack's spec page
    return (X && X.scoreSheet ? X.scoreSheet(rows, sheet.name) : 0) + hits + pom;
  }
  function pickSheetIndex(sheets) {
    let best = 0, top = -1;
    (sheets || []).forEach((sh, i) => { const sc = scoreSheet(sh); if (sc > top) { top = sc; best = i; } });
    return best;
  }
  // bytes (ArrayBuffer|Uint8Array) + file name -> Promise of
  // {text} for delimited text, {sheets, pick} for a workbook, or {error: code, msg} for anything we can't read.
  function readImportFile(bytes, name) {
    const X = Vy.xlsx;
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    if (u8.length > MAX_FILE) return Promise.resolve({ error: 'toolarge', msg: TOO_BIG });
    const kind = X ? X.sniff(u8) : (u8[0] === 0x50 && u8[1] === 0x4B ? 'zip' : 'text');
    const binaryName = /\.(xlsx|xlsm|xls|pdf|numbers)$/i.test(name || '');
    if (kind === 'text' && !binaryName) {
      return Promise.resolve({ text: new TextDecoder('utf-8').decode(u8) });
    }
    if (!X) return Promise.resolve({ error: 'noxlsx', msg: NO_XLSX });
    return X.readTable(u8).then((wb) => {
      const sheets = wb.sheets || [];
      if (!sheets.length) return { error: 'empty', msg: 'That workbook has no filled-in sheets. It needs a row of column names and at least one row of sizes.' };
      return { sheets, pick: pickSheetIndex(sheets) };
    }, (e) => {
      const code = (e && e.code) || 'corrupt';
      return { error: code, msg: X.MESSAGES[code] || X.MESSAGES.corrupt };
    });
  }

  const catalog = (Vy.catalog = {
    parseDelimited, autoMap, headerKey, parseRange, guessUnit, mapSub, mapColor, mapMaterial, mapFit, orderSizes,
    buildProducts, importText, prepareTable, exportCSV, TEMPLATE_CSV, sheetsCsvUrl, mergeImported, validStored, slugify,
    FIELDS, FIT_EASE_IN, PLAUSIBLE, SUB_CAT, SAMPLES,
    // manual entry
    nearestColorName, formDims, newEntry, formToTable, checkEntry, productToEntry, convertEntryUnits, applyPreset, upsertProduct, manualProduct,
    SIZE_PRESETS, COLORS, MATERIALS,
    // files
    readImportFile, scoreSheet, pickSheetIndex,
  });

  /* ================= app glue (runs only in the browser, after boot) ================= */
  const STORE_KEY = 'catalog';
  const stored = () => { const v = Vy.store ? Vy.store.get(STORE_KEY, []) : []; return Array.isArray(v) ? v.filter(validStored) : []; };
  // lastSaved: false when the browser kept the catalog in memory only (storage full or blocked), so the toast can say so.
  let lastSaved = true;
  const save = (list) => { lastSaved = !Vy.store || Vy.store.set(STORE_KEY, list) !== false; return lastSaved; };
  const SESSION_ONLY = 'Saved for this session only';
  // A toast from before (say "Added Demo Tee to the store") shouldn't sit over the next import step.
  const hideToast = () => { const t = typeof document !== 'undefined' && document.getElementById('toast'); if (t) t.classList.remove('show'); };
  const importedOf = (api) => api.STORE.products.filter((p) => p.imported);

  function dropImported(api) {
    const ps = api.STORE.products;
    for (let i = ps.length - 1; i >= 0; i--) if (ps[i].imported) ps.splice(i, 1);
  }
  function clearCatalog(api) {
    if (Vy.store) Vy.store.del(STORE_KEY);
    dropImported(api);
    ui = null;
  }

  function removeProduct(api, id) {
    const ps = api.STORE.products;
    const i = ps.findIndex((p) => p.id === id && p.imported);
    if (i < 0) return null;
    const [p] = ps.splice(i, 1);
    save(importedOf(api));
    const st = api.state;
    if (st.fitItem === id) { st.fitItem = 'nd-jean'; st.fitSize = null; }
    return p;
  }

  function addProducts(api, products) {
    const cur = importedOf(api);
    const { list } = mergeImported(cur, products);
    dropImported(api);
    list.forEach((p) => api.STORE.products.push(p));
    save(list);
    return list;
  }

  /* ---------- import sheet state ---------- */
  let ui = null; // {step: 1|'pick'|2, text, source, table, mapping, flat, result, msg, busy, file, sheets, pick}
  const newUi = () => ({ step: 1, text: '', source: '', table: null, mapping: null, flat: false, result: null, msg: '', busy: false, paste: '', url: '', file: '', sheets: null, pick: 0, suggested: 0, techpack: null });

  function rebuild(api) {
    if (!ui || !ui.table) return;
    const ids = api.STORE.products.filter((p) => !p.imported).map((p) => p.id).concat(importedOf(api).map((p) => p.id));
    ui.result = buildProducts(ui.table, ui.mapping, { flat: ui.flat, brand: api.STORE.brand, existingIds: ids });
  }

  // A file from the picker: CSV/TSV text goes straight to loadText; a workbook with several sheets asks which one first.
  function loadFile(api, bytes, name) {
    ui.busy = true; ui.msg = ''; api.refreshSheet();
    return readImportFile(bytes, name).then((r) => {
      if (!ui) return;
      ui.busy = false;
      if (r.error) { ui.msg = r.msg; ui.step = 1; ui.sheets = null; api.refreshSheet(); return; }
      if (r.text != null) { ui.sheets = null; loadText(api, r.text, name); return; }
      ui.file = name; ui.sheets = r.sheets; ui.pick = ui.suggested = r.pick;
      if (r.sheets.length === 1) { useSheet(api, 0); return; }
      ui.step = 'pick'; hideToast(); api.refreshSheet();
    });
  }
  // "Try a tech pack": the embedded .xlsx (base64, stored entries, so no DecompressionStream needed) goes straight to its
  // spec sheet; back still offers the sheet list. Without xlsx-lite, the same tech pack as CSV.
  function loadTechpackSample(api) {
    const name = 'techpack-example.xlsx';
    if (!Vy.xlsx || typeof atob !== 'function' || !SAMPLES.techpackXlsx) { ui.sheets = null; loadText(api, SAMPLES.techpack, 'Tech pack sample'); return Promise.resolve(); }
    const bin = atob(SAMPLES.techpackXlsx), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    ui.busy = true; ui.msg = ''; api.refreshSheet();
    return readImportFile(bytes, name).then((r) => {
      if (!ui) return;
      ui.busy = false;
      if (!r.sheets) { ui.sheets = null; loadText(api, SAMPLES.techpack, 'Tech pack sample'); return; }
      ui.file = name; ui.sheets = r.sheets; ui.pick = ui.suggested = r.pick;
      useSheet(api, r.pick);
    });
  }
  function useSheet(api, i) {
    const sh = ui.sheets && ui.sheets[i];
    if (!sh) return;
    ui.pick = i;
    loadText(api, Vy.xlsx.toDelimited(sh.rows), ui.sheets.length > 1 ? `${ui.file} · ${sh.name}` : ui.file);
  }

  function loadText(api, text, source) {
    const { table, mapping, techpack } = prepareTable(text);
    if (!table.header.length || !table.rows.length) {
      ui.msg = 'That file looks empty. It needs a row of column names and at least one row of sizes.';
      ui.step = 1; api.refreshSheet(); return;
    }
    if (/^\s*<(!doctype|html)/i.test(text)) {
      ui.msg = SHEETS_FAIL; ui.step = 1; api.refreshSheet(); return;
    }
    ui.table = table; ui.mapping = mapping; ui.techpack = techpack; ui.source = source; ui.msg = ''; ui.step = 2;
    hideToast();
    // A "Measured" column handles flat rows itself; otherwise start with the box unticked.
    ui.flat = false;
    rebuild(api);
    api.refreshSheet();
    const sh = typeof document !== 'undefined' && document.getElementById('sheet');
    if (sh) sh.scrollTop = 0;
  }

  const SHEETS_FAIL = "Couldn't reach Google Sheets. You may be offline, or the sheet isn't shared. In Sheets use File → Download → CSV, or copy the cells and paste them here.";

  function fetchSheet(api, url) {
    const csv = sheetsCsvUrl(url);
    if (!csv) { ui.msg = "That doesn't look like a Google Sheets link. It should start with https://docs.google.com/spreadsheets/d/"; api.refreshSheet(); return; }
    ui.busy = true; ui.msg = ''; ui.url = url; api.refreshSheet();
    const done = (fn) => (x) => { if (!ui) return; ui.busy = false; fn(x); };
    if (typeof fetch !== 'function') { done(() => { ui.msg = SHEETS_FAIL; api.refreshSheet(); })(); return; }
    fetch(csv, { credentials: 'omit' })
      .then((r) => { if (!r.ok) throw new Error('status ' + r.status); return r.text(); })
      .then(done((t) => loadText(api, t, 'Google Sheet')))
      .catch(done(() => { ui.msg = SHEETS_FAIL; api.refreshSheet(); }));
  }

  /* ---------- manual entry form ---------- */
  // ui = {mode:'form', entry, editId, check, touched:{name, sub, price, rows:WeakSet of typed rows, any}, tried}
  const isForm = () => !!(ui && ui.mode === 'form');
  const formUnitOf = (api) => (api.state.units === 'metric' ? 'cm' : 'in');
  const newFormUi = (api, entry, editId) => ({ mode: 'form', entry, editId: editId || null, check: null, touched: { rows: new WeakSet(), any: false }, tried: !!editId });

  function runCheck(api) {
    const ids = api.STORE.products.map((p) => p.id).filter((id) => id !== ui.editId);
    ui.check = checkEntry(ui.entry, { brand: api.STORE.brand, existingIds: ids });
    return ui.check;
  }

  let checkTimer = null;
  function scheduleCheck(api) {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => { if (!isForm()) return; runCheck(api); paintIssues(); }, 250);
  }

  // Full re-render, only for structural changes (sizes, category, units, body/flat, extras). Puts focus back where it was.
  function rerender(api, focusSel) {
    clearTimeout(checkTimer);
    let sel = focusSel || null;
    const a = typeof document !== 'undefined' ? document.activeElement : null;
    if (!sel && a && a.closest && a.closest('#vyCatForm')) {
      if (a.id) sel = '#' + a.id;
      else if (a.dataset.action) sel = `[data-action="${a.dataset.action}"]` + ['v', 'k', 'i'].map((k) => (a.dataset[k] != null ? `[data-${k}="${a.dataset[k]}"]` : '')).join('');
    }
    runCheck(api);
    api.refreshSheet();
    paintIssues();
    if (sel) { const el = document.querySelector('#vyCatForm ' + sel); if (el) el.focus({ preventScroll: true }); }
  }

  const anyLevel = (list) => (list.some((x) => x.level === 'bad') ? 'bad' : list.length ? 'warn' : '');
  function setIssue(el, list) {
    if (!el) return;
    const box = el.closest('.vy-cf-cell, .vy-cf-wrap') || el;
    const lv = anyLevel(list);
    box.classList.toggle('bad', lv === 'bad');
    box.classList.toggle('warn', lv === 'warn');
    if (lv === 'bad') el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    const m = document.getElementById(el.id + '-m');
    if (m) {
      const seen = new Set();
      m.textContent = list.map((x) => x.short).filter((s) => !seen.has(s) && seen.add(s)).join(' ');
    }
  }

  // Updates marks, messages, the summary and the Save state in place: never touches the inputs' values, so focus and caret stay.
  // The size grid scrolls sideways on a phone: a fade on the right edge and a hint while there is more to see.
  function markGrid() {
    if (typeof document === 'undefined') return;
    const g = document.querySelector('#vyCatForm .vy-cf-grid');
    if (!g) return;
    const more = g.scrollWidth - g.clientWidth > 4, atEnd = g.scrollLeft + g.clientWidth >= g.scrollWidth - 4;
    g.parentNode.classList.toggle('more', more && !atEnd);
    const hint = document.getElementById('vyCfSwipe');
    if (hint) hint.hidden = !more;
  }

  function paintIssues() {
    if (typeof document === 'undefined' || !isForm() || !ui.check) return;
    const root = document.getElementById('vyCatForm');
    if (!root) return;
    markGrid();
    const ck = ui.check, tc = ui.touched;
    const shown = [];
    const vis = (list, on) => { const l = on ? list || [] : []; l.forEach((x) => shown.push(x)); return l; };
    root.querySelectorAll('input[data-cell]').forEach((inp) => {
      const [i, d] = inp.dataset.cell.split(':');
      setIssue(inp, vis((ck.cells[+i] || {})[d], ui.tried || tc.rows.has(ui.entry.sizes[+i])));
    });
    ['name', 'sub', 'price'].forEach((f) => setIssue(root.querySelector(`[data-f="${f}"]`), vis(ck.form[f], ui.tried || tc[f])));
    vis(ck.form.sizes, ui.tried);
    vis(ck.form.general, ui.tried || tc.any);
    const sum = document.getElementById('vyCfIssues');
    if (sum) {
      const uniq = (lv) => Array.from(new Set(shown.filter((x) => x.level === lv).map((x) => x.msg)));
      const bad = uniq('bad'), warn = uniq('warn');
      const li = (l) => l.map((m) => `<li>${escH(m)}</li>`).join('');
      sum.innerHTML = (bad.length ? `<p class="vy-cat-h bad">Fix before saving</p><ul class="vy-cat-issues bad">${li(bad)}</ul>` : '') +
        (warn.length ? `<p class="vy-cat-h warn">Worth a look</p><ul class="vy-cat-issues warn">${li(warn)}</ul>` : '') +
        (ck.notes.length && ck.product ? `<ul class="vy-cat-issues info">${li(ck.notes)}</ul>` : '');
    }
    const save = document.getElementById('vyCfSave');
    if (save) save.setAttribute('aria-disabled', ck.ok ? 'false' : 'true');
    const st = document.getElementById('vyCfStatus');
    if (st) {
      const first = [].concat(ck.form.name || [], ck.form.sub || [], ck.form.sizes || [], ck.form.price || [], ck.form.general || [])
        .concat(...ck.cells.map((c) => [].concat(...Object.values(c)))).find((x) => x.level === 'bad');
      st.textContent = ck.ok ? (ck.product ? `Ready: ${ck.product.sizes.length} size${ck.product.sizes.length === 1 ? '' : 's'}.` : '')
        : first ? 'To save: ' + first.msg.replace(/^This product /, 'A size ') : '';
    }
  }
  const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const PLACE = { in: { chest: '36-38', waist: '30-32', hip: '38-40', inseam: '31', rise: '10.5', sleeve: '25', body: '28' },
    cm: { chest: '91-97', waist: '76-81', hip: '97-102', inseam: '79', rise: '27', sleeve: '64', body: '71' } };

  function formHTML(api) {
    const esc = api.esc, e = ui.entry, u = e.unit;
    if (!ui.check) runCheck(api);
    const dims = formDims(e);
    const g = dimGroup(e.sub);
    const seg = (f, opts, label) => `<div class="vy-cf-seg" role="group" aria-label="${esc(label)}">${opts.map(([v, l]) =>
      `<button type="button" data-action="cat-set" data-f="${f}" data-v="${v}" aria-pressed="${e[f] === v}">${esc(l)}</button>`).join('')}</div>`;
    const catOpts = `<option value=""${e.sub ? '' : ' selected'}>Choose a category</option>` + [['top', 'Tops'], ['outerwear', 'Outerwear'], ['bottom', 'Bottoms']].map(([c, l]) =>
      `<optgroup label="${l}">${Object.keys(SUB_CAT).filter((s) => SUB_CAT[s] === c).map((s) => `<option value="${s}"${s === e.sub ? ' selected' : ''}>${esc(subLabel(s))}</option>`).join('')}</optgroup>`).join('');
    const matOpts = `<option value="">Automatic</option>` + MATERIALS.map((m) => `<option value="${m}"${m === e.material ? ' selected' : ''}>${capital(m)}</option>`).join('');
    const hex = /^#[0-9a-f]{6}$/i.test(e.color) ? e.color.toUpperCase() : COLOR_HEX.navy;
    const swatches = COLORS.map(([n, h]) => `<button type="button" class="vy-cf-sw" data-action="cat-color" data-v="${h}" style="--sw:${h}" aria-pressed="${h === hex}" aria-label="${capital(n)}" title="${capital(n)}"></button>`).join('');
    const ease = FIT_EASE_IN[e.fit] || 3;
    const ext = Array.from(new Set((g ? FORM_EXTRAS[g] : []).concat(LEN_DIMS)));
    const field = (f, label, input, hint) => `<div class="vy-cf-wrap"><label class="vy-cat-field" for="vyCf-${f}"><span>${label}</span></label>${input}<small id="vyCf-${f}-m" class="vy-cf-msg"></small>${hint || ''}</div>`;

    const head = `<tr><th scope="col" class="vy-cf-sizecol">Size</th>${dims.map((d) => `<th scope="col">${DIM_LABEL[d]} <span class="vy-cf-u">${u}</span></th>`).join('')}<th scope="col"><span class="vy-sr">Move or remove</span></th></tr>`;
    const n = e.sizes.length;
    const rows = e.sizes.map((r, i) => {
      const lab = str(r.size) || `row ${i + 1}`;
      const cell = (d) => `<td><div class="vy-cf-cell${MEAS_DIMS.includes(d) ? '' : ' short'}"><input id="vyCf-${i}-${d}" data-cell="${i}:${d}" value="${esc(r[d] || '')}" placeholder="${i === 0 ? PLACE[u][d] : ''}" autocomplete="off" spellcheck="false" aria-label="${DIM_LABEL[d]} for size ${esc(lab)}, ${u === 'cm' ? 'cm' : 'inches'}" aria-describedby="vyCf-${i}-${d}-m"><small id="vyCf-${i}-${d}-m" class="vy-cf-msg"></small></div></td>`;
      return `<tr><th scope="row" class="vy-cf-sizecol"><div class="vy-cf-cell"><input id="vyCf-${i}-size" class="vy-cf-size" data-cell="${i}:size" value="${esc(r.size || '')}" autocomplete="off" spellcheck="false" aria-label="Size label, row ${i + 1}" aria-describedby="vyCf-${i}-size-m"><small id="vyCf-${i}-size-m" class="vy-cf-msg"></small></div></th>
        ${dims.map(cell).join('')}
        <td class="vy-cf-acts"><button type="button" data-action="cat-size-up" data-i="${i}" aria-label="Move ${esc(lab)} up"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" data-action="cat-size-down" data-i="${i}" aria-label="Move ${esc(lab)} down"${i === n - 1 ? ' disabled' : ''}>↓</button><button type="button" data-action="cat-size-del" data-i="${i}" aria-label="Remove size ${esc(lab)}">✕</button></td></tr>`;
    }).join('');

    return `<div class="vy-cat-sheet vy-cf" id="vyCatForm">
      <h2 class="h2">${ui.editId ? 'Edit product' : 'Add a product by hand'}</h2>
      ${e.note ? `<p class="vy-cat-note">${esc(e.note)}</p>` : ''}
      ${field('name', 'Product name', `<input id="vyCf-name" data-f="name" value="${esc(e.name)}" autocomplete="off" placeholder="Straight Leg Jean" aria-describedby="vyCf-name-m">`)}
      ${field('sub', 'Category', `<select id="vyCf-sub" data-f="sub" aria-describedby="vyCf-sub-m">${catOpts}</select>`)}
      <div class="vy-cf-two">
        ${field('material', 'Material', `<select id="vyCf-material" data-f="material">${matOpts}</select>`)}
        ${field('price', 'Price (USD)', `<input id="vyCf-price" data-f="price" value="${esc(e.price)}" inputmode="decimal" autocomplete="off" placeholder="98" aria-describedby="vyCf-price-m">`)}
      </div>
      ${field('content', 'Fabric content', `<input id="vyCf-content" data-f="content" value="${esc(e.content)}" autocomplete="off" placeholder="98% cotton 2% elastane">`, '<span class="vy-muted small">Material “Automatic” uses the biggest fibre here. Stretch (like elastane) makes the fit more forgiving.</span>')}
      <div class="vy-cf-group"><span class="vy-cf-label" id="vyCfFitL">Fit</span>${seg('fit', [['slim', 'Slim'], ['regular', 'Regular'], ['relaxed', 'Relaxed']], 'Fit')}</div>
      <div class="vy-cf-group"><span class="vy-cf-label">Colour</span>
        <div class="vy-cf-swatches" role="group" aria-label="Colour">${swatches}</div>
        <label class="vy-cf-custom" for="vyCf-color"><input type="color" id="vyCf-color" data-f="color" value="${hex.toLowerCase()}"><span>Custom colour <span class="vy-cf-hex" id="vyCfHex">${hex}</span></span></label></div>

      <h3 class="vy-cf-h">Sizes</h3>
      ${g ? `<div class="vy-cf-row">
        <div class="vy-cf-group"><span class="vy-cf-label">Measured on</span>${seg('measured', [['body', 'Body'], ['flat', 'Flat (garment)']], 'Measured on')}</div>
        <div class="vy-cf-group"><span class="vy-cf-label">Units</span><div class="vy-cf-seg" role="group" aria-label="Units">${[['in', 'in'], ['cm', 'cm']].map(([v, l]) => `<button type="button" data-action="cat-unit" data-v="${v}" aria-pressed="${u === v}">${l}</button>`).join('')}</div></div>
      </div>
      <p class="vy-muted small">${e.measured === 'flat'
        ? `Flat: measured across the garment laid flat. We double each width and take off ${ease} in for a ${esc(e.fit || 'regular')} fit. Inseam and lengths are not doubled.`
        : 'Body: the measurements of the person who fits each size.'} Type a range like ${PLACE[u].chest} or one number.</p>
      <div class="vy-cf-presets"><span class="vy-cf-label">Quick sizes</span>${Object.keys(SIZE_PRESETS).map((k) => `<button type="button" class="vy-btn" data-action="cat-preset" data-k="${k}">${PRESET_LABEL[k]}</button>`).join('')}</div>
      <div class="vy-cf-gridwrap"><div class="vy-cf-grid" role="region" aria-label="Size chart" tabindex="-1"><table><thead>${head}</thead><tbody>${rows}</tbody></table></div></div>
      <p class="vy-cf-swipe small" id="vyCfSwipe" hidden>Swipe the table sideways to move ↑↓ or remove × a size.</p>
      <button type="button" class="vy-btn block" data-action="cat-size-add">Add a size</button>
      <fieldset class="vy-cf-extras"><legend class="vy-cf-label">Optional lengths</legend>${ext.map((d) => `<label class="vy-cf-chk"><input type="checkbox" data-extra="${d}"${(e.extras || {})[d] ? ' checked' : ''}><span>${DIM_LABEL[d]}</span></label>`).join('')}</fieldset>`
        : `<p class="vy-muted small vy-cat-empty">Choose a category to see which measurements it needs.</p>`}
      <div id="vyCfIssues" aria-live="polite"></div>
      <p id="vyCfStatus" class="vy-cf-status small" aria-live="polite"></p>
      <button type="button" id="vyCfSave" class="vy-btn primary block" data-action="cat-form-save" aria-describedby="vyCfStatus">${ui.editId ? 'Save changes' : 'Save product'}</button>
      <button type="button" class="vy-btn block vy-cat-ghost" data-action="close-sheet">Cancel</button>
    </div>`;
  }

  function saveForm(api) {
    clearTimeout(checkTimer);
    const ck = runCheck(api);
    if (!ck.ok) {
      ui.tried = true;
      paintIssues();
      const bad = document.querySelector('#vyCatForm [aria-invalid="true"]');
      if (bad) bad.focus(); else { const st = document.getElementById('vyCfStatus'); if (st) st.scrollIntoView({ block: 'center' }); }
      return;
    }
    const p = manualProduct(ck, ui.entry, ui.editId);
    const editing = !!ui.editId;
    upsertProduct(api.STORE.products, p, ui.editId);
    save(importedOf(api));
    const st = api.state;
    if (st.fitItem === p.id && st.fitSize && !p.sizes.includes(st.fitSize)) st.fitSize = null;
    ui = null;
    api.closeSheet();
    api.renderAll();
    api.queue3D();
    api.toast(!lastSaved ? SESSION_ONLY : editing ? `Saved ${p.name}` : `Added ${p.name} to the store`);
  }

  function moveSize(api, i, dir) {
    if (!isForm()) return;
    const ss = ui.entry.sizes, j = i + dir;
    if (j < 0 || j >= ss.length) return;
    [ss[i], ss[j]] = [ss[j], ss[i]];
    const k = j === 0 || j === ss.length - 1 ? (dir < 0 ? 'down' : 'up') : dir < 0 ? 'up' : 'down';
    rerender(api, `[data-action="cat-size-${k}"][data-i="${j}"]`);
  }

  function paintColor() {
    if (typeof document === 'undefined' || !isForm()) return;
    const hex = String(ui.entry.color || '').toUpperCase();
    document.querySelectorAll('#vyCatForm .vy-cf-sw').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v.toUpperCase() === hex)));
    const h = document.getElementById('vyCfHex'); if (h) h.textContent = hex;
    const c = document.getElementById('vyCf-color'); if (c && c !== document.activeElement && /^#[0-9A-F]{6}$/.test(hex)) c.value = hex.toLowerCase();
  }

  /* ---------- HTML ---------- */
  function sheetHTML(api) {
    const esc = api.esc;
    if (!ui) ui = newUi();
    if (isForm()) return formHTML(api);
    if (ui.step === 1) {
      return `<div class="vy-cat-sheet">
        <h2 class="h2">Import a size chart</h2>
        <p class="vy-muted small">One row per product and size, with chest, waist or hips. Inches or cm both work.</p>
        <label class="vy-btn primary block vy-cat-file${ui.busy ? ' busy' : ''}">${ui.busy ? 'Reading the file…' : 'Choose a CSV or Excel file'}<input type="file" id="vyCatFile" accept=".csv,.tsv,.txt,.xlsx,.xls" class="vy-cat-hide"${ui.busy ? ' disabled' : ''}></label>
        <p class="vy-muted small vy-cat-excel">CSV, TSV or Excel (.xlsx)</p>
        <label class="vy-cat-field"><span>Paste cells from a spreadsheet</span>
          <textarea id="vyCatPaste" rows="4" placeholder="Select the cells in your sheet, copy, and paste here" spellcheck="false">${esc(ui.paste || '')}</textarea></label>
        <button class="vy-btn block" data-action="cat-paste">Use pasted cells</button>
        <label class="vy-cat-field"><span>Google Sheets link</span>
          <input id="vyCatUrl" type="url" inputmode="url" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(ui.url || '')}"></label>
        <button class="vy-btn block" data-action="cat-sheets"${ui.busy ? ' disabled' : ''}>${ui.busy ? 'Getting the sheet…' : 'Get the sheet'}</button>
        ${ui.msg ? `<p class="vy-cat-msg" role="alert">${esc(ui.msg)}</p>` : ''}
        <div class="vy-cat-samples"><p class="eyebrow">No file handy?</p>
          <div class="vy-cat-two"><button class="vy-btn" data-action="cat-sample" data-k="clean">Try the clean sample</button>
          <button class="vy-btn" data-action="cat-sample" data-k="messy">Try the messy sample</button></div>
          <button class="vy-btn block" data-action="cat-techpack"${ui.busy ? ' disabled' : ''}>Try a tech pack</button></div>
        <button class="vy-btn block vy-cat-ghost" data-action="close-sheet">Cancel</button>
      </div>`;
    }
    if (ui.step === 'pick') {
      const items = ui.sheets.map((sh, i) => {
        const n = Math.max(0, sh.rows.length - 1);
        return `<label class="vy-cat-pick"><input type="radio" name="vyCatSheet" data-cat-sheet="${i}"${i === ui.pick ? ' checked' : ''}>
          <span><b>${esc(sh.name)}</b><span class="vy-muted small">${n} row${n === 1 ? '' : 's'}${i === ui.suggested ? ' · looks like a size chart' : ''}</span></span></label>`;
      }).join('');
      return `<div class="vy-cat-sheet">
        <button class="vy-cat-back" data-action="cat-back">← Choose another file</button>
        <h2 class="h2">Choose a sheet</h2>
        <p class="vy-muted small">${esc(ui.file)} has ${ui.sheets.length} sheets. Pick the one with the size chart.</p>
        <fieldset class="vy-cat-picks"><legend class="eyebrow">Sheets</legend>${items}</fieldset>
        <button class="vy-btn primary block" data-action="cat-pick">Use this sheet</button>
      </div>`;
    }
    const res = ui.result || { products: [], errors: [], warnings: [], notes: [], units: {}, skipped: 0 };
    const n = res.products.length;
    const opts = (sel) => FIELDS.map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');
    const mapRows = ui.mapping.map((m, i) => {
      const meas = ALL_DIMS.includes(m.field);
      const auto = res.units[m.field];
      const unitSel = meas ? `<select class="vy-cat-unit" data-cat-unit="${i}" aria-label="Units for ${esc(m.header || 'column ' + (i + 1))}">
          <option value="auto"${m.unit === 'auto' ? ' selected' : ''}>Auto: ${auto === 'cm' ? 'cm' : 'in'}</option>
          <option value="in"${m.unit === 'in' ? ' selected' : ''}>Inches</option>
          <option value="cm"${m.unit === 'cm' ? ' selected' : ''}>cm</option></select>` : '';
      return `<div class="vy-cat-maprow${m.field ? '' : ' off'}"><span class="vy-cat-col" title="${esc(m.header)}">${esc(m.header || 'Column ' + (i + 1))}</span>
        <div class="vy-cat-selects"><select data-cat-field="${i}" aria-label="What is in ${esc(m.header || 'column ' + (i + 1))}">${opts(m.field)}</select>${unitSel}</div></div>`;
    }).join('');
    const prev = ui.table.rows.slice(0, 8);
    const table = `<div class="vy-cat-preview" tabindex="0" role="region" aria-label="First rows of your file"><table>
      <thead><tr><th scope="col">Row</th>${ui.table.header.map((h, i) => `<th scope="col"${ui.mapping[i].field ? '' : ' class="off"'}>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${prev.map((r, k) => `<tr><th scope="row">${ui.table.lines[k]}</th>${r.map((c, i) => `<td${ui.mapping[i].field ? '' : ' class="off"'}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    const list = (items, cls, max) => {
      if (!items.length) return '';
      const shown = items.slice(0, max);
      return `<ul class="vy-cat-issues ${cls}">${shown.map((e) => `<li>${e.row ? `<b>${typeof e.row === 'string' ? esc(e.row) : 'Row ' + e.row}</b> ` : ''}${esc(e.msg)}</li>`).join('')}${items.length > max ? `<li>…and ${items.length - max} more</li>` : ''}</ul>`;
    };
    const hasMeasured = ui.mapping.some((m) => m.field === 'measured');
    const tp = ui.techpack;
    // The tech pack's own flat note says the same as buildProducts' per-product one, so that one is dropped.
    const notes = tp ? res.notes.filter((x) => !/flat measurements were doubled/.test(x.msg)) : res.notes;
    const head = tp
      ? `<h2 class="h2">Check the tech pack</h2>
      <p class="vy-muted small">${esc(ui.source)} · ${ui.table.rows.length} size${ui.table.rows.length === 1 ? '' : 's'}. We read the points of measure and turned them into one row per size.</p>
      ${techpackHTML(esc, tp)}
      <details class="vy-cat-more"><summary>Columns we built</summary><div class="vy-cat-map">${mapRows}</div></details>`
      : `<h2 class="h2">Check the columns</h2>
      <p class="vy-muted small">${esc(ui.source)} · ${ui.table.rows.length} row${ui.table.rows.length === 1 ? '' : 's'}. We matched the columns we recognised. Change any that are wrong.</p>
      ${ui.table.comments.length ? `<div class="vy-cat-note"><b>Note in the file:</b> ${esc(ui.table.comments.join(' '))}</div>` : ''}
      <div class="vy-cat-map">${mapRows}</div>
      <label class="vy-cat-check"><input type="checkbox" id="vyCatFlat"${ui.flat ? ' checked' : ''}>
        <span><b>These are garment (flat) measurements</b><span class="vy-muted small">Measured across the garment laid flat. We double them and take off room for the fit (slim 1.5 in, regular 3 in, relaxed 5 in) to estimate body sizes.${hasMeasured ? ' Rows marked flat or body in the Measured column keep their own setting.' : ''}</span></span></label>`;
    return `<div class="vy-cat-sheet">
      <button class="vy-cat-back" data-action="cat-back">← Choose another file</button>
      ${head}
      <p class="eyebrow">${tp ? 'Rows we built' : 'First rows'}</p>
      ${table}
      ${res.errors.length ? `<p class="vy-cat-h bad">${res.errors.length} row${res.errors.length === 1 ? '' : 's'} can't be used</p>` + list(res.errors, 'bad', 12) : ''}
      ${res.warnings.length ? `<p class="vy-cat-h warn">Worth a look</p>` + list(res.warnings, 'warn', 12) : ''}
      ${notes.length ? list(notes, 'info', 8) : ''}
      ${n ? `<div class="vy-cat-ready"><p class="eyebrow">Ready to import</p><ul>${res.products.map((p) => `<li><b>${esc(p.name)}</b><span class="vy-muted small">${esc(subLabel(p.sub))} · ${esc(p.sizes.join(' · '))}</span></li>`).join('')}</ul></div>` : ''}
      <button class="vy-btn primary block" data-action="cat-confirm"${n ? '' : ' disabled'}>Import ${n} product${n === 1 ? '' : 's'}</button>
    </div>`;
  }

  // "16.5" -> "16 1/2" style text for the tech pack table (eighths), else one decimal.
  function fracText(v) {
    if (v == null) return '–';
    const neg = v < 0, a = Math.abs(v), w = Math.floor(a + 1e-9), f = Math.round((a - w) * 8);
    if (Math.abs(a - w - f / 8) > 1e-6) return String(r1(v));
    const fr = f === 0 ? '' : f === 8 ? '' : ({ 1: '1/8', 2: '1/4', 3: '3/8', 4: '1/2', 5: '5/8', 6: '3/4', 7: '7/8' })[f];
    const whole = f === 8 ? w + 1 : w;
    return (neg ? '-' : '') + (whole || !fr ? whole + (fr ? ' ' : '') : '') + fr;
  }

  function techpackHTML(esc, tp) {
    const facts = [tp.style && 'Style ' + tp.style, tp.season, 'base size ' + tp.base, tp.unit === 'cm' ? 'cm' : 'inches'].filter(Boolean).join(' · ');
    const fabric = [tp.content || tp.material, tp.fit && tp.fit + ' fit'].filter(Boolean).join(' · ');
    const rows = tp.poms.map((p) => `<tr><th scope="row">${esc(p.desc || p.code)}</th><td>${esc(p.code || '')}</td>
      <td>${esc(p.label)}${p.byCode ? ' <span class="vy-muted">(by code)</span>' : ''}${p.half ? `<span class="vy-muted vy-cat-tp-sub">half${p.halfAssumed ? ' (assumed)' : ''}, doubled</span>` : ''}</td>
      <td>${esc(fracText(p.base))}</td><td>${p.tol == null ? '–' : '± ' + esc(fracText(p.tol))}</td></tr>`).join('');
    const info = [tp.garmentNote].concat(tp.notes);
    if (tp.graded.length) info.push(`Size${tp.graded.length > 1 ? 's' : ''} ${tp.graded.join(', ')} ${tp.graded.length > 1 ? 'were' : 'was'} graded from size ${tp.base} with the grade column. Numbers filled in on the sheet were kept.`);
    return `<div class="vy-cat-tp">
      <p class="vy-cat-tp-name"><b>${esc(tp.name)}</b><span class="vy-muted small">${esc(facts)}</span>${fabric ? `<span class="vy-muted small">${esc(fabric)}</span>` : ''}</p>
      <div class="vy-cat-preview" tabindex="0" role="region" aria-label="Points of measure"><table>
        <thead><tr><th scope="col">Point of measure</th><th scope="col">Code</th><th scope="col">Maps to</th><th scope="col">Base ${esc(tp.base)}</th><th scope="col">Tol.</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      ${tp.ignored.length ? `<p class="vy-cat-ignored"><b>Ignored:</b> ${tp.ignored.map((x) => `<span title="${esc(x.why)}">${esc(x.desc)}</span>`).join(', ')} <span class="vy-muted small">(not used to pick a size)</span></p>` : ''}
      <ul class="vy-cat-issues info">${info.map((t) => `<li>${esc(t)}</li>`).join('')}<li>Tolerances are shown for reference only. They aren't used to pick sizes.</li></ul>
    </div>`;
  }

  function cardHTML(api) {
    const esc = api.esc;
    const list = importedOf(api);
    const items = list.length
      ? `<ul class="vy-cat-list">${list.map((p) => `<li><div class="vy-cat-li"><b>${esc(p.name)}</b><span class="vy-muted small">${esc(subLabel(p.sub))} · ${esc(p.sizes.join(' · '))}</span></div>
          <div class="vy-cat-acts"><button class="vy-btn vy-cat-remove" data-action="cat-edit" data-id="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button>
          <button class="vy-btn vy-cat-remove" data-action="cat-remove" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></div></li>`).join('')}</ul>`
      : `<p class="vy-muted small vy-cat-empty">No products yet. Add one by hand, or import a size chart from a CSV file, a spreadsheet or a Google Sheets link.</p>`;
    return `<section id="vyCatalog" class="vy-card vy-cat" aria-labelledby="vyCatTitle">
      <div class="vy-cat-head"><h2 class="h2" id="vyCatTitle">Products</h2>${list.length ? `<span class="vy-pill">${list.length} added</span>` : ''}</div>
      <p class="vy-muted small">Your size charts power “Find my size” in the store.</p>
      ${items}
      <div class="vy-cat-two"><button class="vy-btn primary" data-action="cat-new">Add product by hand</button><button class="vy-btn primary" data-action="cat-import">Import size chart</button></div>
      <div class="vy-cat-two"><button class="vy-btn" data-action="cat-template">Download template</button><button class="vy-btn" data-action="cat-export">Export CSV</button></div>
    </section>`;
  }

  function download(name, text) {
    const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  /* ---------- registration ---------- */
  if (Vy.onBoot) Vy.onBoot((api) => {
    // Merge stored products before the first render.
    const ids = new Set(api.STORE.products.map((p) => p.id));
    stored().forEach((p) => { if (!ids.has(p.id)) { api.STORE.products.push(Object.assign({}, p, { imported: true })); ids.add(p.id); } });

    const open = () => { if (!ui) ui = newUi(); hideToast(); api.openSheet(() => sheetHTML(api)); };
    Object.assign(api.A, {
      'cat-import': () => { ui = newUi(); open(); },
      'cat-back': () => {
        hideToast();
        const toPick = ui.step === 2 && ui.sheets && ui.sheets.length > 1;
        ui.step = toPick ? 'pick' : 1; ui.msg = '';
        if (!toPick) ui.sheets = null;
        api.refreshSheet();
      },
      'cat-pick': () => { if (ui && ui.sheets) useSheet(api, ui.pick); },
      'cat-techpack': () => loadTechpackSample(api),
      'cat-sample': (el) => { const k = el.dataset.k; loadText(api, SAMPLES[k] || '', k === 'messy' ? 'Messy sample' : 'Clean sample'); },
      'cat-paste': () => {
        const t = (document.getElementById('vyCatPaste') || {}).value || '';
        ui.paste = t;
        if (!t.trim()) { ui.msg = 'Paste some cells first, including the row of column names.'; api.refreshSheet(); return; }
        loadText(api, t, 'Pasted cells');
      },
      'cat-sheets': () => fetchSheet(api, (document.getElementById('vyCatUrl') || {}).value || ''),
      'cat-confirm': () => {
        if (!ui || !ui.result || !ui.result.products.length) return;
        const n = ui.result.products.length, m = ui.result.skipped;
        addProducts(api, ui.result.products);
        ui = null;
        api.closeSheet();
        api.renderAll();
        api.toast(!lastSaved ? SESSION_ONLY : `Imported ${n} product${n === 1 ? '' : 's'}${m ? ` · ${m} row${m === 1 ? '' : 's'} skipped` : ''}`);
      },
      'cat-remove': (el) => {
        const p = removeProduct(api, el.dataset.id);
        api.renderAll();
        if (p) api.toast(`Removed ${p.name}`);
      },
      'cat-new': () => { ui = newFormUi(api, newEntry(formUnitOf(api))); open(); paintIssues(); },
      'cat-edit': (el) => {
        const p = api.STORE.products.find((q) => q.id === el.dataset.id && q.imported);
        if (!p) return;
        ui = newFormUi(api, productToEntry(p, formUnitOf(api)), p.id);
        open(); paintIssues();
      },
      'cat-set': (el) => { if (!isForm()) return; ui.entry[el.dataset.f] = el.dataset.v; rerender(api); },
      'cat-unit': (el) => { if (!isForm()) return; ui.entry = convertEntryUnits(ui.entry, el.dataset.v); rerender(api); },
      'cat-color': (el) => { if (!isForm()) return; ui.entry.color = el.dataset.v; paintColor(); scheduleCheck(api); },
      'cat-preset': (el) => { if (!isForm()) return; ui.entry = applyPreset(ui.entry, el.dataset.k); rerender(api); },
      'cat-size-add': () => {
        if (!isForm()) return;
        ui.entry.sizes.push(Object.assign({ size: '' }, Object.fromEntries(ALL_DIMS.map((d) => [d, '']))));
        rerender(api, `#vyCf-${ui.entry.sizes.length - 1}-size`);
      },
      'cat-size-del': (el) => {
        if (!isForm()) return;
        const i = +el.dataset.i, ss = ui.entry.sizes;
        ss.splice(i, 1);
        rerender(api, ss.length ? `[data-action="cat-size-del"][data-i="${Math.min(i, ss.length - 1)}"]` : '[data-action="cat-size-add"]');
      },
      'cat-size-up': (el) => moveSize(api, +el.dataset.i, -1),
      'cat-size-down': (el) => moveSize(api, +el.dataset.i, 1),
      'cat-form-save': () => { if (isForm()) saveForm(api); },
      'cat-template': () => download('vybe-size-chart-template.csv', TEMPLATE_CSV),
      'cat-export': () => download(slugify(api.STORE.brand) + '-size-charts.csv', exportCSV(api.STORE.products)),
    });

    // Reset and delete clear the imported catalog too.
    const r = api.A.reset;
    if (r) api.A.reset = (el, e) => { clearCatalog(api); return r(el, e); };
    const cd = api.A['confirm-delete'];
    if (cd) api.A['confirm-delete'] = (el, e) => { clearCatalog(api); return cd(el, e); };

    if (typeof document !== 'undefined') {
      // Form typing: update the entry, never re-render; a debounced check repaints the marks only.
      document.addEventListener('input', (e) => {
        const t = e.target;
        if (!isForm() || !t || !t.dataset || !t.closest || !t.closest('#vyCatForm')) return;
        if (t.dataset.cell) {
          const [i, d] = t.dataset.cell.split(':');
          const row = ui.entry.sizes[+i];
          if (!row) return;
          row[d] = t.value;
          ui.touched.rows.add(row); ui.touched.any = true;
        } else if (t.dataset.f === 'color') {
          ui.entry.color = t.value.toUpperCase();
          paintColor();
        } else if (t.dataset.f && t.tagName !== 'SELECT') {
          ui.entry[t.dataset.f] = t.value;
          ui.touched[t.dataset.f] = true;
        } else return;
        scheduleCheck(api);
      });
      document.addEventListener('change', (e) => {
        const t = e.target;
        if (!t || !ui) return;
        if (isForm()) {
          if (t.dataset && t.dataset.f === 'sub') { ui.entry.sub = t.value; ui.touched.sub = true; rerender(api, '#vyCf-sub'); return; }
          if (t.dataset && t.dataset.f === 'material') { ui.entry.material = t.value; scheduleCheck(api); return; }
          if (t.dataset && t.dataset.extra) { ui.entry.extras = Object.assign({}, ui.entry.extras, { [t.dataset.extra]: t.checked }); rerender(api, `[data-extra="${t.dataset.extra}"]`); return; }
          return;
        }
        if (t.id === 'vyCatFile' && t.files && t.files[0]) {
          const f = t.files[0];
          const rd = new FileReader();
          rd.onload = () => loadFile(api, rd.result, f.name);
          rd.onerror = () => { ui.msg = "Couldn't read that file. Try saving it as CSV again."; api.refreshSheet(); };
          rd.readAsArrayBuffer(f);
          t.value = '';
          return;
        }
        if (t.dataset && t.dataset.catSheet != null) { ui.pick = +t.dataset.catSheet; return; }
        if (t.id === 'vyCatFlat') { ui.flat = t.checked; rebuild(api); api.refreshSheet(); return; }
        if (t.dataset && t.dataset.catField != null) {
          const i = +t.dataset.catField, f = t.value;
          // One column per field: clear the field from any other column.
          if (f) ui.mapping.forEach((m, j) => { if (j !== i && m.field === f) { m.field = ''; m.unit = null; } });
          ui.mapping[i].field = f;
          ui.mapping[i].unit = ALL_DIMS.includes(f) ? headerKey(ui.mapping[i].header).unit || 'auto' : null;
          rebuild(api); api.refreshSheet(); return;
        }
        if (t.dataset && t.dataset.catUnit != null) { ui.mapping[+t.dataset.catUnit].unit = t.value; rebuild(api); api.refreshSheet(); }
      });
      document.addEventListener('scroll', (e) => { if (e.target && e.target.classList && e.target.classList.contains('vy-cf-grid')) markGrid(); }, true);
      document.addEventListener('input', (e) => { if (ui && e.target && e.target.id === 'vyCatPaste') ui.paste = e.target.value; if (ui && e.target && e.target.id === 'vyCatUrl') ui.url = e.target.value; });
    }
  });

  if (Vy.onRender) Vy.onRender((api) => {
    if (typeof document === 'undefined') return;
    const host = document.querySelector((Vy.ANCHORS && Vy.ANCHORS.dashBody) || '#dashBody');
    if (!host || !host.firstElementChild) return;
    const html = cardHTML(api);
    const old = document.getElementById('vyCatalog');
    if (old && host.contains(old)) { old.outerHTML = html; return; }
    if (old) old.remove();
    // The admin page (js/admin.js) leaves a slot under its "Size charts" heading.
    const slot = host.querySelector('#vyCatSlot');
    const foot = host.querySelector('.db-foot');
    if (slot) slot.insertAdjacentHTML('beforeend', html); else if (foot) foot.insertAdjacentHTML('beforebegin', html); else host.insertAdjacentHTML('beforeend', html);
  });

  // An imported jacket or coat goes on the avatar as outerwear, over a top from the closet.
  const W = (Vy.wrapImpl = Vy.wrapImpl || {});
  const prevFitOutfit = W.fitOutfit;
  W.fitOutfit = (orig) => {
    const base = prevFitOutfit ? prevFitOutfit(orig) : orig;
    return (product, matches) => {
      if (!product || product.cat !== 'outerwear') return base(product, matches);
      const first = (cat) => { const m = (matches || []).find((i) => i.cat === cat); return m ? m.id : null; };
      return { top: first('top'), outerwear: product.id, bottom: first('bottom'), shoes: first('shoes'), accessory: null };
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
