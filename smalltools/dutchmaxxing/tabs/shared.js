// Shared helpers for index.html: verb patterns, HTML escaping, the generic
// table print, help modal, and the vocabulary.json helpers used by several tabs.

// ==========================================
// VERB DATABASE
// ==========================================
const VERB_PATTERNS = {
  'ij→ee→e': { color: '#D40920', label: 'ij \u2192 ee \u2192 e', example: 'schrijven' },
  'ie→oo→o': { color: 'var(--mondrian-blue)', label: 'ie \u2192 oo \u2192 o', example: 'vliegen' },
  'i→o→o':   { color: '#b08600', label: 'i \u2192 o \u2192 o', example: 'beginnen' },
  'e→a→e':   { color: '#2d8a56', label: 'e \u2192 a \u2192 e', example: 'eten' },
  'e→a→o':   { color: '#8B4513', label: 'e \u2192 a \u2192 o', example: 'spreken' },
  'a→oe→a':  { color: '#555', label: 'a \u2192 oe \u2192 a', example: 'dragen' },
  'special':  { color: '#D40920', label: 'Bijzonder', example: 'zijn' },
  'modal':    { color: 'var(--mondrian-blue)', label: 'Modaal', example: 'kunnen' },
  'mixed':    { color: '#8B4513', label: 'Gemengd (t/d)', example: 'brengen' },
  'regular':  { color: '#2d8a56', label: 'Regelmatig (t/d)', example: 'werken' },
};

// ==========================================
// TAB 2: DE STAD — ADVENTURE SCENARIOS
// ==========================================

// TAB 4: NEWS READER (LEESHOEK)
// ==========================================

// ==========================================
// ALGEMEEN — Recommended Reading
// ==========================================

// NOS RSS Feed

// switchNewsSub removed — NOS is now the only Leeshoek content

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ==========================================
// CEFR VOCAB DICTIONARY & AUTO-HIGHLIGHTING
// ==========================================

// Common Dutch words that should NOT be highlighted as unknown

// Collect highlighted vocab from a NOS card element

// ==========================================
// PDF EXPORT
// ==========================================
function generatePDFContent(title, rows) {
  const siteUrl = 'artificialnouveau.com/smalltools/dutchmaxxing';
  openPrintDoc(title, '<h1>Dutchmaxxing \u2014 ' + title + '</h1><p style="color:#666;font-size:11px;">Gegenereerd op ' + new Date().toLocaleDateString('nl-NL') + '</p>' + rows + '<div class="pdf-footer">www.' + siteUrl + '</div>', { sheet: ['print-doc', 'content'] });
}

function exportAllVerbs() {
  let rows = '';
  const grouped = {};
  VERBS.forEach(v => { if (!grouped[v.pattern]) grouped[v.pattern] = []; grouped[v.pattern].push(v); });
  for (const [patKey, verbs] of Object.entries(grouped)) {
    const p = VERB_PATTERNS[patKey];
    rows += '<h2><span class="pattern-label" style="background:' + p.color + '">' + p.label + '</span> ' + p.example + '</h2>';
    rows += '<table><thead><tr><th>Infinitief</th><th>Engels</th><th>Imp. (ik)</th><th>Imp. (wij)</th><th>Volt. deelw.</th><th>Hulpww.</th></tr></thead><tbody>';
    verbs.forEach(v => { rows += '<tr><td><strong>' + v.inf + '</strong></td><td>' + v.en + '</td><td>' + v.imp_s + '</td><td>' + v.imp_p + '</td><td>' + v.pp + '</td><td>' + v.aux + '</td></tr>'; });
    rows += '</tbody></table>';
  }
  rows += '<div class="tip">Totaal: ' + VERBS.length + ' werkwoorden</div>';
  generatePDFContent('Alle Werkwoorden \u2014 A2 / B1 / B2', rows);
}

// ==========================================
// HELP SYSTEM
// ==========================================

function showHelp(tab) {
  return loadData(['HELP_CONTENT']).then(() => {
    document.getElementById('helpModal').innerHTML = HELP_CONTENT[tab] || '';
    document.getElementById('helpOverlay').classList.add('show');
  }).catch(showDataError);
}

function closeHelp() {
  document.getElementById('helpOverlay').classList.remove('show');
}

// ==========================================
// VOCABULARY DATA & SHARED UTILITIES
// ==========================================

let vnetData = [];

const TAG_COLORS = {
  werkwoord: '#D40920', bijvoeglijk: 'var(--mondrian-blue)', zelfstandig: '#2d8a56', connector: '#F7D842',
  bijwoord: '#e67e22', informeel: '#9b59b6', formeel: '#34495e', cultuur: '#e74c3c',
  dagelijks: '#3498db', gevoel: '#e91e63', mensen: '#ff9800', communicatie: '#00bcd4',
  scheidbaar: '#8bc34a', beweging: '#673ab7', verandering: '#009688', werk: '#795548',
  geld: '#ffc107', politiek: '#607d8b', taal: '#4caf50', doel: '#ff5722',
  slang: '#9c27b0', beeldspraak: '#00acc1', schrijftaal: '#5d4037', lichaam: '#f44336',
  reizen: '#03a9f4', gezondheid: '#4caf50', karakter: '#ff7043', uitdrukking: '#ab47bc',
  'ont-prefix': '#26a69a',
  'stellen-familie': '#e040fb',
  'kijken-familie': '#00897b',
  'leiden-familie': '#5c6bc0',
  'leggen-familie': '#8d6e63',
  'lichten-familie': '#ffb300',
  'geven-familie': '#d81b60',
  'gaan-familie': '#43a047',
  'staan-familie': '#f4511e',
  'vallen-familie': '#7b1fa2',
  'denken-familie': '#1565c0',
  'vangen-familie': '#00838f',
  'maken-familie': '#6d4c41',
  'slaan-familie': '#c62828',
  'doen-familie': '#2e7d32',
  'zetten-familie': '#ad1457',
  'halen-familie': '#00695c',
  'werken-familie': '#bf360c',
  'lopen-familie': '#0277bd',
  'houden-familie': '#4e342e',
  'laten-familie': '#558b2f',
  'op-niveau': '#1a237e'
};

function getTagColor(tag) { return TAG_COLORS[tag] || '#999'; }

// ==========================================
// SHARED: ENSURE VOCAB DATA LOADED
// ==========================================
async function ensureVnetData() {
  if (vnetData.length > 0) return;
  try { vnetData = await getVocab(); } catch(e) { vnetData = []; showDataError(e); }
}
