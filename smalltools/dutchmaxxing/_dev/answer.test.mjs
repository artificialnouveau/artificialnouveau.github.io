// grade() must reproduce the old per-quiz checkers exactly. Run: node answer.test.mjs
import fs from 'fs';
import vm from 'vm';
import assert from 'assert/strict';

const ctx = { globalThis: {} };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../core/answer.js', import.meta.url), 'utf8'), ctx);
const { grade, normalizeAnswer } = ctx;

// ---- Old implementations, copied verbatim from the pre-refactor pages ----
// studieplan.html checkFill()
const oldNorm = s => (s || '').toLowerCase().trim().replace(/[.!?,;:]+$/, '').replace(/\s+/g, ' ');
const ansArr = a => (Array.isArray(a) ? a : [a]);
function oldStudieplan(input, a) { const val = oldNorm(input); if (!val) return null; return ansArr(a).map(oldNorm).includes(val); }
// nt2-oefenen.html onClozeCheck()
const onNormalize = s => (s || '').toLowerCase().trim().replace(/[.,!?;:'"()]/g, '');
function oldCloze(input, nl, hidden) {
  const userAns = onNormalize(input); if (!userAns) return null;
  const accepted = new Set([onNormalize(nl)]); if (hidden) accepted.add(onNormalize(hidden));
  return accepted.has(userAns) || (nl.length >= 5 && userAns.startsWith(onNormalize(nl.slice(0, nl.length - 2))));
}
// ---- New calls, as wired in the pages ----
function newStudieplan(input, a) { if (!normalizeAnswer(input)) return null; return grade(input, ansArr(a)); }
const ON = { punct: 'all', collapseSpace: false };
function newCloze(input, nl, hidden) {
  if (!normalizeAnswer(input, ON)) return null;
  return grade(input, hidden ? [nl, hidden] : [nl], Object.assign({ prefixes: nl.length >= 5 ? [nl.slice(0, nl.length - 2)] : [] }, ON));
}

// ---- Inputs: every vocabulary.json headword plus systematic variants ----
const vocab = JSON.parse(fs.readFileSync(new URL('../vocabulary.json', import.meta.url), 'utf8'));
const variants = w => [
  w, w.toUpperCase(), ' ' + w + ' ', w + '.', w + ' ?', w + '!!', w.replace(/ /g, '  '), w.replace(/ /g, ''),
  '(' + w + ')', w + "'s", w.slice(0, -1), w.slice(0, -2), w + 'en', w + 't', 'de ' + w, w.normalize('NFD'),
  w.replace(/e/g, 'é'), '', '   ', '.', w + ' .',
];
let n = 0;
for (const entry of vocab) {
  const nl = entry.nl || '';
  if (!nl) continue;
  const hidden = nl.length > 3 ? nl.slice(0, -1) + 't' : '';
  const alts = [nl, [nl, nl.replace(/^(de|het|een)\s+/i, '')], nl + '.'];
  for (const v of variants(nl)) {
    for (const a of alts) { assert.equal(newStudieplan(v, a), oldStudieplan(v, a), `studieplan ${JSON.stringify(v)} vs ${JSON.stringify(a)}`); n++; }
    assert.equal(newCloze(v, nl, hidden), oldCloze(v, nl, hidden), `cloze ${JSON.stringify(v)} vs ${nl}`); n++;
    assert.equal(newCloze(v, nl, ''), oldCloze(v, nl, ''), `cloze(no blank) ${JSON.stringify(v)} vs ${nl}`); n++;
  }
}

// ---- Option behaviour ----
assert.equal(grade('Café', 'cafe'), false);
assert.equal(grade('Café', 'cafe', { diacritics: true }), true);
assert.equal(grade('', ''), false);
assert.equal(grade('Het huis.', ['het huis', 'huis']), true);
assert.equal(grade('het  huis', 'het huis', { collapseSpace: false }), false);
assert.equal(grade('loopt', 'lopen', { prefixes: ['lop'] }), false);
assert.equal(grade('lopend', 'lopen', { prefixes: ['lop'] }), true);

console.log(`answer.test.mjs: ${n} comparisons with the old checkers, all equal`);
