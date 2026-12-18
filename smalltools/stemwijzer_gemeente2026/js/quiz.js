// ============================================================
// CITY DATA
// Each city lives in cities/<slug>.json:
//   { city, statements: [{ id, theme, nl: {text, explanation, arguments},
//                                     en: {text, explanation, arguments} }],
//     parties: [{ name, abbr, colors, url, symbol, pos: { <statementId>: -1|0|1 } }],
//     greetings: { nl: [10 zones x lines], en: [10 zones x lines] } }
// The game works with statement indices, so on load the file is unpacked
// into index-aligned arrays (party.pos becomes an array in statement order).
// ============================================================

const CITY_DATA_BASE = '/smalltools/stemwijzer_gemeente2026/cities/';
const cityCache = {};

// Active city: { statements, translations, parties, greetings, greetingsEn }
let city = null;
let cityLoading = false;

function unpackCity(data) {
  const statements = data.statements;
  return {
    statements: statements.map(s => ({ id: s.id, theme: s.theme, text: s.nl.text, explanation: s.nl.explanation, arguments: s.nl.arguments })),
    translations: statements.map(s => ({ text: s.en.text, explanation: s.en.explanation, arguments: s.en.arguments })),
    parties: data.parties.map(p => Object.assign({}, p, { pos: statements.map(s => p.pos[s.id]) })),
    greetings: data.greetings.nl,
    greetingsEn: data.greetings.en,
  };
}

function loadCity(slug) {
  if (!cityCache[slug]) {
    cityCache[slug] = fetch(CITY_DATA_BASE + slug + '.json')
      .then(r => { if (!r.ok) throw new Error('City data ' + slug + ': HTTP ' + r.status); return r.json(); })
      .then(unpackCity)
      .catch(err => { delete cityCache[slug]; throw err; });
  }
  return cityCache[slug];
}

async function swapCityData(cityIdx) {
  const c = CITIES[cityIdx] || CITIES[0];
  city = await loadCity(c.slug);
}

// Load the chosen city, then move on to the mode select screen.
function chooseCity(cityIdx) {
  if (cityLoading) return;
  cityLoading = true;
  swapCityData(cityIdx)
    .then(() => { gameState = 'modeSelect'; })
    .catch(err => console.error(err))
    .finally(() => { cityLoading = false; });
}

// ============================================================
// QUIZ STATE
// ============================================================

let gameState = 'title'; // title, citySelect, modeSelect, playing, answering, result
let quizMode = 0; // 10, 20, or 30
let currentStatementIdx = -1;
let answers = []; // {stmtIdx, answer: -1/0/1, belangrijk: bool}
let answeredZones = new Set(); // zone indices completed
let currentZoneStmtOffset = 0; // which statement within current zone NPC
let statementsPerZone = 1;
let extraBelangrijk = false;
let nearNPC = null; // reference to nearest interactable NPC
let activeNPC = null; // NPC currently talking to
let answerTab = 0; // 0=stem, 1=partijen, 2=meer weten, 3=argumenten

// Get statements for a given zone
function getZoneStatements(zoneIdx) {
  const themeStatements = city.statements.filter(s => s.theme === zoneIdx);
  return themeStatements.slice(0, statementsPerZone);
}

// Get all statement indices for the quiz
function getQuizStatements() {
  const result = [];
  for (let z = 0; z < 10; z++) {
    const stmts = city.statements.filter((s, i) => s.theme === z);
    for (let i = 0; i < statementsPerZone && i < stmts.length; i++) {
      result.push(city.statements.indexOf(stmts[i]));
    }
  }
  return result;
}

// Check if a zone is fully answered
function isZoneComplete(zoneIdx) {
  const stmts = getZoneStatements(zoneIdx);
  for (const s of stmts) {
    const si = city.statements.indexOf(s);
    if (!answers.find(a => a.stmtIdx === si)) return false;
  }
  return true;
}

