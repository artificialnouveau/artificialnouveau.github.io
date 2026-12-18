// Vocabulaire tools: prefix matrix, woordboom, signaalwoorden, woordfamilies,
// and their print exports.

// ==========================================
// PREFIX MATRIX
// ==========================================

const PM_BASE_VERBS = ['denken','doen','gaan','geven','halen','houden','kijken','laten','leggen','leiden','lichten','lopen','maken','slaan','staan','stellen','vallen','vangen','werken','zetten'];
const PM_PREFIXES = ['aan','af','be','bij','door','her','in','mee','na','neer','om','ont','op','over','samen','terug','uit','ver','voor','weg'];
const PM_LEVEL_COLORS = { A2: '#2d8a56', B1: '#1356A2', B2: '#e67e22', C1: '#D40920' };
let pmMatrixData = null; // { [prefix]: { [base]: wordObj } }
let pmHighlightRow = null;
let pmHighlightCol = null;

async function initPrefixMatrix() {
  await ensureVnetData();
  buildPrefixMatrixData();
  renderPrefixMatrix();
}

function buildPrefixMatrixData() {
  pmMatrixData = {};
  PM_PREFIXES.forEach(p => { pmMatrixData[p] = {}; });
  // For each family, find words and detect their prefix
  PM_BASE_VERBS.forEach(base => {
    const familyTag = base + '-familie';
    const familyWords = vnetData.filter(w => w.tags.includes(familyTag));
    familyWords.forEach(w => {
      // Strip "zich " or "iemand " or "iets " from the beginning
      let word = w.nl.replace(/^(zich|iemand|iets)\s+/, '');
      // Check which prefix this word uses
      for (const p of PM_PREFIXES) {
        if (word.startsWith(p) && word.substring(p.length) === base) {
          pmMatrixData[p][base] = w;
          return;
        }
      }
      // Some words have the prefix fused differently (e.g., bestellen = be+stellen)
      for (const p of PM_PREFIXES) {
        if (word.startsWith(p)) {
          const remainder = word.substring(p.length);
          // Check if remainder is the base (possibly with minor variation)
          if (remainder === base || remainder === base.replace(/^(.)\1/, '$1')) {
            pmMatrixData[p][base] = w;
            return;
          }
        }
      }
    });
  });
}

function renderPrefixMatrix() {
  const container = document.getElementById('pmScroll');
  if (!container) return;
  // Build legend
  const legendEl = document.getElementById('pmLegend');
  if (legendEl) {
    legendEl.innerHTML = Object.entries(PM_LEVEL_COLORS).map(function(e) {
      return '<div class="pm-legend-item"><div class="pm-legend-dot" style="background:' + e[1] + '"></div>' + e[0] + '</div>';
    }).join('');
  }

  let html = '<table class="pm-table"><thead><tr><th></th>';
  PM_BASE_VERBS.forEach(function(b) {
    html += '<th data-base="' + b + '">' + b + '</th>';
  });
  html += '</tr></thead><tbody>';
  PM_PREFIXES.forEach(function(p) {
    html += '<tr><th data-prefix="' + p + '">' + p + '-</th>';
    PM_BASE_VERBS.forEach(function(b) {
      var w = pmMatrixData[p] && pmMatrixData[p][b];
      if (w) {
        var color = PM_LEVEL_COLORS[w.level] || '#999';
        html += '<td class="pm-filled" data-prefix="' + p + '" data-base="' + b + '"><span class="pm-dot" style="background:' + color + ';"></span></td>';
      } else {
        html += '<td data-prefix="' + p + '" data-base="' + b + '"></td>';
      }
    });
    html += '</tr>';
  });
  html += '</tbody></table>';
  container.innerHTML = html;

  // Tooltip
  var tooltip = document.getElementById('pmTooltip');
  container.addEventListener('mouseover', function(e) {
    var td = e.target.closest('td.pm-filled');
    if (!td || !tooltip) return;
    var p = td.dataset.prefix, b = td.dataset.base;
    var w = pmMatrixData[p] && pmMatrixData[p][b];
    if (!w) return;
    tooltip.innerHTML = '<div class="tt-nl">' + w.nl + '</div>'
      + '<div class="tt-en">' + w.en + '</div>'
      + (w.example ? '<div class="tt-example">' + w.example + '</div>' : '');
    tooltip.classList.add('show');
  });
  container.addEventListener('mousemove', function(e) {
    if (!tooltip) return;
    tooltip.style.left = (e.clientX + 16) + 'px';
    tooltip.style.top = (e.clientY - 10) + 'px';
  });
  container.addEventListener('mouseout', function(e) {
    var td = e.target.closest('td.pm-filled');
    if (td && tooltip) tooltip.classList.remove('show');
  });

  // Click handler
  container.addEventListener('click', function(e) {
    var td = e.target.closest('td.pm-filled');
    if (!td) {
      pmClearHighlight();
      return;
    }
    var p = td.dataset.prefix, b = td.dataset.base;
    pmHighlightCell(p, b);
  });
}

function pmClearHighlight() {
  pmHighlightRow = null;
  pmHighlightCol = null;
  document.querySelectorAll('.pm-table td.pm-hl, .pm-table th.pm-row-hl, .pm-table th.pm-col-hl').forEach(function(el) {
    el.classList.remove('pm-hl', 'pm-row-hl', 'pm-col-hl');
  });
  var detail = document.getElementById('pmDetail');
  if (detail) { detail.classList.remove('show'); detail.innerHTML = ''; }
}

