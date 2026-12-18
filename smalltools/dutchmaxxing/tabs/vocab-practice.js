// Vocabulaire practice: SRS flashcards and prefix drills.

// ==========================================
// SRS FLASHCARDS
// ==========================================
let srsState = null;
let srsDueCards = [];
let srsCurrentIdx = 0;
let srsFlipped = false;

function srsLoadState() {
  srsState = store.get('srs', null);
  if (!srsState) srsState = { cards: {}, streak: 0, lastDate: null, reviewed: 0 };
}

function srsSaveState() {
  store.set('srs', srsState);
}

function srsGetCardState(word) {
  if (!srsState.cards[word]) {
    srsState.cards[word] = { interval: 0, repetition: 0, efactor: 2.5, due: Date.now(), correct: 0, total: 0 };
  }
  return srsState.cards[word];
}

function srsSM2(card, quality) {
  // quality: 0=again, 1=hard, 2=good, 3=easy
  card.total++;
  if (quality >= 2) card.correct++;
  if (quality < 2) {
    card.repetition = 0;
    card.interval = 1;
  } else {
    if (card.repetition === 0) card.interval = 1;
    else if (card.repetition === 1) card.interval = 3;
    else card.interval = Math.round(card.interval * card.efactor);
    card.repetition++;
  }
  card.efactor = Math.max(1.3, card.efactor + 0.1 - (3 - quality) * (0.08 + (3 - quality) * 0.02));
  const days = quality === 0 ? 0.007 : card.interval;
  card.due = Date.now() + days * 86400000;
}

function srsGetDueCards() {
  const now = Date.now();
  const due = [];
  for (const w of vnetData) {
    const cs = srsGetCardState(w.nl);
    if (cs.due <= now) due.push(w);
  }
  // Sort: new cards first (repetition 0), then by due date
  due.sort((a, b) => {
    const ca = srsState.cards[a.nl], cb = srsState.cards[b.nl];
    if (ca.repetition === 0 && cb.repetition > 0) return -1;
    if (cb.repetition === 0 && ca.repetition > 0) return 1;
    return ca.due - cb.due;
  });
  return due.slice(0, 20); // Max 20 per session
}

function srsPickMode(word) {
  // 3 modes: 0=word->meaning, 1=fill-in-blank, 2=prefix quiz
  const hasPrefix = word.tags && word.tags.some(t => t.endsWith('-prefix') || t === 'scheidbaar');
  const r = Math.random();
  if (hasPrefix && r < 0.3) return 2;
  if (r < 0.6) return 1;
  return 0;
}

function srsRenderStats() {
  const bar = document.getElementById('srsStatsBar');
  if (!bar) return;
  const today = new Date().toDateString();
  if (srsState.lastDate !== today) { srsState.streak = 0; }
  const totalCards = vnetData.length;
  const mastered = Object.values(srsState.cards).filter(c => c.repetition >= 3).length;
  const pct = totalCards ? Math.round(mastered / totalCards * 100) : 0;
  bar.innerHTML =
    '<span class="srs-stat">Te doen: <span class="srs-stat-value">' + srsDueCards.length + '</span></span>' +
    '<span class="srs-stat">Streak: <span class="srs-stat-value blue">' + srsState.streak + ' dagen</span></span>' +
    '<span class="srs-stat">Vandaag: <span class="srs-stat-value green">' + srsState.reviewed + '</span></span>' +
    '<span class="srs-stat">Beheerst: <span class="srs-stat-value">' + pct + '%</span></span>';
}

