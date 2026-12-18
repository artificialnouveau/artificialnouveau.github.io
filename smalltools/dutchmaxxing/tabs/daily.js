// Dagelijkse 10: ten seeded words per day, progress kept in the store.

// ==========================================
// DAGELIJKSE 10 — Daily Word Review
// ==========================================
let d10Words = [];
let d10CurrentIdx = 0;
let d10Revealed = false;
let d10Results = []; // true=knew, false=didn't
let d10Collapsed = false;

function d10DayKey() {
  return new Date().toISOString().slice(0, 10);
}

function d10SeededRandom(seed) {
  // Simple hash-based PRNG from a string seed
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = ((h << 5) - h + seed.charCodeAt(i)) | 0;
  }
  return function() {
    h = (h * 1664525 + 1013904223) | 0;
    return ((h >>> 0) / 4294967296);
  };
}

function getDailyWords() {
  const dayKey = d10DayKey();
  const parsed = store.get('d10Words.' + dayKey, null);
  if (parsed) {
    try {
      if (parsed.words && parsed.words.length) {
        // Map stored nl keys back to full word objects
        const mapped = parsed.words.map(function(nl) {
          return vnetData.find(function(w) { return w.nl === nl; });
        }).filter(Boolean);
        if (mapped.length > 0) return mapped;
      }
    } catch(e) {}
  }

  srsLoadState();
  const now = Date.now();
  const selected = [];
  const usedKeys = {};

  // First: pick words due for review
  var dueWords = [];
  for (var i = 0; i < vnetData.length; i++) {
    var w = vnetData[i];
    var card = srsState.cards[w.nl];
    if (card && card.repetition > 0 && card.due <= now) {
      dueWords.push(w);
    }
  }
  // Sort by most overdue first
  dueWords.sort(function(a, b) {
    return (srsState.cards[a.nl].due || 0) - (srsState.cards[b.nl].due || 0);
  });
  for (var i = 0; i < dueWords.length && selected.length < 10; i++) {
    selected.push(dueWords[i]);
    usedKeys[dueWords[i].nl] = true;
  }

  // Fill remaining with new/unseen words, seeded by date
  if (selected.length < 10) {
    var unseenPool = vnetData.filter(function(w) {
      if (usedKeys[w.nl]) return false;
      var card = srsState.cards[w.nl];
      return !card || card.repetition === 0;
    });
    var rng = d10SeededRandom(dayKey);
    // Shuffle with seeded RNG
    for (var i = unseenPool.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = unseenPool[i];
      unseenPool[i] = unseenPool[j];
      unseenPool[j] = tmp;
    }
    for (var i = 0; i < unseenPool.length && selected.length < 10; i++) {
      selected.push(unseenPool[i]);
      usedKeys[unseenPool[i].nl] = true;
    }
  }

  // Store today's selection
  store.set('d10Words.' + dayKey, { words: selected.map(function(w) { return w.nl; }) });

  return selected;
}

async function initDagelijkse10() {
  var container = document.getElementById('d10Container');
  if (!container) return;

  await ensureVnetData();
  if (!vnetData.length) return;

  srsLoadState();
  var dayKey = d10DayKey();

  // Check if already completed today
  var alreadyDone = srsState.dailyCompleted === dayKey;

  d10Words = getDailyWords();
  if (!d10Words.length) return;

  // Load progress if resuming
  var savedProgress = store.get('d10Progress.' + dayKey, null);

  if (alreadyDone && srsState.dailyScore !== undefined) {
    d10Results = savedProgress ? savedProgress.results : [];
    d10CurrentIdx = 10;
    renderD10Banner(container, true);
    completeDailyReview();
    return;
  }

  if (savedProgress && savedProgress.results) {
    d10Results = savedProgress.results;
    d10CurrentIdx = d10Results.length;
  } else {
    d10Results = [];
    d10CurrentIdx = 0;
  }

  d10Collapsed = false;
  renderD10Banner(container, false);
  if (d10CurrentIdx >= d10Words.length) {
    completeDailyReview();
  } else {
    showDailyWord(d10CurrentIdx);
  }
}

function renderD10Banner(container, completed) {
  var dayKey = d10DayKey();
  var badge = completed ? ' <span class="d10-check-badge">&#10003;</span>' : '';
  container.innerHTML =
    '<div class="d10-banner">' +
      '<div class="d10-header" onclick="toggleD10()">' +
        '<span class="d10-title">Dagelijkse 10' + badge + '</span>' +
        '<button class="d10-toggle" id="d10ToggleBtn">' + (d10Collapsed ? '&#9660; tonen' : '&#9650; verbergen') + '</button>' +
      '</div>' +
      '<div class="d10-body' + (d10Collapsed ? ' d10-collapsed' : '') + '" id="d10Body">' +
        '<div class="d10-progress-row">' +
          '<span id="d10ProgressLabel">Woord 1/10</span>' +
          '<div class="d10-progress-bar"><div class="d10-progress-fill" id="d10ProgressFill" style="width:0%"></div></div>' +
        '</div>' +
        '<div id="d10CardArea"></div>' +
      '</div>' +
    '</div>';
}

