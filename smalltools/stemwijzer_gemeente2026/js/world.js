// ============================================================
// QUIZ DATA: THEMES, UI TEXT, CITIES (per-city statements and parties: cities/*.json)
// ============================================================

const THEMES = [
  { id: 'wonen', name: 'Wonen', zone: 0 },
  { id: 'klimaat', name: 'Klimaat', zone: 1 },
  { id: 'veiligheid', name: 'Veiligheid', zone: 2 },
  { id: 'mobiliteit', name: 'Mobiliteit', zone: 3 },
  { id: 'economie', name: 'Economie', zone: 4 },
  { id: 'zorg', name: 'Zorg', zone: 5 },
  { id: 'onderwijs', name: 'Onderwijs', zone: 6 },
  { id: 'cultuur', name: 'Cultuur & Sport', zone: 7 },
  { id: 'diversiteit', name: 'Diversiteit', zone: 8 },
  { id: 'bestuur', name: 'Bestuur', zone: 9 },
];

let showEnglish = false;

const UI_TEXT = {
  title_main: { nl: 'StemWijzer', en: 'StemWijzer' },
  title_sub: { nl: 'Gemeente 2026', en: 'Municipality 2026' },
  title_date: { nl: 'Gemeenteraadsverkiezingen \u2014 18 maart 2026', en: 'Municipal Elections \u2014 March 18, 2026' },
  title_prompt: { nl: 'Druk op een toets of klik om te beginnen', en: 'Press any key or click to start' },
  title_disclaimer: { nl: 'Stellingen en partijposities zijn illustratief \u2014 niet officieel StemWijzer-materiaal', en: 'Statements and party positions are illustrative \u2014 not official StemWijzer material' },
  city_title: { nl: 'Kies je gemeente', en: 'Choose your municipality' },
  city_subtitle: { nl: 'Selecteer een beschikbare gemeente', en: 'Select an available municipality' },
  city_available: { nl: 'Beschikbaar', en: 'Available' },
  city_soon: { nl: 'Binnenkort beschikbaar', en: 'Coming soon' },
  city_hint: { nl: 'Gebruik pijltjestoetsen en Enter / Klik om te kiezen', en: 'Use arrow keys and Enter / Click to choose' },
  mode_title: { nl: 'Kies je quizmodus', en: 'Choose your quiz mode' },
  mode_quick: { nl: 'Snel', en: 'Quick' },
  mode_normal: { nl: 'Normaal', en: 'Standard' },
  mode_full: { nl: 'Volledig', en: 'Complete' },
  mode_quick_desc: { nl: '10 stellingen \u2014 1 per thema', en: '10 statements \u2014 1 per theme' },
  mode_normal_desc: { nl: '20 stellingen \u2014 2 per thema', en: '20 statements \u2014 2 per theme' },
  mode_full_desc: { nl: '30 stellingen \u2014 3 per thema', en: '30 statements \u2014 3 per theme' },
  mode_hint_desktop: { nl: 'Druk 1, 2 of 3 om te kiezen', en: 'Press 1, 2, or 3 to choose' },
  mode_hint_mobile: { nl: 'Tik op een modus om te kiezen', en: 'Tap a mode to choose' },
  hud_statements: { nl: 'Stellingen', en: 'Statements' },
  hud_talk: { nl: 'Praat', en: 'Talk' },
  hud_zoom: { nl: 'Zoom', en: 'Zoom' },
  hud_controls: { nl: 'WASD/pijltjes: lopen \u2022 Spatie: praten', en: 'WASD/arrows: walk \u2022 Space: talk' },
  theme_wonen: { nl: 'Wonen', en: 'Housing' },
  theme_klimaat: { nl: 'Klimaat', en: 'Climate' },
  theme_veiligheid: { nl: 'Veiligheid', en: 'Safety' },
  theme_mobiliteit: { nl: 'Mobiliteit', en: 'Mobility' },
  theme_economie: { nl: 'Economie', en: 'Economy' },
  theme_zorg: { nl: 'Zorg', en: 'Healthcare' },
  theme_onderwijs: { nl: 'Onderwijs', en: 'Education' },
  theme_cultuur: { nl: 'Cultuur & Sport', en: 'Culture & Sport' },
  theme_diversiteit: { nl: 'Diversiteit', en: 'Diversity' },
  theme_bestuur: { nl: 'Bestuur', en: 'Governance' },
  answer_statement: { nl: 'Stelling', en: 'Statement' },
  answer_of: { nl: 'van', en: 'of' },
  answer_eens: { nl: 'Eens', en: 'Agree' },
  answer_neutraal: { nl: 'Neutraal', en: 'Neutral' },
  answer_oneens: { nl: 'Oneens', en: 'Disagree' },
  answer_skip: { nl: 'Overslaan', en: 'Skip' },
  answer_belangrijk: { nl: 'Extra belangrijk', en: 'Extra important' },
  answer_tab_stem: { nl: 'Stem', en: 'Vote' },
  answer_tab_partijen: { nl: 'Partijen', en: 'Parties' },
  answer_tab_meer: { nl: 'Meer weten', en: 'Learn more' },
  answer_tab_args: { nl: 'Argumenten', en: 'Arguments' },
  answer_voor: { nl: 'Voor', en: 'For' },
  answer_tegen: { nl: 'Tegen', en: 'Against' },
  answer_party_eens: { nl: 'Eens', en: 'Agree' },
  answer_party_oneens: { nl: 'Oneens', en: 'Disagree' },
  answer_party_neutraal: { nl: 'Neutraal', en: 'Neutral' },
  result_title: { nl: 'Jouw Uitslag', en: 'Your Results' },
  result_restart: { nl: 'Druk R om opnieuw te beginnen', en: 'Press R to restart' },
  result_click_hint: { nl: 'Klik op een partij voor meer informatie', en: 'Click a party for more info' },
  result_disclaimer: { nl: 'Deze uitslag is illustratief en niet gebaseerd op officiele StemWijzer-data.', en: 'These results are illustrative and not based on official StemWijzer data.' },
  illustrative: { nl: 'illustratief', en: 'illustrative' },
};