function pmHighlightCell(prefix, base) {
  pmClearHighlight();
  pmHighlightRow = prefix;
  pmHighlightCol = base;
  // Highlight row
  document.querySelectorAll('.pm-table td[data-prefix="' + prefix + '"], .pm-table th[data-prefix="' + prefix + '"]').forEach(function(el) {
    el.classList.add(el.tagName === 'TH' ? 'pm-row-hl' : 'pm-hl');
  });
  // Highlight column
  document.querySelectorAll('.pm-table td[data-base="' + base + '"], .pm-table th[data-base="' + base + '"]').forEach(function(el) {
    el.classList.add(el.tagName === 'TH' ? 'pm-col-hl' : 'pm-hl');
  });
  // Show detail panel
  var w = pmMatrixData[prefix] && pmMatrixData[prefix][base];
  if (!w) return;
  var detail = document.getElementById('pmDetail');
  if (!detail) return;
  var lc = PM_LEVEL_COLORS[w.level] || '#000';
  // Gather row words (all words with this prefix)
  var rowWords = [];
  PM_BASE_VERBS.forEach(function(b) {
    var rw = pmMatrixData[prefix] && pmMatrixData[prefix][b];
    if (rw && rw.nl !== w.nl) rowWords.push(rw);
  });
  // Gather col words (all words with this base)
  var colWords = [];
  PM_PREFIXES.forEach(function(p) {
    var cw = pmMatrixData[p] && pmMatrixData[p][base];
    if (cw && cw.nl !== w.nl) colWords.push(cw);
  });

  detail.innerHTML = '<h2>' + w.nl + '</h2>'
    + '<div class="pm-detail-en">' + w.en + '</div>'
    + '<span class="pm-detail-level" style="border-color:' + lc + ';color:' + lc + '">' + w.level + '</span>'
    + (w.note ? '<div class="pm-detail-note">' + w.note + '</div>' : '')
    + (w.example ? '<div class="pm-detail-example">"' + w.example + '"</div>' : '')
    + (rowWords.length > 0 ? '<div class="pm-detail-row-words"><h4>' + prefix + '- woorden</h4>'
      + rowWords.map(function(rw) { return '<span class="pm-related-word" onclick="pmHighlightCell(\'' + prefix + '\',\'' + PM_BASE_VERBS.find(function(bb) { return pmMatrixData[prefix] && pmMatrixData[prefix][bb] === rw; }) + '\')">' + rw.nl + '</span>'; }).join('')
      + '</div>' : '')
    + (colWords.length > 0 ? '<div class="pm-detail-col-words"><h4>' + base + '-familie</h4>'
      + colWords.map(function(cw) { return '<span class="pm-related-word" onclick="pmHighlightCell(\'' + PM_PREFIXES.find(function(pp) { return pmMatrixData[pp] && pmMatrixData[pp][base] === cw; }) + '\',\'' + base + '\')">' + cw.nl + '</span>'; }).join('')
      + '</div>' : '');
  detail.classList.add('show');
}

// ==========================================
// WOORDBOOM (WORD TREE)
// ==========================================
let wtInitDone = false;

async function initWoordboom() {
  await ensureVnetData();
  if (!wtInitDone) {
    wtInitDone = true;
    buildWoordboomDropdown();
    renderWoordboomLegend();
  }
}

// Tags that are grammatical (not useful for thematic grouping)
var WT_GRAMMAR_TAGS = ['werkwoord','bijvoeglijk','zelfstandig','bijwoord','connector','scheidbaar','informeel','formeel','schrijftaal','slang','ont-prefix'];

function buildWoordboomDropdown() {
  var sel = document.getElementById('wtFamilySelect');
  if (!sel) return;
  // Verb families
  var families = {};
  vnetData.forEach(function(w) {
    w.tags.filter(function(t) { return t.endsWith('-familie'); }).forEach(function(t) {
      families[t] = (families[t] || 0) + 1;
    });
  });
  var sortedFamilies = Object.entries(families).sort(function(a, b) { return b[1] - a[1]; });

  // Thematic tags (for words not in any family)
  var looseWords = vnetData.filter(function(w) { return !w.tags.some(function(t) { return t.endsWith('-familie'); }); });
  var themes = {};
  looseWords.forEach(function(w) {
    w.tags.forEach(function(t) {
      if (!t.endsWith('-familie') && WT_GRAMMAR_TAGS.indexOf(t) === -1) {
        themes[t] = (themes[t] || 0) + 1;
      }
    });
  });
  var sortedThemes = Object.entries(themes).filter(function(e) { return e[1] >= 3; }).sort(function(a, b) { return b[1] - a[1]; });

  var THEME_LABELS = {
    dagelijks: 'Dagelijks leven', gevoel: 'Gevoelens', cultuur: 'Cultuur',
    communicatie: 'Communicatie', verandering: 'Verandering', politiek: 'Politiek',
    werk: 'Werk', mensen: 'Mensen', beweging: 'Beweging', karakter: 'Karakter',
    geld: 'Geld', doel: 'Doelen', lichaam: 'Lichaam', taal: 'Taal',
    beeldspraak: 'Beeldspraak', gezondheid: 'Gezondheid', reizen: 'Reizen',
    uitdrukking: 'Uitdrukkingen', 'op-niveau': 'Op Niveau (Positief)'
  };

  sel.innerHTML = '<option value="">-- Kies een groep --</option>'
    + '<optgroup label="Werkwoordfamilies (prefix + stam)">'
    + sortedFamilies.map(function(e) { return '<option value="' + e[0] + '">' + e[0].replace('-familie', '') + ' (' + e[1] + ')</option>'; }).join('')
    + '</optgroup>'
    + '<optgroup label="Thema\u2019s (losse woorden)">'
    + sortedThemes.map(function(e) { return '<option value="thema:' + e[0] + '">' + (THEME_LABELS[e[0]] || e[0]) + ' (' + e[1] + ')</option>'; }).join('')
    + '</optgroup>';
}

