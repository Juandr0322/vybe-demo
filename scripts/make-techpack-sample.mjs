// Writes samples/techpack-example.xlsx and samples/techpack-example.csv from the same made-up tech pack
// (NL-2041 Field Chino). No dependencies: the zip writer uses node:zlib for CRC-32 only (stored entries).
// Run: node scripts/make-techpack-sample.mjs   then   node scripts/embed-samples.cjs .
import { writeFileSync } from 'node:fs';
import { writeZip } from '../tests/helpers/zip.mjs';

const root = new URL('../', import.meta.url);

// Header lines above the measurement table: [key, value].
export const HEAD = [
  ['Style no', 'NL-2041'],
  ['Style name', 'Field Chino'],
  ['Brand', 'Northline Denim'],
  ['Season', 'FW26'],
  ['Category', 'Chinos'],
  ['Fabric', 'Stretch cotton twill'],
  ['Composition', '98% cotton 2% elastane'],
  ['Colour', 'Khaki'],
  ['Fit', 'Regular'],
  ['Retail price', '$88'],
  ['Base size', '32'],
  ['Units', 'All measurements in inches'],
];
const SIZES = ['28', '30', '32', '34', '36', '38'];
// [code, point of measure, tolerance, grade per size, base (size 32) value]. Only the base column is filled; the rest is graded.
// The CSV writes values as fractions ("17 1/2"), the xlsx as numbers (17.5): both must give the same product.
export const POMS = [
  ['A', '1/2 waist relaxed', '1/2', '1', 16.5],
  ['B', '1/2 hip 3in below waist', '1/2', '1', 21.25],
  ['C', 'Front rise', '1/4', '1/4', 10.5],
  ['D', 'Inseam', '1/2', '0', 31],
  ['E', '1/2 thigh 1in below crotch', '1/4', '1/2', 12.75],
  ['F', 'Leg opening', '1/4', '1/4', 7.5],
];
const TABLE_HEAD = ['Code', 'Point of measure', 'Tol (+/-)', 'Grade (+/- per size)'].concat(SIZES.map((s) => (s === '32' ? '32 base' : s)));
const frac = (v) => { const w = Math.floor(v), f = v - w; const t = { 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' }[f]; return f ? (w ? w + ' ' : '') + t : String(w); };

export function specRows(asText) {
  const rows = HEAD.map((r) => r.slice());
  rows.push([]);
  rows.push(TABLE_HEAD.slice());
  POMS.forEach(([code, desc, tol, grade, base]) => {
    rows.push([code, desc, tol, grade].concat(SIZES.map((s) => (s === '32' ? (asText ? frac(base) : base) : ''))));
  });
  rows.push([]);
  rows.push(['Comments', 'Measure garment flat, relaxed. Grade rules apply per size step.']);
  return rows;
}

const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const csv = () => specRows(true).map((r) => r.map(csvCell).join(',')).join('\n') + '\n';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i) => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); } return s; };
function sheetXml(rows) {
  // Text goes into the shared-strings table, numbers into <v>.
  return (shared) => rows.map((row, r) => `<row r="${r + 1}">` + row.map((v, c) => {
    if (v === '' || v == null) return '';
    const ref = col(c) + (r + 1);
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    let k = shared.indexOf(v); if (k < 0) { shared.push(v); k = shared.length - 1; }
    return `<c r="${ref}" t="s"><v>${k}</v></c>`;
  }).join('') + '</row>').join('');
}

export function xlsx() {
  const shared = [];
  const bom = sheetXml([['Item', 'Description', 'Supplier', 'Qty'], ['Shell fabric', 'Stretch cotton twill, 98% cotton 2% elastane', 'Mill 12', '1.4 m'],
    ['Button', '20L shank, antique brass', 'Trims Co', 1], ['Zipper', 'No. 4 brass fly zip', 'Trims Co', 1], ['Label', 'Woven main label', 'Labels Ltd', 1]])(shared);
  const spec = sheetXml(specRows(false))(shared);
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const ws = (data) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet ${NS}><sheetData>${data}</sheetData></worksheet>`;
  return writeZip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${NS} ${R}><sheets><sheet name="BOM" sheetId="1" r:id="rId1"/><sheet name="Spec" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet ${NS}><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>` +
      '<fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>',
    'xl/sharedStrings.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst ${NS} count="${shared.length}" uniqueCount="${shared.length}">` +
      shared.map((t) => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join('') + '</sst>',
    'xl/worksheets/sheet1.xml': ws(bom),
    'xl/worksheets/sheet2.xml': ws(spec),
  });
}

if (process.argv[1] && import.meta.url === new URL('file:///' + process.argv[1].replace(/\\/g, '/').replace(/^\//, '')).href) {
  writeFileSync(new URL('samples/techpack-example.csv', root), csv());
  writeFileSync(new URL('samples/techpack-example.xlsx', root), xlsx());
  console.log('wrote samples/techpack-example.csv and samples/techpack-example.xlsx');
}
