// Vocabulaire > Woordenschat per niveau & thema (checklist per theme).

// ===== Vocabulaire: woordenschat per niveau & thema (met afvink-voortgang) =====
let VT_VOCAB = null, VT_LOADED = false;
let VT_DONE = vtLoad();
const VT_OPEN = new Set();
const VT_THEMES = [
  {tags:['gevoel','emotie'],             label:'Gevoel & emotie'},
  {tags:['karakter'],                    label:'Karakter & persoonlijkheid'},
  {tags:['communicatie','taal'],         label:'Communicatie & taal'},
  {tags:['werk','onderwijs'],            label:'Werk & onderwijs'},
  {tags:['geld'],                        label:'Geld'},
  {tags:['politiek','samenleving','maatschappij'], label:'Politiek & samenleving'},
  {tags:['cultuur'],                     label:'Cultuur'},
  {tags:['gezondheid','lichaam'],        label:'Gezondheid & lichaam'},
  {tags:['verkeer','reizen','beweging'], label:'Verkeer, reizen & beweging'},
  {tags:['mensen'],                      label:'Mensen & relaties'},
  {tags:['verandering','doel'],          label:'Verandering & doel'},
  {tags:['beeldspraak','idioom'],        label:'Beeldspraak & idioom'},
  {tags:['dagelijks'],                   label:'Dagelijks leven'}
];
const VT_OVERIG = 'Algemeen';
const VT_ORDER = VT_THEMES.map(t => t.label).concat(VT_OVERIG);
const VT_LVLS = ['B1','B2','C1'];
const VT_CHUNK = 20;
function vtLoad(){ return store.get('vocabThemesDone', {}); }
function vtSave(){ store.set('vocabThemesDone', VT_DONE); }
function vtDkey(l,t){ return l + '|' + t; }
function vtEsc(s){ return String(s).replace(/'/g, "\\'"); }
function vtShortEn(en){ return en ? en.split('/')[0].split(';')[0].split('(')[0].trim() : en; }
function vtThemeOf(w){ const t = w.tags || []; for (const th of VT_THEMES){ if (th.tags.some(x => t.includes(x))) return th.label; } return VT_OVERIG; }
// Levels follow corpus frequency (wordfreq Zipf of the headword): B1 = top ~3.000 words, B2 = ~3.000-8.000, C1 = rarer.
const VT_BANDS = {
  B1: '<b>B1</b>: de ongeveer 3.000 meest gebruikte woorden van het Nederlands.',
  B2: '<b>B2</b>: de woorden op plek ~3.000 tot ~8.000 in frequentie, plus alle woorden uit <b>Op Niveau</b>.',
  C1: '<b>C1</b>: minder frequente woorden (voorbij de top ~8.000).'
};
let VT_LEVEL = (() => { const l = store.get('vocabLevel', 'B1'); return VT_LVLS.includes(l) ? l : 'B1'; })();
function vtLevels(){ return [VT_LEVEL]; }
// B2 also includes every Op Niveau word (tag op-niveau*), whatever its frequency level.
function vtIsOpNiveau(w){ return (w.tags || []).some(t => t.indexOf('op-niveau') === 0); }
function vtInLevel(w, lvl){ return w.level === lvl || (lvl === 'B2' && vtIsOpNiveau(w)); }
function vtSetLevel(l){
  VT_LEVEL = VT_LVLS.includes(l) ? l : 'B1';
  store.set('vocabLevel', VT_LEVEL);
  vtSyncLevelUI();
  vtRender();
}
function vtSyncLevelUI(){
  document.querySelectorAll('.vt-lvl-btn').forEach(b => b.classList.toggle('active', b.dataset.level === VT_LEVEL));
  const band = document.getElementById('vtBand'); if (band) band.innerHTML = VT_BANDS[VT_LEVEL];
}
vtSyncLevelUI();
function initVocabThemas(){
  if (VT_LOADED){ vtRender(); return; }
  const area = document.getElementById('vtArea');
  if (area) area.innerHTML = '<div class="vt-empty">Woordenlijst laden...</div>';
  getVocab().then(v => { VT_VOCAB = v; VT_LOADED = true; vtRender(); })
    .catch(() => { if (area) area.innerHTML = '<div class="vt-empty">Kon de woordenlijst niet laden.</div>'; });
}
function vtRender(){
  if (!VT_VOCAB) return;
  const area = document.getElementById('vtArea'); if (!area) return;
  const levels = vtLevels();
  const qEl = document.getElementById('vtSearch');
  const q = (qEl ? qEl.value : '').toLowerCase().trim();
  if (!levels.length){ area.innerHTML = '<div class="vt-empty">Kies minstens één niveau.</div>'; vtUpdateProgress([]); return; }
  let html = ''; const keys = []; let totalWords = 0;
  levels.forEach(lvl => {
    let words = VT_VOCAB.filter(w => vtInLevel(w, lvl) && w.nl && w.en);
    const seen = new Set();
    words = words.filter(w => { const k = w.nl.trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    const groups = {};
    words.forEach(w => { const th = vtThemeOf(w); (groups[th] = groups[th] || []).push(w); });
    const themes = VT_ORDER.filter(t => groups[t] && groups[t].length);
    if (!themes.length) return;
    totalWords += words.length;
    html += '<div class="vt-lvl-head">' + lvl + ' <span style="font-family:\'Inter\',sans-serif;font-weight:400;font-size:14px;color:#666;">&middot; ' + words.length + ' woorden</span></div>';
    themes.forEach(th => {
      const all = groups[th].slice().sort((a,b) => a.nl.localeCompare(b.nl, 'nl'));
      const chunks = [];
      for (let i = 0; i < all.length; i += VT_CHUNK) chunks.push(all.slice(i, i + VT_CHUNK));
      const multi = chunks.length > 1;
      chunks.forEach((arr, ci) => {
        const tid = multi ? (th + ' #' + (ci + 1)) : th;
        const k = vtDkey(lvl, tid); keys.push(k);
        const isDone = !!VT_DONE[k];
        let hits = 0;
        const rows = arr.map(w => {
          const match = q && (w.nl.toLowerCase().includes(q) || (w.en||'').toLowerCase().includes(q));
          if (match) hits++;
          const fm = (w.tags||[]).includes('formeel') ? ' <span class="fm">(formeel)</span>' : '';
          return '<div class="vt-w' + (match?' hit':'') + '"><b>' + w.nl + '</b> &ndash; <span class="en">' + vtShortEn(w.en) + '</span>' + fm + '</div>';
        }).join('');
        if (q && !hits) return;
        const open = VT_OPEN.has(k) || (q && hits);
        const lbl = vtEsc(tid);
        const part = multi ? ' <span class="vt-part">deel ' + (ci + 1) + '/' + chunks.length + '</span>' : '';
        html += '<div class="vt-theme' + (isDone?' done':'') + (open?' open':'') + '">'
          + '<div class="vt-thead">'
          + '<input type="checkbox" class="vt-chk" ' + (isDone?'checked':'') + ' onclick="event.stopPropagation()" onchange="vtToggleDone(\'' + lvl + '\',\'' + lbl + '\')">'
          + '<span class="vt-ttl" onclick="vtToggleOpen(\'' + lvl + '\',\'' + lbl + '\')">' + th + part + '</span>'
          + '<span class="vt-meta">' + arr.length + ' woorden' + ((q&&hits) ? (' &middot; ' + hits + ' match') : '') + '</span>'
          + '<span class="vt-chev" onclick="vtToggleOpen(\'' + lvl + '\',\'' + lbl + '\')">&#9656;</span>'
          + '</div>'
          + '<div class="vt-body"><div class="vt-words">' + rows + '</div></div>'
          + '</div>';
      });
    });
  });
  area.innerHTML = html || '<div class="vt-empty">Geen woorden gevonden.</div>';
  vtUpdateProgress(keys, totalWords);
}
function vtUpdateProgress(keys, totalWords){
  const total = keys.length, d = keys.filter(k => VT_DONE[k]).length, pct = total ? Math.round(d/total*100) : 0;
  const bar = document.getElementById('vtBar'); if (bar) bar.style.width = pct + '%';
  const txt = document.getElementById('vtBarTxt');
  const wc = totalWords ? (" · " + totalWords + " woorden in totaal") : "";
  if (txt) txt.textContent = (total ? (d + " van de " + total + " thema's afgevinkt (" + pct + "%)") : "Vink thema's af die je kent.") + wc;
}
function vtToggleDone(l,t){ const k = vtDkey(l,t); if (VT_DONE[k]) delete VT_DONE[k]; else { VT_DONE[k] = 1; VT_OPEN.delete(k); } vtSave(); vtRender(); }
function vtToggleOpen(l,t){ const k = vtDkey(l,t); if (VT_OPEN.has(k)) VT_OPEN.delete(k); else VT_OPEN.add(k); vtRender(); }
function vtResetDone(){ if (confirm("Alle afgevinkte thema's wissen?")){ VT_DONE = {}; vtSave(); vtRender(); } }
function vtPrint(){
  if (!VT_VOCAB){ alert('Woordenlijst is nog niet geladen.'); return; }
  const levels = vtLevels();
  if (!levels.length){ alert('Kies minstens één niveau om te printen.'); return; }
  const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  let body = '';
  let grand = 0;
  levels.forEach(lvl => {
    let words = VT_VOCAB.filter(w => vtInLevel(w, lvl) && w.nl && w.en);
    const seen = new Set();
    words = words.filter(w => { const k = w.nl.trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    const groups = {};
    words.forEach(w => { const th = vtThemeOf(w); (groups[th] = groups[th] || []).push(w); });
    const themes = VT_ORDER.filter(t => groups[t] && groups[t].length);
    if (!themes.length) return;
    grand += words.length;
    const firstLvl = body === '';
    body += '<h2 class="lvl' + (firstLvl ? ' first' : '') + '">' + lvl + ' <span class="cnt">' + words.length + ' woorden</span></h2>';
    themes.forEach(th => {
      const all = groups[th].slice().sort((a,b) => a.nl.localeCompare(b.nl, 'nl'));
      const chunks = [];
      for (let i = 0; i < all.length; i += VT_CHUNK) chunks.push(all.slice(i, i + VT_CHUNK));
      const multi = chunks.length > 1;
      chunks.forEach((arr, ci) => {
        const part = multi ? ' <span class="part">deel ' + (ci+1) + '/' + chunks.length + '</span>' : '';
        body += '<div class="blk"><h3>' + esc(th) + part + ' <span class="cnt">' + arr.length + '</span></h3><ul>';
        arr.forEach(w => {
          const fm = (w.tags||[]).includes('formeel') ? ' <i>(formeel)</i>' : '';
          body += '<li><b>' + esc(w.nl) + '</b> &ndash; ' + esc(vtShortEn(w.en)) + fm + '</li>';
        });
        body += '</ul></div>';
      });
    });
  });
  const css = ''
    + '*{box-sizing:border-box;} body{font-family:Georgia,serif;color:#111;margin:24px;line-height:1.35;}'
    + 'h1{font-family:Arial,sans-serif;font-size:20px;margin:0 0 4px;} .sub{font-family:Arial,sans-serif;font-size:12px;color:#555;margin:0 0 16px;}'
    + 'h2.lvl{font-family:Arial,sans-serif;font-size:16px;border-bottom:2px solid #000;padding-bottom:3px;margin:20px 0 10px;break-after:avoid;break-before:page;}'
    + 'h2.lvl.first{break-before:auto;}'
    + '.blk{break-inside:avoid;margin-bottom:10px;} h3{font-family:Arial,sans-serif;font-size:12.5px;margin:0 0 4px;border-bottom:1px solid #999;padding-bottom:2px;}'
    + '.cnt{font-weight:400;font-size:11px;color:#777;} .part{font-size:11px;color:#c0392b;font-weight:700;}'
    + 'ul{columns:3;column-gap:18px;list-style:none;margin:0;padding:0;font-size:11.5px;}'
    + 'li{break-inside:avoid;padding:1px 0;border-bottom:1px dotted #ddd;} li i{color:#777;font-size:10px;}'
    + '.toolbar{font-family:Arial,sans-serif;margin-bottom:14px;} .toolbar button{font-size:13px;padding:7px 14px;cursor:pointer;}'
    + '@media print{.toolbar{display:none;} body{margin:0;} ul{columns:3;}} @media(max-width:700px){ul{columns:2;}}';
  const html = ''
    + '<div class="toolbar"><button onclick="window.print()">Print / opslaan als PDF</button></div>'
    + '<h1>Woordenschat per niveau &amp; thema</h1>'
    + '<p class="sub">Niveaus: ' + levels.join(', ') + ' &middot; ' + grand + ' woorden in totaal</p>'
    + body;
  openPrintDoc('Woordenschat per niveau & thema', html, { css: css, button: false });
}
