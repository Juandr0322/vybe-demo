// Copies samples/*.csv into the SAMPLES block of js/catalog-import.js.
const fs = require('fs'), path = require('path');
const root = process.argv[2];
const f = path.join(root, 'js/catalog-import.js');
let s = fs.readFileSync(f, 'utf8');
const rd = (n) => fs.readFileSync(path.join(root, 'samples', n), 'utf8').replace(/\r\n/g, '\n');
const block = '/*@@SAMPLES_BEGIN@@*/\n  const SAMPLES = {\n    clean: ' + JSON.stringify(rd('northline-catalog.csv')) + ',\n    messy: ' + JSON.stringify(rd('messy-catalog.csv')) + ',\n  };\n  /*@@SAMPLES_END@@*/';
s = s.replace(/\/\*@@SAMPLES_BEGIN@@\*\/[\s\S]*?\/\*@@SAMPLES_END@@\*\//, block);
fs.writeFileSync(f, s);
console.log('embedded');
