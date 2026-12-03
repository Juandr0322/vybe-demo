#!/usr/bin/env node
// Fits the Quick-fit body model from the public ANSUR II CSVs (US Army, 2012, public domain).
// Usage: node scripts/fit-body.mjs <folder with ANSUR_II_MALE_Public.csv and ANSUR_II_FEMALE_Public.csv>
// Writes data/body-coeffs.js and prints the 5-fold cross-validation table (also pasted into docs/body-model.md).
// No dependencies. The CSVs are NOT part of the repo; download them into a scratch folder.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/fit-body.mjs <csv folder>'); process.exit(2); }
const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

// Target name in the app -> ANSUR II column (lowercased). All ANSUR lengths are in mm.
const TARGETS = {
  chest: 'chestcircumference',
  waist: 'waistcircumference',   // measured at the navel (omphalion), not at the natural waist
  hip: 'buttockcircumference',   // maximum buttock circumference
  shoulder: 'biacromialbreadth', // acromion to acromion, straight across (see docs/body-model.md)
  inseam: 'crotchheight',        // floor to crotch, standing; used as inseam with no offset
  thigh: 'thighcircumference',   // upper thigh, at the gluteal furrow
};
const FEATURES = ['1', 'height', 'weight', 'bmi', 'age'];
const NEED = ['stature', 'weightkg', 'age', ...Object.values(TARGETS)];

function findFile(re) {
  const f = readdirSync(dir).find((n) => re.test(n));
  if (!f) { console.error(`no file matching ${re} in ${dir}`); process.exit(1); }
  return join(dir, f);
}

function parseCsv(path) {
  // latin1 decodes ASCII unchanged and never throws on the odd non-UTF-8 byte in these files.
  const lines = readFileSync(path, 'latin1').split(/\r?\n/).filter((l) => l.trim());
  const head = lines[0].split(',').map((h) => h.trim().toLowerCase());
  for (const c of NEED) if (!head.includes(c)) { console.error(`column "${c}" missing in ${path}`); process.exit(1); }
  const idx = Object.fromEntries(NEED.map((c) => [c, head.indexOf(c)]));
  const rows = [];
  for (const l of lines.slice(1)) {
    const cells = l.split(','); // the needed columns are all numeric; free-text columns come later and hold no commas we use
    const r = {};
    let ok = true;
    for (const c of NEED) { const v = +cells[idx[c]]; if (!Number.isFinite(v)) ok = false; r[c] = v; }
    if (ok) rows.push(r);
  }
  return rows;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

function prepare(raw, label) {
  // Unit checks: stature should look like mm (about 1500-1900) and weightkg like kg x 10 (about 500-1100).
  const hMed = median(raw.map((r) => r.stature)), wMed = median(raw.map((r) => r.weightkg));
  if (!(hMed > 1400 && hMed < 2000)) throw new Error(`${label}: stature median ${hMed} does not look like mm`);
  if (!(wMed > 400 && wMed < 1200)) throw new Error(`${label}: weightkg median ${wMed} does not look like kg x 10`);
  const cMed = median(raw.map((r) => r.chestcircumference));
  if (!(cMed > 700 && cMed < 1300)) throw new Error(`${label}: chest median ${cMed} does not look like mm`);
  return raw.map((r) => {
    const height = r.stature / 10, weight = r.weightkg / 10;
    const o = { height, weight, bmi: weight / (height / 100) ** 2, age: r.age };
    for (const [k, c] of Object.entries(TARGETS)) o[k] = r[c] / 10;
    return o;
  });
}

const featRow = (r) => [1, r.height, r.weight, r.bmi, r.age];

function solve(A, b) {
  // Gaussian elimination with partial pivoting.
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

function ols(rows, key) {
  // Standardize the non-constant columns for a well-conditioned solve, then map back.
  const X = rows.map(featRow), y = rows.map((r) => r[key]), p = X[0].length, n = X.length;
  const mu = [0], sg = [1];
  for (let j = 1; j < p; j++) {
    const m = X.reduce((s, x) => s + x[j], 0) / n;
    mu.push(m); sg.push(Math.sqrt(X.reduce((s, x) => s + (x[j] - m) ** 2, 0) / n));
  }
  const Z = X.map((x) => x.map((v, j) => (j === 0 ? 1 : (v - mu[j]) / sg[j])));
  const XtX = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => Z.reduce((s, z) => s + z[i] * z[j], 0)));
  const Xty = Array.from({ length: p }, (_, i) => Z.reduce((s, z, k) => s + z[i] * y[k], 0));
  const bz = solve(XtX, Xty);
  const coef = bz.map((b, j) => (j === 0 ? 0 : b / sg[j]));
  coef[0] = bz[0] - bz.slice(1).reduce((s, b, j) => s + (b * mu[j + 1]) / sg[j + 1], 0);
  const res = X.map((x, i) => y[i] - x.reduce((s, v, j) => s + v * coef[j], 0));
  const sd = Math.sqrt(res.reduce((s, e) => s + e * e, 0) / (n - p));
  return { coef, sd };
}