function srsRenderCard() {
  const area = document.getElementById('srsCardArea');
  if (!area) return;
  srsFlipped = false;

  if (srsCurrentIdx >= srsDueCards.length) {
    const today = new Date().toDateString();
    if (srsState.lastDate !== today && srsState.reviewed > 0) { srsState.streak++; srsState.lastDate = today; }
    srsSaveState();
    area.innerHTML =
      '<div class="srs-done">' +
        '<h3>Klaar voor vandaag!</h3>' +
        '<p>Je hebt <strong>' + srsState.reviewed + '</strong> kaarten geoefend.</p>' +
        '<p>Streak: <strong>' + srsState.streak + '</strong> dagen</p>' +
        '<button class="srs-reset-btn" onclick="srsRestart()">Opnieuw oefenen</button>' +
      '</div>';
    srsRenderStats();
    return;
  }

  const word = srsDueCards[srsCurrentIdx];
  const mode = srsPickMode(word);

  let frontHTML = '', backHTML = '';

  if (mode === 0) {
    // Word -> meaning
    frontHTML =
      '<div class="srs-card-prompt">Wat betekent dit woord?</div>' +
      '<div class="srs-card-word">' + escapeHTML(word.nl) + '</div>' +
      '<div class="srs-card-prompt" style="margin-top:16px;font-size:12px;">(Klik om te draaien)</div>';
    backHTML =
      '<div class="srs-card-meaning">' + escapeHTML(word.en) + '</div>' +
      '<div class="srs-card-example">' + escapeHTML(word.example || '') + '</div>' +
      (word.note ? '<div class="srs-card-note">' + escapeHTML(word.note) + '</div>' : '') +
      '<div class="srs-card-level">' + escapeHTML(word.level || '') + '</div>';
  } else if (mode === 1) {
    // Fill in the blank
    const sentence = word.example || ('Gebruik het woord: ' + word.nl);
    const blank = sentence.replace(new RegExp(word.nl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '______');
    frontHTML =
      '<div class="srs-card-prompt">Vul het ontbrekende woord in:</div>' +
      '<div class="srs-card-example" style="font-style:normal;font-size:16px;font-weight:500;">' + escapeHTML(blank) + '</div>' +
      '<div class="srs-card-meaning" style="font-size:14px;margin-top:12px;">(' + escapeHTML(word.en) + ')</div>' +
      '<div class="srs-card-prompt" style="margin-top:16px;font-size:12px;">(Klik om te draaien)</div>';
    backHTML =
      '<div class="srs-card-word">' + escapeHTML(word.nl) + '</div>' +
      '<div class="srs-card-example">' + escapeHTML(word.example || '') + '</div>' +
      (word.note ? '<div class="srs-card-note">' + escapeHTML(word.note) + '</div>' : '');
  } else {
    // Prefix quiz
    const prefix = (word.tags.find(t => t.endsWith('-prefix')) || 'prefix').replace('-prefix', '');
    frontHTML =
      '<div class="srs-card-prompt">Welk voorvoegsel heeft dit woord?</div>' +
      '<div class="srs-card-word">' + escapeHTML(word.nl) + '</div>' +
      '<div class="srs-card-meaning" style="font-size:14px;">(' + escapeHTML(word.en) + ')</div>' +
      '<div class="srs-card-prompt" style="margin-top:16px;font-size:12px;">(Klik om te draaien)</div>';
    backHTML =
      '<div class="srs-card-word" style="color:var(--mondrian-red);">' + escapeHTML(prefix) + '-</div>' +
      '<div class="srs-card-example">' + escapeHTML(word.example || '') + '</div>' +
      (word.note ? '<div class="srs-card-note">' + escapeHTML(word.note) + '</div>' : '');
  }

  area.innerHTML =
    '<div class="srs-card" id="srsCard" onclick="srsFlip()">' +
      '<div class="srs-card-front">' + frontHTML + '</div>' +
      '<div class="srs-card-back">' + backHTML + '</div>' +
    '</div>' +
    '<div class="srs-rating-bar" id="srsRatingBar" style="display:none;">' +
      '<button class="srs-rating-btn srs-again" onclick="srsRate(0)">Again</button>' +
      '<button class="srs-rating-btn srs-hard" onclick="srsRate(1)">Hard</button>' +
      '<button class="srs-rating-btn srs-good" onclick="srsRate(2)">Good</button>' +
      '<button class="srs-rating-btn srs-easy" onclick="srsRate(3)">Easy</button>' +
    '</div>';
}

function srsFlip() {
  if (srsFlipped) return;
  srsFlipped = true;
  const card = document.getElementById('srsCard');
  if (card) card.classList.add('flipped');
  const bar = document.getElementById('srsRatingBar');
  if (bar) bar.style.display = 'flex';
}

function srsRate(quality) {
  const word = srsDueCards[srsCurrentIdx];
  if (!word) return;
  const cs = srsGetCardState(word.nl);
  srsSM2(cs, quality);
  srsState.reviewed++;
  srsSaveState();
  srsCurrentIdx++;
  srsRenderCard();
  srsRenderStats();
}

function srsRestart() {
  srsState.reviewed = 0;
  srsDueCards = srsGetDueCards();
  srsCurrentIdx = 0;
  srsRenderCard();
  srsRenderStats();
}

async function initSRS() {
  await ensureVnetData();
  srsLoadState();
  srsDueCards = srsGetDueCards();
  srsCurrentIdx = 0;
  srsRenderStats();
  srsRenderCard();
}

// ==========================================
// PREFIX DRILLS
// ==========================================
const DUTCH_PREFIXES = [
  { prefix: 'ver-', meaning: 'change / intensity', effect: 'Changes the state or intensifies the action', keywords: ['ver'] },
  { prefix: 'be-', meaning: 'make transitive / apply to', effect: 'Makes an intransitive verb transitive or applies action to object', keywords: ['be'] },
  { prefix: 'ont-', meaning: 'undo / reverse / begin', effect: 'Reverses or undoes an action, or marks a beginning', keywords: ['ont'] },
  { prefix: 'her-', meaning: 're- / again', effect: 'Repeats the action', keywords: ['her'] },
  { prefix: 'ge-', meaning: 'past participle / collective', effect: 'Forms past participles or collective nouns', keywords: ['ge'] },
  { prefix: 'aan-', meaning: 'on / toward / begin', effect: 'Indicates direction toward or beginning an action', keywords: ['aan'] },
  { prefix: 'af-', meaning: 'off / away / down', effect: 'Indicates separation, removal, or completion', keywords: ['af'] },
  { prefix: 'uit-', meaning: 'out / fully', effect: 'Indicates outward movement or doing something thoroughly', keywords: ['uit'] },
  { prefix: 'op-', meaning: 'up / open / complete', effect: 'Indicates upward movement or completion', keywords: ['op'] },
  { prefix: 'mee-', meaning: 'along / with', effect: 'Indicates doing something together or along with', keywords: ['mee'] },
  { prefix: 'tegen-', meaning: 'against / counter', effect: 'Indicates opposition or resistance', keywords: ['tegen'] },
  { prefix: 'door-', meaning: 'through / continue', effect: 'Indicates going through or continuing', keywords: ['door'] },
  { prefix: 'over-', meaning: 'over / across / again', effect: 'Indicates crossing, excess, or repetition', keywords: ['over'] },
  { prefix: 'in-', meaning: 'in / into', effect: 'Indicates inward movement', keywords: ['in'] },
  { prefix: 'terug-', meaning: 'back / return', effect: 'Indicates returning or going back', keywords: ['terug'] },
];

let pdMode = 'learn'; // 'learn' or 'quiz'
let pdQuizQuestions = [];
let pdQuizIdx = 0;
let pdQuizScore = 0;
let pdPrefixExamples = {};

function pdFindExamples() {
  pdPrefixExamples = {};
  for (const p of DUTCH_PREFIXES) {
    const pre = p.prefix.replace('-', '');
    pdPrefixExamples[p.prefix] = vnetData.filter(w => {
      const nl = w.nl.toLowerCase();
      return nl.startsWith(pre) && nl.length > pre.length + 1;
    }).slice(0, 5);
  }
}

function pdRenderModeBar() {
  const bar = document.getElementById('pdModeBar');
  if (!bar) return;
  bar.innerHTML =
    '<button class="pd-mode-btn' + (pdMode === 'learn' ? ' active' : '') + '" onclick="pdSetMode(\'learn\')">Leren</button>' +
    '<button class="pd-mode-btn' + (pdMode === 'quiz' ? ' active' : '') + '" onclick="pdSetMode(\'quiz\')">Quiz</button>';
}

function pdSetMode(mode) {
  pdMode = mode;
  pdRenderModeBar();
  if (mode === 'learn') pdRenderLearn();
  else pdStartQuiz();
}

function pdRenderLearn() {
  const el = document.getElementById('pdContent');
  if (!el) return;
  let html = '<div class="pd-grid">';
  for (const p of DUTCH_PREFIXES) {
    const examples = pdPrefixExamples[p.prefix] || [];
    let exHtml = '';
    for (const ex of examples) {
      exHtml += '<div class="pd-example-item"><strong>' + escapeHTML(ex.nl) + '</strong> — ' + escapeHTML(ex.en) + '</div>';
    }
    if (examples.length === 0) exHtml = '<div class="pd-example-item" style="color:#999;">Geen voorbeelden gevonden</div>';
    html +=
      '<div class="pd-prefix-card" onclick="this.classList.toggle(\'expanded\')">' +
        '<div class="pd-prefix-name">' + escapeHTML(p.prefix) + '</div>' +
        '<div class="pd-prefix-meaning">' + escapeHTML(p.meaning) + '</div>' +
        '<div class="pd-prefix-effect">' + escapeHTML(p.effect) + '</div>' +
        '<div class="pd-prefix-examples">' + exHtml + '</div>' +
      '</div>';
  }
  html += '</div>';
  el.innerHTML = html;
}

function pdGenerateQuestions() {
  const questions = [];
  // Type 1: What does [prefix] do?
  const shuffled = shuffle([...DUTCH_PREFIXES]);
  for (const p of shuffled.slice(0, 8)) {
    const others = shuffle(DUTCH_PREFIXES.filter(x => x.prefix !== p.prefix)).slice(0, 3);
    const opts = shuffle([{ text: p.effect, correct: true }, ...others.map(o => ({ text: o.effect, correct: false }))]);
    questions.push({
      type: 'effect',
      question: 'Wat doet het voorvoegsel',
      highlight: p.prefix,
      options: opts
    });
  }
  // Type 2: Which prefix means [meaning]?
  const shuffled2 = shuffle([...DUTCH_PREFIXES]);
  for (const p of shuffled2.slice(0, 7)) {
    const others = shuffle(DUTCH_PREFIXES.filter(x => x.prefix !== p.prefix)).slice(0, 3);
    const opts = shuffle([{ text: p.prefix, correct: true }, ...others.map(o => ({ text: o.prefix, correct: false }))]);
    questions.push({
      type: 'meaning',
      question: 'Welk voorvoegsel betekent',
      highlight: p.meaning,
      options: opts
    });
  }
  return shuffle(questions).slice(0, 10);
}

function pdStartQuiz() {
  pdQuizQuestions = pdGenerateQuestions();
  pdQuizIdx = 0;
  pdQuizScore = 0;
  pdRenderQuiz();
}

function pdRenderQuiz() {
  const el = document.getElementById('pdContent');
  if (!el) return;

  if (pdQuizIdx >= pdQuizQuestions.length) {
    el.innerHTML =
      '<div class="pd-quiz-area">' +
        '<div class="srs-done">' +
          '<h3>Quiz klaar!</h3>' +
          '<p>Score: <strong>' + pdQuizScore + ' / ' + pdQuizQuestions.length + '</strong></p>' +
          '<p>' + (pdQuizScore >= pdQuizQuestions.length * 0.7 ? 'Goed gedaan!' : 'Blijf oefenen!') + '</p>' +
          '<button class="srs-reset-btn" onclick="pdStartQuiz()">Nieuwe quiz</button>' +
        '</div>' +
      '</div>';
    return;
  }

  const q = pdQuizQuestions[pdQuizIdx];
  let optsHTML = '';
  q.options.forEach((opt, i) => {
    optsHTML += '<button class="pd-quiz-opt" data-idx="' + i + '" onclick="pdAnswer(this,' + i + ',' + (opt.correct ? 'true' : 'false') + ')">' + escapeHTML(opt.text) + '</button>';
  });

  el.innerHTML =
    '<div class="pd-quiz-area">' +
      '<div class="pd-quiz-score">Vraag ' + (pdQuizIdx + 1) + ' / ' + pdQuizQuestions.length + ' &mdash; Score: <span>' + pdQuizScore + '</span></div>' +
      '<div class="pd-quiz-card">' +
        '<div class="pd-quiz-question">' + escapeHTML(q.question) + '</div>' +
        '<div class="pd-quiz-word">' + escapeHTML(q.highlight) + '</div>' +
        '<div class="pd-quiz-options">' + optsHTML + '</div>' +
      '</div>' +
      '<div class="pd-quiz-feedback" id="pdQuizFeedback"></div>' +
    '</div>';
}

function pdAnswer(btn, idx, correct) {
  const opts = document.querySelectorAll('.pd-quiz-opt');
  opts.forEach(o => { o.disabled = true; });
  if (correct) {
    btn.classList.add('correct');
    pdQuizScore++;
    document.getElementById('pdQuizFeedback').textContent = 'Correct!';
  } else {
    btn.classList.add('wrong');
    opts.forEach(o => { if (pdQuizQuestions[pdQuizIdx].options[o.dataset.idx] && pdQuizQuestions[pdQuizIdx].options[o.dataset.idx].correct) o.classList.add('correct'); });
    document.getElementById('pdQuizFeedback').textContent = 'Helaas, probeer het opnieuw!';
  }
  setTimeout(() => { pdQuizIdx++; pdRenderQuiz(); }, 1200);
}

async function initPrefixDrills() {
  await ensureVnetData();
  pdFindExamples();
  pdRenderModeBar();
  if (pdMode === 'learn') pdRenderLearn();
  else pdRenderQuiz();
}