function toggleD10() {
  var body = document.getElementById('d10Body');
  var btn = document.getElementById('d10ToggleBtn');
  if (!body || !btn) return;
  d10Collapsed = !d10Collapsed;
  if (d10Collapsed) {
    body.classList.add('d10-collapsed');
    btn.innerHTML = '&#9660; tonen';
  } else {
    body.classList.remove('d10-collapsed');
    btn.innerHTML = '&#9650; verbergen';
  }
}

function d10UpdateProgress() {
  var label = document.getElementById('d10ProgressLabel');
  var fill = document.getElementById('d10ProgressFill');
  if (label) label.textContent = 'Woord ' + Math.min(d10CurrentIdx + 1, d10Words.length) + '/' + d10Words.length;
  if (fill) fill.style.width = (d10CurrentIdx / d10Words.length * 100) + '%';
}

function showDailyWord(index) {
  d10CurrentIdx = index;
  d10Revealed = false;
  d10UpdateProgress();
  var area = document.getElementById('d10CardArea');
  if (!area || index >= d10Words.length) return;
  var w = d10Words[index];
  area.innerHTML =
    '<div class="d10-card">' +
      '<div class="d10-word">' + escapeHTML(w.nl) + '</div>' +
      '<div class="d10-btn-row">' +
        '<button class="d10-btn d10-btn-show" onclick="revealDailyWord()">Laat zien</button>' +
      '</div>' +
    '</div>';
}

function revealDailyWord() {
  if (d10Revealed) return;
  d10Revealed = true;
  var area = document.getElementById('d10CardArea');
  if (!area || d10CurrentIdx >= d10Words.length) return;
  var w = d10Words[d10CurrentIdx];
  var html = '<div class="d10-card">' +
    '<div class="d10-word">' + escapeHTML(w.nl) + '</div>' +
    '<div class="d10-answer">' +
      '<div class="d10-english">' + escapeHTML(w.en) + '</div>';
  if (w.example) {
    html += '<div class="d10-example">"' + escapeHTML(w.example) + '"</div>';
  }
  if (w.note) {
    html += '<div class="d10-note">' + escapeHTML(w.note) + '</div>';
  }
  html += '</div>' +
    '<div class="d10-btn-row">' +
      '<button class="d10-btn d10-btn-wrong" onclick="rateDailyWord(false)">Wist ik niet &#10007;</button>' +
      '<button class="d10-btn d10-btn-right" onclick="rateDailyWord(true)">Wist ik wel &#10003;</button>' +
    '</div>' +
  '</div>';
  area.innerHTML = html;
}

function rateDailyWord(knew) {
  d10Results.push(knew);

  // Update SRS for this word
  srsLoadState();
  var w = d10Words[d10CurrentIdx];
  var card = srsGetCardState(w.nl);
  if (knew) {
    srsSM2(card, 3); // easy
  } else {
    srsSM2(card, 0); // again
  }
  srsSaveState();

  // Save progress
  var dayKey = d10DayKey();
  store.set('d10Progress.' + dayKey, { results: d10Results });

  d10CurrentIdx++;
  if (d10CurrentIdx >= d10Words.length) {
    completeDailyReview();
  } else {
    showDailyWord(d10CurrentIdx);
  }
}

function completeDailyReview() {
  var dayKey = d10DayKey();
  var score = d10Results.filter(Boolean).length;

  // Mark as completed in SRS state
  srsLoadState();
  srsState.dailyCompleted = dayKey;
  srsState.dailyScore = score;
  srsSaveState();

  // Update banner header to show checkmark
  var container = document.getElementById('d10Container');
  var header = container ? container.querySelector('.d10-title') : null;
  if (header && !header.querySelector('.d10-check-badge')) {
    header.innerHTML = 'Dagelijkse 10 <span class="d10-check-badge">&#10003;</span>';
  }

  // Update progress to 100%
  var fill = document.getElementById('d10ProgressFill');
  var label = document.getElementById('d10ProgressLabel');
  if (fill) fill.style.width = '100%';
  if (label) label.textContent = 'Woord 10/10';

  var area = document.getElementById('d10CardArea');
  if (!area) return;

  var html = '<div class="d10-complete">' +
    '<div class="d10-score">' + score + '/10 goed!</div>';

  // Show missed words
  var missed = [];
  for (var i = 0; i < d10Results.length; i++) {
    if (!d10Results[i] && d10Words[i]) {
      missed.push(d10Words[i]);
    }
  }
  if (missed.length > 0) {
    html += '<div class="d10-missed"><strong>Te herhalen:</strong><br>';
    for (var i = 0; i < missed.length; i++) {
      html += '<span class="d10-missed-word">' + escapeHTML(missed[i].nl) + ' — ' + escapeHTML(missed[i].en) + '</span>';
    }
    html += '</div>';
  }

  html += '<div class="d10-done-msg">Klaar voor vandaag! Kom morgen terug voor nieuwe woorden.</div>' +
    '</div>';
  area.innerHTML = html;
}
