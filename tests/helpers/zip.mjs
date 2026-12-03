// Minimal zip writer for test fixtures (no dependencies). Not a test file.
// writeZip({name: string|Uint8Array}, {deflate, descriptor}) -> Uint8Array
//   deflate: true (all entries), false, or a function (name) => boolean
//   descriptor: set flag bit 3 and write zero sizes in local headers (like streaming writers do)
import zlib from 'node:zlib';

export function writeZip(files, opts = {}) {
  const { deflate = false, descriptor = false } = opts;
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
    const useDeflate = typeof deflate === 'function' ? deflate(name) : !!deflate;
    const body = useDeflate ? zlib.deflateRawSync(data) : data;
    const crc = zlib.crc32(data) >>> 0;
    const nameBuf = Buffer.from(name, 'utf8');
    const flags = descriptor ? 8 : 0, method = useDeflate ? 8 : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(flags, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(descriptor ? 0 : crc, 14);
    lh.writeUInt32LE(descriptor ? 0 : body.length, 18); lh.writeUInt32LE(descriptor ? 0 : data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    const parts = [lh, nameBuf, body];
    if (descriptor) {
      const dd = Buffer.alloc(16);
      dd.writeUInt32LE(0x08074b50, 0); dd.writeUInt32LE(crc, 4); dd.writeUInt32LE(body.length, 8); dd.writeUInt32LE(data.length, 12);
      parts.push(dd);
    }
    const local = Buffer.concat(parts);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(flags, 8);
    ch.writeUInt16LE(method, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([ch, nameBuf]));
    locals.push(local);
    offset += local.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(central.length, 8); eocd.writeUInt16LE(central.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, eocd]));
}

// A minimal workbook. sheets: [{name, xml (sheetData inner XML), path?}], shared: string[] of raw <si> inner XML.
export function makeXlsx(sheets, { shared = null, opts = {}, prefix = '' } = {}) {
  const p = prefix ? prefix + ':' : '';
  const ns = prefix ? ` xmlns:${prefix}="http://schemas.openxmlformats.org/spreadsheetml/2006/main"` : ' xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="officeDocument" Target="xl/workbook.xml"/></Relationships>',
  };
  const sheetTags = sheets.map((s, i) => `<${p}sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 10}"/>`).join('');
  files['xl/workbook.xml'] = `<?xml version="1.0"?><${p}workbook${ns} ${R}><${p}sheets>${sheetTags}</${p}sheets></${p}workbook>`;
  const rels = sheets.map((s, i) => `<Relationship Id="rId${i + 10}" Type="worksheet" Target="${s.path || `worksheets/sheet${i + 1}.xml`}"/>`).join('');
  files['xl/_rels/workbook.xml.rels'] = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`;
  if (shared) files['xl/sharedStrings.xml'] = `<?xml version="1.0"?><${p}sst${ns} count="${shared.length}">${shared.map((s) => `<${p}si>${s}</${p}si>`).join('')}</${p}sst>`;
  sheets.forEach((s, i) => {
    const path = s.path ? (s.path.startsWith('/') ? s.path.slice(1) : 'xl/' + s.path) : `xl/worksheets/sheet${i + 1}.xml`;
    files[path] = `<?xml version="1.0"?><${p}worksheet${ns}><${p}sheetData>${s.xml}</${p}sheetData></${p}worksheet>`;
  });
  return writeZip(files, opts);
}
