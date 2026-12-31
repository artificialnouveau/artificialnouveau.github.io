// Chinesemaxxing data validator. Run: node smalltools/chinesemaxxing/_dev/validate.mjs [file...]
// Checks every data/*.json file (or only the ones named): JSON parses, required
// fields exist, {gaps} line up between hanzi and pinyin, the number of hanzi
// matches the number of pinyin syllables, gap contents match their answers,
// and no em dashes or emojis slipped in.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, '..', 'data');
let errors = 0;
const err = (file, where, msg) => { errors++; console.log(`${file} ${where}: ${msg}`); };

const HAN = /[\u3400-\u9fff\u3007]/g;
const VOWELS = /[aeiouüvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+/gi;
function hanCount(s) { return (String(s).match(HAN) || []).length; }
function sylCount(py) {
  // Ignore all-caps latin tokens (AI, DJ) and digits, which appear the same in zh.
  const cleaned = String(py).replace(/\b[A-Z]{2,}\b/g, ' ').replace(/[0-9]/g, ' ');
  return (cleaned.match(VOWELS) || []).length;
}
function latinCaps(s) { return (String(s).match(/\b[A-Z]{2,}\b/g) || []).join(','); }
function toneless(py) {
  return String(py).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/ü|v/g, 'u').replace(/[^a-z]/g, '');
}
function gaps(s) { return [...String(s).matchAll(/\{([^}]*)\}/g)].map(m => m[1]); }
function marks(s, open, close) {
  const re = new RegExp('\\' + open + '([^\\' + close + ']*)\\' + close, 'g');
  return [...String(s).matchAll(re)].map(m => m[1]);
}
function strip(s) { return String(s).replace(/[{}\[\]]/g, ''); }

const BAD = /[\u2014\u2013]|——|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
function scanBad(file, obj, where = '') {
  if (typeof obj === 'string') { if (BAD.test(obj)) err(file, where, 'em/en dash or emoji: ' + obj); return; }
  if (Array.isArray(obj)) obj.forEach((v, i) => scanBad(file, v, where + '[' + i + ']'));
  else if (obj && typeof obj === 'object') {
    if ('hsk' in obj && !(Number.isInteger(obj.hsk) && obj.hsk >= 1 && obj.hsk <= 6)) err(file, where, 'hsk must be an integer 1 to 6: ' + obj.hsk);
    if ('level' in obj) err(file, where, 'use "hsk" (1 to 6) instead of "level"');
    for (const k in obj) scanBad(file, obj[k], where + '.' + k);
  }
}

// Pair check: hanzi count == syllable count, caps tokens equal, gap counts equal.
function pair(file, where, zh, py, { gapsMustMatch = true } = {}) {
  if (typeof zh !== 'string' || typeof py !== 'string') { err(file, where, 'missing zh/py'); return; }
  const z = strip(zh), p = strip(py);
  if (hanCount(z) !== sylCount(p)) err(file, where, `hanzi ${hanCount(z)} vs syllables ${sylCount(p)}: ${zh} | ${py}`);
  if (latinCaps(z) !== latinCaps(p)) err(file, where, `latin tokens differ: ${zh} | ${py}`);
  if (/[\u4e00-\u9fff]/.test(py)) err(file, where, 'hanzi inside pinyin: ' + py);
  if (gapsMustMatch) {
    const gz = gaps(zh), gp = gaps(py);
    if (gz.length !== gp.length) err(file, where, `gap count ${gz.length} vs ${gp.length}: ${zh} | ${py}`);
    else gz.forEach((g, i) => { if (hanCount(g) !== sylCount(gp[i])) err(file, where, `gap ${i} "${g}" vs "${gp[i]}"`); });
  }
}
// ex/expy contain the word as exactly one {gap}; gap equals zh / py.
function exGap(file, where, o) {
  if (!o.ex) return;
  pair(file, where + ' ex', o.ex, o.expy);
  const gz = gaps(o.ex), gp = gaps(o.expy);
  if (gz.length !== 1 || gz[0] !== o.zh) err(file, where, 'ex needs the word as one {gap}: ' + o.ex);
  if (gp.length !== 1 || toneless(gp[0]) !== toneless(o.py)) err(file, where, 'expy gap mismatch: ' + o.expy);
}
function need(file, where, o, keys) { for (const k of keys) if (o[k] === undefined || o[k] === '') err(file, where, 'missing ' + k); }
function dupes(file, list, key) {
  const seen = new Set();
  list.forEach((o, i) => { const v = key(o); if (seen.has(v)) err(file, '#' + i, 'duplicate ' + v); seen.add(v); });
}