function renderWoordboomLegend() {
  var legend = document.getElementById('wtLegend');
  if (!legend) return;
  legend.innerHTML = Object.entries(PM_LEVEL_COLORS).map(function(e) {
    return '<div class="wt-legend-item"><div class="wt-legend-dot" style="background:' + e[1] + '"></div>' + e[0] + '</div>';
  }).join('');
}

function renderWoordboom(value) {
  if (value && value.startsWith('thema:')) {
    renderWoordboomTheme(value.substring(6));
  } else {
    renderWoordboomFamily(value);
  }
}

function renderWoordboomFamily(familyTag) {
  var area = document.getElementById('wtTreeArea');
  var detail = document.getElementById('wtDetail');
  if (!area) return;
  if (detail) { detail.classList.remove('show'); detail.innerHTML = ''; }
  if (!familyTag) {
    area.innerHTML = '<div class="wt-empty">Kies een woordfamilie of thema hierboven.</div>';
    return;
  }
  var base = familyTag.replace('-familie', '');
  var words = vnetData.filter(function(w) { return w.tags.includes(familyTag); });
  if (!words.length) {
    area.innerHTML = '<div class="wt-empty">Geen woorden gevonden.</div>';
    return;
  }

  var baseWord = null;
  var variants = [];
  words.forEach(function(w) {
    var clean = w.nl.replace(/^(zich|iemand|iets)\s+/, '');
    if (clean === base) {
      baseWord = w;
    } else {
      var prefix = '';
      for (var i = 0; i < PM_PREFIXES.length; i++) {
        if (clean.startsWith(PM_PREFIXES[i])) {
          var remainder = clean.substring(PM_PREFIXES[i].length);
          if (remainder === base) { prefix = PM_PREFIXES[i]; break; }
        }
      }
      if (!prefix) {
        var idx = clean.indexOf(base);
        if (idx > 0) prefix = clean.substring(0, idx);
        else prefix = '?';
      }
      variants.push({ word: w, prefix: prefix, clean: clean });
    }
  });

  variants.sort(function(a, b) { return a.prefix.localeCompare(b.prefix); });

  var html = '<div class="wt-trunk">' + base + '</div>';
  html += '<div class="wt-branches">';
  variants.forEach(function(v, i) {
    var lc = PM_LEVEL_COLORS[v.word.level] || '#999';
    var shortEn = v.word.en.split('/')[0].split(',')[0].trim();
    if (shortEn.length > 30) shortEn = shortEn.substring(0, 28) + '...';
    html += '<div class="wt-branch-node" style="border-left: 5px solid ' + lc + ';" data-wt-idx="' + i + '" onclick="wtSelectWord(' + i + ')">'
      + '<span class="wt-branch-prefix" style="background:' + lc + ';">' + v.prefix + '</span>'
      + '<span class="wt-branch-text">'
      + '<span class="wt-branch-word">' + v.word.nl + '</span>'
      + '<span class="wt-branch-en">' + shortEn + '</span>'
      + '</span>'
      + '<span class="wt-branch-level" style="color:' + lc + ';border-color:' + lc + ';">' + v.word.level + '</span>'
      + '</div>';
  });
  html += '</div>';

  area.innerHTML = html;
  area._wtVariants = variants;
  area._wtBase = baseWord;
  area._wtMode = 'family';
}

