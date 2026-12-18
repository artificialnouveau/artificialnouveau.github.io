// NT2 B1 exam practice (Spreken / Schrijven video sets), shared by index.html
// (NT2 Oefenen tab) and nt2-oefenen.html. One copy of the engine; pages only
// provide the containers:
//   #examSprekenSets / #examSprekenExercises, #examSchrijvenSets / #examSchrijvenExercises
//
// Exercise categories are computed at build time (classify_exercises.py writes
// a "category" field into exercise_transcripts.json); this file only holds the
// labels. Keep the keys in sync with EXAM_CATEGORIES in classify_exercises.py.

const EXAM_CATEGORY_LABELS = {
  voorstel: 'Voorstel doen',
  advies: 'Advies geven',
  mening: 'Mening geven',
  beschrijven: 'Beschrijven',
  klacht: 'Klacht / Probleem',
  verzoek: 'Verzoek / Vragen',
  informatie: 'Informatie',
  reageren: 'Reageren',
  argumenteren: 'Argumenteren',
  bedanken: 'Bedanken / Excuses',
  afspraken: 'Afspraken / Plannen',
  samenwerken: 'Samenwerken',
  kopen: 'Kopen / Bestellen',
  helpen: 'Hulp bieden',
  instructie: 'Instructie geven',
  stage: 'Stage / Verslag',
  vacature: 'Vacature / Sollicitatie',
  overig: 'Overig',
};

let examTranscripts = {};
let examTimestamps = {};
// Folder that holds the JSON files and thumbnails/, relative to the page.
let examBase = '';

const EXAM_IDS = {
  spreken: { sets: 'examSprekenSets', exercises: 'examSprekenExercises', label: 'Spreken', fallbackCount: 30 },
  schrijven: { sets: 'examSchrijvenSets', exercises: 'examSchrijvenExercises', label: 'Schrijven', fallbackCount: 33 },
};

// Load transcripts + YouTube timestamps once, then render both set pickers.
// A failed load is reported visibly; the set grid then falls back to numbered sets.
function initExamPractice(base) {
  examBase = base || '';
  const get = file => fetch(examBase + file).then(r => {
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { file });
    return r.json();
  }).catch(err => { err.file = err.file || file; examReportError(err); return {}; });
  return Promise.all([get('exercise_transcripts.json'), get('youtube_timestamps.json')]).then(([t, ts]) => {
    examTranscripts = t || {};
    examTimestamps = ts || {};
    renderExamSets('spreken');
    renderExamSets('schrijven');
  });
}

function examReportError(err) {
  if (typeof showDataError === 'function') showDataError(err);
  else console.error(err);
}

function renderExamSets(type) {
  const container = document.getElementById(EXAM_IDS[type].sets);
  if (!container) return;
  const data = examTranscripts[type] || {};
  const setNums = Object.keys(data).map(Number).sort((a, b) => a - b);
  if (setNums.length === 0) {
    for (let i = 1; i <= EXAM_IDS[type].fallbackCount; i++) setNums.push(i);
  }
  container.innerHTML = `
    <h3 class="exam-sets-title">NT2 B1 ${EXAM_IDS[type].label} - Kies een set</h3>
    <div class="exam-set-grid">
      ${setNums.map(n => `<button class="exam-set-btn" onclick="showExamSet('${type}', ${n})" data-set="${n}">Set ${n}</button>`).join('')}
    </div>
  `;
}

