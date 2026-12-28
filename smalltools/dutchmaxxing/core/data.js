// Lazy JSON data loader. Each dataset is fetched once (memoized) and exposed as
// a global (window.VERBS etc.) so tab code can keep using the bare names.
// Paths are relative to the page that loads this script (pages in this folder).
const DATA_FILES = {
  VERBS: 'data/verbs.json',
  PREPOSITION_VERBS: 'data/preposition-verbs.json',
  PHRASES: 'data/phrases.json',
  GRAMMAR_RULES: 'data/grammar-rules.json',
  SIGNAALWOORDEN: 'data/signaalwoorden.json',
  HELP_CONTENT: 'data/help.json',
  NT2_SCENARIOS: 'data/nt2-scenarios-b1.json',
  NT2_B2_SCENARIOS: 'data/nt2-scenarios-b2.json',
  OP_NIVEAU_CHAPTERS: 'data/op-niveau-chapters.json',
};
const _dataPromises = {};

function fetchJSON(file) {
  return fetch(file, { cache: 'no-cache' }).then(r => { // no-cache: always ask the server if the file changed (old lists stay out)
    if (!r.ok) { const e = new Error('HTTP ' + r.status + ' for ' + file); e.file = file; throw e; }
    return r.json();
  }).catch(err => { if (!err.file) err.file = file; throw err; });
}

function loadData(names) {
  return Promise.all(names.map(n => {
    if (!_dataPromises[n]) {
      _dataPromises[n] = fetchJSON(DATA_FILES[n]).then(v => { window[n] = v; return v; });
      _dataPromises[n].catch(() => { delete _dataPromises[n]; }); // allow a retry
    }
    return _dataPromises[n];
  }));
}

// vocabulary.json: one shared, memoized load for every tab (it used to be
// fetched separately by four code paths; studieplan and nt2-oefenen use it too).
let _vocabPromise = null;
function getVocab() {
  if (!_vocabPromise) {
    _vocabPromise = fetchJSON('vocabulary.json');
    _vocabPromise.catch(() => { _vocabPromise = null; });
  }
  return _vocabPromise;
}