// Get color representing the player's overall answer for a zone
// Green=eens, yellow=geen van beide, red=oneens, based on majority
function getZoneAnswerColor(zoneIdx) {
  const stmts = getZoneStatements(zoneIdx);
  let total = 0;
  for (const s of stmts) {
    const si = city.statements.indexOf(s);
    const a = answers.find(a => a.stmtIdx === si);
    if (a) total += a.answer;
  }
  if (total > 0) return PAL.eens;
  if (total < 0) return PAL.oneens;
  return PAL.neutraal;
}

// Count total answered
function countAnswered() {
  return answers.length;
}

// Calculate results
function calculateResults() {
  const results = [];
  for (let pi = 0; pi < city.parties.length; pi++) {
    const p = city.parties[pi];
    let score = 0, maxScore = 0;
    for (const a of answers) {
      const partyPos = p.pos[a.stmtIdx];
      const weight = a.belangrijk ? 2 : 1;
      score += a.answer * partyPos * weight;
      maxScore += Math.abs(partyPos) * weight;
    }
    const pct = maxScore > 0 ? Math.round(((score + maxScore) / (2 * maxScore)) * 100) : 50;
    results.push({ partyIdx: pi, pct: Math.max(0, Math.min(100, pct)) });
  }
  results.sort((a, b) => b.pct - a.pct);
  return results;
}

// Get next unanswered zone
function getNextUnansweredZone() {
  // Find closest unanswered zone to player
  let bestZone = -1, bestDist = Infinity;
  for (let z = 0; z < 10; z++) {
    if (!isZoneComplete(z)) {
      const d = distSq(player.x, player.y, ZONES[z].npcX, ZONES[z].npcY);
      if (d < bestDist) { bestDist = d; bestZone = z; }
    }
  }
  return bestZone;
}

// ============================================================
// GAME ENTITIES
// ============================================================

let player;
let npcs = [];

function initGame() {
  // Player starts at hub (Bestuur)
  player = new Player(hub.cx, hub.cy + 3);
  npcs = [];
  // Spawn one NPC per statement per zone
  const offsets = [
    { dx: 0, dy: 0 },
    { dx: 1.5, dy: -1.5 },
    { dx: -1.5, dy: 1.5 },
  ];
  for (let z = 0; z < 10; z++) {
    const stmts = city.statements.filter((s, i) => s.theme === z);
    const count = Math.min(statementsPerZone, stmts.length);
    for (let q = 0; q < count; q++) {
      const si = city.statements.indexOf(stmts[q]);
      const off = offsets[q] || offsets[0];
      npcs.push(new NPC(ZONES[z].npcX + off.dx, ZONES[z].npcY + off.dy, z, si));
    }
  }
  answers = [];
  answeredZones = new Set();
  currentStatementIdx = -1;
  activeNPC = null;
  nearNPC = null;
  createFollowers();
  createWanderers();
}

// ============================================================
// SAVE / LOAD
// ============================================================

function saveGame() {
  const data = {
    answers: answers,
    quizMode: quizMode,
    playerX: player.x,
    playerY: player.y,
    followerStates: followers.map(f => f.state),
  };
  localStorage.setItem('stemwijzer2026_save', JSON.stringify(data));
}

function loadGame() {
  try {
    const raw = localStorage.getItem('stemwijzer2026_save');
    if (!raw) return false;
    const data = JSON.parse(raw);
    answers = data.answers || [];
    quizMode = data.quizMode || 20;
    statementsPerZone = quizMode / 10;
    player.x = data.playerX || hub.cx;
    player.y = data.playerY || hub.cy + 3;
    // Rebuild answeredZones
    answeredZones = new Set();
    for (let z = 0; z < 10; z++) {
      if (isZoneComplete(z)) answeredZones.add(z);
    }
    // Restore follower states
    createFollowers();
    createWanderers();
    if (data.followerStates) {
      for (let i = 0; i < followers.length && i < data.followerStates.length; i++) {
        if (data.followerStates[i] === 'gone' || data.followerStates[i] === 'leaving') {
          followers[i].state = 'gone';
          followers[i].opacity = 0;
        }
      }
    }
    return true;
  } catch(e) { return false; }
}

