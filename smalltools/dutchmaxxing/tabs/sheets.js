// Spiekbriefjes: tile navigation, preposition sheets, the sheet builder,
// ready-made sheets and the download-all grid.

// Visual tile navigation for spiekbriefjes
function switchSpiekNav(subtabId) {
  // Update tile highlights
  document.querySelectorAll('#spiekNavGrid .spiek-nav-tile').forEach(t => t.classList.remove('active'));
  event.currentTarget.classList.add('active');
  // Delegate to existing subtab logic
  switchSubtab('spiekbriefjes', subtabId);
}

// Preposition sheets grid init
function initSheetsPrepGrid() {
  const grid = document.getElementById('sheetsPrepGrid');
  if (!grid || grid.children.length > 0) return;
  const preps = {};
  PREPOSITION_VERBS.forEach(pv => {
    if (!preps[pv.prep]) preps[pv.prep] = [];
    preps[pv.prep].push(pv);
  });
  let html = '';
  for (const [prep, verbs] of Object.entries(preps).sort((a, b) => b[1].length - a[1].length)) {
    html += '<div class="sheet-card" onclick="generatePrepSheet(\'' + prep + '\')">';
    html += '';
    html += '<div class="sheet-card-title">Voorzetsels: ' + prep + '</div>';
    html += '<div class="sheet-card-desc">Werkwoorden met vast voorzetsel "' + prep + '"</div>';
    html += '<div class="sheet-card-count">' + verbs.length + ' werkwoorden</div>';
    html += '</div>';
  }
  grid.innerHTML = html;
}

function generatePrepSheet(prep) {
  const verbs = PREPOSITION_VERBS.filter(pv => pv.prep === prep);
  let rows = '<table><thead><tr><th>Werkwoord + Voorzetsel</th><th>Engels</th><th>Voorbeeld</th></tr></thead><tbody>';
  verbs.forEach(v => {
    rows += '<tr><td><strong>' + v.phrase + '</strong></td><td>' + v.en + '</td><td>' + (v.example || '') + '</td></tr>';
  });
  rows += '</tbody></table>';
  rows += '<div class="tip">Totaal: ' + verbs.length + ' werkwoorden met "' + prep + '"</div>';
  generatePDFContent('Vaste Voorzetsels — ' + prep, rows);
}

// ==========================================
// TAB: CULTUUR
// ==========================================

// (INIT block moved to end of script)

// ==========================================
// TAB 7: WOORDENSCHAT
// ==========================================

// Exercise logic

// ==========================================
// TAB 8: SPIEKBRIEFJES (CHEAT SHEETS)
// ==========================================
let sheetWordTab = 'verbs';
let sheetSelectedVerbs = new Set();
let sheetSelectedPreps = new Set();
let sheetCustomWords = [];
let sheetActiveFilter = null;

function initSheets() {
  renderSheetCards();
  renderSheetDownloadGrid();
  renderSheetWordList();
  renderSheetFilterChips();

  document.querySelectorAll('.sheets-layout-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.sheets-layout-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
    });
  });
}

function switchSheetSub(sub) {
  document.querySelectorAll('.sheets-sub-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.sheets-sub-btn[data-ssub="'+sub+'"]').classList.add('active');
  document.querySelectorAll('.sheets-sub-content').forEach(c => c.classList.remove('active'));
  document.getElementById('sheets-' + sub).classList.add('active');
}

function switchSheetWordTab(tab) {
  sheetWordTab = tab;
  sheetActiveFilter = null;
  document.querySelectorAll('.sheets-word-tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.sheets-word-tab').forEach(b => {
    if ((tab === 'verbs' && b.textContent === 'Werkwoorden') || (tab === 'prep' && b.textContent === 'Vaste Voorzetsels')) b.classList.add('active');
  });
  document.getElementById('sheetsSearch').value = '';
  renderSheetFilterChips();
  renderSheetWordList();
}

function renderSheetFilterChips() {
  const container = document.getElementById('sheetsFilterChips');
  if (sheetWordTab === 'verbs') {
    const patterns = [...new Set(VERBS.map(v => v.pattern))];
    container.innerHTML = patterns.map(p => {
      const pi = VERB_PATTERNS[p];
      return '<span class="sheets-filter-chip' + (sheetActiveFilter === p ? ' active' : '') + '" onclick="toggleSheetFilter(\'' + p + '\')">' + pi.label + '</span>';
    }).join('');
  } else {
    const preps = [...new Set(PREPOSITION_VERBS.map(v => v.prep))].sort();
    container.innerHTML = preps.map(p =>
      '<span class="sheets-filter-chip' + (sheetActiveFilter === p ? ' active' : '') + '" onclick="toggleSheetFilter(\'' + p + '\')">' + p + '</span>'
    ).join('');
  }
}

function toggleSheetFilter(f) {
  sheetActiveFilter = sheetActiveFilter === f ? null : f;
  renderSheetFilterChips();
  renderSheetWordList();
}

