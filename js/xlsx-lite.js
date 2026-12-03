/* Vybe xlsx-lite: read .xlsx tables in the browser, no dependencies. See docs/plans/catalog-v2.md (Part 2).
   Vybe.xlsx = { sniff, readTable, toDelimited, pickSheet, scoreSheet, MESSAGES }. Pure: no DOM, nothing runs at load. */
(function (G) {
  "use strict";
  var Vy = G.Vybe = G.Vybe || {};

  var MESSAGES = {
    xls: "This is an old .xls file. Save as .xlsx or CSV.",
    encrypted: "This file is password-protected. Save as .xlsx or CSV without a password.",
    pdf: "PDF tech packs can't be read. Export the measurement page from your tech pack tool to Excel or CSV.",
    notxlsx: "That isn't an Excel workbook. Save as .xlsx or CSV.",
    zip64: "This workbook is too large to open here. Save as .xlsx or CSV with fewer sheets.",
    nodecomp: "This browser can't open .xlsx. Save as CSV.",
    corrupt: "This workbook looks damaged. Save as .xlsx or CSV.",
    toolarge: "This workbook is too large to open here. Save just the size chart sheet as .xlsx or CSV."
  };
  var MAX_INFLATE = 50 * 1024 * 1024; // total unzipped bytes per workbook (a zip bomb stops here)

  function fail(code) { var e = new Error(MESSAGES[code] || MESSAGES.corrupt); e.code = code; return e; }

  function u8(bytes) {
    if (bytes instanceof Uint8Array) return bytes;
    if (!bytes || typeof bytes.byteLength !== "number") return new Uint8Array(0);
    return bytes.buffer ? new Uint8Array(bytes.buffer, bytes.byteOffset || 0, bytes.byteLength) : new Uint8Array(bytes);
  }

  var OLE = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  function startsWith(b, sig) {
    if (b.length < sig.length) return false;
    for (var i = 0; i < sig.length; i++) if (b[i] !== sig[i]) return false;
    return true;
  }
  // Search for an ASCII word stored as UTF-16LE (how OLE directory entries hold names).
  function hasUtf16(b, word) {
    var n = word.length * 2, first = word.charCodeAt(0);
    for (var i = 0; i + n <= b.length; i++) {
      if (b[i] !== first || b[i + 1] !== 0) continue;
      var k = 1;
      while (k < word.length && b[i + 2 * k] === word.charCodeAt(k) && b[i + 2 * k + 1] === 0) k++;
      if (k === word.length) return true;
    }
    return false;
  }

  // 'zip' | 'xls' | 'encrypted' | 'pdf' | 'text'
  function sniff(bytes) {
    var b = u8(bytes);
    if (startsWith(b, OLE)) return hasUtf16(b, "EncryptionInfo") ? "encrypted" : "xls";
    if (startsWith(b, [0x25, 0x50, 0x44, 0x46])) return "pdf";
    if (startsWith(b, [0x50, 0x4B, 0x03, 0x04]) || startsWith(b, [0x50, 0x4B, 0x05, 0x06])) return "zip";
    return "text";
  }

  /* ---------- zip ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216; }
  var dec = null;
  function utf8(b) { dec = dec || new G.TextDecoder("utf-8"); return dec.decode(b); }

  // Returns {name: {method, flags, csize, local}} from the central directory.
  function listZip(b) {
    var eocd = -1, stop = Math.max(0, b.length - 65557);
    for (var i = b.length - 22; i >= stop; i--) {
      if (b[i] === 0x50 && b[i + 1] === 0x4B && b[i + 2] === 5 && b[i + 3] === 6) { eocd = i; break; }
    }
    if (eocd < 0) throw fail("notxlsx");
    var count = u16(b, eocd + 10), off = u32(b, eocd + 16);
    if (count === 0xFFFF || off === 0xFFFFFFFF) throw fail("zip64");
    var out = {};
    for (var n = 0; n < count; n++) {
      if (off + 46 > b.length || u32(b, off) !== 0x02014B50) throw fail("corrupt");
      var nameLen = u16(b, off + 28), extraLen = u16(b, off + 30), commentLen = u16(b, off + 32);
      var name = utf8(b.subarray(off + 46, off + 46 + nameLen));
      var e = { flags: u16(b, off + 8), method: u16(b, off + 10), csize: u32(b, off + 20), local: u32(b, off + 42) };
      if (e.csize === 0xFFFFFFFF || e.local === 0xFFFFFFFF) throw fail("zip64");
      out[name] = e;
      off += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  // Inflates one entry, reading chunk by chunk so the workbook's running total (budget.left) caps the output.
  function inflate(data, budget) {
    if (typeof G.DecompressionStream !== "function") return Promise.reject(fail("nodecomp"));
    var reader, parts = [], size = 0;
    try { reader = new G.Blob([data]).stream().pipeThrough(new G.DecompressionStream("deflate-raw")).getReader(); }
    catch (e) { return Promise.reject(fail("nodecomp")); }
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) { var out = new Uint8Array(size), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; }); return out; }
        size += r.value.length; budget.left -= r.value.length;
        if (budget.left < 0) { try { reader.cancel(); } catch (e) { /* ignore */ } throw fail("toolarge"); }
        parts.push(r.value);
        return pump();
      });
    }
    return pump().catch(function (e) { throw e && e.code === "toolarge" ? e : fail("corrupt"); });
  }

  // Promise<string|null> with the text of one entry (null if absent).
  function readEntry(b, dir, name, budget) {
    var e = dir[name];
    if (!e) return Promise.resolve(null);
    if (e.flags & 1) return Promise.reject(fail("encrypted"));
    var lo = e.local;
    if (lo + 30 > b.length || u32(b, lo) !== 0x04034B50) return Promise.reject(fail("corrupt"));
    var start = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), end = start + e.csize;
    if (end > b.length) return Promise.reject(fail("corrupt"));
    var data = b.subarray(start, end);
    if (e.method === 0) return (budget.left -= data.length) < 0 ? Promise.reject(fail("toolarge")) : Promise.resolve(utf8(data));
    if (e.method === 8) return inflate(data, budget).then(utf8);
    return Promise.reject(fail("corrupt"));
  }

  /* ---------- xml ---------- */
  var ENT = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
  function unescapeXml(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, function (m, k) {
      if (k[0] === "#") {
        var cp = k[1] === "x" || k[1] === "X" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
        return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : m;
      }
      return Object.prototype.hasOwnProperty.call(ENT, k) ? ENT[k] : m;
    }).replace(/_x([0-9a-f]{4})_/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); });
  }
  function attr(tag, name) {
    var m = new RegExp("\\s(?:\\w+:)?" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)')").exec(tag);
    return m ? unescapeXml(m[2] != null ? m[2] : m[3]) : null;
  }
  // All <t> texts joined (rich-text runs), skipping phonetic <rPh> blocks. Whitespace is kept as written.
  function texts(xml) {
    xml = xml.replace(/<(\w+:)?rPh\b[\s\S]*?<\/(\w+:)?rPh>/g, "");
    var out = "", re = /<(?:\w+:)?t(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g, m;
    while ((m = re.exec(xml))) out += m[1] ? unescapeXml(m[1]) : "";
    return out;
  }
  function inner(xml, tag) {
    var m = new RegExp("<(?:\\w+:)?" + tag + "(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?" + tag + ">)").exec(xml);
    return m ? (m[1] || "") : null;
  }
  function num(v) {
    var x = +v;
    return isFinite(x) && String(v).trim() !== "" ? String(parseFloat(x.toPrecision(12))) : v;
  }
  function colIndex(ref) {
    var m = /^\$?([A-Z]+)/i.exec(ref || "");
    if (!m) return -1;
    var n = 0, s = m[1].toUpperCase();
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n - 1;
  }

  function cellValue(attrs, body, shared) {
    var t = attr(attrs, "t") || "n";
    if (t === "inlineStr") { var is = inner(body, "is"); return is == null ? "" : texts(is); }
    var v = inner(body, "v");
    if (v == null) return "";
    v = unescapeXml(v);
    if (t === "s") { var s = shared[+v]; return s == null ? "" : s; }
    if (t === "b") return v.trim() === "1" ? "TRUE" : v.trim() === "0" ? "FALSE" : v;
    if (t === "e") return "";
    if (t === "str" || t === "d") return v;
    return num(v);
  }

  function parseSheet(xml, shared) {
    var rows = [], rowRe = /<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g, rm;
    var cellRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g, width = 0;
    while ((rm = rowRe.exec(xml))) {
      var rn = parseInt(attr(rm[1], "r"), 10), r = isFinite(rn) && rn > rows.length ? rn - 1 : rows.length;
      if (rn > 1048576) throw fail("corrupt"); // Excel's last row: anything past it is a broken or hostile file
      var row = [], cm, next = 0; cellRe.lastIndex = 0;
      while (rm[2] && (cm = cellRe.exec(rm[2]))) {
        var ci = colIndex(attr(cm[1], "r"));
        if (ci < 0) ci = next;
        if (ci > 16383) throw fail("corrupt"); // past column XFD
        var val = cellValue(cm[1], cm[2] || "", shared);
        while (row.length < ci) row.push("");
        row[ci] = val; next = ci + 1;
      }
      while (row.length && row[row.length - 1] === "") row.pop();
      while (rows.length < r) rows.push([]);
      rows[r] = row;
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    rows.forEach(function (row) { if (row.length > width) width = row.length; });
    rows.forEach(function (row) { while (row.length < width) row.push(""); });
    return rows;
  }

  function resolveTarget(target) {
    var t = target.replace(/\\/g, "/");
    if (t[0] === "/") return t.slice(1);
    var parts = ("xl/" + t).split("/"), out = [];
    parts.forEach(function (p) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); });
    return out.join("/");
  }

  // Promise<{sheets:[{name, rows:string[][]}]}> in workbook order; empty sheets dropped.
  function readTable(bytes) {
    return Promise.resolve().then(function () {
      var b = u8(bytes), kind = sniff(b);
      if (kind === "xls" || kind === "encrypted" || kind === "pdf") throw fail(kind);
      if (kind !== "zip") throw fail("notxlsx");
      var dir = listZip(b);
      var budget = { left: MAX_INFLATE };
      if (!dir["xl/workbook.xml"]) throw fail(dir["EncryptionInfo"] ? "encrypted" : "notxlsx");
      return Promise.all([readEntry(b, dir, "xl/workbook.xml", budget), readEntry(b, dir, "xl/_rels/workbook.xml.rels", budget),
        readEntry(b, dir, "xl/sharedStrings.xml", budget)]).then(function (r) {
        var rels = {}, m, re = /<(?:\w+:)?Relationship\b[^>]*>/g;
        while ((m = re.exec(r[1] || ""))) { var id = attr(m[0], "Id"), tg = attr(m[0], "Target"); if (id && tg) rels[id] = resolveTarget(tg); }
        var shared = [], si = /<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g;
        while ((m = si.exec(r[2] || ""))) shared.push(texts(m[1] || ""));
        var list = [], sh = /<(?:\w+:)?sheet\b[^>]*>/g, i = 0;
        while ((m = sh.exec(r[0] || ""))) {
          i++;
          var rid = attr(m[0], "id"), path = rels[rid] || "xl/worksheets/sheet" + i + ".xml";
          list.push({ name: attr(m[0], "name") || "Sheet" + i, path: path });
        }
        return Promise.all(list.map(function (s) { return readEntry(b, dir, s.path, budget); })).then(function (xmls) {
          var sheets = [];
          list.forEach(function (s, k) {
            var rows = xmls[k] == null ? [] : parseSheet(xmls[k], shared);
            if (rows.length) sheets.push({ name: s.name, rows: rows });
          });
          return { sheets: sheets };
        });
      });
    });
  }

  /* ---------- helpers for the importer ---------- */
  // "sep=\t" line + TSV, so parseDelimited() reads it with a pinned delimiter.
  function toDelimited(rows) {
    return "sep=\t\n" + (rows || []).map(function (row) {
      return row.map(function (c, i) {
        var s = c == null ? "" : String(c);
        return /[\t\r\n"]/.test(s) || (i === 0 && /^\s*#/.test(s)) ? "\"" + s.replace(/"/g, "\"\"") + "\"" : s;
      }).join("\t");
    }).join("\n") + "\n";
  }

  var NAME_RE = /spec|measure|pom|size ?chart|grad/i;
  var HEAD_RE = /^(?:size|chest|bust|waist|hips?|inseam|rise|sleeve|shoulders?|length|body length|thigh|neck|pom|point of measure|tol(?:erance)?)\b/i;
  function scoreSheet(rows, name) {
    var score = NAME_RE.test(name || "") ? 3 : 0;
    (rows || []).slice(0, 15).forEach(function (row) {
      row.forEach(function (c) { if (typeof c === "string" && HEAD_RE.test(c.trim())) score++; }); });
    return score;
  }
  // Index of the sheet that looks most like a measurement chart (first one wins ties; 0 when empty).
  function pickSheet(sheets) {
    var best = 0, bestScore = -1;
    (sheets || []).forEach(function (s, i) {
      var sc = scoreSheet(s.rows, s.name);
      if (sc > bestScore) { best = i; bestScore = sc; }
    });
    return best;
  }

  Vy.xlsx = { sniff: sniff, readTable: readTable, toDelimited: toDelimited, pickSheet: pickSheet, scoreSheet: scoreSheet, MESSAGES: MESSAGES };
})(typeof window !== "undefined" ? window : globalThis);
