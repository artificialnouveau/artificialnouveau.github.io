// Spiekbriefjes reference tabs: phrases, voorzetsel zoeker (+ quiz), de/het,
// static cheatsheet links, grammar cards and the global spiekbriefjes search.

// ==========================================
// TAB 9: UITDRUKKINGEN (PHRASES)
// ==========================================

const PHRASE_CAT_LABELS = {
  opinion: 'Mening', conversation: 'Gesprek', connectors: 'Voegwoorden',
  time: 'Tijd', emotion: 'Emotie', argument: 'Argumentatie',
  formal: 'Formeel', idiom: 'Spreekwoorden'
};

let phrasesCat = 'all';

function initPhrases() {
  renderPhrases();
}

function switchPhrasesCat(cat) {
  phrasesCat = cat;
  document.querySelectorAll('.phrases-cat-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.phrases-cat-btn[data-pcat="'+cat+'"]').classList.add('active');
  renderPhrases();
}

function renderPhrases() {
  const search = (document.getElementById('phrasesSearch')?.value || '').toLowerCase();
  let items = PHRASES;
  if (phrasesCat !== 'all') items = items.filter(p => p.cat === phrasesCat);
  if (search) items = items.filter(p => p.nl.toLowerCase().includes(search) || p.en.toLowerCase().includes(search));

  document.getElementById('phrasesList').innerHTML = items.map(p =>
    '<div class="phrase-card" data-cat="' + p.cat + '">'
    + '<span class="phrase-cat-label">' + (PHRASE_CAT_LABELS[p.cat] || p.cat) + '</span>'
    + '<div class="phrase-nl">' + p.nl + '</div>'
    + '<div class="phrase-en">' + p.en + '</div>'
    + '<div class="phrase-example">' + (p.example || '') + '</div>'
    + '<div class="phrase-example-en">' + (p.example_en || '') + '</div>'
    + '</div>'
  ).join('') || '<div style="padding:20px;text-align:center;color:#999;">Geen uitdrukkingen gevonden</div>';
}

function exportPhrases() {
  let rows = '';
  const cats = [...new Set(PHRASES.map(p => p.cat))];
  cats.forEach(cat => {
    const items = PHRASES.filter(p => p.cat === cat);
    rows += '<h2 style="color:var(--mondrian-blue);text-transform:uppercase;">' + (PHRASE_CAT_LABELS[cat] || cat) + ' (' + items.length + ')</h2>';
    rows += '<table><thead><tr><th>Nederlands</th><th>Engels</th><th>Voorbeeld</th></tr></thead><tbody>';
    items.forEach(p => {
      rows += '<tr><td><strong>' + p.nl + '</strong></td><td>' + p.en + '</td><td style="font-style:italic;color:#666;font-size:11px;">' + p.example + '</td></tr>';
    });
    rows += '</tbody></table>';
  });
  rows += '<div class="tip">Totaal: ' + PHRASES.length + ' uitdrukkingen</div>';
  generatePDFContent('Uitdrukkingen & Voegwoorden', rows);
}

// ==========================================
// TAB 10: GRAMMATICA
// ==========================================

const GRAMMAR_CAT_LABELS = {
  fouten: 'Veelgemaakte Fouten',
  verbs: 'Werkwoorden', spelling: 'Spelling', articles: 'De / Het',
  wordorder: 'Woordvolgorde', pronouns: 'Voornaamwoorden',
  zinsbouw: 'Zinsbouw', woordjes: 'Kleine Woordjes', woordvorming: 'Woordvorming'
};

// ===== VOORZETSEL ZOEKER =====
const WAAR_MAP = {
  in:'waarin', op:'waarop', met:'waarmee', van:'waarvan', over:'waarover',
  voor:'waarvoor', aan:'waaraan', naar:'waarnaar', uit:'waaruit',
  tegen:'waartegen', tot:'waartoe', bij:'waarbij', om:'waarom',
  onder:'waaronder', tussen:'waartussen', door:'waardoor', achter:'waarachter',
  langs:'waarlangs', naast:'waarnaast', boven:'waarboven'
};

function initPrepZoeker() {
  const input = document.getElementById('prepSearchInput');
  if (input) { input.focus(); searchPreps(); }
}

function switchPrepMode(mode) {
  document.getElementById('prepModeSearch').classList.toggle('active', mode === 'search');
  document.getElementById('prepModeQuiz').classList.toggle('active', mode === 'quiz');
  document.getElementById('prepSearchMode').style.display = mode === 'search' ? 'block' : 'none';
  document.getElementById('prepQuizMode').style.display = mode === 'quiz' ? 'block' : 'none';
  if (mode === 'quiz') startPrepQuiz();
}

