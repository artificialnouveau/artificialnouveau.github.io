// Shared answer checking for typed answers (studieplan.html, nt2-oefenen.html).
//
//   normalizeAnswer(s, opts)          -> normalized string
//   grade(input, expected, opts)      -> true/false
//
// `expected` may be a string or an array of accepted answers. Options keep each
// quiz's own leniency (nothing is more lenient unless a page asks for it):
//   punct:        'trailing' strips . ! ? , ; : at the end (default)
//                 'all' removes . , ! ? ; : ' " ( ) anywhere
//   collapseSpace collapse runs of whitespace to one space (default true)
//   diacritics    true = ignore accents (e => e with accent counts as e); default false
//   prefixes      extra accepted prefixes: input counts as correct when it starts
//                 with one of them (after normalizing), e.g. a word stem
// Empty input is never correct.
(function (global) {
  'use strict';
  function normalizeAnswer(s, opts) {
    opts = opts || {};
    let out = String(s == null ? '' : s).toLowerCase().trim();
    if (opts.punct === 'all') out = out.replace(/[.,!?;:'"()]/g, '');
    else out = out.replace(/[.!?,;:]+$/, '');
    if (opts.collapseSpace !== false) out = out.replace(/\s+/g, ' ');
    if (opts.diacritics) out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return out;
  }
  function grade(input, expected, opts) {
    opts = opts || {};
    const val = normalizeAnswer(input, opts);
    if (!val) return false;
    const list = Array.isArray(expected) ? expected : [expected];
    if (list.some(e => normalizeAnswer(e, opts) === val)) return true;
    return (opts.prefixes || []).some(p => { const n = normalizeAnswer(p, opts); return n !== '' && val.startsWith(n); });
  }
  global.normalizeAnswer = normalizeAnswer;
  global.grade = grade;
})(typeof window !== 'undefined' ? window : globalThis);