function examTime(sec) { return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

function showExamSet(type, setNum) {
  const setsEl = document.getElementById(EXAM_IDS[type].sets);
  const exEl = document.getElementById(EXAM_IDS[type].exercises);
  setsEl.style.display = 'none';
  exEl.style.display = 'block';

  const data = (examTranscripts[type] || {})[String(setNum)] || {};
  const exerciseNums = Object.keys(data).map(Number).sort((a, b) => a - b);
  // If there is no transcript data, show 12 exercises.
  const exercises = exerciseNums.length > 0 ? exerciseNums : Array.from({ length: 12 }, (_, i) => i + 1);

  const allCats = new Set();
  for (const n of exercises) { const ex = data[String(n)]; if (ex && ex.category) allCats.add(ex.category); }

  const tsData = (examTimestamps[type] || {})[String(setNum)] || {};
  const ytId = tsData.youtube_id || '';
  const ytExercises = tsData.exercises || {};
  const allSets = Object.keys(examTimestamps[type] || {}).map(Number).sort((a, b) => a - b);

  exEl.innerHTML = `
    <div class="exam-set-picker">
      <select class="exam-set-select" onchange="if(this.value) showExamSet('${type}', parseInt(this.value))">
        ${allSets.map(n => `<option value="${n}" ${n === setNum ? 'selected' : ''}>Set ${n}</option>`).join('')}
      </select>
    </div>
    <div class="exam-jump-bar">
      ${exercises.map(n => `<a href="#exam-${type}-${setNum}-${n}" class="exam-set-btn exam-jump-btn">${n}</a>`).join('')}
    </div>
    ${allCats.size > 0 ? `
      <div class="exam-cat-filters">
        <button class="exam-cat-filter active" data-cat="all" onclick="filterExamCategory(this, '${type}')">Alles</button>
        ${[...allCats].map(c => `<button class="exam-cat-filter" data-cat="${c}" onclick="filterExamCategory(this, '${type}')">${EXAM_CATEGORY_LABELS[c] || c}</button>`).join('')}
      </div>` : ''}
    <div class="exam-exercise-list">
      ${exercises.map(n => examExerciseCard(type, setNum, n, data[String(n)] || {}, ytId, ytExercises[String(n)] || {})).join('')}
    </div>
  `;
}

function examExerciseCard(type, setNum, n, ex, ytId, ts) {
  const cat = ex.category || null;
  const catLabel = cat ? (EXAM_CATEGORY_LABELS[cat] || '') : '';
  const startSec = ts.start || 0;
  const endSec = ts.end || 0;
  const playerId = `yt-${type}-${setNum}-${n}`;
  const ytLink = ytId ? `https://www.youtube.com/watch?v=${ytId}&t=${startSec}` : '';
  const thumbUrl = `${examBase}thumbnails/${type}_set${setNum}_ex${n}.jpg`;
  const durationStr = endSec ? examTime(endSec - startSec) : '';
  const question = (ex.question || '').replace(/</g, '&lt;').replace(/\n/g, '<br>');
  const answer = (ex.answer || '').replace(/</g, '&lt;').replace(/\n/g, '<br>');
  const hasTranscript = question || answer;
  // Some tasks refer to pictures that only appear in the video.
  const needsPics = /plaatje|kijk naar de|gebruik hierbij alle|hieronder ziet u|op de (foto|afbeelding)/i.test(ex.question || '');
  return `
    <div class="exam-exercise-card" id="exam-${type}-${setNum}-${n}" data-category="${cat || 'none'}">
      <div class="exam-exercise-header">
        <h4>Opdracht ${n}</h4>
        ${catLabel ? `<span class="exam-exercise-category">${catLabel}</span>` : ''}
      </div>
      <div class="exam-video-container">
        ${ytId ? `<div class="exam-video-bar">
            <a href="${ytLink}" target="_blank" rel="noopener" class="exam-yt-link">Werkt niet? Bekijk op YouTube &#8599;</a>
            <span>${examTime(startSec)} - ${examTime(endSec)}</span>
          </div>
          <div class="exam-yt-wrapper" id="${playerId}" data-ytid="${ytId}" data-start="${startSec}" data-end="${endSec}">
          <a href="${ytLink}" target="_blank" rel="noopener" class="exam-video-link" onclick="return examPlayYT(this, '${playerId}', '${ytId}', ${startSec}, ${endSec})">
            <img src="${thumbUrl}" alt="Opdracht ${n}" class="exam-video-thumb">
            <div class="exam-video-play">&#9654;</div>
            ${durationStr ? `<span class="exam-video-duration">${durationStr}</span>` : ''}
          </a>
        </div>` : '<p class="exam-no-video">Video niet beschikbaar</p>'}
      </div>
      ${hasTranscript ? `
        <button class="exam-transcript-toggle" onclick="toggleExamTranscript(this)">
          <span class="arrow">&#9654;</span> Transcript
        </button>
        <div class="exam-transcript-body">
          <div class="exam-transcript-side question">
            <h5>Vraag</h5>
            ${needsPics ? '<p class="exam-pic-note">Bij deze opdracht horen plaatjes. Die zie je in de video hierboven; in het transcript staan ze niet.</p>' : ''}
            ${question || '<em class="exam-no-transcript">Geen transcript</em>'}
          </div>
          <div class="exam-transcript-side answer">
            <h5>Antwoord</h5>
            ${answer || '<em class="exam-no-transcript">Geen transcript</em>'}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function toggleExamTranscript(btn) {
  btn.classList.toggle('open');
  btn.nextElementSibling.classList.toggle('open');
}

function filterExamCategory(btn, type) {
  btn.parentElement.querySelectorAll('.exam-cat-filter').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const cat = btn.dataset.cat;
  document.getElementById(EXAM_IDS[type].exercises).querySelectorAll('.exam-exercise-card').forEach(card => {
    card.style.display = (cat === 'all' || card.dataset.category === cat) ? '' : 'none';
  });
}

// YouTube player: on click, replace the thumbnail link with an embedded player.
function examPlayYT(anchor, containerId, videoId, startSec, endSec) {
  const wrapper = document.getElementById(containerId);
  if (!wrapper) return false;
  const linkEl = wrapper.querySelector('.exam-video-link');
  if (linkEl) {
    linkEl.outerHTML = `<div class="exam-yt-embed"><iframe src="https://www.youtube-nocookie.com/embed/${videoId}?start=${startSec}&end=${endSec}&autoplay=1&rel=0&modestbranding=1" frameborder="0" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture" allowfullscreen></iframe></div>`;
  }
  return false;
}