function renderSheetWordList() {
  const search = (document.getElementById('sheetsSearch')?.value || '').toLowerCase();
  const container = document.getElementById('sheetsWordList');
  let html = '';

  if (sheetWordTab === 'verbs') {
    let items = VERBS;
    if (sheetActiveFilter) items = items.filter(v => v.pattern === sheetActiveFilter);
    if (search) items = items.filter(v => v.inf.toLowerCase().includes(search) || v.en.toLowerCase().includes(search));
    items.forEach(v => {
      const checked = sheetSelectedVerbs.has(v.id) ? 'checked' : '';
      html += '<div class="sheets-word-item" onclick="toggleSheetWord(\'verb\',\'' + v.id + '\')">'
        + '<input type="checkbox" ' + checked + ' tabindex="-1" />'
        + '<span class="sheets-word-nl">' + v.inf + '</span>'
        + '<span class="sheets-word-en">' + v.en + '</span></div>';
    });
  } else {
    let items = PREPOSITION_VERBS;
    if (sheetActiveFilter) items = items.filter(v => v.prep === sheetActiveFilter);
    if (search) items = items.filter(v => v.phrase.toLowerCase().includes(search) || v.en.toLowerCase().includes(search));
    items.forEach(v => {
      const checked = sheetSelectedPreps.has(v.id) ? 'checked' : '';
      html += '<div class="sheets-word-item" onclick="toggleSheetWord(\'prep\',\'' + v.id + '\')">'
        + '<input type="checkbox" ' + checked + ' tabindex="-1" />'
        + '<span class="sheets-word-nl">' + v.phrase + '</span>'
        + '<span class="sheets-word-en">' + v.en + '</span></div>';
    });
  }
  container.innerHTML = html || '<div style="padding:20px;text-align:center;color:#999;">Geen woorden gevonden</div>';
  updateSheetCount();
}

function toggleSheetWord(type, id) {
  const set = type === 'verb' ? sheetSelectedVerbs : sheetSelectedPreps;
  if (set.has(id)) set.delete(id); else set.add(id);
  renderSheetWordList();
}

function sheetSelectAll() {
  if (sheetWordTab === 'verbs') {
    const search = (document.getElementById('sheetsSearch')?.value || '').toLowerCase();
    let items = VERBS;
    if (sheetActiveFilter) items = items.filter(v => v.pattern === sheetActiveFilter);
    if (search) items = items.filter(v => v.inf.toLowerCase().includes(search) || v.en.toLowerCase().includes(search));
    items.forEach(v => sheetSelectedVerbs.add(v.id));
  } else {
    const search = (document.getElementById('sheetsSearch')?.value || '').toLowerCase();
    let items = PREPOSITION_VERBS;
    if (sheetActiveFilter) items = items.filter(v => v.prep === sheetActiveFilter);
    if (search) items = items.filter(v => v.phrase.toLowerCase().includes(search) || v.en.toLowerCase().includes(search));
    items.forEach(v => sheetSelectedPreps.add(v.id));
  }
  renderSheetWordList();
}

function sheetSelectNone() {
  if (sheetWordTab === 'verbs') sheetSelectedVerbs.clear();
  else sheetSelectedPreps.clear();
  renderSheetWordList();
}

function updateSheetCount() {
  const count = sheetSelectedVerbs.size + sheetSelectedPreps.size + sheetCustomWords.length;
  document.getElementById('sheetsSelectedCount').textContent = count + ' woorden geselecteerd';
}

function addCustomWord() {
  const nl = document.getElementById('sheetsCustomNL').value.trim();
  const en = document.getElementById('sheetsCustomEN').value.trim();
  if (!nl) return;
  sheetCustomWords.push({ nl, en: en || '—' });
  document.getElementById('sheetsCustomNL').value = '';
  document.getElementById('sheetsCustomEN').value = '';
  renderCustomWordList();
  updateSheetCount();
}

function removeCustomWord(i) {
  sheetCustomWords.splice(i, 1);
  renderCustomWordList();
  updateSheetCount();
}

function renderCustomWordList() {
  document.getElementById('sheetsCustomList').innerHTML = sheetCustomWords.map((w, i) =>
    '<span class="sheets-custom-tag">' + w.nl + ' — ' + w.en + '<button onclick="removeCustomWord(' + i + ')">&#215;</button></span>'
  ).join('');
}

