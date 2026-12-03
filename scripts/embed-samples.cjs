// Copies samples/*.csv (and the tech pack .xlsx as base64, so "Try a tech pack" works from file://)
// into the SAMPLES block of js/catalog-import.js. Run: node scripts/embed-samples.cjs .
const fs = require('fs'), path = require('path');
const root = process.argv[2] || path.join(__dirname, '..');
const f = path.join(root, 'js/catalog-import.js');
let s = fs.readFileSync(f, 'utf8');
const rd = (n) => fs.readFileSync(path.join(root, 'samples', n), 'utf8').replace(/\r\n/g, '\n');
const b64 = fs.readFileSync(path.join(root, 'samples', 'techpack-example.xlsx')).toString('base64');
const block = '/*@@SAMPLES_BEGIN@@*/\n  const SAMPLES = {\n' +
  '    clean: ' + JSON.stringify(rd('northline-catalog.csv')) + ',\n' +
  '    messy: ' + JSON.stringify(rd('messy-catalog.csv')) + ',\n' +
  '    techpack: ' + JSON.stringify(rd('techpack-example.csv')) + ',\n' +
  '    techpackXlsx: ' + JSON.stringify(b64) + ',\n' +
  '  };\n  /*@@SAMPLES_END@@*/';
s = s.replace(/\/\*@@SAMPLES_BEGIN@@\*\/[\s\S]*?\/\*@@SAMPLES_END@@\*\//, () => block);
fs.writeFileSync(f, s);
console.log('embedded');