// ============================================================
// UPDATE LOOP
// ============================================================

function updatePlaying() {
  // Zoom with +/- keys
  if (consumeKey('Equal') || consumeKey('NumpadAdd')) {
    zoomLevel = Math.min(ZOOM_MAX, zoomLevel + ZOOM_STEP);
  }
  if (consumeKey('Minus') || consumeKey('NumpadSubtract')) {
    zoomLevel = Math.max(ZOOM_MIN, zoomLevel - ZOOM_STEP);
  }

  player.handleInput();
  player.update();
  updateCamera(player);

  // Update NPCs
  for (const npc of npcs) {
    npc.update();
  }

  // Update party followers
  updateFollowers();

  // Update wandering crowd
  for (const w of wanderers) {
    w.update();
  }

  // Find nearest NPC
  nearNPC = null;
  let nearDist = Infinity;
  for (const npc of npcs) {
    const d = distSq(player.x, player.y, npc.x, npc.y);
    if (d < NPC_INTERACT_RANGE * NPC_INTERACT_RANGE && d < nearDist) {
      nearDist = d;
      nearNPC = npc;
    }
  }

  // Interact with NPC
  if (nearNPC && consumeKey('KeyI')) {
    const si = nearNPC.statementIdx;
    // Only interact if this NPC's statement hasn't been answered yet
    if (!answers.find(a => a.stmtIdx === si)) {
      currentStatementIdx = si;
      activeNPC = nearNPC;
      extraBelangrijk = false;
      answerTab = 0;
      overlayTransition = 0;
      gameState = 'answering';
    }
  }

  // Check if all questions answered
  const totalQ = quizMode;
  if (countAnswered() >= totalQ) {
    gameState = 'result';
    saveGame();
  }
}

function updateAnswering() {
  // Tab navigation
  if (consumeKey('ArrowLeft')) {
    answerTab = (answerTab - 1 + 4) % 4;
  }
  if (consumeKey('ArrowRight')) {
    answerTab = (answerTab + 1) % 4;
  }

  // Answer keys only work on Stem tab (tab 0)
  if (answerTab === 0) {
    if (consumeKey('Digit1') || consumeKey('Numpad1')) {
      answers.push({ stmtIdx: currentStatementIdx, answer: 1, belangrijk: extraBelangrijk });
      triggerPartyReactions(currentStatementIdx, 1);
      advanceAfterAnswer();
    }
    if (consumeKey('Digit2') || consumeKey('Numpad2')) {
      answers.push({ stmtIdx: currentStatementIdx, answer: 0, belangrijk: extraBelangrijk });
      triggerPartyReactions(currentStatementIdx, 0);
      advanceAfterAnswer();
    }
    if (consumeKey('Digit3') || consumeKey('Numpad3')) {
      answers.push({ stmtIdx: currentStatementIdx, answer: -1, belangrijk: extraBelangrijk });
      triggerPartyReactions(currentStatementIdx, -1);
      advanceAfterAnswer();
    }
    if (consumeKey('KeyT')) {
      extraBelangrijk = !extraBelangrijk;
    }
  }

}

function advanceAfterAnswer() {
  const zi = activeNPC.zoneIdx;
  // Recalculate running scores: may trigger followers to leave
  recalcRunningScores();

  // Each NPC has one question: return to playing after answering
  if (isZoneComplete(zi)) {
    answeredZones.add(zi);
  }
  gameState = 'playing';
  activeNPC = null;
  saveGame();

  // Check if all done
  if (countAnswered() >= quizMode) {
    gameState = 'result';
    saveGame();
  }
}