// ==========================================
// READY-MADE SHEET TEMPLATES
// ==========================================
const SHEET_TEMPLATES = [
  { id: 'pattern', icon: '\ud83c\udfa8', title: 'Werkwoorden per patroon', desc: 'Gegroepeerd op klinkerverandering met kleurcodering', countFn: () => VERBS.length + ' werkwoorden' },
  { id: 'hebben_zijn', icon: '\u2696\ufe0f', title: 'Hebben vs. Zijn', desc: 'Twee kolommen: werkwoorden met "heeft" vs "is"', countFn: () => VERBS.length + ' werkwoorden' },
  { id: 'alpha', icon: '\ud83d\udd24', title: 'Onregelmatig — Alfabet', desc: 'Alle onregelmatige werkwoorden op alfabetische volgorde', countFn: () => VERBS.filter(v => v.pattern !== 'regular').length + ' werkwoorden' },
  { id: 'prep_by_prep', icon: '\ud83d\udccc', title: 'Voorzetsels per voorzetsel', desc: 'Vaste voorzetsels gegroepeerd per voorzetsel', countFn: () => PREPOSITION_VERBS.length + ' uitdrukkingen' },
  { id: 'flashcards', icon: '\ud83c\udccf', title: 'Compact Flashcard Grid', desc: 'Uitknipbare flashcards: infinitief | imperfectum | voltooid deelwoord', countFn: () => VERBS.length + ' kaarten' },
  { id: 'separable', icon: '\u2702\ufe0f', title: 'Scheidbare Werkwoorden', desc: 'Werkwoorden die scheidbaar zijn met gescheiden vormen', countFn: () => getSeparableVerbs().length + ' werkwoorden' },
  { id: 'conjunctions', icon: '\ud83d\udd17', title: 'Voegwoorden', desc: 'Alle voegwoorden met voorbeeldzinnen en woordvolgorde-effect', countFn: () => PHRASES.filter(p => p.cat === 'connectors').length + ' voegwoorden' },
  { id: 'datdaar', icon: '\ud83d\udd00', title: 'Omdat/Daarom & Familie', desc: 'Conjuncties vs. bijwoorden: omdat/daarom, doordat/daardoor, voordat/daarvoor, nadat/daarna', countFn: () => '4 paren' },
];

function getSeparableVerbs() {
  return VERBS.filter(v => {
    if (v.imp_s && v.imp_s.includes(' ')) return true;
    if (v.pp && v.pp.includes('ge') && v.inf.length > 4) {
      const prefix = v.inf.replace(/[a-z]*$/, '');
      if (v.pp.includes(prefix) && v.pp !== 'ge' + v.inf.replace(/en$/, '') + 'd' && v.pp !== 'ge' + v.inf.replace(/en$/, '') + 't') {
        return v.imp_s && v.imp_s.includes(' ');
      }
    }
    return false;
  });
}

function renderSheetCards() {
  document.getElementById('sheetsGrid').innerHTML = SHEET_TEMPLATES.map(t =>
    '<div class="sheet-card" onclick="generateReadySheet(\'' + t.id + '\')">'
    + '<div class="sheet-card-icon">' + (t.icon || '') + '</div>'
    + '<div class="sheet-card-title">' + t.title + '</div>'
    + '<div class="sheet-card-desc">' + t.desc + '</div>'
    + '<div class="sheet-card-count">' + t.countFn() + '</div></div>'
  ).join('');
}

function generateReadySheet(id) {
  switch(id) {
    case 'pattern': exportAllVerbs(); break;
    case 'hebben_zijn': generateSheetHebbenZijn(); break;
    case 'alpha': generateSheetAlphabetical(); break;
    case 'prep_by_prep': generateSheetPrepByPrep(); break;
    case 'flashcards': generateSheetFlashcards(VERBS); break;
    case 'separable': generateSheetSeparable(); break;
    case 'conjunctions': generateSheetConjunctions(); break;
    case 'datdaar': generateSheetDatDaar(); break;
  }
}

// ==========================================
// PDF GENERATORS
// ==========================================
function generateSheetHebbenZijn() {
  const heeft = VERBS.filter(v => v.aux.includes('heeft') && !v.aux.includes('is')).sort((a,b) => a.inf.localeCompare(b.inf));
  const is = VERBS.filter(v => v.aux.includes('is') && !v.aux.includes('heeft')).sort((a,b) => a.inf.localeCompare(b.inf));
  const both = VERBS.filter(v => v.aux.includes('/') || (v.aux.includes('heeft') && v.aux.includes('is'))).sort((a,b) => a.inf.localeCompare(b.inf));

  let rows = '<div style="display:flex;gap:20px;flex-wrap:wrap;">';
  rows += '<div style="flex:1;min-width:280px;"><h2 style="color:var(--mondrian-blue);">HEEFT (' + heeft.length + ')</h2>';
  rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>V.D.</th></tr></thead><tbody>';
  heeft.forEach(v => { rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.pp + '</td></tr>'; });
  rows += '</tbody></table></div>';

  rows += '<div style="flex:1;min-width:280px;"><h2 style="color:#D40920;">IS (' + is.length + ')</h2>';
  rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>V.D.</th></tr></thead><tbody>';
  is.forEach(v => { rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.pp + '</td></tr>'; });
  rows += '</tbody></table></div></div>';

  if (both.length > 0) {
    rows += '<h2 style="color:#b08600;">HEEFT / IS (' + both.length + ')</h2>';
    rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>V.D.</th><th>Hulpww.</th></tr></thead><tbody>';
    both.forEach(v => { rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.pp + '</td><td>' + v.aux + '</td></tr>'; });
    rows += '</tbody></table>';
  }
  rows += '<div class="tip">Tip: Werkwoorden van beweging/verandering gebruiken vaak "zijn".</div>';
  generatePDFContent('Hebben vs. Zijn', rows);
}