function searchPreps() {
  const q = (document.getElementById('prepSearchInput').value || '').trim().toLowerCase();
  const out = document.getElementById('prepSearchResults');
  if (!q) { out.innerHTML = '<div style="color:#999;text-align:center;padding:20px;">Typ een werkwoord of bijvoeglijk naamwoord om te zoeken...</div>'; return; }
  const matches = PREPOSITION_VERBS.filter(p => {
    const hay = (p.phrase + ' ' + p.en + ' ' + p.prep).toLowerCase();
    return hay.includes(q);
  });
  if (matches.length === 0) {
    out.innerHTML = '<div style="color:#999;text-align:center;padding:20px;">Geen resultaten voor "<strong>' + q + '</strong>". Probeer een ander woord.</div>';
    return;
  }
  out.innerHTML = matches.slice(0, 20).map(p => {
    const waar = WAAR_MAP[p.prep];
    const prepColor = ['op','aan','in'].includes(p.prep) ? 'var(--mondrian-red)' : ['met','van','over'].includes(p.prep) ? 'var(--mondrian-blue)' : ['voor','naar','om'].includes(p.prep) ? 'var(--green)' : '#333';
    let html = '<div class="prep-result-card">'
      + '<div class="prep-result-phrase">' + p.phrase + '</div>'
      + '<div class="prep-result-en">' + p.en + '</div>'
      + '<span class="prep-result-prep" style="color:' + prepColor + ';border-color:' + prepColor + ';">' + p.prep.toUpperCase() + '</span>';
    if (waar) {
      html += '<div class="prep-result-waar"><strong>Ding/zaak:</strong> ' + waar + ' → <em>' + waar.charAt(0).toUpperCase() + waar.slice(1) + '</em> ... ?</div>';
    }
    html += '<div class="prep-result-wie"><strong>Persoon:</strong> ' + p.prep + ' wie → <em>' + p.prep.charAt(0).toUpperCase() + p.prep.slice(1) + ' wie</em> ... ?</div>';
    if (p.example) {
      html += '<div class="prep-result-example"><strong>Voorbeeld:</strong> ' + p.example + '</div>';
    }
    html += '</div>';
    return html;
  }).join('');
  if (matches.length > 20) out.innerHTML += '<div style="color:#999;text-align:center;padding:10px;">... en nog ' + (matches.length - 20) + ' meer</div>';
}

// Quiz data: mix of fixed preps, waar+prep, prep+wie
const PREP_QUIZ_BANK = [];
function buildPrepQuizBank() {
  if (PREP_QUIZ_BANK.length > 0) return;
  // Type 1: fixed preposition fill-in
  PREPOSITION_VERBS.forEach(p => {
    if (!p.example) return;
    PREP_QUIZ_BANK.push({
      type: 'fixed',
      sentence: p.example.replace(new RegExp('\\b' + p.prep + '\\b', 'i'), '___'),
      answer: p.prep,
      phrase: p.phrase,
      en: p.en,
      distractors: getDistractors(p.prep)
    });
  });
  // Type 2: waar + prep questions
  const waarExamples = [
    { sentence: '___ wacht je?', answer: 'waarop', prep: 'op', context: 'wachten op (ding)' },
    { sentence: '___ ben je bang?', answer: 'waarvoor', prep: 'voor', context: 'bang zijn voor (ding)' },
    { sentence: '___ droom je?', answer: 'waarvan', prep: 'van', context: 'dromen van (ding)' },
    { sentence: '___ denk je?', answer: 'waaraan', prep: 'aan', context: 'denken aan (ding)' },
    { sentence: '___ praat je?', answer: 'waarover', prep: 'over', context: 'praten over (ding)' },
    { sentence: '___ ben je bezig?', answer: 'waarmee', prep: 'met', context: 'bezig zijn met (ding)' },
    { sentence: '___ geloof je?', answer: 'waarin', prep: 'in', context: 'geloven in (ding)' },
    { sentence: '___ luister je?', answer: 'waarnaar', prep: 'naar', context: 'luisteren naar (ding)' },
    { sentence: '___ lach je?', answer: 'waarom', prep: 'om', context: 'lachen om (ding)' },
    { sentence: '___ vecht je?', answer: 'waartegen', prep: 'tegen', context: 'vechten tegen (ding)' },
    { sentence: '___ leidt dit?', answer: 'waartoe', prep: 'tot', context: 'leiden tot (ding)' },
    { sentence: '___ hoort dit?', answer: 'waarbij', prep: 'bij', context: 'horen bij (ding)' },
    { sentence: '___ bestaat het team?', answer: 'waaruit', prep: 'uit', context: 'bestaan uit (ding)' },
    { sentence: 'Het huis ___ ik woon, is oud.', answer: 'waarin', prep: 'in', context: 'wonen in → waarin (relatieve bijzin)' },
    { sentence: 'De stoel ___ je zit, is kapot.', answer: 'waarop', prep: 'op', context: 'zitten op → waarop (relatieve bijzin)' },
    { sentence: 'De pen ___ ik schrijf, is blauw.', answer: 'waarmee', prep: 'met', context: 'schrijven met → waarmee (relatieve bijzin)' },
    { sentence: 'Het onderwerp ___ we praten, is moeilijk.', answer: 'waarover', prep: 'over', context: 'praten over → waarover (relatieve bijzin)' },
    { sentence: 'Het doel ___ ik werk, is belangrijk.', answer: 'waarvoor', prep: 'voor', context: 'werken voor → waarvoor (relatieve bijzin)' },
    { sentence: 'De tafel ___ we zitten, is groot.', answer: 'waaraan', prep: 'aan', context: 'zitten aan → waaraan (relatieve bijzin)' },
    { sentence: 'De film ___ ik kijk, is spannend.', answer: 'waarnaar', prep: 'naar', context: 'kijken naar → waarnaar (relatieve bijzin)' },
    { sentence: 'Het glas ___ ik drink, is vuil.', answer: 'waaruit', prep: 'uit', context: 'drinken uit → waaruit (relatieve bijzin)' },
    { sentence: 'Het beleid ___ ze protesteren, is oneerlijk.', answer: 'waartegen', prep: 'tegen', context: 'protesteren tegen → waartegen (relatieve bijzin)' },
    { sentence: 'De club ___ ik zit, is leuk.', answer: 'waarbij', prep: 'bij', context: 'zitten bij → waarbij (relatieve bijzin)' },
  ];
  waarExamples.forEach(e => {
    const allWaar = Object.values(WAAR_MAP);
    const dists = shuffle(allWaar.filter(w => w !== e.answer)).slice(0, 3);
    PREP_QUIZ_BANK.push({ type: 'waar', sentence: e.sentence, answer: e.answer, phrase: e.context, en: '', distractors: dists });
  });
  // Type 3: prep + wie questions
  const wieExamples = [
    { sentence: '___ praat je? (persoon)', answer: 'met wie', prep: 'met', context: 'praten met (persoon)' },
    { sentence: '___ wacht je? (persoon)', answer: 'op wie', prep: 'op', context: 'wachten op (persoon)' },
    { sentence: '___ hou je? (persoon)', answer: 'van wie', prep: 'van', context: 'houden van (persoon)' },
    { sentence: '___ werk je? (persoon)', answer: 'voor wie', prep: 'voor', context: 'werken voor (persoon)' },
    { sentence: '___ denk je? (persoon)', answer: 'aan wie', prep: 'aan', context: 'denken aan (persoon)' },
    { sentence: '___ luister je? (persoon)', answer: 'naar wie', prep: 'naar', context: 'luisteren naar (persoon)' },
    { sentence: '___ logeer je? (persoon)', answer: 'bij wie', prep: 'bij', context: 'logeren bij (persoon)' },
    { sentence: '___ geef je? (persoon)', answer: 'om wie', prep: 'om', context: 'geven om (persoon)' },
    { sentence: '___ zei je dat? (persoon)', answer: 'tegen wie', prep: 'tegen', context: 'zeggen tegen (persoon)' },
    { sentence: '___ heb je het gevraagd? (persoon)', answer: 'aan wie', prep: 'aan', context: 'vragen aan (persoon)' },
    { sentence: 'De man ___ ik praat, is mijn docent.', answer: 'met wie', prep: 'met', context: 'praten met → met wie (persoon, relatieve bijzin)' },
    { sentence: 'De vrouw ___ ik werk, is streng.', answer: 'voor wie', prep: 'voor', context: 'werken voor → voor wie (persoon, relatieve bijzin)' },
    { sentence: 'De vriend ___ ik wacht, is te laat.', answer: 'op wie', prep: 'op', context: 'wachten op → op wie (persoon, relatieve bijzin)' },
    { sentence: 'De collega ___ ik het heb gevraagd, wist het niet.', answer: 'aan wie', prep: 'aan', context: 'vragen aan → aan wie (persoon, relatieve bijzin)' },
    { sentence: 'De schrijver ___ we praten, is beroemd.', answer: 'over wie', prep: 'over', context: 'praten over → over wie (persoon, relatieve bijzin)' },
    { sentence: 'De vriend ___ ik logeer, woont in Utrecht.', answer: 'bij wie', prep: 'bij', context: 'logeren bij → bij wie (persoon, relatieve bijzin)' },
    { sentence: 'De docent ___ ik luister, is geduldig.', answer: 'naar wie', prep: 'naar', context: 'luisteren naar → naar wie (persoon, relatieve bijzin)' },
  ];
  const allWie = ['met wie','op wie','van wie','voor wie','aan wie','naar wie','bij wie','om wie','tegen wie','over wie'];
  wieExamples.forEach(e => {
    const dists = shuffle(allWie.filter(w => w !== e.answer)).slice(0, 3);
    PREP_QUIZ_BANK.push({ type: 'wie', sentence: e.sentence, answer: e.answer, phrase: e.context, en: '', distractors: dists });
  });
}