function renderWoordboomTheme(themeTag) {
  var area = document.getElementById('wtTreeArea');
  var detail = document.getElementById('wtDetail');
  if (!area) return;
  if (detail) { detail.classList.remove('show'); detail.innerHTML = ''; }

  // Get all loose words (no -familie tag) with this theme
  var words = vnetData.filter(function(w) {
    return w.tags.includes(themeTag) && !w.tags.some(function(t) { return t.endsWith('-familie'); });
  });

  if (!words.length) {
    area.innerHTML = '<div class="wt-empty">Geen woorden gevonden voor dit thema.</div>';
    return;
  }

  // Sort by level then alphabetically
  var levelOrder = ['A2','B1','B2','C1'];
  words.sort(function(a, b) {
    var d = levelOrder.indexOf(a.level) - levelOrder.indexOf(b.level);
    return d !== 0 ? d : a.nl.localeCompare(b.nl);
  });

  var THEME_LABELS = {
    dagelijks: 'Dagelijks leven', gevoel: 'Gevoelens', cultuur: 'Cultuur',
    communicatie: 'Communicatie', verandering: 'Verandering', politiek: 'Politiek',
    werk: 'Werk', mensen: 'Mensen', beweging: 'Beweging', karakter: 'Karakter',
    geld: 'Geld', doel: 'Doelen', lichaam: 'Lichaam', taal: 'Taal',
    beeldspraak: 'Beeldspraak', gezondheid: 'Gezondheid', reizen: 'Reizen',
    uitdrukking: 'Uitdrukkingen', 'op-niveau': 'Op Niveau (Positief)'
  };

  var label = THEME_LABELS[themeTag] || themeTag;
  var themeColor = getTagColor(themeTag);

  // Build as grid cards (same layout as family but prefix badge shows word type instead)
  var variants = words.map(function(w) {
    // Determine a short word-type label
    var type = '';
    if (w.tags.includes('werkwoord')) type = 'ww';
    else if (w.tags.includes('bijvoeglijk')) type = 'adj';
    else if (w.tags.includes('zelfstandig')) type = 'zn';
    else if (w.tags.includes('bijwoord')) type = 'bw';
    else if (w.tags.includes('connector')) type = 'vw';
    else if (w.tags.includes('uitdrukking')) type = 'expr';
    else type = '~';
    return { word: w, prefix: type, clean: w.nl };
  });

  var html = '<div class="wt-trunk" style="background:' + themeColor + ';">' + label + '</div>';
  html += '<div class="wt-branches">';
  variants.forEach(function(v, i) {
    var lc = PM_LEVEL_COLORS[v.word.level] || '#999';
    var shortEn = v.word.en.split('/')[0].split(',')[0].trim();
    if (shortEn.length > 30) shortEn = shortEn.substring(0, 28) + '...';
    html += '<div class="wt-branch-node" style="border-left: 5px solid ' + lc + ';" data-wt-idx="' + i + '" onclick="wtSelectWord(' + i + ')">'
      + '<span class="wt-branch-prefix" style="background:' + themeColor + ';font-size:9px;">' + v.prefix + '</span>'
      + '<span class="wt-branch-text">'
      + '<span class="wt-branch-word">' + v.word.nl + '</span>'
      + '<span class="wt-branch-en">' + shortEn + '</span>'
      + '</span>'
      + '<span class="wt-branch-level" style="color:' + lc + ';border-color:' + lc + ';">' + v.word.level + '</span>'
      + '</div>';
  });
  html += '</div>';

  area.innerHTML = html;
  area._wtVariants = variants;
  area._wtBase = null;
  area._wtMode = 'theme';
}

function wtSelectWord(idx) {
  var area = document.getElementById('wtTreeArea');
  var detail = document.getElementById('wtDetail');
  if (!area || !detail || !area._wtVariants) return;
  var v = area._wtVariants[idx];
  if (!v) return;
  // Highlight
  area.querySelectorAll('.wt-branch-node').forEach(function(n) { n.classList.remove('wt-selected'); });
  var node = area.querySelector('.wt-branch-node[data-wt-idx="' + idx + '"]');
  if (node) node.classList.add('wt-selected');
  // Show detail
  var w = v.word;
  var lc = PM_LEVEL_COLORS[w.level] || '#000';
  detail.innerHTML = '<h2>' + w.nl + '</h2>'
    + '<div class="wt-detail-en">' + w.en + '</div>'
    + '<span class="wt-detail-level" style="border-color:' + lc + ';color:' + lc + '">' + w.level + '</span>'
    + (w.note ? '<div class="wt-detail-note">' + w.note + '</div>' : '')
    + (w.example ? '<div class="wt-detail-example">"' + w.example + '"</div>' : '')
    + '<div class="wt-detail-tags">' + w.tags.map(function(t) { return '<span class="wt-detail-tag" style="background:' + getTagColor(t) + '">' + t + '</span>'; }).join('') + '</div>';
  detail.classList.add('show');
}

// ==========================================
// SIGNAALWOORDEN (bron: Luisteren op B2, Boom 2013)
// wo: 'sub' = bijzin, werkwoord achteraan; 'inv' = aan het begin van de zin: inversie (ww direct erna);
//     'co' = nevenschikkend, normale volgorde
// ==========================================

const SW_WO_LABEL = {
  sub: { cls: 'sw-wo-sub', txt: 'bijzin: ww achteraan' },
  inv: { cls: 'sw-wo-inv', txt: 'vooraan: inversie' },
  co:  { cls: 'sw-wo-co',  txt: 'normale volgorde' },
};