function generateSheetAlphabetical() {
  const irregular = VERBS.filter(v => v.pattern !== 'regular').sort((a,b) => a.inf.localeCompare(b.inf));
  let rows = '<div class="tip">' + irregular.length + ' onregelmatige werkwoorden op alfabetische volgorde</div>';
  rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>Imp. (ik)</th><th>Imp. (wij)</th><th>Volt. deelw.</th><th>Hulpww.</th><th>Patroon</th></tr></thead><tbody>';
  irregular.forEach(v => {
    const p = VERB_PATTERNS[v.pattern];
    rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.imp_s + '</td><td>' + v.imp_p + '</td><td>' + v.pp + '</td><td>' + v.aux + '</td><td><span class="pattern-label" style="background:' + p.color + '">' + p.label + '</span></td></tr>';
  });
  rows += '</tbody></table>';
  generatePDFContent('Onregelmatige Werkwoorden — Alfabetisch', rows);
}

function generateSheetPrepByPrep() {
  const grouped = {};
  PREPOSITION_VERBS.forEach(v => { if (!grouped[v.prep]) grouped[v.prep] = []; grouped[v.prep].push(v); });
  const preps = Object.keys(grouped).sort();
  let rows = '';
  preps.forEach(prep => {
    const items = grouped[prep].sort((a,b) => a.phrase.localeCompare(b.phrase));
    rows += '<h2 style="color:var(--mondrian-blue);text-transform:uppercase;">' + prep + ' (' + items.length + ')</h2>';
    rows += '<table><thead><tr><th>Uitdrukking</th><th>Engels</th><th>Voorbeeld</th></tr></thead><tbody>';
    items.forEach(v => { rows += '<tr><td><strong>' + v.phrase + '</strong></td><td>' + v.en + '</td><td style="font-style:italic;color:#666;">' + v.example + '</td></tr>'; });
    rows += '</tbody></table>';
  });
  rows += '<div class="tip">Totaal: ' + PREPOSITION_VERBS.length + ' vaste voorzetsels</div>';
  generatePDFContent('Vaste Voorzetsels — Per Voorzetsel', rows);
}

function generateSheetPrepAlpha() {
  const sorted = [...PREPOSITION_VERBS].sort((a,b) => a.phrase.localeCompare(b.phrase));
  let rows = '<table><thead><tr><th>Uitdrukking</th><th>Engels</th><th>Voorzetsel</th><th>Voorbeeld</th></tr></thead><tbody>';
  sorted.forEach(v => {
    rows += '<tr><td><strong>' + v.phrase + '</strong></td><td>' + v.en + '</td><td style="color:#D40920;font-weight:700;">' + v.prep + '</td><td style="font-style:italic;color:#666;">' + v.example + '</td></tr>';
  });
  rows += '</tbody></table>';
  rows += '<div class="tip">Totaal: ' + sorted.length + ' vaste voorzetsels</div>';
  generatePDFContent('Vaste Voorzetsels — Alfabetisch', rows);
}

function generateSheetFlashcards(verbs) {
  let rows = '<style>.fc-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:0;}.fc-card{border:2px dashed #999;padding:12px 10px;text-align:center;page-break-inside:avoid;}.fc-inf{font-weight:700;font-size:14px;color:#000;}.fc-en{font-size:10px;color:#666;margin:4px 0;}.fc-forms{font-size:11px;color:var(--mondrian-blue);}.fc-aux{font-size:9px;color:#D40920;margin-top:2px;}</style>';
  rows += '<div class="fc-grid">';
  verbs.forEach(v => {
    rows += '<div class="fc-card"><div class="fc-inf">' + v.inf + '</div><div class="fc-en">' + v.en + '</div><div class="fc-forms">' + v.imp_s + ' / ' + v.pp + '</div><div class="fc-aux">' + v.aux + '</div></div>';
  });
  rows += '</div>';
  rows += '<div class="tip">Knip langs de stippellijnen voor flashcards. ' + verbs.length + ' kaarten.</div>';
  generatePDFContent('Flashcards — Werkwoorden', rows);
}

function generateSheetSeparable() {
  const sep = getSeparableVerbs().sort((a,b) => a.inf.localeCompare(b.inf));
  if (sep.length === 0) { alert('Geen scheidbare werkwoorden gevonden.'); return; }
  let rows = '<div class="tip">' + sep.length + ' scheidbare werkwoorden — let op de woordvolgorde!</div>';
  rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>Gescheiden (imp.)</th><th>Volt. deelw.</th></tr></thead><tbody>';
  sep.forEach(v => {
    rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.imp_s + '</td><td>' + v.pp + '</td></tr>';
  });
  rows += '</tbody></table>';
  generatePDFContent('Scheidbare Werkwoorden', rows);
}

