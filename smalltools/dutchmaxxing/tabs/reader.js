// Tekstlezer (reader.html): paste a NOS.nl or nl.wikipedia.org URL, read the
// article with hover translations and verb-form info, save words and print
// them. Needs core/util.js, core/data.js and core/print.js.
// ==========================================
// VERB LOOKUP MAP
// ==========================================
const verbMap = new Map();

function buildVerbMap() {
  for (const v of VERBS) {
    const forms = [v.inf, v.imp_s, v.imp_p, v.pp];
    for (const form of forms) {
      if (!form || form === '-') continue;
      // For split forms ("kwam aan") only the verb itself is a lookup key; mapping
      // the particle too would mark every "aan"/"over" as a verb form.
      const first = form.toLowerCase().split(' ')[0];
      if (first.length > 1 && !verbMap.has(first)) verbMap.set(first, v);
      const full = form.toLowerCase().replace(/\s+/g, '');
      if (!verbMap.has(full)) verbMap.set(full, v);
    }
  }
}

function lookupVerb(word) {
  const w = word.toLowerCase();
  if (verbMap.has(w)) return verbMap.get(w);
  const suffixes = ['t', 'en', 'de', 'te', 'den', 'ten', 'dt'];
  for (const suf of suffixes) {
    if (w.length > suf.length + 2 && w.endsWith(suf)) {
      const stem = w.slice(0, -suf.length);
      if (verbMap.has(stem)) return verbMap.get(stem);
      if (verbMap.has(stem + 'en')) return verbMap.get(stem + 'en');
    }
  }
  return null;
}

// ==========================================
// STATE
// ==========================================
let savedWords = JSON.parse(sessionStorage.getItem('readerWords') || '[]');
let translationCache = JSON.parse(sessionStorage.getItem('readerCache') || '{}');
let currentArticleTitle = '';
let currentArticleUrl = '';