function getDistractors(correct) {
  const preps = ['op','van','aan','met','voor','over','in','naar','om','tegen','bij','uit','tot'];
  return shuffle(preps.filter(p => p !== correct)).slice(0, 3);
}

let prepQuizFilter = 'all';
let prepQuizCorrect = 0;
let prepQuizTotal = 0;
let prepQuizCurrent = null;

function setPrepQuizFilter(f) {
  document.querySelectorAll('.prepq-filter').forEach(b => b.classList.toggle('active', b.dataset.pqf === f));
  prepQuizFilter = f;
  prepQuizCorrect = 0;
  prepQuizTotal = 0;
  startPrepQuiz();
}

function startPrepQuiz() {
  buildPrepQuizBank();
  nextPrepQuestion();
}

function nextPrepQuestion() {
  let pool = PREP_QUIZ_BANK;
  if (prepQuizFilter !== 'all') pool = pool.filter(q => q.type === prepQuizFilter);
  if (pool.length === 0) return;
  prepQuizCurrent = pool[Math.floor(Math.random() * pool.length)];
  const q = prepQuizCurrent;
  const options = shuffle([q.answer, ...q.distractors]);
  const area = document.getElementById('prepQuizArea');
  const sentence = q.sentence.replace('___', '<span class="prepq-blank">?</span>');
  area.innerHTML = '<div class="prepq-sentence">' + sentence + '</div>'
    + '<div class="prepq-options">' + options.map(o =>
      '<button class="prepq-opt" onclick="checkPrepAnswer(this,\'' + o.replace(/'/g, "\\'") + '\')">' + o + '</button>'
    ).join('') + '</div>'
    + '<div id="prepQuizFeedback"></div>';
  updatePrepScore();
}

function checkPrepAnswer(btn, chosen) {
  const q = prepQuizCurrent;
  if (!q) return;
  const buttons = btn.parentElement.querySelectorAll('.prepq-opt');
  buttons.forEach(b => { b.disabled = true; b.style.cursor = 'default'; });
  prepQuizTotal++;
  const fb = document.getElementById('prepQuizFeedback');
  if (chosen === q.answer) {
    btn.classList.add('correct');
    prepQuizCorrect++;
    fb.innerHTML = '<div class="prepq-feedback" style="border-color:var(--green);background:#f0fff0;">'
      + '<strong style="color:var(--green);">Goed!</strong> '
      + (q.phrase ? '<br><span style="color:#555;">' + q.phrase + '</span>' : '')
      + '</div>';
  } else {
    btn.classList.add('wrong');
    buttons.forEach(b => { if (b.textContent === q.answer) b.classList.add('correct'); });
    fb.innerHTML = '<div class="prepq-feedback" style="border-color:var(--mondrian-red);background:#fff5f5;">'
      + '<strong style="color:var(--mondrian-red);">Helaas!</strong> Het juiste antwoord is <strong>' + q.answer + '</strong>.'
      + (q.phrase ? '<br><span style="color:#555;">' + q.phrase + '</span>' : '')
      + '</div>';
  }
  updatePrepScore();
  setTimeout(nextPrepQuestion, 2000);
}

function updatePrepScore() {
  const el = document.getElementById('prepQuizScore');
  if (prepQuizTotal === 0) { el.innerHTML = ''; return; }
  const pct = Math.round((prepQuizCorrect / prepQuizTotal) * 100);
  el.innerHTML = '<strong>' + prepQuizCorrect + '</strong> / ' + prepQuizTotal + ' goed (' + pct + '%)';
}

// ===== DE OF HET? =====
const HET_WORDS = new Set([
  // Household & objects
  'huis','bed','boek','raam','glas','mes','bord','kopje','ding','pak','slot','rek','vak','schap',
  'dak','bad','scherm','toetsenbord','apparaat','fornuis','gordijn','kleed','kussen','laken',
  'matras','meubel','meubelstuk','plafond','tapijt','schilderij','behang',
  // Body & nature
  'been','bot','gezicht','haar','hart','hoofd','lichaam','oog','oor','bloed','kind','meisje',
  'dier','paard','schaap','varken','konijn','beest','insect','ei','nest','bos','blad','gras',
  'strand','meer','water','weer','ijs','vuur','licht','zand','land','eiland','dal','moeras',
  'landschap','gebergte','klimaat','seizoen','onweer',
  // Food & drink
  'eten','drinken','brood','fruit','vlees','gebak','ontbijt','diner','gerecht','menu','recept',
  'bier','sap','dessert','broodje','koekje','snoepje','ijsje',
  // Abstract & concepts
  'geluk','gevoel','idee','leven','moment','probleem','recht','systeem','verschil','voordeel',
  'nadeel','begin','einde','doel','effect','feit','geduld','geheel','geloof','gemak','genie',
  'gevolg','gevaar','gezag','kwaad','middel','nut','offer','plan','proces','project','punt',
  'resultaat','risico','succes','talent','verlies','vermogen','verslag','vertrouwen','voorstel',
  'woord','antwoord','begrip','belang','beleid','beroep','besluit','bestaan','bestuur','bewijs',
  'bezit','bewustzijn','conflict','contact','debat','detail','diploma','document','drama',
  'element','evenement','examen','voorbeeld','gebruik','gebied','gebouw','gedrag','geheugen',
  'geheim','genot','gesprek','geweld','gewicht','gezin','huishouden','initiatief','inkomen',
  'instituut','instrument','internet','interview','kapitaal','karakter','klimaat','kompas',
  'lichaam','materiaal','medium','milieu','netwerk','niveau','object','onderwerp','onderzoek',
  'ontwerp','oordeel','orgaan','overleg','patroon','percentage','plezier','potlood','principe',
  'product','profiel','programma','publiek','rapport','record','regime','scenario','signaal',
  'slachtoffer','spel','station','stelsel','stuk','symbool','terrein','thema','tijdschrift',
  'toerisme','toeval','toneel','transport','type','uitzicht','uniform','verband','verbod',
  'verdrag','verhaal','verkeer','verleden','verlof','vermoeden','verschijnsel','vertrek',
  'verzet','visum','vliegtuig','voertuig','volkslied','voorbeeld','voorwerp','vraagstuk',
  'wapen','werk','werkwoord','zelfstandig','ziekenhuis',
  // -isme
  'racisme','socialisme','kapitalisme','feminisme','communisme','fascisme','liberalisme',
  'idealisme','materialisme','nationalisme','optimisme','pessimisme','populisme','realisme',
  'seksisme','terrorisme','toerisme','veganisme','alcoholisme','atheisme','egoisme',
  // -ment
  'moment','experiment','instrument','document','monument','argument','cement','compliment',
  'departement','element','fragment','fundament','gouvernement','medicament','ornament',
  'parlement','regiment','segment','sentiment','supplement','temperament','testament',
  // -sel
  'raadsel','baksel','deksel','mengsel','stinksels','voedsel','stelsel','knipsel','uitsel',
  'verzinsel','aanhangsel','beginsel','overblijfsel',
  // -um
  'museum','centrum','datum','forum','gymnasium','laboratorium','maximum','medium','minimum',
  'podium','stadium','studium','album','aquarium','curriculum','delirium','referendum',
  'symposium','ultimatum','visum',
  // Verkleinwoorden (-je, -tje, -pje, -etje)
  'mannetje','vrouwtje','hondje','katje','huisje','bloempje','boompje','biertje','wijntje',
  'hapje','stukje','beetje','dingetje','zonnetje','kindje','plekje','maatje','telefoontje',
  'appje','berichtje','briefje','flesje','potje','tasje','kaartje','plaatje','blaadjes',
  // Places & buildings
  'gebouw','kantoor','station','paleis','kasteel','hotel','restaurant','café','toilet',
  'ziekenhuis','postkantoor','warenhuis','stadion','theater','concertgebouw',
  // Transport
  'vliegtuig','voertuig','schip','busje','treinstel',
  // Tech & media
  'internet','scherm','toestel','kanaal','netwerk','platform','portaal',
  // Time & measures
  'jaar','uur','weekend','kwartaal','decennium','tijdperk','halfjaar','etmaal',
  // Education & work
  'bedrijf','kantoor','salaris','contract','formulier','certificaat','portfolio',
  // Government & law
  'parlement','kabinet','ministerie','leger','regiment','regiment','verdrag',
  // Sports & games
  'voetbal','tennis','hockey','basketbal','schaak','kaartspel',
  // Music & art
  'concert','schilderij','portret','standbeeld','lied','nummer','orkest',
  // Clothing
  'pak','overhemd','shirt','vest','kostuum',
  // Geography
  'noorden','zuiden','oosten','westen','continent','werelddeel',
  // Languages (as nouns)
  'nederlands','engels','frans','duits','spaans','italiaans','arabisch','chinees','japans',
  // Other common het-words
  'geld','lot','feest','beeld','slot','plein','staal','goud','zilver','koper','stof','gas',
  'papier','plastic','rubber','beton','hout','ijzer','leer','lood','marmer','porselein',
  'asfalt','katoen','linnen','satijn','suede','fluweel','zijde',
  'percentage','exemplaar','paar','stel','team','bedrag','cijfer','nummer','adres','recept',
  'ticket','paspoort','rijbewijs','abonnement','pakket'
]);

function initDeHet() {
  const input = document.getElementById('dehetInput');
  if (input) input.focus();
}

function lookupDeHet() {
  const input = document.getElementById('dehetInput');
  const result = document.getElementById('dehetResult');
  if (!input || !result) return;
  let word = input.value.trim().toLowerCase();
  if (!word) { result.innerHTML = ''; return; }
  // Strip leading de/het/een
  word = word.replace(/^(de|het|een)\s+/, '');
  if (!word) { result.innerHTML = ''; return; }

  // Check diminutive pattern (-je, -tje, -pje, -etje, -kje)
  const isDiminutive = /(?:t?je|pje|etje|kje)s?$/.test(word);
  // Check suffix patterns
  const isIsme = /isme$/.test(word);
  const isMent = /ment$/.test(word);
  const isSel = /sel$/.test(word);
  const isUm = /um$/.test(word);
  // de-word suffixes
  const isIe = /[^t]ie$/.test(word);
  const isIj = /ij$/.test(word);
  const isHeid = /heid$/.test(word);
  const isTeit = /teit$/.test(word);
  const isIng = /ing$/.test(word);
  const isTie = /tie$/.test(word);
  const isSie = /sie$/.test(word);
  const isSchap = /schap$/.test(word);
  const isTe = /te$/.test(word) && word.length > 3;

  let article = null;
  let confidence = '';
  let rule = '';

  if (HET_WORDS.has(word)) {
    article = 'het';
    confidence = 'high';
    rule = 'Dit woord staat in het woordenboek als <strong>het</strong>-woord.';
  } else if (isDiminutive) {
    article = 'het';
    confidence = 'high';
    rule = 'Verkleinwoorden (<strong>-je, -tje, -pje, -etje</strong>) zijn altijd <strong>het</strong>-woorden.';
  } else if (isIsme) {
    article = 'het';
    confidence = 'high';
    rule = 'Woorden op <strong>-isme</strong> zijn bijna altijd <strong>het</strong>-woorden.';
  } else if (isMent) {
    article = 'het';
    confidence = 'high';
    rule = 'Woorden op <strong>-ment</strong> zijn bijna altijd <strong>het</strong>-woorden.';
  } else if (isSel) {
    article = 'het';
    confidence = 'medium';
    rule = 'Woorden op <strong>-sel</strong> zijn meestal <strong>het</strong>-woorden.';
  } else if (isUm) {
    article = 'het';
    confidence = 'high';
    rule = 'Woorden op <strong>-um</strong> zijn bijna altijd <strong>het</strong>-woorden.';
  } else if (isHeid || isTeit) {
    article = 'de';
    confidence = 'high';
    rule = 'Woorden op <strong>-heid / -teit</strong> zijn altijd <strong>de</strong>-woorden.';
  } else if (isIng) {
    article = 'de';
    confidence = 'high';
    rule = 'Woorden op <strong>-ing</strong> zijn altijd <strong>de</strong>-woorden.';
  } else if (isTie) {
    article = 'de';
    confidence = 'high';
    rule = 'Woorden op <strong>-tie</strong> zijn bijna altijd <strong>de</strong>-woorden.';
  } else if (isSie) {
    article = 'de';
    confidence = 'high';
    rule = 'Woorden op <strong>-sie</strong> zijn bijna altijd <strong>de</strong>-woorden.';
  } else if (isSchap) {
    article = 'de';
    confidence = 'high';
    rule = 'Woorden op <strong>-schap</strong> zijn bijna altijd <strong>de</strong>-woorden.';
  } else if (isIj) {
    article = 'de';
    confidence = 'high';
    rule = 'Woorden op <strong>-ij</strong> zijn bijna altijd <strong>de</strong>-woorden.';
  } else if (isIe && !isTie && !isSie) {
    article = 'de';
    confidence = 'medium';
    rule = 'Woorden op <strong>-ie</strong> zijn meestal <strong>de</strong>-woorden.';
  } else {
    article = 'de';
    confidence = 'low';
    rule = 'Niet gevonden in de woordenlijst. Statistisch is ~2/3 van alle zelfstandige naamwoorden een <strong>de</strong>-woord, dus <strong>de</strong> is de veiligste gok — maar controleer het!';
  }

  const color = article === 'het' ? 'var(--mondrian-blue)' : 'var(--mondrian-red)';
  const confLabel = confidence === 'high' ? 'Zeker' : confidence === 'medium' ? 'Waarschijnlijk' : 'Beste gok';
  const confColor = confidence === 'high' ? 'var(--green)' : confidence === 'medium' ? 'var(--mondrian-yellow)' : '#999';

  result.innerHTML = '<div style="text-align:center;padding:20px;border:3px solid var(--mondrian-black);background:var(--mondrian-white);margin-top:8px;">'
    + '<div style="font-size:14px;color:#666;margin-bottom:4px;">' + confLabel + '</div>'
    + '<div style="font-family:Syne,sans-serif;font-size:clamp(32px,6vw,48px);font-weight:800;color:' + color + ';letter-spacing:2px;">'
    + article.toUpperCase() + ' ' + word
    + '</div>'
    + '<div style="margin-top:12px;font-size:13px;color:#555;line-height:1.6;max-width:400px;margin-left:auto;margin-right:auto;">' + rule + '</div>'
    + '<div style="margin-top:8px;display:inline-block;padding:3px 10px;border:2px solid ' + confColor + ';color:' + confColor + ';font-size:11px;font-weight:600;letter-spacing:0.5px;">'
    + (article === 'het' ? 'HET-WOORD' : 'DE-WOORD')
    + '</div>'
    + '</div>';
}

// Static page: cheatsheets/de-het-vuistregels.html
function exportDeHetRules() { openCheatsheet('de-het-vuistregels'); }

// Static page: cheatsheets/ultimate.html
function exportUltimateCheatsheet() { openCheatsheet('ultimate'); }

// Static page: cheatsheets/passief-er.html
function exportPassiefErCheatsheet() { openCheatsheet('passief-er'); }

// Static page: cheatsheets/conjuncties.html
function exportConjunctiesCheatsheet() { openCheatsheet('conjuncties'); }

// ===== Shared cheatsheet helpers (NT2 exam cheatsheets) =====

// Static page: cheatsheets/b1-grammatica.html
function exportB1GrammarCheatsheet() { openCheatsheet('b1-grammatica'); }

// Static page: cheatsheets/b1-zinnen.html
function exportB1PhrasesCheatsheet() { openCheatsheet('b1-zinnen'); }

// Static page: cheatsheets/b2-grammatica.html
function exportB2GrammarCheatsheet() { openCheatsheet('b2-grammatica'); }

// Static page: cheatsheets/b2-zinnen.html
function exportB2PhrasesCheatsheet() { openCheatsheet('b2-zinnen'); }

// Static page: cheatsheets/collocaties.html
function exportCollocatiesCheatsheet() { openCheatsheet('collocaties'); }

let grammarCat = 'all';

function initGrammar() {
  renderGrammarCards();
  renderGrammarDirectory();
}

const GRAMMAR_CAT_EN = {
  fouten: 'Common B1/B2 Mistakes',
  verbs: 'Verbs', spelling: 'Spelling', articles: 'Articles',
  wordorder: 'Word Order', zinsbouw: 'Sentence Building',
  pronouns: 'Pronouns', woordjes: 'Small Words (er, prepositions)',
  woordvorming: 'Word Building'
};

function renderGrammarDirectory() {
  const catOrder = ['fouten','verbs','spelling','articles','wordorder','zinsbouw','pronouns','woordjes','woordvorming'];
  const body = document.getElementById('grammarDirBody');
  let html = '';
  catOrder.forEach(cat => {
    const cards = GRAMMAR_RULES.filter(r => r.cat === cat);
    if (!cards.length) return;
    html += '<div class="grammar-dir-section">'
      + '<div class="grammar-dir-section-title">' + (GRAMMAR_CAT_LABELS[cat] || cat)
      + ' <span style="font-weight:400;text-transform:none;font-size:10px;color:#888;">(' + (GRAMMAR_CAT_EN[cat] || '') + ')</span></div>';
    cards.forEach(r => {
      html += '<a class="grammar-dir-link" onclick="jumpToGrammarCard(\'' + r.id + '\',\'' + r.cat + '\')">'
        + r.title + ' <span style="color:#aaa;font-size:10px;">— ' + r.subtitle + '</span></a>';
    });
    html += '</div>';
  });
  body.innerHTML = html;
}

function toggleGrammarDir() {
  const body = document.getElementById('grammarDirBody');
  const arrow = document.getElementById('grammarDirArrow');
  body.classList.toggle('open');
  arrow.innerHTML = body.classList.contains('open') ? '&#9650;' : '&#9660;';
}

function jumpToGrammarCard(id, cat) {
  // Switch to the right category
  switchGrammarCat(cat);
  // Close directory
  document.getElementById('grammarDirBody').classList.remove('open');
  document.getElementById('grammarDirArrow').innerHTML = '&#9660;';
  // Find and scroll to the card
  setTimeout(() => {
    const cards = document.querySelectorAll('#grammarGrid .grammar-card');
    for (const card of cards) {
      if (card.querySelector('.grammar-card-title') &&
          card.querySelector('.grammar-card-title').textContent.trim() === GRAMMAR_RULES.find(r => r.id === id)?.title) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.style.outline = '4px solid var(--mondrian-red)';
        card.style.outlineOffset = '4px';
        setTimeout(() => { card.style.outline = ''; card.style.outlineOffset = ''; }, 2000);
        break;
      }
    }
  }, 100);
}

