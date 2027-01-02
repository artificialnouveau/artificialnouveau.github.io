// Merge the writers' part files (_dev/vocab/out-NN.json) into data/vocab.json.
// Keeps each item's fields in a fixed order; reports missing words and skips.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'vocab');
const KEYS = ['zh', 'py', 'en', 'hsk', 'topic', 'ex', 'expy', 'exen'];
const items = [], skipped = [], missing = [];
for (const f of fs.readdirSync(dir).filter(f => /^in-\d+\.json$/.test(f)).sort()) {
  const want = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const outP = path.join(dir, f.replace('in-', 'out-'));
  if (!fs.existsSync(outP)) { missing.push(f + ' (no output)'); continue; }
  const out = JSON.parse(fs.readFileSync(outP, 'utf8'));
  const got = new Map((out.items || []).map(o => [o.zh, o]));
  (out.skipped || []).forEach(s => skipped.push(s));
  for (const w of want) {
    const o = got.get(w.zh);
    if (!o) { if (!(out.skipped || []).some(s => s.zh === w.zh)) missing.push(w.zh); continue; }
    o.hsk = w.hsk;
    // One pinyin style for set phrases, as in chengyu.json: 'bàntú érfèi', not 'bàntú-érfèi'.
    if (/[a-zü\u00c0-\u024f]-[a-zü\u00c0-\u024f]/i.test(o.py)) {
      o.py = o.py.replace(/-/g, ' ');
      o.expy = o.expy.replace(/\{([^}]*)\}/g, (m, g) => '{' + g.replace(/-/g, ' ') + '}');
    }
    items.push(Object.fromEntries([...KEYS, 'also'].filter(k => o[k] !== undefined).map(k => [k, o[k]])));
  }
}
const doc = {
  _about: 'Every word of the official HSK 3.0 lists for levels 4 to 9 that is not already a theme word, idiom or chunk, each in one gap sentence. hsk is the official level (7 to 9 share one official band; the split is an estimate by word frequency). topic groups words into short sets. exen marks the English of the gap with {..}.',
  items,
};
fs.writeFileSync(path.join(here, '..', 'data', 'vocab.json'), JSON.stringify(doc, null, 1) + '\n');
console.log('items', items.length, 'skipped', skipped.length, 'missing', missing.length, missing.slice(0, 20).join(' '));
const t = {}; items.forEach(o => { const k = o.hsk + ' ' + o.topic; t[k] = (t[k] || 0) + 1; });
console.log(JSON.stringify(t));