function generateSheetCombined() {
  let rows = '<h2 style="color:#D40920;">WERKWOORDEN (' + VERBS.length + ')</h2>';
  const grouped = {};
  VERBS.forEach(v => { if (!grouped[v.pattern]) grouped[v.pattern] = []; grouped[v.pattern].push(v); });
  for (const [patKey, verbs] of Object.entries(grouped)) {
    const p = VERB_PATTERNS[patKey];
    rows += '<h3><span class="pattern-label" style="background:' + p.color + '">' + p.label + '</span> ' + p.example + '</h3>';
    rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>Imp. (ik)</th><th>V.D.</th><th>Hulpww.</th></tr></thead><tbody>';
    verbs.forEach(v => { rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.imp_s + '</td><td>' + v.pp + '</td><td>' + v.aux + '</td></tr>'; });
    rows += '</tbody></table>';
  }
  rows += '<h2 style="color:var(--mondrian-blue);margin-top:30px;">VASTE VOORZETSELS (' + PREPOSITION_VERBS.length + ')</h2>';
  const prepGrouped = {};
  PREPOSITION_VERBS.forEach(v => { if (!prepGrouped[v.prep]) prepGrouped[v.prep] = []; prepGrouped[v.prep].push(v); });
  for (const [prep, items] of Object.entries(prepGrouped)) {
    rows += '<h3 style="text-transform:uppercase;">' + prep + '</h3>';
    rows += '<table><thead><tr><th>Uitdrukking</th><th>Engels</th><th>Voorbeeld</th></tr></thead><tbody>';
    items.forEach(v => { rows += '<tr><td><strong>' + v.phrase + '</strong></td><td>' + v.en + '</td><td style="font-style:italic;">' + v.example + '</td></tr>'; });
    rows += '</tbody></table>';
  }
  rows += '<div class="tip">Totaal: ' + VERBS.length + ' werkwoorden + ' + PREPOSITION_VERBS.length + ' vaste voorzetsels</div>';
  generatePDFContent('Alles Samen — Compleet Overzicht', rows);
}

function generateSheetConjunctions() {
  const connectors = PHRASES.filter(p => p.cat === 'connectors');
  const onderschikkend = ['aangezien','doordat','hoewel / alhoewel','mits','naarmate','nadat / na','omdat','tenzij','terwijl','totdat / tot','voordat / voor','waardoor','zodat','zodra','zolang'];
  const nevenschikkend = ['en','maar','of','want','dus'];
  const correlatief = ['ofwel... ofwel...','noch... noch...','niet alleen... maar ook...','hoe... hoe...'];
  const bijwoord = ['namelijk','overigens','daarentegen','desondanks / desalniettemin','vandaar dat...','bovendien'];
  let rows = '<div class="tip"><strong>Woordvolgorde:</strong> Na onderschikkende voegwoorden gaat het werkwoord naar het <strong>einde</strong> van de bijzin. Na nevenschikkende voegwoorden blijft de woordvolgorde <strong>normaal</strong>.</div>';
  rows += '<h2 style="color:#D40920;">Onderschikkend (bijzin \u2192 werkwoord naar einde)</h2>';
  rows += '<table><thead><tr><th>Voegwoord</th><th>Engels</th><th>Voorbeeldzin</th><th>Vertaling</th></tr></thead><tbody>';
  connectors.filter(c => onderschikkend.includes(c.nl)).sort((a,b) => a.nl.localeCompare(b.nl)).forEach(c => { rows += '<tr><td><strong>' + c.nl + '</strong></td><td>' + c.en + '</td><td style="font-style:italic;">' + c.example + '</td><td style="color:#666;font-size:11px;">' + c.example_en + '</td></tr>'; });
  rows += '</tbody></table>';
  rows += '<h2 style="color:var(--mondrian-blue);">Nevenschikkend (woordvolgorde blijft normaal)</h2>';
  rows += '<div class="tip">Onthoud: <strong>en, maar, of, want, dus</strong></div>';
  rows += '<h2 style="color:#2d8a56;">Correlatief (gekoppelde voegwoorden)</h2>';
  rows += '<table><thead><tr><th>Voegwoord</th><th>Engels</th><th>Voorbeeldzin</th><th>Vertaling</th></tr></thead><tbody>';
  connectors.filter(c => correlatief.includes(c.nl)).forEach(c => { rows += '<tr><td><strong>' + c.nl + '</strong></td><td>' + c.en + '</td><td style="font-style:italic;">' + c.example + '</td><td style="color:#666;font-size:11px;">' + c.example_en + '</td></tr>'; });
  rows += '</tbody></table>';
  rows += '<h2 style="color:#b08600;">Bijwoordelijke connectoren</h2>';
  rows += '<table><thead><tr><th>Connector</th><th>Engels</th><th>Voorbeeldzin</th><th>Vertaling</th></tr></thead><tbody>';
  connectors.filter(c => bijwoord.some(b => c.nl.includes(b.replace('...','')))).forEach(c => { rows += '<tr><td><strong>' + c.nl + '</strong></td><td>' + c.en + '</td><td style="font-style:italic;">' + c.example + '</td><td style="color:#666;font-size:11px;">' + c.example_en + '</td></tr>'; });
  rows += '</tbody></table>';
  rows += '<div class="tip">Totaal: ' + connectors.length + ' voegwoorden & connectoren</div>';
  generatePDFContent('Voegwoorden & Connectoren — Spiekbriefje', rows);
}

