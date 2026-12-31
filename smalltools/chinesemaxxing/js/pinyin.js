// Chinesemaxxing pinyin helpers (classic script, defines window.PY).
//
//   PY.toneless(s)        'Duì wǒ lái shuō' -> 'duiwolaishuo' (tones, digits, spaces, punctuation gone; ü/v -> u)
//   PY.hasHan(s)          true if s contains Chinese characters
//   PY.han(s)             only the Chinese characters (and latin letters) of s, for hanzi comparison
//   PY.matches(input, a)  input (pinyin or hanzi) equals answer {zh, py}; tones are not graded
//   PY.contains(input, a) input contains answer somewhere (for free-speech checks)
//   PY.numToMarks(s)      'ni3 hao3' -> 'nǐ hǎo' (for pinyin typed with tone numbers)
//   PY.initials(py)       'duì wǒ lái shuō' -> 'd… w… l… sh…' (first hint)
(function (g) {
  'use strict';
  const HAN = /[\u3400-\u9fff\u3007]/;
  function toneless(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/ü|v/g, 'u').replace(/[^a-z]/g, '');
  }
  function hasHan(s) { return HAN.test(String(s || '')); }
  function han(s) { return String(s || '').replace(/[^\u3400-\u9fff\u3007A-Za-z]/g, '').toLowerCase(); }
  function matches(input, a) {
    if (!a) return false;
    if (hasHan(input)) return !!a.zh && han(input) === han(a.zh);
    const t = toneless(input);
    return t !== '' && !!a.py && t === toneless(a.py);
  }
  function contains(input, a) {
    if (!a) return false;
    if (hasHan(input)) return !!a.zh && han(input).includes(han(a.zh));
    const t = toneless(input), p = toneless(a.py);
    return p !== '' && t.includes(p);
  }
  const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ' };
  function markSyl(syl, tone) {
    syl = syl.replace(/v/g, 'ü').replace(/u:/g, 'ü');
    if (tone < 1 || tone > 4) return syl;
    let idx = -1;
    const low = syl.toLowerCase();
    if (low.includes('a')) idx = low.indexOf('a');
    else if (low.includes('e')) idx = low.indexOf('e');
    else if (low.includes('ou')) idx = low.indexOf('o');
    else { for (let i = low.length - 1; i >= 0; i--) if ('iouü'.includes(low[i])) { idx = i; break; } }
    if (idx < 0) return syl;
    const ch = low[idx], m = MARKS[ch];
    if (!m) return syl;
    let out = m[tone - 1];
    if (syl[idx] !== low[idx]) out = out.toUpperCase();
    return syl.slice(0, idx) + out + syl.slice(idx + 1);
  }
  function numToMarks(s) {
    return String(s || '').replace(/([a-zA-ZüÜ:]+)([0-5])/g, (m, syl, t) => markSyl(syl, Number(t)));
  }
  function initials(py) {
    return String(py || '').split(/\s+/).filter(Boolean).map(w => {
      const m = w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/^(zh|ch|sh|[a-z])/i);
      return m ? m[1].toLowerCase() + '…' : '';
    }).filter(Boolean).join(' ');
  }
  g.PY = { toneless, hasHan, han, matches, contains, numToMarks, initials };
})(typeof window !== 'undefined' ? window : globalThis);
