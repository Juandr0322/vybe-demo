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
    if (hex) return { color: '#' + hex[1].toUpperCase(), colorName: 'gray' };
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
        let bad = null;
        ALL_DIMS.forEach((d) => {
          if (bad || col[d] == null) return;
          const cell = get(x.r, d);
          if (!cell) return;
          const v = parseRange(cell);
          if (v.bad) { bad = `${DIM_LABEL[d]} ${quote(cell)} isn't a number.`; return; }
          vals[d] = v;
        });
        const hasMeas = MEAS_DIMS.some((d) => vals[d]);
        if (!size && !hasMeas && !vals.inseam && !LEN_DIMS.some((d) => vals[d]) && !bad) return; // a blank or image-only row (Shopify), not a size
        if (bad) { errors.push({ row: x.line, msg: bad }); out.skipped++; return; }
        if (!size) { errors.push({ row: x.line, msg: `${label} has no size.` }); out.skipped++; return; }
        if (!hasMeas) { errors.push({ row: x.line, msg: `${label} size ${size} has no chest, waist or hips.` }); out.skipped++; return; }
        if (chart[size]) {
          errors.push({ row: x.line, msg: `Size ${size} of ${label} is listed twice (first on row ${sizeRow[size]}). Kept the first one.` });
          out.skipped++; return;
        }
        const c = {}, len = {};
        Object.entries(vals).forEach(([d, v]) => {
          const unit = v.unit || out.units[d];
          if (LEN_DIMS.includes(d)) { // garment lengths: never doubled, a range becomes its middle, stored in cm
            const mid = (v.min + v.max) / 2, cmv = unit === 'cm' ? mid : mid * CM, inch = cmv / CM;
            const [a, b] = PLAUSIBLE_LEN[d];
            if (inch < a || inch > b) warnings.push({ row: x.line, msg: `${DIM_LABEL[d]} ${r1(inch)} in for ${label} ${size} is outside the usual range (${a}–${b} in). Check the units.` });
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
            warnings.push({ row: x.line, msg: `${DIM_LABEL[d]} ${Array.isArray(v) ? v[0] + '–' + v[1] : v} in for ${label} ${size} is outside the usual body range (${a}–${b} in). Check the units.` });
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
          warnings.push({ product: label, msg: `${DIM_LABEL[d]} is missing for some sizes of ${label}, so it isn't used.` });
          sizesSeen.forEach((s) => delete chart[s][d]);
        }
      });
      if (!sizeDims.length) {
        warnings.push({ product: label, msg: `${quote(label)} has no measurement that every size shares, so it was skipped.` });
        out.skipped += sizesSeen.length; out.usedRows -= sizesSeen.length;
        return;
      }
      const ord = orderSizes(sizesSeen, chart, sizeDims);
      const sizes = ord.sizes;
      const d0 = sizeDims[0];
      for (let i = 1; i < sizes.length; i++) {
        const a = chart[sizes[i - 1]][d0], b = chart[sizes[i]][d0];
        if (!(b[1] > a[1])) {
          warnings.push({ product: label, msg: `Sizes of ${label} don't get bigger in order: ${sizes[i]} (${DIM_LABEL[d0].toLowerCase()} ${b[0]}–${b[1]}) isn't bigger than ${sizes[i - 1]} (${a[0]}–${a[1]}).` });
          break;
        }
      }
      sizeDims.forEach((d) => {
        for (let i = 1; i < sizes.length; i++) {
          const a = chart[sizes[i - 1]][d], b = chart[sizes[i]][d];
          const gap = r1(b[0] - a[1]);
          if (gap > 1) warnings.push({ product: label, msg: `${DIM_LABEL[d]}: a gap of ${gap} in between ${sizes[i - 1]} and ${sizes[i]} of ${label}.` });
          else if (gap < -1) warnings.push({ product: label, msg: `${DIM_LABEL[d]}: ${sizes[i - 1]} and ${sizes[i]} of ${label} overlap by ${-gap} in.` });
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
      const lenSizes = sizes.filter((s) => lengths[s]);
      if (lenSizes.length) product.lengths = Object.fromEntries(lenSizes.map((s) => [s, lengths[s]]));
      product.imported = true;
      out.products.push(product);
    });
    if (singles.size) notes.push({ product: null, msg: `Single numbers were turned into ranges of ±0.5 in (${Array.from(singles).join(', ')}).` });
    return out;
  }

  // Parse + map + build in one step.
  function importText(text, options) {
    const table = parseDelimited(text);
    const mapping = autoMap(table.header);
    return Object.assign({ table, mapping }, buildProducts(table, mapping, options));
  }

  /* ---------- writing CSV ---------- */
  const csvCell = (v) => {
    const s = v == null ? '' : String(v);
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
  };
  /*@@SAMPLES_END@@*/

  const catalog = (Vy.catalog = {
    parseDelimited, autoMap, headerKey, parseRange, guessUnit, mapSub, mapColor, mapMaterial, mapFit, orderSizes,
    buildProducts, importText, exportCSV, TEMPLATE_CSV, sheetsCsvUrl, mergeImported, validStored, slugify,
    FIELDS, FIT_EASE_IN, PLAUSIBLE, SUB_CAT, SAMPLES,
  });

  /* ================= app glue (runs only in the browser, after boot) ================= */
  const STORE_KEY = 'catalog';
  const stored = () => { const v = Vy.store ? Vy.store.get(STORE_KEY, []) : []; return Array.isArray(v) ? v.filter(validStored) : []; };
  const save = (list) => { if (Vy.store) Vy.store.set(STORE_KEY, list); };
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
  let ui = null; // {step, text, source, table, mapping, flat, result, msg, busy}
  const newUi = () => ({ step: 1, text: '', source: '', table: null, mapping: null, flat: false, result: null, msg: '', busy: false, paste: '', url: '' });

  function rebuild(api) {
    if (!ui || !ui.table) return;
    const ids = api.STORE.products.filter((p) => !p.imported).map((p) => p.id).concat(importedOf(api).map((p) => p.id));
    ui.result = buildProducts(ui.table, ui.mapping, { flat: ui.flat, brand: api.STORE.brand, existingIds: ids });
  }

  function loadText(api, text, source) {
    const table = parseDelimited(text);
    if (!table.header.length || !table.rows.length) {
      ui.msg = 'That file looks empty. It needs a row of column names and at least one row of sizes.';
      ui.step = 1; api.refreshSheet(); return;
    }
    if (/^\s*<(!doctype|html)/i.test(text)) {
      ui.msg = SHEETS_FAIL; ui.step = 1; api.refreshSheet(); return;
    }
    ui.table = table; ui.mapping = autoMap(table.header); ui.source = source; ui.msg = ''; ui.step = 2;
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

  /* ---------- HTML ---------- */
  function sheetHTML(api) {
    const esc = api.esc;
    if (!ui) ui = newUi();
    if (ui.step === 1) {
      return `<div class="vy-cat-sheet">
        <h2 class="h2">Import a size chart</h2>
        <p class="vy-muted small">One row per product and size, with chest, waist or hips. Inches or cm both work.</p>
        <label class="vy-btn primary block vy-cat-file">Choose a CSV file<input type="file" id="vyCatFile" accept=".csv,.tsv,.txt" class="vy-cat-hide"></label>
        <p class="vy-muted small vy-cat-excel">Using Excel? Save it as CSV first.</p>
        <label class="vy-cat-field"><span>Paste cells from a spreadsheet</span>
          <textarea id="vyCatPaste" rows="4" placeholder="Select the cells in your sheet, copy, and paste here" spellcheck="false">${esc(ui.paste || '')}</textarea></label>
        <button class="vy-btn block" data-action="cat-paste">Use pasted cells</button>
        <label class="vy-cat-field"><span>Google Sheets link</span>
          <input id="vyCatUrl" type="url" inputmode="url" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(ui.url || '')}"></label>
        <button class="vy-btn block" data-action="cat-sheets"${ui.busy ? ' disabled' : ''}>${ui.busy ? 'Getting the sheet…' : 'Get the sheet'}</button>
        ${ui.msg ? `<p class="vy-cat-msg" role="alert">${esc(ui.msg)}</p>` : ''}
        <div class="vy-cat-samples"><p class="eyebrow">No file handy?</p>
          <div class="vy-cat-two"><button class="vy-btn" data-action="cat-sample" data-k="clean">Try the clean sample</button>
          <button class="vy-btn" data-action="cat-sample" data-k="messy">Try the messy sample</button></div></div>
        <button class="vy-btn block vy-cat-ghost" data-action="close-sheet">Cancel</button>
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
      return `<ul class="vy-cat-issues ${cls}">${shown.map((e) => `<li>${e.row ? `<b>Row ${e.row}</b> ` : ''}${esc(e.msg)}</li>`).join('')}${items.length > max ? `<li>…and ${items.length - max} more</li>` : ''}</ul>`;
    };
    const hasMeasured = ui.mapping.some((m) => m.field === 'measured');
    return `<div class="vy-cat-sheet">
      <button class="vy-cat-back" data-action="cat-back">← Choose another file</button>
      <h2 class="h2">Check the columns</h2>
      <p class="vy-muted small">${esc(ui.source)} · ${ui.table.rows.length} row${ui.table.rows.length === 1 ? '' : 's'}. We matched the columns we recognised. Change any that are wrong.</p>
      ${ui.table.comments.length ? `<div class="vy-cat-note"><b>Note in the file:</b> ${esc(ui.table.comments.join(' '))}</div>` : ''}
      <div class="vy-cat-map">${mapRows}</div>
      <label class="vy-cat-check"><input type="checkbox" id="vyCatFlat"${ui.flat ? ' checked' : ''}>
        <span><b>These are garment (flat) measurements</b><span class="vy-muted small">Measured across the garment laid flat. We double them and take off room for the fit (slim 1.5 in, regular 3 in, relaxed 5 in) to estimate body sizes.${hasMeasured ? ' Rows marked flat or body in the Measured column keep their own setting.' : ''}</span></span></label>
      <p class="eyebrow">First rows</p>
      ${table}
      ${res.errors.length ? `<p class="vy-cat-h bad">${res.errors.length} row${res.errors.length === 1 ? '' : 's'} can't be used</p>` + list(res.errors, 'bad', 12) : ''}
      ${res.warnings.length ? `<p class="vy-cat-h warn">Worth a look</p>` + list(res.warnings, 'warn', 12) : ''}
      ${res.notes.length ? list(res.notes, 'info', 8) : ''}
      ${n ? `<div class="vy-cat-ready"><p class="eyebrow">Ready to import</p><ul>${res.products.map((p) => `<li><b>${esc(p.name)}</b><span class="vy-muted small">${esc(subLabel(p.sub))} · ${esc(p.sizes.join(' · '))}</span></li>`).join('')}</ul></div>` : ''}
      <button class="vy-btn primary block" data-action="cat-confirm"${n ? '' : ' disabled'}>Import ${n} product${n === 1 ? '' : 's'}</button>
    </div>`;
  }

  function cardHTML(api) {
    const esc = api.esc;
    const list = importedOf(api);
    const items = list.length
      ? `<ul class="vy-cat-list">${list.map((p) => `<li><div class="vy-cat-li"><b>${esc(p.name)}</b><span class="vy-muted small">${esc(subLabel(p.sub))} · ${esc(p.sizes.join(' · '))}</span></div>
          <button class="vy-btn vy-cat-remove" data-action="cat-remove" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></li>`).join('')}</ul>`
      : `<p class="vy-muted small vy-cat-empty">No imported products yet. Import a size chart from a CSV file, a spreadsheet or a Google Sheets link.</p>`;
    return `<section id="vyCatalog" class="vy-card vy-cat" aria-labelledby="vyCatTitle">
      <div class="vy-cat-head"><h2 class="h2" id="vyCatTitle">Products</h2>${list.length ? `<span class="vy-pill">${list.length} imported</span>` : ''}</div>
      <p class="vy-muted small">Your size charts power “Find my size” in the store.</p>
      ${items}
      <button class="vy-btn primary block" data-action="cat-import">Import size chart</button>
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

    const open = () => { if (!ui) ui = newUi(); api.openSheet(() => sheetHTML(api)); };
    Object.assign(api.A, {
      'cat-import': () => { ui = newUi(); open(); },
      'cat-back': () => { ui.step = 1; ui.msg = ''; api.refreshSheet(); },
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
        api.toast(`Imported ${n} product${n === 1 ? '' : 's'}${m ? ` · ${m} row${m === 1 ? '' : 's'} skipped` : ''}`);
      },
      'cat-remove': (el) => {
        const p = removeProduct(api, el.dataset.id);
        api.renderAll();
        if (p) api.toast(`Removed ${p.name}`);
      },
      'cat-template': () => download('vybe-size-chart-template.csv', TEMPLATE_CSV),
      'cat-export': () => download(slugify(api.STORE.brand) + '-size-charts.csv', exportCSV(api.STORE.products)),
    });

    // Reset and delete clear the imported catalog too.
    const r = api.A.reset;
    if (r) api.A.reset = (el, e) => { clearCatalog(api); return r(el, e); };
    const cd = api.A['confirm-delete'];
    if (cd) api.A['confirm-delete'] = (el, e) => { clearCatalog(api); return cd(el, e); };

    if (typeof document !== 'undefined') {
      document.addEventListener('change', (e) => {
        const t = e.target;
        if (!t || !ui) return;
        if (t.id === 'vyCatFile' && t.files && t.files[0]) {
          const f = t.files[0];
          const rd = new FileReader();
          rd.onload = () => loadText(api, String(rd.result || ''), f.name);
          rd.onerror = () => { ui.msg = "Couldn't read that file. Try saving it as CSV again."; api.refreshSheet(); };
          rd.readAsText(f);
          t.value = '';
          return;
        }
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