function initSignaalwoorden() {
  const container = document.getElementById('signaalwoordenContainer');
  if (!container || container.children.length) return;
  const badge = w => w.wo ? '<span class="sw-wo ' + SW_WO_LABEL[w.wo].cls + '">' + SW_WO_LABEL[w.wo].txt + '</span>' : '';
  let html = '<p class="sw-intro">Signaalwoorden laten zien hoe zinnen en alinea\'s met elkaar verbonden zijn (het <em>tekstverband</em>). Bij luisteren en lezen helpen ze je voorspellen wat er komt; bij spreken en schrijven maken ze je tekst duidelijk. Bron: <em>Luisteren op B2</em> (Uitgeverij Boom, 2013).</p>';
  html += '<div class="sw-legend">'
    + '<span class="sw-wo sw-wo-sub">bijzin: ww achteraan</span><span>voegwoord, werkwoord naar het eind (... omdat het <b>regent</b>)</span>'
    + '<span class="sw-wo sw-wo-inv">vooraan: inversie</span><span>aan het begin van de zin komt het werkwoord direct erna (Daarom <b>blijf</b> ik thuis)</span>'
    + '<span class="sw-wo sw-wo-co">normale volgorde</span><span>(... want ik <b>ben</b> ziek)</span>'
    + '</div>';
  html += '<div class="sw-grid">';
  SIGNAALWOORDEN.forEach(g => {
    html += '<div class="sw-card"><div class="sw-card-header" style="background:' + g.color + '">'
      + '<span>' + g.group + '</span><small>' + g.en + '</small></div><div>';
    g.words.forEach(w => {
      html += '<div class="sw-row"><div class="sw-head"><span class="sw-nl">' + w.nl + '</span>'
        + '<span class="sw-en">' + w.en + '</span>' + badge(w) + '</div>'
        + '<div class="sw-ex">' + w.ex + '</div><div class="sw-ex-en">' + w.exEn + '</div></div>';
    });
    html += '</div></div>';
  });
  html += '</div>';
  container.innerHTML = html;
}

// ==========================================
// WOORDFAMILIES SPIEKBRIEFJES
// ==========================================