// ==========================================
// URL FETCH
// ==========================================
async function fetchArticle() {
  const url = document.getElementById('urlInput').value.trim();
  if (!url) return;

  if (!url.includes('nos.nl') && !url.includes('nl.wikipedia.org')) {
    showError('Alleen NOS.nl en nl.wikipedia.org URLs worden ondersteund.');
    return;
  }

  const btn = document.getElementById('loadBtn');
  btn.disabled = true;
  btn.textContent = 'Laden...';

  const area = document.getElementById('articleArea');
  area.innerHTML = `
    <div class="loading-state">
      <div class="loading-spinner"></div>
      <div class="loading-text">Artikel ophalen...</div>
      <div class="loading-sub">"Patience is a verb too, in its own way."</div>
    </div>`;

  try {
    const proxyUrl = 'https://api.allorigins.win/get?url=' + encodeURIComponent(url);
    const response = await fetch(proxyUrl);
    if (!response.ok) throw new Error('Fout bij ophalen');
    const data = await response.json();

    const parser = new DOMParser();
    const doc = parser.parseFromString(data.contents, 'text/html');

    let title = '';
    let paragraphs = [];

    if (url.includes('nos.nl')) {
      title = doc.querySelector('h1')?.textContent?.trim() || 'NOS Artikel';
      // Try selectors one by one (NOS changes its markup often); first hit wins.
      const selectors = [
        '.article_textwrap p',
        '.article-body p',
        '.article-content p',
        '[class*="article__body"] p',
        '[class*="contentBody"] p',
        '[class*="content-body"] p',
        'article p',
        '.text-body p',
        '[class*="article"] p',
        'main p'
      ];
      for (const sel of selectors) {
        if (paragraphs.length > 0) break;
        doc.querySelectorAll(sel).forEach(p => {
          const text = p.textContent.trim();
          if (text.length > 20 && !paragraphs.includes(text)) paragraphs.push(text);
        });
      }
      if (paragraphs.length === 0) {
        doc.querySelectorAll('p').forEach(p => {
          const text = p.textContent.trim();
          if (text.length > 30) paragraphs.push(text);
        });
      }
    } else if (url.includes('nl.wikipedia.org')) {
      title = doc.querySelector('#firstHeading, .firstHeading, h1')?.textContent?.trim() || 'Wikipedia Artikel';
      const content = doc.querySelector('#mw-content-text .mw-parser-output') || doc.querySelector('#mw-content-text') || doc;
      // Remove reference numbers, tables and infoboxes
      content.querySelectorAll('.reference, .reflist, table, .infobox, .navbox, .metadata, .mw-editsection, sup.reference').forEach(el => el.remove());
      content.querySelectorAll('p').forEach(p => {
        const text = p.textContent.trim().replace(/\[\d+\]/g, '');
        if (text.length > 20) paragraphs.push(text);
      });
    }

    if (paragraphs.length === 0) {
      throw new Error('Geen tekst gevonden in het artikel.');
    }

    currentArticleTitle = title;
    currentArticleUrl = url;
    renderArticle(title, url, paragraphs);

  } catch (err) {
    area.innerHTML = `<div class="error-state"><div class="error-card">
      <div class="error-icon">&#9888;</div>
      <h3>Er ging iets mis</h3>
      <p>${err.message}</p>
      <p class="error-hint">Probeer een ander artikel of controleer de URL.</p>
    </div></div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Laden';
  }
}

function showError(msg) {
  const area = document.getElementById('articleArea');
  area.innerHTML = `<div class="error-state"><div class="error-card">
    <div class="error-icon">&#9888;</div>
    <h3>Ongeldige URL</h3>
    <p>${msg}</p>
  </div></div>`;
}

// ==========================================
// RENDER ARTICLE
// ==========================================
function renderArticle(title, url, paragraphs) {
  const area = document.getElementById('articleArea');
  const isNos = url.includes('nos.nl');

  let wordCount = 0;
  paragraphs.forEach(p => { wordCount += p.split(/\s+/).length; });

  const card = document.createElement('div');
  card.className = 'article-card';
  card.innerHTML = `
    <div class="article-card-accent"></div>
    <div class="article-card-inner">
      <div class="article-meta">
        <span class="article-source-badge ${isNos ? 'badge-nos' : 'badge-wiki'}">${isNos ? 'NOS' : 'Wikipedia'}</span>
        <span class="article-word-count">${wordCount} woorden</span>
      </div>
      <h2 class="article-title"></h2>
      <div class="article-source-url"></div>
      <div class="article-text"></div>
    </div>`;

  card.querySelector('.article-title').textContent = title;
  card.querySelector('.article-source-url').textContent = url;

  const textEl = card.querySelector('.article-text');
  for (const para of paragraphs) {
    const p = document.createElement('p');
    wrapWords(para, p);
    textEl.appendChild(p);
  }

  area.innerHTML = '';
  area.appendChild(card);
}

function wrapWords(text, container) {
  const tokens = text.match(/[\w\u00C0-\u024F]+|[^\w\u00C0-\u024F]+/g) || [];
  for (const token of tokens) {
    if (/[\w\u00C0-\u024F]/.test(token)) {
      const span = document.createElement('span');
      span.className = 'word';
      span.textContent = token;

      const verb = lookupVerb(token);
      if (verb) span.classList.add('verb-form');

      if (savedWords.some(w => w.dutch.toLowerCase() === token.toLowerCase())) {
        span.classList.add('saved');
      }

      span.addEventListener('mouseenter', handleWordHover);
      span.addEventListener('mouseleave', hideTooltip);
      span.addEventListener('click', handleWordClick);
      container.appendChild(span);
    } else {
      container.appendChild(document.createTextNode(token));
    }
  }
}

// ==========================================
// TOOLTIP / TRANSLATION
// ==========================================
const tooltip = document.getElementById('tooltip');

let hoverTimer = null;
let isSelecting = false;
document.addEventListener('mousedown', () => { isSelecting = true; hideTooltip(); });
document.addEventListener('mouseup', () => { setTimeout(() => { isSelecting = false; }, 100); });

// Show the tooltip after a short pause, and not while the user is selecting text.
function handleWordHover(e) {
  if (isSelecting) return;
  const span = e.target;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    if (isSelecting) return;
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    showTooltip(span);
  }, 350);
}

function showTooltip(span) {
  const word = span.textContent;
  const rect = span.getBoundingClientRect();

  let left = rect.left;
  let top = rect.bottom + 10;
  if (left + 340 > window.innerWidth) left = window.innerWidth - 350;
  if (left < 10) left = 10;
  if (top + 220 > window.innerHeight) top = rect.top - 10;

  tooltip.style.left = left + 'px';
  tooltip.style.top = top + 'px';

  const verb = lookupVerb(word);
  const cacheKey = word.toLowerCase();
  let html = '<div class="tt-accent"></div><div class="tt-body">';
  html += `<div class="tt-word">${word}</div>`;

  if (translationCache[cacheKey]) {
    html += `<div class="tt-translation">${translationCache[cacheKey]}</div>`;
  } else {
    html += `<div class="tt-loading">Vertalen...</div>`;
    fetchTranslation(word);
  }

  if (verb) {
    html += `<div class="tt-verb-info">`;
    html += `<div class="tt-verb-label">${verb.inf} \u2014 ${verb.en}</div>`;
    html += `<div class="tt-verb-grid">`;
    html += `<span class="tt-verb-key">Imperfectum (ik)</span><span class="tt-verb-val">${verb.imp_s}</span>`;
    html += `<span class="tt-verb-key">Imperfectum (wij)</span><span class="tt-verb-val">${verb.imp_p}</span>`;
    html += `<span class="tt-verb-key">Voltooid deelwoord</span><span class="tt-verb-val">${verb.pp}</span>`;
    html += `<span class="tt-verb-key">Hulpwerkwoord</span><span class="tt-verb-val">${verb.aux}</span>`;
    html += `</div>`;
    html += `<span class="tt-verb-pattern">${verb.pattern}</span>`;
    html += `</div>`;
  }

  html += `<div class="tt-click-hint">Klik om op te slaan</div>`;
  html += '</div>';

  tooltip.innerHTML = html;
  tooltip.classList.add('show');
}

function hideTooltip() {
  clearTimeout(hoverTimer);
  tooltip.classList.remove('show');
}

async function fetchTranslation(word) {
  const cacheKey = word.toLowerCase();
  if (translationCache[cacheKey]) return;

  try {
    const resp = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=nl|en`);
    const data = await resp.json();
    const translation = data.responseData?.translatedText || '';
    if (translation && translation.toLowerCase() !== word.toLowerCase()) {
      translationCache[cacheKey] = translation;
      sessionStorage.setItem('readerCache', JSON.stringify(translationCache));

      const ttWord = tooltip.querySelector('.tt-word');
      if (ttWord && ttWord.textContent === word) {
        const loading = tooltip.querySelector('.tt-loading');
        if (loading) {
          loading.className = 'tt-translation';
          loading.textContent = translation;
        }
      }
    }
  } catch (e) { /* silent */ }
}