const checks = {
  'chunks.json'(f, d) {
    const CATS = ['opinion', 'honest', 'structure', 'agree', 'hedge', 'react', 'gain-time', 'social', 'plans', 'emphasis'];
    d.items.forEach((o, i) => {
      const w = '#' + i + ' ' + o.zh;
      need(f, w, o, ['zh', 'py', 'en', 'cat', 'ex', 'expy', 'exen']);
      if (!CATS.includes(o.cat)) err(f, w, 'bad cat ' + o.cat);
      pair(f, w, o.zh.replace(/……/g, ''), o.py.replace(/\.\.\./g, ''), { gapsMustMatch: false });
      pair(f, w + ' ex', o.ex, o.expy);
      const gz = gaps(o.ex).join(''), gp = gaps(o.expy).join('');
      if (gz !== o.zh.replace(/……/g, '')) err(f, w, `ex gaps "${gz}" != zh`);
      if (toneless(gp) !== toneless(o.py)) err(f, w, `expy gaps "${gp}" != py`);
    });
    dupes(f, d.items, o => o.zh);
  },
  'synonyms.json'(f, d) {
    d.items.forEach((o, i) => {
      const w = '#' + i + ' ' + o.zh;
      need(f, w, o, ['zh', 'py', 'en', 'alts', 'ex', 'expy', 'exen']);
      pair(f, w, o.zh, o.py); exGap(f, w, o);
      (o.alts || []).forEach((a, j) => { need(f, w + ' alt' + j, a, ['zh', 'py', 'en']); pair(f, w + ' alt' + j, a.zh, a.py); });
      if (!o.alts || o.alts.length < 2) err(f, w, 'needs 2+ alts');
    });
    dupes(f, d.items, o => o.zh);
  },
  'collocations.json'(f, d) {
    d.items.forEach((o, i) => {
      const w = '#' + i + ' ' + o.v + o.o;
      need(f, w, o, ['v', 'vpy', 'o', 'opy', 'en', 'ex', 'expy', 'exen', 'theme']);
      pair(f, w + ' v', o.v, o.vpy); pair(f, w + ' o', o.o, o.opy);
      pair(f, w + ' ex', o.ex, o.expy);
      const vz = gaps(o.ex), vp = gaps(o.expy), oz = marks(o.ex, '[', ']'), op = marks(o.expy, '[', ']');
      if (vz.length !== 1 || vz[0] !== o.v) err(f, w, 'ex needs {verb} once: ' + o.ex);
      if (oz.length !== 1 || oz[0] !== o.o) err(f, w, 'ex needs [object] once: ' + o.ex);
      if (vp.length !== 1 || toneless(vp[0]) !== toneless(o.vpy)) err(f, w, 'expy {verb} mismatch: ' + o.expy);
      if (op.length !== 1 || toneless(op[0]) !== toneless(o.opy)) err(f, w, 'expy [object] mismatch: ' + o.expy);
    });
    dupes(f, d.items, o => o.v + o.o);
  },
  'themes.json'(f, d) {
    d.themes.forEach((t, i) => {
      need(f, 'theme' + i, t, ['id', 'zh', 'py', 'en', 'words']);
      pair(f, 'theme ' + t.id, t.zh, t.py);
      t.words.forEach((o, j) => { const w = t.id + '#' + j + ' ' + o.zh; need(f, w, o, ['zh', 'py', 'en', 'ex', 'expy', 'exen']); pair(f, w, o.zh, o.py); exGap(f, w, o); });
      dupes(f + ' ' + t.id, t.words, o => o.zh);
      if (t.words.length < 25) err(f, t.id, 'fewer than 25 words');
    });
  },
  'connectors.json'(f, d) {
    d.items.forEach((c, i) => {
      const w = 'conn ' + c.id;
      need(f, w, c, ['id', 'zh', 'py', 'en', 'use', 'pattern', 'items']);
      pair(f, w, c.zh.replace(/……/g, ''), c.py.replace(/\.\.\./g, ''), { gapsMustMatch: false });
      c.items.forEach((o, j) => {
        need(f, w + '#' + j, o, ['zh', 'py', 'en']); pair(f, w + '#' + j, o.zh, o.py);
        if (!gaps(o.zh).length) err(f, w + '#' + j, 'no gap');
      });
    });
    dupes(f, d.items, o => o.id);
    (d.turns || []).forEach((t, i) => {
      const w = 'turn' + i;
      need(f, w, t, ['topic_zh', 'topic_py', 'topic_en', 'steps']);
      pair(f, w, t.topic_zh, t.topic_py);
      t.steps.forEach((s, j) => {
        need(f, w + '.' + j, s, ['role', 'connector', 'zh', 'py', 'en', 'key']);
        pair(f, w + '.' + j, s.zh, s.py);
        (s.key || []).forEach(k => { if (!s.zh.includes(k)) err(f, w + '.' + j, 'key not in zh: ' + k); });
        if (!Array.isArray(s.keypy) || s.keypy.length !== (s.key || []).length) err(f, w + '.' + j, 'keypy must be parallel to key');
        else s.key.forEach((k, n) => { if (!toneless(s.py).includes(toneless(s.keypy[n]))) err(f, w + '.' + j, 'keypy not in py: ' + s.keypy[n]); });
      });
    });
  },
  'grammar.json'(f, d) {
    d.sections.forEach(s => {
      need(f, s.id, s, ['id', 'title', 'rule', 'items']);
      s.items.forEach((o, j) => {
        const w = s.id + '#' + j;
        need(f, w, o, ['zh', 'py', 'en']);
        pair(f, w, o.zh, o.py);
        const gz = gaps(o.zh);
        if (!gz.length) err(f, w, 'no gap: ' + o.zh);
        if (o.choices && (gz.length !== 1 || !o.choices.includes(gz[0] === '' ? '∅' : gz[0]))) err(f, w, 'choice gap not in choices: ' + o.zh);
      });
      dupes(f + ' ' + s.id, s.items, o => o.zh);
    });
  },
  'stories.json'(f, d) {
    d.items.forEach(st => {
      need(f, st.id, st, ['id', 'title_zh', 'title_py', 'title_en', 'panels']);
      pair(f, st.id + ' title', st.title_zh, st.title_py);
      st.panels.forEach((p, j) => {
        const w = st.id + '#' + j;
        need(f, w, p, ['en', 'focus', 'zh', 'py', 'key', 'keypy']);
        pair(f, w, p.zh, p.py); pair(f, w + ' key', p.key, p.keypy);
        if (!p.zh.includes(p.key)) err(f, w, 'key not in zh: ' + p.key);
        if (!toneless(p.py).includes(toneless(p.keypy))) err(f, w, 'keypy not in py: ' + p.keypy);
      });
    });
  },
  'circumlocution.json'(f, d) {
    d.frames.forEach((o, i) => { need(f, 'frame' + i, o, ['zh', 'py', 'en']); pair(f, 'frame' + i, o.zh.replace(/……/g, ''), o.py.replace(/\.\.\./g, ''), { gapsMustMatch: false }); });
    d.items.forEach((o, i) => {
      const w = '#' + i + ' ' + o.zh;
      need(f, w, o, ['zh', 'py', 'en', 'model', 'modelpy', 'modelen']);
      pair(f, w, o.zh, o.py); pair(f, w + ' model', o.model, o.modelpy);
      if (o.model.includes(o.zh)) err(f, w, 'model contains the target word');
    });
    dupes(f, d.items, o => o.zh);
  },
  'prompts.json'(f, d, all) {
    const known = new Set();
    (all['chunks.json']?.items || []).forEach(c => known.add(c.zh));
    (all['connectors.json']?.items || []).forEach(c => known.add(c.zh));
    d.items.forEach((o, i) => {
      const w = '#' + i;
      need(f, w, o, ['theme', 'zh', 'py', 'en', 'chunks']);
      pair(f, w, o.zh, o.py);
      if (known.size) (o.chunks || []).forEach(c => { if (!known.has(c)) err(f, w, 'chunk not in chunks.json/connectors.json: ' + c); });
    });
  },
};