function switchGrammarCat(cat) {
  grammarCat = cat;
  document.querySelectorAll('.grammar-cat-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.grammar-cat-btn[data-gcat="'+cat+'"]').classList.add('active');
  renderGrammarCards();
}

function renderGrammarCards() {
  let items = GRAMMAR_RULES;
  if (grammarCat !== 'all') items = items.filter(r => r.cat === grammarCat);

  const catOrder = ['fouten','verbs','spelling','articles','wordorder','zinsbouw','pronouns','woordjes','woordvorming'];
  if (grammarCat === 'all') items = catOrder.flatMap(cat => items.filter(r => r.cat === cat));

  const renderCard = r => '<div class="grammar-card" onclick="printGrammarCard(\'' + r.id + '\')">'
    + '<div class="grammar-card-accent" style="background:' + r.accent + ';"></div>'
    + '<div class="grammar-card-header">'
    + '<div class="grammar-card-title">' + r.title + '</div>'
    + '<div class="grammar-card-subtitle">' + r.subtitle + '</div>'
    + '</div>'
    + '<div class="grammar-card-body">' + r.body + '</div>'
    + '<button class="grammar-card-print" onclick="event.stopPropagation();printGrammarCard(\'' + r.id + '\')">Print dit spiekbriefje</button>'
    + '</div>';

  if (grammarCat === 'all') {
    let html = '';
    let lastCat = '';
    items.forEach(r => {
      if (r.cat !== lastCat) {
        lastCat = r.cat;
        html += '<div style="grid-column:1/-1;font-family:Syne,sans-serif;font-size:18px;font-weight:700;letter-spacing:1px;margin:20px 0 4px;padding-bottom:6px;border-bottom:3px solid #000;">' + (GRAMMAR_CAT_LABELS[r.cat] || r.cat) + '</div>';
      }
      html += renderCard(r);
    });
    document.getElementById('grammarGrid').innerHTML = html;
  } else {
    document.getElementById('grammarGrid').innerHTML = items.map(renderCard).join('');
  }
}

