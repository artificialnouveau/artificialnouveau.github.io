// Compare two smoke.mjs outputs. Usage: node compare.mjs before.json after.json [--strict]
// By default compares order-insensitive text hashes and element counts, and ignores
// inline-style counts (those are expected to drop during refactors).
// --strict also compares ordered text hashes.
import fs from 'fs';
const [a, b] = [JSON.parse(fs.readFileSync(process.argv[2])), JSON.parse(fs.readFileSync(process.argv[3]))];
const strict = process.argv.includes('--strict');
const IGN = new Set(['inlineStyles', ...(strict ? [] : ['ordered'])]);
let diffs = 0;
function cmp(path, x, y) {
  if (x === undefined && y === undefined) return;
  if (typeof x !== 'object' || x === null || typeof y !== 'object' || y === null) {
    if (JSON.stringify(x) !== JSON.stringify(y)) { diffs++; console.log('DIFF', path, JSON.stringify(x)?.slice(0, 200), '=>', JSON.stringify(y)?.slice(0, 200)); }
    return;
  }
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys) { if (IGN.has(k)) continue; cmp(path + '.' + k, x[k], y[k]); }
}
cmp('', a, b);
console.log(diffs ? diffs + ' difference(s)' : 'IDENTICAL');