// ==========================================
// WORD CLICK / SAVE
// ==========================================
function handleWordClick(e) {
  const span = e.target;
  const word = span.textContent;
  const lower = word.toLowerCase();

  const idx = savedWords.findIndex(w => w.dutch.toLowerCase() === lower);
  if (idx >= 0) {
    savedWords.splice(idx, 1);
    span.classList.remove('saved');
    document.querySelectorAll('.word').forEach(w => {
      if (w.textContent.toLowerCase() === lower) w.classList.remove('saved');
    });
  } else {
    const verb = lookupVerb(word);
    const entry = {
      dutch: word,
      english: translationCache[lower] || '',
      verb: verb ? { inf: verb.inf, en: verb.en, imp_s: verb.imp_s, imp_p: verb.imp_p, pp: verb.pp, aux: verb.aux, pattern: verb.pattern } : null
    };
    savedWords.push(entry);
    span.classList.add('saved');
    document.querySelectorAll('.word').forEach(w => {
      if (w.textContent.toLowerCase() === lower) w.classList.add('saved');
    });

    if (!translationCache[lower]) {
      fetchTranslation(word).then(() => {
        const i = savedWords.findIndex(w => w.dutch.toLowerCase() === lower);
        if (i >= 0 && translationCache[lower]) {
          savedWords[i].english = translationCache[lower];
          persistWords();
          renderWordList();
        }
      });
    }
  }

  persistWords();
  renderWordList();
  updateStats();
}