const THEME_KEYS = ['theme_wonen','theme_klimaat','theme_veiligheid','theme_mobiliteit','theme_economie','theme_zorg','theme_onderwijs','theme_cultuur','theme_diversiteit','theme_bestuur'];

function t(key) {
  const entry = UI_TEXT[key];
  if (!entry) return key;
  return showEnglish ? entry.en : entry.nl;
}

function toggleLanguage() {
  // Language toggle disabled: Dutch only
}

// City selection data
const CITIES = [
  { name: 'Rotterdam', slug: 'rotterdam', available: true },
  { name: 'Amsterdam', slug: 'amsterdam', available: true },
  { name: 'Den Haag', slug: 'den-haag', available: true },
  { name: 'Utrecht', slug: 'utrecht', available: true },
  { name: 'Eindhoven', slug: 'eindhoven', available: true },
  { name: 'Groningen', slug: 'groningen', available: true },
  { name: 'Nijmegen', slug: 'nijmegen', available: true },
];
let selectedCity = 0;

// ============================================================
// MAP DATA: 60x60 grid with 10 zones
// ============================================================

// Zone definitions: center coords, radius, tile types
const ZONES = [
  { name: 'Wonen', cx: 15, cy: 10, r: 6, floor: 'brick', npcX: 15, npcY: 10, col: PAL.zWonen },
  { name: 'Klimaat', cx: 45, cy: 10, r: 6, floor: 'park', npcX: 45, npcY: 10, col: PAL.zKlimaat },
  { name: 'Veiligheid', cx: 10, cy: 25, r: 6, floor: 'cobble', npcX: 10, npcY: 25, col: PAL.zVeilig },
  { name: 'Mobiliteit', cx: 50, cy: 25, r: 6, floor: 'road', npcX: 50, npcY: 25, col: PAL.zMobiel },
  { name: 'Economie', cx: 15, cy: 45, r: 6, floor: 'market', npcX: 15, npcY: 45, col: PAL.zEconomie },
  { name: 'Zorg', cx: 45, cy: 45, r: 6, floor: 'clean', npcX: 45, npcY: 45, col: PAL.zZorg },
  { name: 'Onderwijs', cx: 10, cy: 55, r: 5, floor: 'school', npcX: 10, npcY: 55, col: PAL.zOnderwijs },
  { name: 'Cultuur & Sport', cx: 50, cy: 55, r: 5, floor: 'stage', npcX: 50, npcY: 55, col: PAL.zCultuur },
  { name: 'Diversiteit', cx: 25, cy: 50, r: 5, floor: 'mosaic', npcX: 25, npcY: 50, col: PAL.zDivers },
  { name: 'Bestuur', cx: 30, cy: 30, r: 7, floor: 'marble', npcX: 30, npcY: 30, col: PAL.zBestuur },
];