// Static page: cheatsheets/dat-daar-omdat.html
function generateSheetDatDaar() { openCheatsheet('dat-daar-omdat'); }

// ==========================================
// CUSTOM SHEET BUILDER
// ==========================================
function generateCustomSheet() {
  const selVerbs = VERBS.filter(v => sheetSelectedVerbs.has(v.id));
  const selPreps = PREPOSITION_VERBS.filter(v => sheetSelectedPreps.has(v.id));
  const total = selVerbs.length + selPreps.length + sheetCustomWords.length;
  if (total === 0) { alert('Selecteer eerst woorden om te downloaden.'); return; }

  const layout = document.querySelector('input[name="sheetLayout"]:checked')?.value || 'table';
  let rows = '';

  if (layout === 'table') {
    if (selVerbs.length > 0) {
      rows += '<h2>Werkwoorden (' + selVerbs.length + ')</h2>';
      rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>Imp. (ik)</th><th>Imp. (wij)</th><th>Volt. deelw.</th><th>Hulpww.</th></tr></thead><tbody>';
      selVerbs.forEach(v => { rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.imp_s + '</td><td>' + v.imp_p + '</td><td>' + v.pp + '</td><td>' + v.aux + '</td></tr>'; });
      rows += '</tbody></table>';
    }
    if (selPreps.length > 0) {
      rows += '<h2>Vaste Voorzetsels (' + selPreps.length + ')</h2>';
      rows += '<table><thead><tr><th>Uitdrukking</th><th>Engels</th><th>Voorzetsel</th><th>Voorbeeld</th></tr></thead><tbody>';
      selPreps.forEach(v => { rows += '<tr><td><strong>' + v.phrase + '</strong></td><td>' + v.en + '</td><td style="color:#D40920;font-weight:700;">' + v.prep + '</td><td style="font-style:italic;">' + v.example + '</td></tr>'; });
      rows += '</tbody></table>';
    }
    if (sheetCustomWords.length > 0) {
      rows += '<h2>Eigen Woorden (' + sheetCustomWords.length + ')</h2>';
      rows += '<table><thead><tr><th>Nederlands</th><th>Engels</th></tr></thead><tbody>';
      sheetCustomWords.forEach(w => { rows += '<tr><td><strong>' + w.nl + '</strong></td><td>' + w.en + '</td></tr>'; });
      rows += '</tbody></table>';
    }
  } else if (layout === 'flashcards') {
    rows += '<style>.fc-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:0;}.fc-card{border:2px dashed #999;padding:12px 10px;text-align:center;page-break-inside:avoid;}.fc-inf{font-weight:700;font-size:14px;}.fc-en{font-size:10px;color:#666;margin:4px 0;}.fc-forms{font-size:11px;color:var(--mondrian-blue);}.fc-aux{font-size:9px;color:#D40920;margin-top:2px;}</style>';
    rows += '<div class="fc-grid">';
    selVerbs.forEach(v => { rows += '<div class="fc-card"><div class="fc-inf">' + v.inf + '</div><div class="fc-en">' + v.en + '</div><div class="fc-forms">' + v.imp_s + ' / ' + v.pp + '</div><div class="fc-aux">' + v.aux + '</div></div>'; });
    selPreps.forEach(v => { rows += '<div class="fc-card"><div class="fc-inf">' + v.phrase + '</div><div class="fc-en">' + v.en + '</div><div class="fc-forms">' + v.prep + '</div></div>'; });
    sheetCustomWords.forEach(w => { rows += '<div class="fc-card"><div class="fc-inf">' + w.nl + '</div><div class="fc-en">' + w.en + '</div></div>'; });
    rows += '</div>';
  } else if (layout === 'mindmap') {
    if (selVerbs.length > 0) {
      const grouped = {};
      selVerbs.forEach(v => { if (!grouped[v.pattern]) grouped[v.pattern] = []; grouped[v.pattern].push(v); });
      rows += '<h2>Werkwoorden — Gegroepeerd</h2>';
      for (const [patKey, verbs] of Object.entries(grouped)) {
        const p = VERB_PATTERNS[patKey];
        rows += '<div style="margin:16px 0;padding:12px;border-left:6px solid ' + p.color + ';background:#fafafa;">';
        rows += '<h3 style="margin:0 0 8px;"><span class="pattern-label" style="background:' + p.color + '">' + p.label + '</span></h3>';
        rows += '<div style="display:flex;flex-wrap:wrap;gap:8px;">';
        verbs.forEach(v => { rows += '<span style="background:#fff;border:1px solid #ddd;padding:4px 10px;font-size:13px;"><strong>' + v.inf + '</strong> <span style="color:#666;">(' + v.en + ')</span></span>'; });
        rows += '</div></div>';
      }
    }
    if (selPreps.length > 0) {
      const grouped = {};
      selPreps.forEach(v => { if (!grouped[v.prep]) grouped[v.prep] = []; grouped[v.prep].push(v); });
      rows += '<h2>Vaste Voorzetsels — Gegroepeerd</h2>';
      for (const [prep, items] of Object.entries(grouped)) {
        rows += '<div style="margin:16px 0;padding:12px;border-left:6px solid var(--mondrian-blue);background:#fafafa;">';
        rows += '<h3 style="margin:0 0 8px;color:var(--mondrian-blue);text-transform:uppercase;">' + prep + '</h3>';
        rows += '<div style="display:flex;flex-wrap:wrap;gap:8px;">';
        items.forEach(v => { rows += '<span style="background:#fff;border:1px solid #ddd;padding:4px 10px;font-size:13px;"><strong>' + v.phrase + '</strong> <span style="color:#666;">(' + v.en + ')</span></span>'; });
        rows += '</div></div>';
      }
    }
    if (sheetCustomWords.length > 0) {
      rows += '<div style="margin:16px 0;padding:12px;border-left:6px solid #F7D842;background:#fafafa;">';
      rows += '<h3 style="margin:0 0 8px;">Eigen Woorden</h3>';
      rows += '<div style="display:flex;flex-wrap:wrap;gap:8px;">';
      sheetCustomWords.forEach(w => { rows += '<span style="background:#fff;border:1px solid #ddd;padding:4px 10px;font-size:13px;"><strong>' + w.nl + '</strong> <span style="color:#666;">(' + w.en + ')</span></span>'; });
      rows += '</div></div>';
    }
  } else if (layout === 'twocol') {
    rows += '<style>.tc-grid{display:grid;grid-template-columns:1fr 1fr;border:2px solid #000;}.tc-header{background:#F7D842;padding:8px 12px;font-weight:700;border-bottom:2px solid #000;}.tc-left{padding:6px 12px;border-right:2px solid #000;border-bottom:1px solid #eee;font-weight:600;}.tc-right{padding:6px 12px;border-bottom:1px solid #eee;color:#666;}</style>';
    rows += '<div class="tip">Vouw het blad in de helft om jezelf te testen!</div>';
    rows += '<div class="tc-grid"><div class="tc-header" style="border-right:2px solid #000;">Nederlands</div><div class="tc-header">Engels</div>';
    selVerbs.forEach(v => { rows += '<div class="tc-left">' + v.inf + '</div><div class="tc-right">' + v.en + '</div>'; });
    selPreps.forEach(v => { rows += '<div class="tc-left">' + v.phrase + '</div><div class="tc-right">' + v.en + '</div>'; });
    sheetCustomWords.forEach(w => { rows += '<div class="tc-left">' + w.nl + '</div><div class="tc-right">' + w.en + '</div>'; });
    rows += '</div>';
  } else if (layout === 'sentences') {
    if (selVerbs.length > 0) {
      rows += '<h2>Werkwoorden met voorbeelden</h2>';
      selVerbs.forEach(v => {
        rows += '<div style="margin:10px 0;padding:10px;border-left:4px solid var(--mondrian-blue);background:#fafafa;">';
        rows += '<div style="font-weight:700;font-size:14px;">' + v.inf + ' <span style="color:#666;font-weight:400;">— ' + v.en + '</span></div>';
        rows += '<div style="font-size:12px;color:#555;margin-top:4px;">Imp: ' + v.imp_s + ' / ' + v.imp_p + ' | V.D.: ' + v.pp + ' | ' + v.aux + '</div>';
        rows += '</div>';
      });
    }
    if (selPreps.length > 0) {
      rows += '<h2>Vaste Voorzetsels met voorbeelden</h2>';
      selPreps.forEach(v => {
        rows += '<div style="margin:10px 0;padding:10px;border-left:4px solid #D40920;background:#fafafa;">';
        rows += '<div style="font-weight:700;font-size:14px;">' + v.phrase + ' <span style="color:#666;font-weight:400;">— ' + v.en + '</span></div>';
        rows += '<div style="font-size:12px;color:#555;margin-top:4px;font-style:italic;">' + v.example + '</div>';
        rows += '<div style="font-size:11px;color:#888;margin-top:2px;">' + v.example_en + '</div>';
        rows += '</div>';
      });
    }
    if (sheetCustomWords.length > 0) {
      rows += '<h2>Eigen Woorden</h2>';
      sheetCustomWords.forEach(w => {
        rows += '<div style="margin:10px 0;padding:10px;border-left:4px solid #F7D842;background:#fafafa;">';
        rows += '<div style="font-weight:700;font-size:14px;">' + w.nl + ' <span style="color:#666;font-weight:400;">— ' + w.en + '</span></div>';
        rows += '</div>';
      });
    }
  }

  rows += '<div class="tip">Totaal: ' + total + ' woorden</div>';
  generatePDFContent('Mijn Spiekbriefje', rows);
}

