// Tab and subtab switching for index.html. Loaded last: TAB_INIT refers to the
// init functions of every other tabs/*.js file.

// ==========================================
// TAB SWITCHING
// ==========================================

// One map for every main tab and subtab. `data` lists datasets (see core/data.js)
// that must be loaded first; `init` runs on every visit unless wrapped in once().
// Datasets every Spiekbriefjes view (and its global search) relies on:
const CORE_DATA = ['VERBS', 'PREPOSITION_VERBS', 'PHRASES', 'GRAMMAR_RULES', 'SIGNAALWOORDEN'];
const TAB_INIT = {
  // main tabs (run after the active subtab's init, as before)
  vocab: { init: initDagelijkse10 },
  examen: { init: once(initExamen) },
  opniveau: { data: ['OP_NIVEAU_CHAPTERS'], init: once(initOpNiveau) },
  // Spiekbriefjes subtabs
  sheets: { init: once(initSheets) },
  'sheets-prep': { init: initSheetsPrepGrid },
  phrases: { init: once(initPhrases) },
  grammar: { init: once(initGrammar) },
  dehet: { init: initDeHet },
  prepzoeker: { init: initPrepZoeker },
  woordfamilies: { init: initWoordfamilies },
  signaalwoorden: { init: initSignaalwoorden },
  // Vocabulaire subtabs
  'vocab-matrix': { init: once(initPrefixMatrix) },
  'vocab-woordboom': { init: initWoordboom },
  'vocab-flashcards': { init: initSRS },
  'vocab-prefixdrills': { init: initPrefixDrills },
  'vocab-themas': { init: initVocabThemas },
  // NT2 Oefenen subtabs
  'exam-spreken': { init: once(initExamen) },
  'exam-schrijven': { init: once(initExamen) },
  'exam-woordenschat': { data: ['NT2_SCENARIOS'], init: once(() => renderScenarioWoordenschat('b1')) },
  'exam-b2-woordenschat': { data: ['NT2_B2_SCENARIOS'], init: once(() => renderScenarioWoordenschat('b2')) },
};
// exam-spreken/-schrijven and the examen main tab share one initExamen run.
TAB_INIT['exam-spreken'].init = TAB_INIT['exam-schrijven'].init = TAB_INIT.examen.init;

function runTabInit(key) {
  const t = TAB_INIT[key];
  if (!t) return Promise.resolve();
  return loadData(CORE_DATA.concat(t.data || [])).then(() => t.init()).catch(showDataError);
}

// Main tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    const tabEl = document.getElementById('tab-' + tab);
    tabEl.classList.add('active');
    // Init the active subtab within this main tab (if any), then the main tab itself
    const subScope = tab === 'examen' ? document.getElementById('tab-examen-' + examLevel) : tabEl;
    const activeSubBtn = subScope.querySelector('.subtab-btn.active');
    if (activeSubBtn) runTabInit(activeSubBtn.dataset.subtab);
    runTabInit(tab);
  });
});

// NT2 Oefenen: B1 / B2 level switch (one tab, two panels)
let examLevel = store.get('examLevel', 'b1') === 'b2' ? 'b2' : 'b1';
function setExamLevel(level, skipInit) {
  examLevel = level === 'b2' ? 'b2' : 'b1';
  store.set('examLevel', examLevel);
  // The vocab-level buttons share the .exam-level-btn look; leave them alone.
  document.querySelectorAll('.exam-level-btn:not(.vt-lvl-btn)').forEach(b => b.classList.toggle('active', b.dataset.level === examLevel));
  ['b1', 'b2'].forEach(l => { const el = document.getElementById('tab-examen-' + l); if (el) el.style.display = l === examLevel ? '' : 'none'; });
  if (skipInit) return;
  const panel = document.getElementById('tab-examen-' + examLevel);
  const activeSub = panel && panel.querySelector('.subtab-btn.active');
  if (activeSub) switchSubtab('examen-' + examLevel, activeSub.dataset.subtab);
  if (examLevel === 'b1') runTabInit('examen');
}
setExamLevel(examLevel, true);

// Subtab switching
function switchSubtab(mainTabId, subtabId) {
  const mainTab = document.getElementById('tab-' + mainTabId);
  if (!mainTab) return;
  mainTab.querySelectorAll('.subtab-btn').forEach(b => b.classList.remove('active'));
  mainTab.querySelectorAll('.subtab-content').forEach(c => c.classList.remove('active'));
  const btn = mainTab.querySelector('.subtab-btn[data-subtab="' + subtabId + '"]');
  if (btn) btn.classList.add('active');
  const content = document.getElementById('sub-' + subtabId);
  if (content) content.classList.add('active');
  return runTabInit(subtabId);
}

document.querySelectorAll('.subtab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    switchSubtab(btn.dataset.maintab, btn.dataset.subtab);
  });
});

// Boot: the default tab (Spiekbriefjes) is visible on load.
runTabInit('sheets');