// Tile types: 0=grass, 1=path, 2=water, 3=wall(solid)
// We generate the map procedurally from zone definitions
const map = [];
for (let y = 0; y < MAP_H; y++) {
  map[y] = [];
  for (let x = 0; x < MAP_W; x++) {
    map[y][x] = { type: 0, zone: -1 }; // default grass
  }
}

// Place zone floors
function distSq(x1, y1, x2, y2) { return (x1-x2)*(x1-x2) + (y1-y2)*(y1-y2); }

for (let zi = 0; zi < ZONES.length; zi++) {
  const z = ZONES[zi];
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (distSq(x, y, z.cx, z.cy) <= z.r * z.r) {
        map[y][x] = { type: 1, zone: zi };
      }
    }
  }
}

// Connect zones with paths (simple line paths)
function carvePath(x1, y1, x2, y2) {
  let x = x1, y = y1;
  while (x !== x2 || y !== y2) {
    if (map[y] && map[y][x] && map[y][x].type === 0) {
      map[y][x] = { type: 1, zone: -1 };
    }
    // Also carve width of 2
    if (map[y] && map[y][x+1] && map[y][x+1].type === 0) {
      map[y][x+1] = { type: 1, zone: -1 };
    }
    if (x < x2) x++; else if (x > x2) x--;
    if (x === x2) { if (y < y2) y++; else if (y > y2) y--; }
  }
}

// Connect all zones to central hub (Bestuur, zone 9)
const hub = ZONES[9];
for (let i = 0; i < 9; i++) {
  carvePath(ZONES[i].cx, ZONES[i].cy, hub.cx, hub.cy);
}
// Also connect adjacent zones for more paths
carvePath(ZONES[0].cx, ZONES[0].cy, ZONES[1].cx, ZONES[1].cy);
carvePath(ZONES[2].cx, ZONES[2].cy, ZONES[3].cx, ZONES[3].cy);
carvePath(ZONES[4].cx, ZONES[4].cy, ZONES[5].cx, ZONES[5].cy);
carvePath(ZONES[6].cx, ZONES[6].cy, ZONES[8].cx, ZONES[8].cy);
carvePath(ZONES[7].cx, ZONES[7].cy, ZONES[8].cx, ZONES[8].cy);

// Add water features: small subtle canals
function carveWater(x, y) {
  if (x >= 0 && x < MAP_W && y >= 0 && y < MAP_H && map[y][x].type === 0) {
    map[y][x] = { type: 2, zone: -1 };
  }
}

// East-west canal: single tile wide, partial stretch
for (let x = 20; x < 40; x++) {
  carveWater(x, 18);
}

// Short north-south canal
for (let y = 22; y < 34; y++) {
  carveWater(38, y);
}

// Small canal near south
for (let x = 8; x < 18; x++) {
  carveWater(x, 48);
}

// Place walls around zone edges for visual boundaries
for (let zi = 0; zi < ZONES.length; zi++) {
  const z = ZONES[zi];
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (map[y][x].zone === zi) {
        // Check if edge tile
        const neighbors = [[0,-1],[0,1],[-1,0],[1,0]];
        for (const [dx, dy] of neighbors) {
          const nx = x+dx, ny = y+dy;
          if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
          if (map[ny][nx].type === 0) {
            // Don't wall over paths: only pure grass
            let isPath = false;
            for (const [dx2, dy2] of neighbors) {
              const nnx = nx+dx2, nny = ny+dy2;
              if (nnx >= 0 && nny >= 0 && nnx < MAP_W && nny < MAP_H && map[nny][nnx].type === 1) isPath = true;
            }
            if (!isPath && Math.random() < 0.3) {
              map[ny][nx] = { type: 3, zone: zi };
            }
          }
        }
      }
    }
  }
}

function isSolid(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return true;
  return map[ty][tx].type === 3 || map[ty][tx].type === 2;
}