// ==========================================
// DOWNLOAD ALL GRID
// ==========================================
const DOWNLOAD_ALL_ITEMS = [
  { title: 'Alle werkwoorden (tabel)', desc: 'Volledige werkwoordentabel met alle vormen', countFn: () => VERBS.length, fn: () => { let rows = '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>Imp. (ik)</th><th>Imp. (wij)</th><th>Volt. deelw.</th><th>Hulpww.</th><th>Patroon</th></tr></thead><tbody>'; VERBS.sort((a,b)=>a.inf.localeCompare(b.inf)).forEach(v => { const p = VERB_PATTERNS[v.pattern]; rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.imp_s + '</td><td>' + v.imp_p + '</td><td>' + v.pp + '</td><td>' + v.aux + '</td><td><span class="pattern-label" style="background:'+p.color+'">'+p.label+'</span></td></tr>'; }); rows += '</tbody></table><div class="tip">Totaal: '+VERBS.length+' werkwoorden</div>'; generatePDFContent('Alle Werkwoorden — Tabel', rows); } },
  { title: 'Alle werkwoorden (flashcards)', desc: 'Uitknipbare flashcards voor alle werkwoorden', countFn: () => VERBS.length, fn: () => generateSheetFlashcards(VERBS) },
  { title: 'Alle werkwoorden (per patroon)', desc: 'Gegroepeerd op klinkerverandering', countFn: () => VERBS.length, fn: () => exportAllVerbs() },
  { title: 'Alle vaste voorzetsels (tabel)', desc: 'Alfabetische lijst van alle vaste voorzetsels', countFn: () => PREPOSITION_VERBS.length, fn: () => generateSheetPrepAlpha() },
  { title: 'Alle vaste voorzetsels (per voorzetsel)', desc: 'Gegroepeerd per voorzetsel', countFn: () => PREPOSITION_VERBS.length, fn: () => generateSheetPrepByPrep() },
  { title: 'Alle voegwoorden', desc: 'Voegwoorden & connectoren met voorbeeldzinnen', countFn: () => PHRASES.filter(p => p.cat === 'connectors').length, fn: () => generateSheetConjunctions() },
  { title: 'Alles samen', desc: 'Alle werkwoorden + alle vaste voorzetsels gecombineerd', countFn: () => VERBS.length + PREPOSITION_VERBS.length, fn: () => generateSheetCombined() },
  { title: 'Alle grammaticaregels', desc: 'Alle grammatica-spiekbriefjes met inhoudsopgave', countFn: () => GRAMMAR_RULES.length, fn: () => exportAllGrammar() },
  { title: 'De of Het — Vuistregels', desc: 'Overzicht wanneer de of het gebruiken', countFn: () => 21, fn: () => exportDeHetRules() },
  { title: 'Ultimate Cheatsheet (2 pagina\'s)', desc: 'Grammatica + woordenschat op 2 printbare A4-pagina\'s', countFn: () => '2 pagina\'s', fn: () => exportUltimateCheatsheet() },
  { title: 'Passief & Er (A4)', desc: 'Diepgaande spiekbriefje over passieve vormen, onpersoonlijk passief, en de zes functies van er', countFn: () => '1 A4', fn: () => exportPassiefErCheatsheet() },
  { title: 'Uitdrukkingen & Collocaties (A4)', desc: 'Multi-woord uitdrukkingen, werkwoord+voorzetsel, eens/oneens, idiomen — met variaties en woordvolgorde-trucs', countFn: () => '1 A4', fn: () => exportCollocatiesCheatsheet() },
];

function renderSheetDownloadGrid() {
  document.getElementById('sheetsDownloadGrid').innerHTML = DOWNLOAD_ALL_ITEMS.map((item, i) =>
    '<div class="sheets-dl-card">'
    + '<div class="sheets-dl-title">' + item.title + '</div>'
    + '<div class="sheets-dl-desc">' + item.desc + ' (' + item.countFn() + ' woorden)</div>'
    + '<button class="sheets-dl-btn" onclick="DOWNLOAD_ALL_ITEMS[' + i + '].fn()">Download PDF</button></div>'
  ).join('');
}