async function initWoordfamilies() {
  const container = document.getElementById('woordfamiliesContainer');
  if (!container) return;
  await ensureVnetData();
  // Group words by family
  const families = {};
  vnetData.forEach(w => {
    w.tags.filter(t => t.endsWith('-familie')).forEach(t => {
      if (!families[t]) families[t] = [];
      families[t].push(w);
    });
  });
  // Sort families by size
  const sorted = Object.entries(families).sort((a,b) => b[1].length - a[1].length);
  const levelColors = { A2: '#2d8a56', B1: '#1356A2', B2: '#e67e22', C1: '#D40920' };
  const familyColors = TAG_COLORS;

  let html = '<div class="wf-grid">';
  sorted.forEach(([fam, words]) => {
    const name = fam.replace('-familie', '');
    const color = familyColors[fam] || '#333';
    // Sort words by level then alphabetically
    const levelOrder = ['A2','B1','B2','C1'];
    words.sort((a,b) => {
      const d = levelOrder.indexOf(a.level) - levelOrder.indexOf(b.level);
      return d !== 0 ? d : a.nl.localeCompare(b.nl);
    });
    html += '<div class="wf-card">';
    html += '<div class="wf-card-header" style="background:' + color + ';">' + name + ' <small>' + words.length + ' woorden</small></div>';
    html += '<div class="wf-card-body">';
    words.forEach(w => {
      const lc = levelColors[w.level] || '#000';
      html += '<div class="wf-word-row" title="' + (w.note || '').replace(/"/g, '&quot;') + '">'
        + '<span class="wf-word-nl">' + w.nl + '</span>'
        + '<span class="wf-word-en">' + w.en.split('/')[0].trim() + '</span>'
        + '<span class="wf-word-level" style="color:' + lc + ';border-color:' + lc + ';">' + w.level + '</span>'
        + '</div>';
    });
    html += '</div></div>';
  });
  html += '</div>';
  container.innerHTML = html;
}

function exportOpNiveauPDF() {
  var siteUrl = 'artificialnouveau.com/smalltools/dutchmaxxing';
  var words = vnetData.filter(function(w) { return w.tags.includes('op-niveau'); });
  words.sort(function(a, b) { return a.nl.localeCompare(b.nl); });

  // Build 3-column card layout
  var cols = [[], [], []];
  words.forEach(function(w, i) { cols[i % 3].push(w); });

  function buildCol(items) {
    return items.map(function(w) {
      return '<div class="word-card">'
        + '<div class="word-nl">' + w.nl + '</div>'
        + '<div class="word-en">' + w.en + '</div>'
        + (w.example ? '<div class="word-ex">' + w.example + '</div>' : '')
        + '</div>';
    }).join('');
  }

  var css = ''
    + 'body{font-family:Inter,sans-serif;max-width:900px;margin:0 auto;padding:30px 20px;color:#111;}'
    + 'h1{font-family:Syne,sans-serif;font-size:24px;color:#1a237e;margin:0 0 4px;letter-spacing:3px;}'
    + '.subtitle{color:#D40920;font-weight:600;font-size:13px;margin-bottom:16px;}'
    + '.divider{height:4px;background:#1a237e;margin:12px 0 20px;}'
    + '.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;}'
    + '.word-card{border:2px solid #1a237e;padding:10px 12px;page-break-inside:avoid;break-inside:avoid;}'
    + '.word-nl{font-weight:700;font-size:14px;color:#1a237e;margin-bottom:2px;}'
    + '.word-en{font-size:11px;color:#555;margin-bottom:4px;}'
    + '.word-ex{font-size:10px;color:#888;font-style:italic;border-top:1px solid #eee;padding-top:4px;margin-top:4px;}'
    + '.footer{margin-top:30px;text-align:center;font-size:10px;color:#888;font-style:italic;border-top:2px solid #1a237e;padding-top:8px;}'
    + '@media print{body{padding:15px;}.word-card{break-inside:avoid;}}';
  var html = ''
    + '<h1>OP NIVEAU B2</h1>'
    + '<p class="subtitle">Hoofdstuk: Positief \u2014 ' + words.length + ' woorden</p>'
    + '<div class="divider"></div>'
    + '<div class="grid">'
    + '<div>' + buildCol(cols[0]) + '</div>'
    + '<div>' + buildCol(cols[1]) + '</div>'
    + '<div>' + buildCol(cols[2]) + '</div>'
    + '</div>'
    + '<div class="footer">www.' + siteUrl + ' \u2014 Op Niveau B2 woordenlijst</div>';

  openPrintDoc('Op Niveau B2 \u2014 Positief', html, { css: css, accent: '#1a237e' });
}

function exportMatrixPDF() {
  var siteUrl = 'artificialnouveau.com/smalltools/dutchmaxxing';
  var lc = PM_LEVEL_COLORS;

  // Split base verbs into two halves for two pages
  var half = Math.ceil(PM_BASE_VERBS.length / 2);
  var verbsPage1 = PM_BASE_VERBS.slice(0, half);
  var verbsPage2 = PM_BASE_VERBS.slice(half);

  function buildTable(verbs, pageLabel) {
    var t = '<h3 style="font-family:Syne,sans-serif;font-size:13px;margin:0 0 6px;color:#666;">' + pageLabel + '</h3>';
    t += '<table><thead><tr><th class="prefix-col"></th>';
    verbs.forEach(function(b) { t += '<th>' + b + '</th>'; });
    t += '</tr></thead><tbody>';
    PM_PREFIXES.forEach(function(p) {
      t += '<tr><td class="prefix-col">' + p + '-</td>';
      verbs.forEach(function(b) {
        var w = pmMatrixData[p] && pmMatrixData[p][b];
        if (w) {
          var color = lc[w.level] || '#999';
          t += '<td class="filled"><div style="font-weight:700;color:' + color + ';">' + w.nl + '</div>'
            + '<div style="font-size:7px;color:#888;line-height:1;">' + w.en.split('/')[0].trim() + '</div></td>';
        } else {
          t += '<td class="empty"></td>';
        }
      });
      t += '</tr>';
    });
    t += '</tbody></table>';
    return t;
  }

  var filled = 0;
  PM_PREFIXES.forEach(function(p) { PM_BASE_VERBS.forEach(function(b) { if (pmMatrixData[p] && pmMatrixData[p][b]) filled++; }); });

  var css = ''
    + 'body{font-family:Inter,sans-serif;margin:0;padding:8px 12px;color:#111;}'
    + '@page{size:landscape;margin:5mm;}'
    + 'h1{font-family:Syne,sans-serif;font-size:16px;color:#000;margin:0 0 2px;letter-spacing:2px;}'
    + 'h3{margin:0 0 3px;}'
    + 'table{width:100%;border-collapse:collapse;border:2px solid #000;font-size:9px;}'
    + 'th{background:#F7D842;color:#000;padding:3px 2px;text-align:center;font-size:9px;font-weight:700;font-family:Space Grotesk,sans-serif;border:1px solid #ddd;border-bottom:2px solid #000;}'
    + 'td{padding:2px 3px;border:1px solid #eee;vertical-align:top;line-height:1.2;}'
    + 'td.filled{text-align:center;font-size:9px;}'
    + 'td.empty{background:#fafafa;}'
    + 'td.prefix-col,th.prefix-col{font-weight:700;background:#f0f0f0;border-right:3px solid #000;text-align:right;padding-right:6px;white-space:nowrap;width:40px;}'
    + 'tr:nth-child(even) td:not(.prefix-col){background:#f9f9f9;}'
    + '.hdr{display:flex;align-items:center;gap:12px;margin-bottom:4px;}'
    + '.legend{display:flex;gap:10px;font-size:9px;}'
    + '.legend span{display:inline-flex;align-items:center;gap:3px;}'
    + '.legend i{width:7px;height:7px;border-radius:50%;display:inline-block;}'
    + '.page-break{page-break-before:always;padding-top:6px;}'
    + '.footer{margin-top:8px;text-align:center;font-size:8px;color:#888;font-style:italic;border-top:1px solid #000;padding-top:4px;}'
    + '@media print{body{padding:4px;}.page-break{page-break-before:always;}}';
  var html = ''
    + '<div class="hdr"><h1>PREFIX MATRIX</h1>'
    + '<span style="color:#D40920;font-weight:600;font-size:10px;">' + filled + ' combinaties</span>'
    + '<div class="legend">'
    + Object.entries(lc).map(function(e) { return '<span><i style="background:' + e[1] + ';"></i>' + e[0] + '</span>'; }).join('')
    + '</div></div>'
    + buildTable(verbsPage1, verbsPage1[0] + ' \u2013 ' + verbsPage1[verbsPage1.length-1])
    + '<div class="page-break">'
    + '<div class="hdr" style="margin-bottom:4px;"><h1>PREFIX MATRIX</h1>'
    + '<div class="legend">'
    + Object.entries(lc).map(function(e) { return '<span><i style="background:' + e[1] + ';"></i>' + e[0] + '</span>'; }).join('')
    + '</div></div>'
    + buildTable(verbsPage2, verbsPage2[0] + ' \u2013 ' + verbsPage2[verbsPage2.length-1])
    + '</div>'
    + '<div class="footer">www.' + siteUrl + '</div>';

  openPrintDoc('Prefix Matrix \u2014 Dutchmaxxing', html, { css: css, accent: '#1356A2', buttonLabel: 'Print / Opslaan als PDF (Landscape!)' });
}

function showWoordboomExport() {
  var panel = document.getElementById('wtExportPanel');
  var cardsDiv = document.getElementById('wtExportCards');
  if (!panel || !cardsDiv) return;

  // Build card checkboxes
  var families = {};
  vnetData.forEach(function(w) {
    w.tags.filter(function(t) { return t.endsWith('-familie'); }).forEach(function(t) {
      families[t] = (families[t] || 0) + 1;
    });
  });
  var grammar = ['werkwoord','bijvoeglijk','zelfstandig','bijwoord','connector','scheidbaar','informeel','formeel','schrijftaal','slang','ont-prefix'];
  var looseWords = vnetData.filter(function(w) { return !w.tags.some(function(t) { return t.endsWith('-familie'); }); });
  var themes = {};
  looseWords.forEach(function(w) {
    w.tags.forEach(function(t) {
      if (!t.endsWith('-familie') && grammar.indexOf(t) === -1) themes[t] = (themes[t] || 0) + 1;
    });
  });

  var THEME_LABELS = {
    dagelijks:'Dagelijks leven',gevoel:'Gevoelens',cultuur:'Cultuur',communicatie:'Communicatie',
    verandering:'Verandering',politiek:'Politiek',werk:'Werk',mensen:'Mensen',beweging:'Beweging',
    karakter:'Karakter',geld:'Geld',doel:'Doelen',lichaam:'Lichaam',taal:'Taal',
    beeldspraak:'Beeldspraak',gezondheid:'Gezondheid',reizen:'Reizen',uitdrukking:'Uitdrukkingen'
  };

  var html = '<div style="font-size:10px;font-weight:600;color:#999;margin-bottom:4px;">FAMILIES</div>';
  Object.entries(families).sort(function(a,b) { return b[1]-a[1]; }).forEach(function(e) {
    html += '<button class="wt-export-card-btn active" data-card="' + e[0] + '" onclick="this.classList.toggle(\'active\')">' + e[0].replace('-familie','') + ' (' + e[1] + ')</button>';
  });
  html += '<div style="font-size:10px;font-weight:600;color:#999;margin:8px 0 4px;">THEMA\u2019S</div>';
  Object.entries(themes).filter(function(e) { return e[1] >= 3; }).sort(function(a,b) { return b[1]-a[1]; }).forEach(function(e) {
    html += '<button class="wt-export-card-btn active" data-card="thema:' + e[0] + '" onclick="this.classList.toggle(\'active\')">' + (THEME_LABELS[e[0]]||e[0]) + ' (' + e[1] + ')</button>';
  });
  cardsDiv.innerHTML = html;
  panel.style.display = 'block';
}

function toggleWtExportLvl(btn) {
  btn.classList.toggle('active');
}

function toggleAllWtExportCards(on) {
  document.querySelectorAll('.wt-export-card-btn').forEach(function(b) {
    if (on) b.classList.add('active'); else b.classList.remove('active');
  });
}

function exportWoordboomPDF() {
  var siteUrl = 'artificialnouveau.com/smalltools/dutchmaxxing';
  var lc = PM_LEVEL_COLORS;
  var levelOrder = ['A2','B1','B2','C1'];

  // Read filter state from export panel
  var activeLevels = [];
  document.querySelectorAll('.wt-export-lvl-btn.active').forEach(function(b) { activeLevels.push(b.dataset.lvl); });
  if (activeLevels.length === 0) activeLevels = ['A2','B1','B2','C1'];

  var activeCards = new Set();
  document.querySelectorAll('.wt-export-card-btn.active').forEach(function(b) { activeCards.add(b.dataset.card); });
  // If no cards selected (e.g. panel never opened), include everything
  var noFilter = activeCards.size === 0 && !document.getElementById('wtExportPanel').style.display;

  var THEME_LABELS = {
    dagelijks:'Dagelijks leven',gevoel:'Gevoelens',cultuur:'Cultuur',communicatie:'Communicatie',
    verandering:'Verandering',politiek:'Politiek',werk:'Werk',mensen:'Mensen',beweging:'Beweging',
    karakter:'Karakter',geld:'Geld',doel:'Doelen',lichaam:'Lichaam',taal:'Taal',
    beeldspraak:'Beeldspraak',gezondheid:'Gezondheid',reizen:'Reizen',uitdrukking:'Uitdrukkingen'
  };

  // Gather families
  var families = {};
  vnetData.forEach(function(w) {
    w.tags.filter(function(t) { return t.endsWith('-familie'); }).forEach(function(t) {
      if (!families[t]) families[t] = [];
      families[t].push(w);
    });
  });
  var sortedFamilies = Object.entries(families).sort(function(a,b) { return b[1].length - a[1].length; });

  // Gather themes
  var grammar = ['werkwoord','bijvoeglijk','zelfstandig','bijwoord','connector','scheidbaar','informeel','formeel','schrijftaal','slang','ont-prefix'];
  var looseWords = vnetData.filter(function(w) { return !w.tags.some(function(t) { return t.endsWith('-familie'); }); });
  var themes = {};
  looseWords.forEach(function(w) {
    w.tags.forEach(function(t) {
      if (!t.endsWith('-familie') && grammar.indexOf(t) === -1) {
        if (!themes[t]) themes[t] = [];
        themes[t].push(w);
      }
    });
  });
  var sortedThemes = Object.entries(themes).filter(function(e) { return e[1].length >= 3; }).sort(function(a,b) { return b[1].length - a[1].length; });

  function buildCard(title, color, words) {
    // Filter by level
    var filtered = words.filter(function(w) { return activeLevels.indexOf(w.level) !== -1; });
    if (filtered.length === 0) return '';
    filtered.sort(function(a,b) {
      var d = levelOrder.indexOf(a.level) - levelOrder.indexOf(b.level);
      return d !== 0 ? d : a.nl.localeCompare(b.nl);
    });
    var html = '<div class="card">'
      + '<div class="card-header" style="background:' + color + ';">' + title + ' <span style="opacity:0.7;font-size:10px;">(' + filtered.length + ')</span></div>'
      + '<table><tbody>';
    filtered.forEach(function(w) {
      var wlc = lc[w.level] || '#000';
      html += '<tr>'
        + '<td style="font-weight:700;white-space:nowrap;">' + w.nl + '</td>'
        + '<td>' + w.en.split('/')[0].trim() + '</td>'
        + '<td style="color:' + wlc + ';font-weight:700;font-size:8px;text-align:center;">' + w.level + '</td>'
        + '</tr>';
    });
    html += '</tbody></table></div>';
    return html;
  }

  // Build family cards
  var familyCards = '';
  var familyCount = 0;
  sortedFamilies.forEach(function(e) {
    if (!noFilter && !activeCards.has(e[0])) return;
    var card = buildCard(e[0].replace('-familie',''), getTagColor(e[0]), e[1]);
    if (card) { familyCards += card; familyCount++; }
  });

  // Build theme cards
  var themeCards = '';
  var themeCount = 0;
  sortedThemes.forEach(function(e) {
    if (!noFilter && !activeCards.has('thema:' + e[0])) return;
    var card = buildCard(THEME_LABELS[e[0]] || e[0], getTagColor(e[0]), e[1]);
    if (card) { themeCards += card; themeCount++; }
  });

  var levelLabel = activeLevels.length === 4 ? 'A2\u2013C1' : activeLevels.join(', ');

  var css = ''
    + 'body{font-family:Inter,sans-serif;max-width:1000px;margin:0 auto;padding:30px 20px;color:#111;font-size:10px;}'
    + 'h1{font-family:Syne,sans-serif;font-size:24px;color:#000;margin:0 0 4px;letter-spacing:3px;}'
    + 'h2{font-family:Syne,sans-serif;font-size:16px;margin:24px 0 10px;padding-bottom:6px;border-bottom:3px solid #000;}'
    + '.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;}'
    + '.card{border:2px solid #000;page-break-inside:avoid;break-inside:avoid;}'
    + '.card-header{padding:8px 12px;color:#fff;font-family:Syne,sans-serif;font-size:13px;font-weight:700;letter-spacing:1px;}'
    + 'table{width:100%;border-collapse:collapse;font-size:9px;}'
    + 'td{padding:3px 8px;border-bottom:1px solid #f0f0f0;}'
    + 'tr:nth-child(even){background:#f9f9f9;}'
    + '.legend{display:flex;gap:12px;margin:8px 0 16px;font-size:10px;}'
    + '.legend span{display:inline-flex;align-items:center;gap:4px;}'
    + '.legend i{width:8px;height:8px;border-radius:50%;display:inline-block;}'
    + '.page-break{page-break-before:always;}'
    + '.footer{margin-top:30px;text-align:center;font-size:10px;color:#888;font-style:italic;border-top:2px solid #000;padding-top:8px;}'
    + '@media print{body{padding:10px;}.grid{grid-template-columns:repeat(3,1fr);gap:8px;}.card{break-inside:avoid;}.page-break{page-break-before:always;}}';
  var html = ''
    + '<h1>WOORDBOOM</h1>'
    + '<p style="color:#D40920;font-weight:600;font-size:13px;margin-bottom:2px;">Niveau ' + levelLabel + '</p>'
    + '<p style="color:#666;font-size:10px;">Gegenereerd op ' + new Date().toLocaleDateString('nl-NL') + '</p>'
    + '<div class="legend">'
    + Object.entries(lc).map(function(e) { return '<span><i style="background:' + e[1] + ';"></i>' + e[0] + '</span>'; }).join('')
    + '</div>';

  if (familyCards) {
    html += '<h2>Werkwoordfamilies (' + familyCount + ')</h2><div class="grid">' + familyCards + '</div>';
  }
  if (themeCards) {
    html += '<div class="page-break"></div><h2>Thema\u2019s (' + themeCount + ')</h2><div class="grid">' + themeCards + '</div>';
  }

  html += '<div class="footer">www.' + siteUrl + '</div>';

  openPrintDoc('Woordboom \u2014 Dutchmaxxing', html, { css: css, accent: '#1356A2' });

  // Close the export panel
  document.getElementById('wtExportPanel').style.display = 'none';
}
