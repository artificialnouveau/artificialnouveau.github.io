// ============================================================
// STEMWIJZER ROTTERDAM 2026: Isometric Quiz Game
// Rotterdam Gemeenteraadsverkiezingen 2026 (18 maart)
// NB: Stellingen en partijposities zijn illustratief, niet officieel.
// ============================================================

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// --- CONSTANTS / CONFIG ---
const TILE = 32;
const MAP_W = 60, MAP_H = 60;
const ISO_W = TILE * 2, ISO_H = TILE;
const PLAYER_SPEED = 1.8;
const FPS = 60;
const FRAME_TIME = 1000 / FPS;
const NPC_INTERACT_RANGE = 2.5;

const isMobile = /Android|iPhone|iPad|iPod|webOS/i.test(navigator.userAgent) || ('ontouchstart' in window);
let screenW, screenH, dpr = 1;

// --- MOBILE TOUCH CONTROLS ---
let touchDrag = null; // {startX, startY, lastX, lastY} for swipe-to-scroll
let pinchDist0 = 0; // initial pinch distance for zoom
let touchHandledClick = 0; // timestamp to suppress synthetic click after touch
let overlaySwipeX = 0; // horizontal drag offset for dismissing answer overlay
function resize() {
  dpr = window.devicePixelRatio || 1;
  screenW = window.innerWidth;
  screenH = window.innerHeight;
  canvas.width = screenW * dpr;
  canvas.height = screenH * dpr;
  canvas.style.width = screenW + 'px';
  canvas.style.height = screenH + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener('resize', resize);

// --- PALETTES ---
const PAL = {
  // Player
  skin: '#b8a0d0', hair: '#2a1a10', shirt: '#d04820', pants: '#1a3a6a', // player: neutral lavender
  shoes: '#1a1a1a', outline: '#000000', white: '#f8f8f0',
  // Environment base: flat bold Caulfield colors
  cobble1: '#8a7868', cobble2: '#8a7868', grass1: '#3a8830', grass2: '#3a8830',
  water1: '#1848a0', water2: '#1848a0', wall: '#5a5048', wallTop: '#6a6058',
  path1: '#c8b888', path2: '#c8b888',
  // Zone-specific: bold flat
  zWonen: '#d05830', zKlimaat: '#28983a', zVeilig: '#2858a8', zMobiel: '#585858',
  zEconomie: '#d8a010', zZorg: '#d84878', zOnderwijs: '#3078c8', zCultuur: '#9830a0',
  zDivers: '#d89020', zBestuur: '#606890',
  // Decorations
  brick: '#b83818', roof: '#8a2010', window: '#68b0e0', door: '#483010',
  crane: '#e08000', solar: '#1838a0', panel: '#2868c0',
  tulipR: '#d82040', tulipY: '#e8b800', tulipP: '#9018a0', stem: '#1a5818',
  tram: '#cc2020', bike: '#383838',
  // UI: bold flat panels with strong borders
  uiBg: '#f0eade', uiBorder: '#000000', uiText: '#1a1a1a',
  gold: '#d8a010', accent: '#d05020', eens: '#28983a', neutraal: '#a09030',
  oneens: '#c82020', belangrijk: '#e8b800',
  // NPC base
  npcSkin: '#d4a574', npcOutline: '#000000', // default, overridden per character
};

// --- ZONE AMBIENT COLORS (flat bold Caulfield tints) ---
const ZONE_AMBIENT = [
  { r: 208, g: 88, b: 48, a: 0.05 },    // Wonen: terracotta
  { r: 40, g: 152, b: 58, a: 0.05 },     // Klimaat: deep green
  { r: 40, g: 88, b: 168, a: 0.05 },     // Veiligheid: navy
  { r: 88, g: 88, b: 88, a: 0.03 },      // Mobiliteit: graphite
  { r: 216, g: 160, b: 16, a: 0.05 },    // Economie: mustard
  { r: 216, g: 72, b: 120, a: 0.05 },    // Zorg: magenta
  { r: 48, g: 120, b: 200, a: 0.05 },    // Onderwijs: cobalt
  { r: 152, g: 48, b: 160, a: 0.05 },    // Cultuur: violet
  { r: 216, g: 144, b: 32, a: 0.04 },    // Diversiteit: ochre
  { r: 96, g: 104, b: 144, a: 0.04 },    // Bestuur: slate
];

// --- TILE COLOR VARIATION ---
function tileColorVariation(hexColor, tx, ty) {
  const hash = ((tx * 2654435761) ^ (ty * 2246822519)) >>> 0;
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  const dr = ((hash & 0xFF) % 9) - 4;
  const dg = (((hash >> 8) & 0xFF) % 9) - 4;
  const db = (((hash >> 16) & 0xFF) % 9) - 4;
  const clamp = (v) => Math.max(0, Math.min(255, v));
  return `rgb(${clamp(r + dr)},${clamp(g + dg)},${clamp(b + db)})`;
}

// --- PARTICLE SYSTEM ---
const particles = [];
const MAX_PARTICLES = 100;

function spawnZoneParticle(zone, cx, cy) {
  if (particles.length >= MAX_PARTICLES) return;
  const spread = 80;
  const x = cx + (Math.random() - 0.5) * spread;
  const y = cy + (Math.random() - 0.5) * spread;
  let color, size, vx, vy, life;

  switch (zone) {
    case 1: // Klimaat: bright floating leaves
      color = `rgba(${100 + Math.random()*50|0},${210 + Math.random()*45|0},${80 + Math.random()*40|0},0.8)`;
      size = 2 + Math.random() * 2.5; vx = (Math.random() - 0.5) * 0.3; vy = 0.1 + Math.random() * 0.2; life = 180; break;
    case 4: // Economie: sunny sparkles
      color = `rgba(${245 + Math.random()*10|0},${220 + Math.random()*35|0},${60 + Math.random()*60|0},0.9)`;
      size = 1.5 + Math.random() * 2; vx = (Math.random() - 0.5) * 0.4; vy = -0.1 - Math.random() * 0.2; life = 100; break;
    case 7: // Cultuur: bright confetti
      const hue = Math.random() * 360;
      color = `hsla(${hue},90%,70%,0.8)`;
      size = 2 + Math.random() * 2.5; vx = (Math.random() - 0.5) * 0.5; vy = 0.15 + Math.random() * 0.15; life = 150; break;
    case 5: // Zorg: bubblegum pink bubbles
      color = `rgba(${255},${150 + Math.random()*80|0},${190 + Math.random()*50|0},0.6)`;
      size = 2.5 + Math.random() * 2.5; vx = (Math.random() - 0.5) * 0.15; vy = -0.08 - Math.random() * 0.1; life = 200; break;
    case 2: // Veiligheid: soft blue twinkles
      color = `rgba(${140 + Math.random()*40|0},${190 + Math.random()*40|0},${255},0.6)`;
      size = 1.5 + Math.random() * 1.5; vx = (Math.random() - 0.5) * 0.2; vy = -0.05 - Math.random() * 0.1; life = 140; break;
    default: // gentle floating motes: warm white
      color = `rgba(255,255,230,${0.2 + Math.random()*0.2})`;
      size = 1 + Math.random() * 1.5; vx = (Math.random() - 0.5) * 0.1; vy = -0.05 - Math.random() * 0.05; life = 200; break;
  }
  particles.push({ x, y, vx, vy, life, maxLife: life, color, size });
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy; p.life--;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles() {
  for (const p of particles) {
    const alpha = Math.min(1, p.life / (p.maxLife * 0.2), (p.maxLife - p.life) / 15);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- CAULFIELD PANEL: flat fill, bold black border ---
function drawGlassPanel(x, y, w, h, radius, borderColor) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius || 0);
  ctx.fillStyle = PAL.uiBg;
  ctx.fill();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  if (borderColor && borderColor !== '#000000') {
    // Color accent line on left edge
    ctx.fillStyle = borderColor;
    ctx.fillRect(x, y, 4, h);
  }
  ctx.restore();
}

// --- CHARACTER SHADOW (disabled: flat Caulfield style) ---
function drawCharacterShadow(sx, sy, w, h) {
  // No shadows in Caulfield style
}

// --- OVERLAY TRANSITION ---
let overlayTransition = 0;

// --- INPUT SYSTEM ---
const keys = {};
const justPressed = {};
window.addEventListener('keydown', e => {
  if (!keys[e.code]) justPressed[e.code] = true;
  keys[e.code] = true;
  e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
function consumeKey(code) { if (justPressed[code]) { justPressed[code] = false; return true; } return false; }
function clearJustPressed() { for (let k in justPressed) justPressed[k] = false; }

// Mouse wheel zoom disabled: use +/- keys instead

// Mouse click tracking
let resultRowRects = []; // [{x, y, w, h, partyIdx}]
let clickTarget = null; // {worldX, worldY} for click-to-move
let mousePos = { x: 0, y: 0 }; // track mouse position

canvas.addEventListener('click', e => {
  // Suppress synthetic click after touch interaction
  if (isMobile && Date.now() - touchHandledClick < 400) return;
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;

  if (gameState === 'title') {
    // Language toggle button detection
    const midX = screenW / 2;
    const titleY = screenH * 0.22;
    const panelW = Math.min(580, screenW * 0.75);
    const panelH = 155;
    const px = midX - panelW / 2;
    const py = titleY - 52;
    const langBtnX = px + panelW - 60;
    const langBtnY = py + panelH - 30;
    // Click anywhere else to start
    if (loadGame() && answers.length > 0 && answers.length < quizMode) {
      gameState = 'playing';
    } else {
      gameState = 'citySelect';
      selectedCity = 0;
    }
    return;
  }

  if (gameState === 'citySelect') {
    // Click on city boxes: must match drawCitySelect positions
    const boxW = Math.min(400, screenW - 40), boxH = isMobile ? 44 : 52;
    const boxGap = isMobile ? 50 : 62;
    const startY = screenH * (isMobile ? 0.18 : 0.22);
    for (let i = 0; i < CITIES.length; i++) {
      const y = startY + i * boxGap;
      const bx = screenW/2 - boxW/2;
      if (mx >= bx && mx <= bx + boxW && my >= y && my <= y + boxH) {
        selectedCity = i;
        if (CITIES[i].available) {
          chooseCity(i);
        }
        return;
      }
    }
    return;
  }

  if (gameState === 'modeSelect') {
    // Click on mode boxes: must match drawModeSelect positions
    const modes = [
      { count: 10, perZone: 1 },
      { count: 20, perZone: 2 },
      { count: 30, perZone: 3 },
    ];
    const boxW = Math.min(400, screenW - 40), boxH = isMobile ? 60 : 70;
    const modeGap = isMobile ? 80 : 100;
    for (let i = 0; i < modes.length; i++) {
      const y = screenH * 0.30 + i * modeGap;
      const bx = screenW/2 - boxW/2;
      if (mx >= bx && mx <= bx + boxW && my >= y && my <= y + boxH) {
        quizMode = modes[i].count;
        statementsPerZone = modes[i].perZone;
        initGame();
        gameState = 'playing';
        return;
      }
    }
    return;
  }

  if (gameState === 'playing') {
    // On mobile, playing state is handled entirely by touch events: skip click handler
    if (isMobile) return;
    // Check if clicking on an NPC to interact
    for (const npc of npcs) {
      const ns = worldToScreen(npc.x, npc.y);
      const nsx = ns.x - camera.x;
      const nsy = ns.y - camera.y;
      // Scale click area by zoom
      const s = zoomLevel;
      const clickX = mx / s;
      const clickY = my / s;
      if (Math.abs(clickX - nsx) < 20 && Math.abs(clickY - nsy) < 30) {
        const d = distSq(player.x, player.y, npc.x, npc.y);
        if (d < NPC_INTERACT_RANGE * NPC_INTERACT_RANGE) {
          // Close enough: interact with this NPC's specific statement
          const si = npc.statementIdx;
          if (!answers.find(a => a.stmtIdx === si)) {
            currentStatementIdx = si;
            activeNPC = npc;
            extraBelangrijk = false;
            answerTab = 0;
            overlayTransition = 0;
            gameState = 'answering';
            return;
          }
        } else {
          // Too far: walk toward the NPC
          clickTarget = { x: npc.x, y: npc.y };
          return;
        }
      }
    }
    // Click to move: convert screen click to world position
    const s = zoomLevel;
    const worldClick = screenToWorld(mx / s + camera.x, my / s + camera.y);
    clickTarget = { x: worldClick.x, y: worldClick.y };
    return;
  }

  if (gameState === 'answering') {
    // Don't accept clicks until overlay is visible
    if (overlayTransition < 0.8) return;
    // Calculate button positions (must match drawAnswerOverlay)
    const pw = Math.min(650, screenW - 20);
    const ph = Math.min(480, screenH - 30);
    const px0 = (screenW - pw) / 2;
    const py0 = (screenH - ph) / 2;
    const tabH = 30;
    const tabY = py0 + 160;
    const contentY = tabY + tabH + 10;

    // Tab clicks
    const tabW = pw / 4;
    if (my >= tabY && my <= tabY + tabH) {
      for (let i = 0; i < 4; i++) {
        const tx = px0 + i * tabW;
        if (mx >= tx && mx <= tx + tabW) {
          answerTab = i;
          return;
        }
      }
    }

    if (answerTab === 0) {
      // Answer button clicks
      const btnY = contentY + 20;
      const btnGap = isMobile ? 8 : 20;
      const btnW = Math.min(150, (pw - 40 - btnGap * 2) / 3), btnH = 45;
      const totalBtnW = btnW * 3 + btnGap * 2;
      const startX = (screenW - totalBtnW) / 2;
      const answerValues = [1, 0, -1];

      for (let i = 0; i < 3; i++) {
        const bx = startX + i * (btnW + btnGap);
        if (mx >= bx && mx <= bx + btnW && my >= btnY && my <= btnY + btnH) {
          answers.push({ stmtIdx: currentStatementIdx, answer: answerValues[i], belangrijk: extraBelangrijk });
          triggerPartyReactions(currentStatementIdx, answerValues[i]);
          advanceAfterAnswer();
          return;
        }
      }

      // Extra belangrijk toggle click
      const tbY = btnY + btnH + 30;
      if (my >= tbY - 15 && my <= tbY + 5 && mx >= screenW/2 - 100 && mx <= screenW/2 + 100) {
        extraBelangrijk = !extraBelangrijk;
        return;
      }
    }
    return;
  }

  if (gameState === 'result') {
    // Party row clicks (open URL)
    for (const row of resultRowRects) {
      if (mx >= row.x && mx <= row.x + row.w && my >= row.y && my <= row.y + row.h) {
        const p = city.parties[row.partyIdx];
        if (p.url) window.open(p.url, '_blank');
        return;
      }
    }
    return;
  }
});

canvas.addEventListener('mousemove', e => {
  const rect = canvas.getBoundingClientRect();
  mousePos.x = e.clientX - rect.left;
  mousePos.y = e.clientY - rect.top;

  if (gameState === 'result') {
    let hovering = false;
    for (const row of resultRowRects) {
      if (mousePos.x >= row.x && mousePos.x <= row.x + row.w && mousePos.y >= row.y && mousePos.y <= row.y + row.h) {
        hovering = true; break;
      }
    }
    canvas.style.cursor = hovering ? 'pointer' : 'default';
  } else if (gameState === 'citySelect' || gameState === 'modeSelect' || gameState === 'answering') {
    canvas.style.cursor = 'pointer';
  } else if (gameState === 'playing') {
    canvas.style.cursor = 'crosshair';
  } else {
    canvas.style.cursor = 'default';
  }
});

// --- MOBILE TOUCH: swipe-to-scroll, pinch-to-zoom, tap-to-interact ---
if (isMobile) {
  canvas.addEventListener('touchstart', e => {
    if (gameState === 'playing') {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchDist0 = Math.sqrt(dx * dx + dy * dy);
        touchDrag = null;
        e.preventDefault();
        return;
      }
      if (e.touches.length === 1) {
        const t = e.touches[0];
        touchDrag = { startX: t.clientX, startY: t.clientY, lastX: t.clientX, lastY: t.clientY, moved: false };
        e.preventDefault();
      }
    } else if (gameState === 'answering') {
      if (e.touches.length === 1) {
        const t = e.touches[0];
        touchDrag = { startX: t.clientX, startY: t.clientY, lastX: t.clientX, lastY: t.clientY, moved: false };
        e.preventDefault();
      }
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', e => {
    if (gameState === 'playing') {
      if (e.touches.length === 2 && pinchDist0 > 0) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const scale = dist / pinchDist0;
        zoomLevel = Math.max(0.4, Math.min(2.5, zoomLevel * scale));
        pinchDist0 = dist;
        e.preventDefault();
        return;
      }
      if (touchDrag && e.touches.length === 1) {
        const t = e.touches[0];
        const ddx = t.clientX - touchDrag.lastX;
        const ddy = t.clientY - touchDrag.lastY;
        if (Math.abs(t.clientX - touchDrag.startX) > 8 || Math.abs(t.clientY - touchDrag.startY) > 8) {
          touchDrag.moved = true;
        }
        const speed = 0.08 / zoomLevel;
        player.x -= (ddx + ddy) * speed;
        player.y -= (-ddx + ddy) * speed;
        clickTarget = null;
        touchDrag.lastX = t.clientX;
        touchDrag.lastY = t.clientY;
        e.preventDefault();
      }
    } else if (gameState === 'answering') {
      if (touchDrag && e.touches.length === 1) {
        const t = e.touches[0];
        const dy = t.clientY - touchDrag.startY;
        const dx = t.clientX - touchDrag.startX;
        if (Math.abs(dy) > 8 || Math.abs(dx) > 8) {
          touchDrag.moved = true;
        }
        // Track horizontal swipe for dismiss, only allow rightward
        overlaySwipeX = Math.max(0, dx);
        touchDrag.lastX = t.clientX;
        touchDrag.lastY = t.clientY;
        e.preventDefault();
      }
    }
  }, { passive: false });

  canvas.addEventListener('touchend', e => {
    if (gameState === 'answering') {
      if (touchDrag && touchDrag.moved) {
        touchHandledClick = Date.now();
        const dx = touchDrag.lastX - touchDrag.startX;
        // Swipe right to dismiss overlay (threshold: 80px)
        if (dx > 80) {
          overlaySwipeX = 0;
          gameState = 'playing';
          touchDrag = null;
          return;
        }
        overlaySwipeX = 0;
      }
      touchDrag = null;
      return;
    }
    if (gameState !== 'playing') { touchDrag = null; pinchDist0 = 0; return; }
    if (pinchDist0 > 0) { pinchDist0 = 0; return; }
    // If it was a tap (no drag), check HUD buttons then NPC interaction
    if (touchDrag && !touchDrag.moved) {
      touchHandledClick = Date.now();
      const tapX = touchDrag.startX;
      const tapY = touchDrag.startY;

      // HUD buttons (zoom+, zoom-, reset): top right
      const btnS = 40, btnX = screenW - btnS - 10;
      if (tapX >= btnX && tapX <= btnX + btnS) {
        if (tapY >= 10 && tapY <= 50) { zoomLevel = Math.min(2.5, zoomLevel + 0.15); }
        else if (tapY >= 56 && tapY <= 96) { zoomLevel = Math.max(0.4, zoomLevel - 0.15); }
        else if (tapY >= 102 && tapY <= 142) { gameState = 'title'; answers = []; }
      } else if (nearNPC) {
        const si = nearNPC.statementIdx;
        if (!answers.find(a => a.stmtIdx === si)) {
          currentStatementIdx = si;
          activeNPC = nearNPC;
          extraBelangrijk = false;
          answerTab = 0;
          overlayTransition = 0;
          gameState = 'answering';
        }
      }
    }
    touchDrag = null;
  });
}

// --- ISOMETRIC ENGINE ---
function worldToScreen(wx, wy) {
  return {
    x: (wx - wy) * (ISO_W / 2),
    y: (wx + wy) * (ISO_H / 2)
  };
}
function screenToWorld(sx, sy) {
  return {
    x: (sx / (ISO_W / 2) + sy / (ISO_H / 2)) / 2,
    y: (sy / (ISO_H / 2) - sx / (ISO_W / 2)) / 2
  };
}

const camera = { x: 0, y: 0, targetX: 0, targetY: 0 };
let zoomLevel = isMobile ? 1.5 : 1.75;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.25;
function updateCamera(target) {
  const s = worldToScreen(target.x, target.y);
  camera.targetX = s.x - screenW / (2 * zoomLevel);
  camera.targetY = s.y - screenH / (2 * zoomLevel);
  camera.x += (camera.targetX - camera.x) * 0.08;
  camera.y += (camera.targetY - camera.y) * 0.08;
}