function persistWords() {
  sessionStorage.setItem('readerWords', JSON.stringify(savedWords));
}

function updateStats() {
  document.getElementById('statWords').textContent = savedWords.length;
  document.getElementById('statVerbs').textContent = savedWords.filter(w => w.verb).length;
}

// ==========================================
// WORD LIST SIDEBAR
// ==========================================
function renderWordList() {
  const list = document.getElementById('wordList');
  const count = document.getElementById('wordCount');
  const exportBtn = document.getElementById('exportBtn');

  count.textContent = savedWords.length + ' woord' + (savedWords.length !== 1 ? 'en' : '');
  exportBtn.disabled = savedWords.length === 0;
  updateStats();

  if (savedWords.length === 0) {
    list.innerHTML = '<div class="sidebar-empty"><span class="sidebar-empty-icon">&#9997;</span>Klik op woorden in de tekst om ze op te slaan in je persoonlijke woordenlijst.</div>';
    return;
  }

  list.innerHTML = '';
  for (let i = savedWords.length - 1; i >= 0; i--) {
    const w = savedWords[i];
    const entry = document.createElement('div');
    entry.className = 'word-entry';

    let html = `<div class="we-dutch">${w.dutch}</div>`;
    if (w.english) html += `<div class="we-english">${w.english}</div>`;
    if (w.verb) {
      html += `<div class="we-verb">${w.verb.inf} (${w.verb.en})<br>${w.verb.imp_s} / ${w.verb.imp_p} | ${w.verb.pp} | ${w.verb.aux}</div>`;
    }
    html += `<button class="we-remove" data-idx="${i}" onclick="removeWord(${i})" title="Verwijderen">&times;</button>`;

    entry.innerHTML = html;
    list.appendChild(entry);
  }
}

function removeWord(idx) {
  const word = savedWords[idx];
  savedWords.splice(idx, 1);
  persistWords();
  renderWordList();

  if (word) {
    const lower = word.dutch.toLowerCase();
    const stillSaved = savedWords.some(w => w.dutch.toLowerCase() === lower);
    if (!stillSaved) {
      document.querySelectorAll('.word').forEach(w => {
        if (w.textContent.toLowerCase() === lower) w.classList.remove('saved');
      });
    }
  }
}

function clearAllWords() {
  if (savedWords.length === 0) return;
  savedWords = [];
  persistWords();
  renderWordList();
  document.querySelectorAll('.word.saved').forEach(w => w.classList.remove('saved'));
}

// ==========================================
// SENTENCE SELECTION TRANSLATION
// ==========================================
const sentenceBtn = document.getElementById('sentenceBtn');
const sentencePopup = document.getElementById('sentencePopup');

document.addEventListener('mouseup', () => {
  const sel = window.getSelection();
  const text = sel?.toString().trim();
  if (text && text.includes(' ') && text.length > 3) {
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    sentenceBtn.style.left = rect.left + 'px';
    sentenceBtn.style.top = (rect.top - 40) + 'px';
    sentenceBtn.style.display = 'block';
    sentenceBtn.dataset.text = text;
  } else {
    sentenceBtn.style.display = 'none';
  }
});

document.addEventListener('mousedown', (e) => {
  if (e.target !== sentenceBtn) {
    sentenceBtn.style.display = 'none';
  }
});