const predict = (coef, r) => featRow(r).reduce((s, v, j) => s + v * coef[j], 0);

function cv(rows, key, k = 5) {
  // Deterministic shuffle (LCG) so the table is reproducible.
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const order = rows.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  let abs = 0, sq = 0;
  for (let f = 0; f < k; f++) {
    const test = order.filter((_, i) => i % k === f).map((i) => rows[i]);
    const train = order.filter((_, i) => i % k !== f).map((i) => rows[i]);
    const { coef } = ols(train, key);
    for (const r of test) { const e = r[key] - predict(coef, r); abs += Math.abs(e); sq += e * e; }
  }
  return { mae: abs / rows.length, rmse: Math.sqrt(sq / rows.length) };
}

const r2 = (x) => Math.round(x * 100) / 100;
const r6 = (x) => Number(x.toPrecision(6));
const out = { source: 'ANSUR II public data (US Army, 2012; public domain). Fitted by scripts/fit-body.mjs.', fitted: new Date().toISOString().slice(0, 10) };
const table = [];
for (const sex of ['men', 'women']) {
  const file = sex === 'men' ? findFile(/^ANSUR_II_MALE.*\.csv$/i) : findFile(/^ANSUR_II_FEMALE.*\.csv$/i);
  const rows = prepare(parseCsv(file), sex);
  const ages = rows.map((r) => r.age);
  const S = { n: rows.length, features: FEATURES, ageMean: r2(ages.reduce((a, b) => a + b, 0) / rows.length), ageRange: [Math.min(...ages), Math.max(...ages)], targets: {} };
  for (const key of Object.keys(TARGETS)) {
    const { coef, sd } = ols(rows, key);
    const c = cv(rows, key);
    const mean = rows.reduce((s, r) => s + r[key], 0) / rows.length;
    const raw = Math.sqrt(rows.reduce((s, r) => s + (r[key] - mean) ** 2, 0) / (rows.length - 1));
    S.targets[key] = { coef: coef.map(r6), sd: r2(sd) };
    table.push({ sex, target: key, n: rows.length, mean: r2(mean), raw: r2(raw), sd: r2(sd), mae: r2(c.mae), rmse: r2(c.rmse) });
  }
  // Correlation of the residuals between targets (same height, weight and age). The estimator uses it to keep
  // the other numbers consistent when the shopper types in one they know, and to size the side effects of the pickers.
  const keys = Object.keys(TARGETS);
  const res = keys.map((k) => rows.map((r) => r[k] - predict(S.targets[k].coef, r)));
  const corr = keys.map((_, i) => keys.map((_, j) => {
    const a = res[i], b = res[j], n = a.length;
    const ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
    let sab = 0, saa = 0, sbb = 0;
    for (let t = 0; t < n; t++) { sab += (a[t] - ma) * (b[t] - mb); saa += (a[t] - ma) ** 2; sbb += (b[t] - mb) ** 2; }
    return Math.round((sab / Math.sqrt(saa * sbb)) * 1000) / 1000;
  }));
  S.residualCorr = { keys, R: corr };
  out[sex] = S;
}

// Arrays on one line keep the generated file short and diffable.
const pretty = JSON.stringify(out, null, 2).replace(/\[[^[\]{}]*\]/g, (m) => JSON.stringify(JSON.parse(m)).replace(/,/g, ', '));
const js = `/* Vybe body coefficients. GENERATED by scripts/fit-body.mjs from the ANSUR II public CSVs. Do not edit by hand.
   Each target (cm) = coef . [1, height cm, weight kg, BMI, age years]; sd = residual SD (cm). Classic script. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});
  Vy.bodyCoeffs = ${pretty.replace(/\n/g, '\n  ')};
})(typeof window !== 'undefined' ? window : globalThis);
`;
writeFileSync(join(repo, 'data', 'body-coeffs.js'), js);

console.log('| Sex | Target | n | Mean (cm) | SD in sample | Residual SD | CV MAE | CV RMSE |');
console.log('|---|---|---|---|---|---|---|---|');
for (const t of table) console.log(`| ${t.sex} | ${t.target} | ${t.n} | ${t.mean} | ${t.raw} | ${t.sd} | ${t.mae} | ${t.rmse} |`);
console.log(`\nmen age ${out.men.ageRange.join('-')} (mean ${out.men.ageMean}); women age ${out.women.ageRange.join('-')} (mean ${out.women.ageMean})`);
