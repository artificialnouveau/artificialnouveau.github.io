// Unit test for core/store.js migration. Run: node store.test.mjs
import fs from 'fs';
import vm from 'vm';
import assert from 'assert/strict';

const src = fs.readFileSync(new URL('../core/store.js', import.meta.url), 'utf8');

function fakeStorage(seed) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    key: i => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    dump: () => Object.fromEntries(m),
  };
}
function load(storage, now = '2026-12-18T10:00:00Z') {
  const FixedDate = class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return new Date(now).getTime(); } };
  const ctx = { window: { localStorage: storage }, Date: FixedDate, JSON };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx.window.store;
}

const seed = {
  nt2vocabthemas_v1: '{"B2|Cultuur":true}',
  nt2vocablevel_v1: 'C1',
  dutchmaxxing_exam_level: 'b2',
  dutchmaxxing_srs: '{"cards":{"zalig":{"due":1}},"streak":3}',
  nt2quiz_v1: '{"level":"B2","cat":"gemengd","qs":[1],"ans":{"0":"x"}}',
  nt2round_v1: '{"done":{"B1|vocab":true}}',
  'dutchmaxxing_d10_2026-12-18': '{"words":["a","b"]}',
  'dutchmaxxing_d10_progress_2026-12-18': '{"results":[{"nl":"a","knew":true}]}',
  'dutchmaxxing_d10_2026-12-01': '{"words":["c"]}',
  'dutchmaxxing_d10_2026-10-01': '{"words":["old"]}',
  'dutchmaxxing_d10_progress_2026-10-01': '{"results":[]}',
  dutchquest_state: '{"xp":10}',
  unrelated: 'keep',
};

// 1. Migration copies every legacy key and keeps the originals.
const ls = fakeStorage(seed);
const store = load(ls);
assert.deepEqual(store.get('vocabThemesDone', {}), { 'B2|Cultuur': true });
assert.equal(store.get('vocabLevel', 'B1'), 'C1');
assert.equal(store.get('examLevel', 'b1'), 'b2');
assert.deepEqual(store.get('srs', null), { cards: { zalig: { due: 1 } }, streak: 3 });
assert.deepEqual(store.get('studieplanQuiz', null).ans, { 0: 'x' });
assert.deepEqual(store.get('studieplanRound', null), { done: { 'B1|vocab': true } });
assert.deepEqual(store.get('d10Words.2026-12-18', null), { words: ['a', 'b'] });
assert.deepEqual(store.get('d10Progress.2026-12-18', null), { results: [{ nl: 'a', knew: true }] });
assert.deepEqual(store.get('d10Words.2026-12-01', null), { words: ['c'] });
const after = ls.dump();
assert.equal(after.nt2vocablevel_v1, 'C1', 'legacy key kept');
assert.equal(after.dutchquest_state, '{"xp":10}', 'unrelated legacy key untouched');
assert.equal(after.unrelated, 'keep');
// 2. Daily keys older than 30 days are pruned (old and new families).
assert.equal(after['dutchmaxxing_d10_2026-10-01'], undefined);
assert.equal(after['dutchmaxxing_d10_progress_2026-10-01'], undefined);
assert.equal(after['dm.d10Words.2026-10-01'], undefined);
assert.equal(after['dutchmaxxing_d10_2026-12-01'], '{"words":["c"]}', 'recent daily key kept');

// 3. Migration runs once: later writes are not overwritten by stale legacy values.
store.set('vocabLevel', 'B1');
const store2 = load(ls);
assert.equal(store2.get('vocabLevel', 'x'), 'B1');

// 4. Fallback: a legacy key written by an old cached page after migration is still readable.
const ls3 = fakeStorage({ 'dm._schema': '1', nt2vocablevel_v1: 'B2' });
assert.equal(load(ls3).get('vocabLevel', 'B1'), 'B2');

// 5. Broken JSON and missing storage never throw.
const ls4 = fakeStorage({ 'dm.srs': '{broken', dutchmaxxing_srs: '{also broken' });
assert.equal(load(ls4).get('srs', 'fb'), 'fb');
const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {}, key() { return null; }, length: 0 };
const s5 = load(throwing);
assert.equal(s5.get('srs', 'fb'), 'fb');
assert.equal(s5.set('srs', 1), false);

// 6. Pruning again on a later day.
const ls6 = fakeStorage({ 'dm._schema': '1', 'dm.d10Words.2026-12-18': '{"words":[]}', 'dm.d10Progress.2026-12-18': '{"results":[]}' });
load(ls6, '2027-02-01T10:00:00Z');
assert.deepEqual(Object.keys(ls6.dump()), ['dm._schema']);

console.log('store.test.mjs: all assertions passed');