function printGrammarCard(id) {
  const rule = GRAMMAR_RULES.find(r => r.id === id);
  if (!rule) return;
  generatePDFContent('Grammatica — ' + rule.title, rule.body);
}

function exportAllGrammar() {
  const catOrder = ['fouten','verbs','spelling','articles','wordorder','zinsbouw','pronouns','woordjes','woordvorming'];
  let rows = '<div style="text-align:center;margin-bottom:30px;"><h1 style="font-size:28px;margin:0;">Nederlandse Grammatica</h1>'
    + '<p style="color:#666;font-size:13px;">Alle spiekbriefjes — ' + GRAMMAR_RULES.length + ' kaarten</p></div>';
  // Table of contents
  rows += '<div style="page-break-after:always;margin-bottom:20px;"><h2 style="border-bottom:3px solid #000;padding-bottom:6px;">Inhoudsopgave</h2><ol style="columns:2;column-gap:30px;">';
  catOrder.forEach(cat => {
    const label = GRAMMAR_CAT_LABELS[cat] || cat;
    const cards = GRAMMAR_RULES.filter(r => r.cat === cat);
    if (cards.length) {
      rows += '<li style="font-weight:700;margin:8px 0 2px;">' + label + '<ul style="font-weight:400;margin:2px 0;">';
      cards.forEach(r => { rows += '<li>' + r.title + '</li>'; });
      rows += '</ul></li>';
    }
  });
  rows += '</ol></div>';
  // Content by section
  catOrder.forEach(cat => {
    const label = GRAMMAR_CAT_LABELS[cat] || cat;
    const cards = GRAMMAR_RULES.filter(r => r.cat === cat);
    if (!cards.length) return;
    rows += '<div style="page-break-before:always;margin-bottom:10px;"><h1 style="font-size:22px;border-bottom:4px solid #000;padding-bottom:8px;margin-bottom:16px;">' + label + '</h1></div>';
    cards.forEach(r => {
      rows += '<div style="page-break-inside:avoid;margin-bottom:24px;border-left:5px solid ' + r.accent + ';padding-left:14px;">';
      rows += '<h2 style="color:' + r.accent + ';margin:0 0 2px;">' + r.title + '</h2>';
      rows += '<p style="color:#888;font-size:11px;margin:0 0 8px;">' + r.subtitle + '</p>';
      rows += r.body;
      rows += '</div>';
    });
  });
  generatePDFContent('Nederlandse Grammatica — Alle Spiekbriefjes', rows);
}