async function translateSelection() {
  const text = sentenceBtn.dataset.text;
  if (!text) return;
  sentenceBtn.style.display = 'none';

  document.getElementById('spOriginal').textContent = text;
  document.getElementById('spTranslation').textContent = 'Vertalen...';
  sentencePopup.style.display = 'block';

  try {
    const resp = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=nl|en`);
    const data = await resp.json();
    document.getElementById('spTranslation').textContent = data.responseData?.translatedText || 'Vertaling niet beschikbaar';
  } catch (e) {
    document.getElementById('spTranslation').textContent = 'Fout bij vertalen';
  }
}

function closeSentencePopup() {
  sentencePopup.style.display = 'none';
}

// ==========================================
// PDF EXPORT
// ==========================================
function exportPDF() {
  if (savedWords.length === 0) return;

  let verbRows = '';
  let wordRows = '';

  for (const w of savedWords) {
    if (w.verb) {
      verbRows += `<tr>
        <td style="font-weight:700;color:#2d4a3e">${w.dutch}</td>
        <td>${w.verb.inf}</td>
        <td>${w.english || w.verb.en}</td>
        <td>${w.verb.imp_s}</td>
        <td>${w.verb.imp_p}</td>
        <td>${w.verb.pp}</td>
        <td>${w.verb.aux}</td>
        <td>${w.verb.pattern}</td>
      </tr>`;
    } else {
      wordRows += `<tr>
        <td style="font-weight:700;color:#2d4a3e">${w.dutch}</td>
        <td>${w.english || ''}</td>
      </tr>`;
    }
  }

  const css = `
      body { font-family: 'Lora', Georgia, serif; max-width: 900px; margin: 0 auto; padding: 40px 20px; color: #1a1a1a; }
      h1 { font-family: 'Playfair Display', serif; font-size: 28px; color: #2d4a3e; margin-bottom: 4px; letter-spacing: 3px; }
      .source { font-size: 11px; color: #8a7e6d; margin-bottom: 24px; word-break: break-all; }
      .divider { height: 3px; background: linear-gradient(90deg, #2d4a3e, #c4a35a, #8b3a3a); margin: 16px 0 24px; border-radius: 2px; }
      h2 { font-family: 'Playfair Display', serif; font-size: 18px; color: #2d4a3e; margin: 28px 0 12px; padding-bottom: 6px; border-bottom: 2px solid #c4a35a; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px; }
      th { background: #2d4a3e; color: #f0e6d3; padding: 10px 12px; text-align: left; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; font-family: 'Playfair Display', serif; }
      td { padding: 8px 12px; border-bottom: 1px solid #e0d6c3; }
      tr:nth-child(even) { background: #f8f4ed; }
      .footer { margin-top: 40px; text-align: center; font-size: 11px; color: #8a7e6d; font-style: italic; padding-top: 16px; border-top: 1px solid #e0d6c3; }
      @media print { body { padding: 20px; } }
    `;
  const body = `
    <h1>WOORDENLIJST</h1>
    ${currentArticleTitle ? '<p style="font-size:15px;color:#2d4a3e;margin-bottom:4px;font-weight:600">' + currentArticleTitle + '</p>' : ''}
    ${currentArticleUrl ? '<p class="source">' + currentArticleUrl + '</p>' : ''}
    <div class="divider"></div>

    ${wordRows ? `<h2>Woorden</h2>
    <table><thead><tr><th>Nederlands</th><th>Engels</th></tr></thead>
    <tbody>${wordRows}</tbody></table>` : ''}

    ${verbRows ? `<h2>Werkwoorden</h2>
    <table><thead><tr><th>Gevonden</th><th>Infinitief</th><th>Engels</th><th>Imp. (ik)</th><th>Imp. (wij)</th><th>V.D.</th><th>Hulpww.</th><th>Patroon</th></tr></thead>
    <tbody>${verbRows}</tbody></table>` : ''}

    <div class="footer">\u201CThe words rearrange themselves when you are not looking.\u201D<br>Gegenereerd door TEKSTLEZER \u2014 DUTCHMAXXING</div>
  `;
  openPrintDoc('Woordenlijst \u2014 ' + (currentArticleTitle || 'Tekstlezer'), body, {
    css: css, accent: '#2d4a3e',
    head: '<link href="/assets/fonts/google/playfair-display_lora-b9047d.css" rel="stylesheet">',
  });
}

// ==========================================
// INIT
// ==========================================
renderWordList();
updateStats();
// Verb forms come from the app's full verb list (data/verbs.json).
loadData(['VERBS']).then(buildVerbMap).catch(showDataError);

document.getElementById('urlInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') fetchArticle();
});
