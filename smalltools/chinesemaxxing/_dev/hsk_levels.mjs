// Set every "hsk" field from the official HSK 3.0 word list instead of estimates.
// Usage: node smalltools/chinesemaxxing/_dev/hsk_levels.mjs <complete.json> [--dry]
//   complete.json: the word list from github.com/drkameleon/complete-hsk-vocabulary
//   (entries have "simplified" and "level": ["new-1".."new-7", "old-1".."old-6"]).
// Levels 7 to 9 are one band in HSK 3.0. Inside that band the item's existing 7/8/9 (an estimate)
// is kept, so the script can be re-run safely.
//
// What gets a level: the thing the learner is tested on.
//   word items (theme words, chunks, chengyu, near-synonym words, connector words): the word itself.
//     Not in the list and not fully made of listed words: 7 (beyond the list).
//   idioms: listed as a whole, otherwise 7.
//   gap sentences: the gapped words (grammar: at least the level of the grammar point).
//   free tasks (stories, prompts, debates, texts, situations): the level covering 90% of the text's words.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, '..', 'data');
const [listPath, flag] = process.argv.slice(2);
const dry = flag === '--dry';
if (!listPath) { console.error('usage: hsk_levels.mjs <complete.json> [--dry]'); process.exit(1); }

const LV = new Map();
for (const e of JSON.parse(fs.readFileSync(listPath, 'utf8'))) {
  const n = (e.level || []).filter(l => l.startsWith('new-')).map(l => Number(l.slice(4)));
  if (n.length) LV.set(e.simplified, Math.min(LV.get(e.simplified) || 9, ...n));
}
const MAXLEN = Math.max(...[...LV.keys()].map(k => k.length));
const han = s => String(s || '').replace(/[^\u3400-\u9fff]/g, '');

// Greedy longest-match segmentation over listed words; unlisted characters come back as null.
function segs(text) {
  const t = han(text), out = [];
  for (let i = 0; i < t.length;) {
    let hit = 0;
    for (let L = Math.min(MAXLEN, t.length - i); L >= 1; L--) if (LV.has(t.slice(i, i + L))) { hit = L; break; }
    if (hit) { out.push(LV.get(t.slice(i, i + hit))); i += hit; } else { out.push(null); i++; }
  }
  return out;
}
function wordLevel(w) {
  const t = han(w);
  if (!t) return null;
  if (LV.has(t)) return LV.get(t);
  const s = segs(t);
  return s.some(x => x === null) ? 7 : Math.max(...s);
}
// Free text: the level that covers 90% of its listed words (one rare word should not decide it).
function textLevel(text) {
  const s = segs(text).filter(x => x !== null).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.9))] : null;
}
// Idioms count only as a whole: listed, or beyond the list.
const idiomLevel = w => LV.get(han(w)) || 7;
// Grammar points start at the level the HSK 3.0 grammar syllabus introduces them.
const GRAMMAR_BASE = { ba: 3, result: 2, direction: 3, le: 2 };
const gapText = s => [...String(s).matchAll(/\{([^}]*)\}/g)].map(m => m[1]).join('');

const changes = {};
const TASKS = new Set(['stories', 'prompts', 'pragmatics', 'debates', 'paraphrase']);
function set(file, o, lv) {
  if (lv == null) return;
  const old = Number(o.hsk) || 7;
  // Word and gap items: the official level, split 7/8/9 by the old estimate.
  // Free tasks (retell, prompts, debates...): difficulty is more than vocabulary, so keep the estimate
  // unless the text's words are harder.
  if (TASKS.has(file) && !(file === 'pragmatics' && o.first)) lv = Math.max(old, lv);
  else if (lv >= 7) lv = Math.min(9, Math.max(7, old));
  if (o.hsk !== lv) { changes[file] = (changes[file] || 0) + 1; o.hsk = lv; }
}
const R = {
  'chunks.json': d => d.items.forEach(o => set('chunks', o, wordLevel(o.zh.replace(/……/g, '')))),
  'collocations.json': d => d.items.forEach(o => set('collocations', o, Math.max(wordLevel(o.v), wordLevel(o.o)))),
  'synonyms.json': d => d.items.forEach(o => { set('synonyms', o, wordLevel(o.zh)); o.alts.forEach(a => set('synonyms', a, wordLevel(a.zh))); }),
  'themes.json': d => d.themes.forEach(t => t.words.forEach(o => set('themes', o, wordLevel(o.zh)))),
  'connectors.json': d => d.items.forEach(c => {
    set('connectors', c, wordLevel(c.zh.replace(/……/g, '')));
    c.items.forEach(o => set('connectors', o, wordLevel(gapText(o.zh))));
  }),
  'grammar.json': d => d.sections.forEach(s => s.items.forEach(o => { const g = gapText(o.zh); set('grammar', o, Math.max(GRAMMAR_BASE[s.id] || 1, g ? wordLevel(g) : 1)); })),
  'stories.json': d => d.items.forEach(o => set('stories', o, textLevel(o.panels.map(p => p.zh).join('')))),
  'circumlocution.json': d => d.items.forEach(o => set('circumlocution', o, wordLevel(o.zh))),
  'prompts.json': d => d.items.forEach(o => set('prompts', o, textLevel(o.zh + (o.model || '')))),
  'chengyu.json': d => d.items.forEach(o => set('chengyu', o, o.kind === 'chengyu' ? idiomLevel(o.zh) : wordLevel(o.zh))),
  'nearsyn.json': d => d.sets.forEach(s => s.words.forEach(w => set('nearsyn', w, wordLevel(w.zh)))),
  'register.json': d => d.items.forEach(o => set('register', o, Math.max(wordLevel(gapText(o.formal)) || 1, wordLevel(gapText(o.casual)) || 1))),
  'pragmatics.json': d => { d.situations.forEach(o => set('pragmatics', o, textLevel(o.model))); d.xiehouyu.forEach(o => set('pragmatics', o, 7)); },
  'debates.json': d => { d.debates.forEach(t => set('debates', t, textLevel(t.steps.map(s => s.zh).join('')))); d.rebuttals.forEach(o => set('debates', o, textLevel(o.view_zh + o.model))); },
  'paraphrase.json': d => { d.texts.forEach(t => set('paraphrase', t, textLevel(t.zh))); d.threeways.forEach(o => set('paraphrase', o, textLevel(o.zh + o.ways.map(w => w.zh).join('')))); },
};
const dist = {};
for (const [name, fn] of Object.entries(R)) {
  const p = path.join(dataDir, name);
  const raw = fs.readFileSync(p, 'utf8');
  const d = JSON.parse(raw);
  fn(d);
  // Keep each file's own layout: rewrite only the numbers after "hsk".
  const vals = []; JSON.stringify(d, (k, v) => { if (k === 'hsk') vals.push(v); return v; });
  let i = 0;
  const out = raw.replace(/("hsk"\s*:\s*)\d+/g, (m, pre) => pre + vals[i++]);
  if (i !== vals.length) throw new Error(name + ': hsk count mismatch');
  vals.forEach(v => { dist[name] = dist[name] || {}; dist[name][v] = (dist[name][v] || 0) + 1; });
  if (!dry) fs.writeFileSync(p, out);
}
console.log(dry ? 'dry run' : 'written', changes);
for (const n in dist) console.log(n, JSON.stringify(dist[n]));