// ==========================================
// SPIEKBRIEFJES: GLOBAL SEARCH
// ==========================================
function clearSpiekSearch() {
  document.getElementById('spiekSearch').value = '';
  searchSpiekbriefjes();
  document.getElementById('spiekSearch').focus();
}

function searchSpiekbriefjes() {
  const input = document.getElementById('spiekSearch');
  const query = (input.value || '').toLowerCase().trim();
  const resultsEl = document.getElementById('spiekSearchResults');
  const subtabBar = document.getElementById('spiekSubtabBar');
  const navGrid = document.getElementById('spiekNavGrid');
  const subtabs = document.querySelectorAll('#tab-spiekbriefjes > .subtab-content');
  document.getElementById('spiekSearchClear').style.display = input.value ? 'block' : 'none';

  if (query.length < 3) {
    resultsEl.classList.remove('active');
    resultsEl.innerHTML = '';
    subtabBar.style.display = '';
    if (navGrid) navGrid.style.display = '';
    subtabs.forEach(s => s.style.display = '');
    return;
  }

  subtabBar.style.display = 'none';
  if (navGrid) navGrid.style.display = 'none';
  subtabs.forEach(s => s.style.display = 'none');
  resultsEl.classList.add('active');

  const strip = html => html.replace(/<[^>]*>/g, '');
  let html = '';

  // Grammar cards
  const grammarMatches = GRAMMAR_RULES.filter(r =>
    r.title.toLowerCase().includes(query) ||
    r.subtitle.toLowerCase().includes(query) ||
    strip(r.body).toLowerCase().includes(query)
  );
  if (grammarMatches.length) {
    html += '<div class="spiek-results-section-title">Grammatica (' + grammarMatches.length + ')</div>';
    html += '<div class="grammar-grid">' + grammarMatches.map(r =>
      '<div class="grammar-card" onclick="printGrammarCard(\'' + r.id + '\')">'
      + '<div class="grammar-card-accent" style="background:' + r.accent + ';"></div>'
      + '<div class="grammar-card-header">'
      + '<div class="grammar-card-title">' + r.title + '</div>'
      + '<div class="grammar-card-subtitle">' + r.subtitle + '</div>'
      + '</div>'
      + '<div class="grammar-card-body">' + r.body + '</div>'
      + '<button class="grammar-card-print" onclick="event.stopPropagation();printGrammarCard(\'' + r.id + '\')">Print dit spiekbriefje</button>'
      + '</div>'
    ).join('') + '</div>';
  }

  // Phrases
  const phraseMatches = PHRASES.filter(p =>
    p.nl.toLowerCase().includes(query) || p.en.toLowerCase().includes(query)
  );
  if (phraseMatches.length) {
    html += '<div class="spiek-results-section-title">Uitdrukkingen (' + phraseMatches.length + ')</div>';
    html += '<div class="phrases-list">' + phraseMatches.map(p =>
      '<div class="phrase-card" data-cat="' + p.cat + '">'
      + '<span class="phrase-cat-label">' + (PHRASE_CAT_LABELS[p.cat] || p.cat) + '</span>'
      + '<div class="phrase-nl">' + p.nl + '</div>'
      + '<div class="phrase-en">' + p.en + '</div>'
      + '<div class="phrase-example">' + (p.example || '') + '</div>'
      + '<div class="phrase-example-en">' + (p.example_en || '') + '</div>'
      + '</div>'
    ).join('') + '</div>';
  }

  // Preposition verbs
  const prepMatches = PREPOSITION_VERBS.filter(v =>
    v.phrase.toLowerCase().includes(query) || v.en.toLowerCase().includes(query)
  );
  if (prepMatches.length) {
    html += '<div class="spiek-results-section-title">Vaste Voorzetsels (' + prepMatches.length + ')</div>';
    html += '<div class="phrases-list">' + prepMatches.map(v =>
      '<div class="phrase-card" data-cat="connectors">'
      + '<span class="phrase-cat-label">' + v.prep + '</span>'
      + '<div class="phrase-nl">' + v.phrase + '</div>'
      + '<div class="phrase-en">' + v.en + '</div>'
      + '</div>'
    ).join('') + '</div>';
  }

  // Signaalwoorden
  const swMatches = [];
  SIGNAALWOORDEN.forEach(g => g.words.forEach(w => {
    if ((w.nl + ' ' + w.en + ' ' + g.group).toLowerCase().includes(query)) swMatches.push({ g, w });
  }));
  if (swMatches.length) {
    html += '<div class="spiek-results-section-title">Signaalwoorden (' + swMatches.length + ')</div>';
    html += '<div class="phrases-list">' + swMatches.map(m =>
      '<div class="phrase-card" data-cat="connectors">'
      + '<span class="phrase-cat-label">' + m.g.group + '</span>'
      + '<div class="phrase-nl">' + m.w.nl + '</div>'
      + '<div class="phrase-en">' + m.w.en + '</div>'
      + '<div class="phrase-example">' + m.w.ex + '</div>'
      + '<div class="phrase-example-en">' + m.w.exEn + '</div>'
      + '</div>'
    ).join('') + '</div>';
  }

  if (!html) html = '<div class="spiek-no-results">Geen resultaten gevonden voor "' + query.replace(/</g,'&lt;') + '"</div>';
  resultsEl.innerHTML = html;
}