const want = process.argv.slice(2).map(a => path.basename(a));
const all = {};
for (const name of Object.keys(checks)) {
  const p = path.join(dataDir, name);
  if (!fs.existsSync(p)) continue;
  try { all[name] = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { err(name, '', 'JSON parse: ' + e.message); }
}
for (const name of Object.keys(checks)) {
  if (want.length && !want.includes(name)) continue;
  if (!all[name]) { if (want.includes(name)) err(name, '', 'missing file'); continue; }
  scanBad(name, all[name]);
  try { checks[name](name, all[name], all); } catch (e) { err(name, '', 'schema: ' + e.message); }
  const n = all[name].items?.length ?? all[name].themes?.length ?? all[name].sections?.length;
  console.log(`checked ${name} (${n})`);
}
// Cross-file duplicates: the same sentence used twice anywhere.
if (!want.length) {
  const seen = new Map();
  const add = (src, zh) => { if (!zh) return; const k = strip(zh).replace(/[，。？！、：\s]/g, ''); if (k.length < 6) return; if (seen.has(k)) err('duplicates', src, 'same sentence as ' + seen.get(k) + ': ' + strip(zh)); else seen.set(k, src); };
  (all['chunks.json']?.items || []).forEach(o => add('chunks ' + o.zh, o.ex));
  (all['collocations.json']?.items || []).forEach(o => add('collocations ' + o.v + o.o, o.ex));
  (all['synonyms.json']?.items || []).forEach(o => add('synonyms ' + o.zh, o.ex));
  (all['themes.json']?.themes || []).forEach(t => t.words.forEach(o => add('themes ' + t.id + ' ' + o.zh, o.ex)));
  (all['connectors.json']?.items || []).forEach(c => c.items.forEach(o => add('connectors ' + c.id, o.zh)));
  (all['connectors.json']?.turns || []).forEach((t, i) => t.steps.forEach(s => add('turn' + i, s.zh)));
  (all['grammar.json']?.sections || []).forEach(s => s.items.forEach(o => add('grammar ' + s.id, o.zh)));
  (all['stories.json']?.items || []).forEach(st => st.panels.forEach(p => add('story ' + st.id, p.zh)));
  (all['circumlocution.json']?.items || []).forEach(o => add('circumlocution ' + o.zh, o.model));
}
console.log(errors ? `${errors} problem(s)` : 'all good');
process.exit(errors ? 1 : 0);
