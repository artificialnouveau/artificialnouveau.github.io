// ============================================================
// MAIN RENDER
// ============================================================

function renderPlaying() {
  // Clear: flat Caulfield olive-green
  ctx.fillStyle = '#3a8830';
  ctx.fillRect(0, 0, screenW, screenH);

  // Apply zoom
  ctx.save();
  ctx.scale(zoomLevel, zoomLevel);

  // Determine visible tile range (account for zoom)
  const margin = 4;
  const viewW = screenW / zoomLevel;
  const viewH = screenH / zoomLevel;
  const topLeft = screenToWorld(camera.x - ISO_W, camera.y - ISO_H * 2);
  const bottomRight = screenToWorld(camera.x + viewW + ISO_W, camera.y + viewH + ISO_H * 2);
  const minTX = Math.max(0, Math.floor(topLeft.x) - margin);
  const minTY = Math.max(0, Math.floor(topLeft.y) - margin);
  const maxTX = Math.min(MAP_W - 1, Math.ceil(bottomRight.x) + margin);
  const maxTY = Math.min(MAP_H - 1, Math.ceil(bottomRight.y) + margin);

  // Collect all renderables for depth sorting
  const renderList = [];

  // Tiles
  for (let ty = minTY; ty <= maxTY; ty++) {
    for (let tx = minTX; tx <= maxTX; tx++) {
      const s = worldToScreen(tx, ty);
      const sx = s.x - camera.x;
      const sy = s.y - camera.y;
      renderList.push({ type: 'tile', tx, ty, sx, sy, depth: tx + ty });
    }
  }

  // NPCs
  for (const npc of npcs) {
    const s = worldToScreen(npc.x, npc.y);
    renderList.push({
      type: 'npc', entity: npc,
      sx: s.x - camera.x, sy: s.y - camera.y,
      depth: npc.x + npc.y
    });
  }

  // Wandering crowd
  for (const w of wanderers) {
    const ws = worldToScreen(w.x, w.y);
    const wsx = ws.x - camera.x;
    const wsy = ws.y - camera.y;
    const vW = screenW / zoomLevel;
    const vH = screenH / zoomLevel;
    if (wsx > -60 && wsx < vW + 60 && wsy > -60 && wsy < vH + 60) {
      renderList.push({
        type: 'wanderer', entity: w,
        sx: wsx, sy: wsy,
        depth: w.x + w.y
      });
    }
  }

  // Party followers: only show top parties after first answer
  if (answers.length > 0) {
    // Calculate current scores to find top parties
    const results = calculateResults();
    const topPartyIndices = new Set(results.slice(0, 5).map(r => r.partyIdx));
    for (const f of followers) {
      if (f.state === 'gone') continue;
      if (!topPartyIndices.has(f.partyIdx)) continue;
      const fs = worldToScreen(f.x, f.y);
      renderList.push({
        type: 'follower', entity: f,
        sx: fs.x - camera.x, sy: fs.y - camera.y,
        depth: f.x + f.y
      });
    }
  }

  // Player
  const ps = worldToScreen(player.x, player.y);
  renderList.push({
    type: 'player',
    sx: ps.x - camera.x, sy: ps.y - camera.y,
    depth: player.x + player.y
  });

  // Sort by depth
  renderList.sort((a, b) => a.depth - b.depth);

  // Render
  for (const item of renderList) {
    if (item.type === 'tile') {
      drawTile(item.sx, item.sy, item.tx, item.ty);
      // Decorations
      const tile = map[item.ty][item.tx];
      if (tile.zone >= 0 && tile.type === 1) {
        drawZoneDecoration(item.sx, item.sy, item.tx, item.ty, tile.zone);
      }
    } else if (item.type === 'npc') {
      const npc = item.entity;
      const highlight = nearNPC === npc && !answers.find(a => a.stmtIdx === npc.statementIdx);
      drawCharacterShadow(item.sx, item.sy, 20, 14);
      drawNPCSprite(item.sx, item.sy, npc.zoneIdx, npc.frame, highlight, npc.skinTone);
    } else if (item.type === 'wanderer') {
      drawWandererSprite(item.sx, item.sy, item.entity);
    } else if (item.type === 'follower') {
      drawCharacterShadow(item.sx, item.sy, 14, 10);
      drawFollowerSprite(item.sx, item.sy, item.entity);
    } else if (item.type === 'player') {
      drawCharacterShadow(item.sx, item.sy, 22, 16);
      drawPlayerSprite(item.sx, item.sy, player.dir, player.moving ? player.frame : 0);
    }
  }

  // Zone ground labels (overlay, drawn on top of tiles)
  for (let zi = 0; zi < ZONES.length; zi++) {
    const z = ZONES[zi];
    const s = worldToScreen(z.cx, z.cy);
    const lsx = s.x - camera.x;
    const lsy = s.y - camera.y;
    const vW = screenW / zoomLevel;
    const vH = screenH / zoomLevel;
    if (lsx > -200 && lsx < vW + 200 && lsy > -200 && lsy < vH + 200) {
      drawZoneGroundLabel(zi, lsx, lsy);
    }
  }

  // Navigation arrows (overlay, in zoomed space)
  drawNavigationArrows();

  // Show "Beantwoord" above all answered NPCs
  for (const npc of npcs) {
    const a = answers.find(a => a.stmtIdx === npc.statementIdx);
    if (a) {
      const s = worldToScreen(npc.x, npc.y);
      const sx = s.x - camera.x, sy = s.y - camera.y - 50;
      const col = a.answer > 0 ? PAL.eens : (a.answer < 0 ? PAL.oneens : PAL.neutraal);
      ctx.textAlign = 'center';
      ctx.font = "bold 14px 'Inter', sans-serif";
      ctx.fillStyle = col;
      ctx.fillText('\u2713', sx, sy);
    }
  }

  // NPC interaction prompt (in zoomed space)
  drawNPCPrompt();

  // End zoom transform
  ctx.restore();

  // Ambient zone color tint
  {
    const pTileX = Math.max(0, Math.min(MAP_W-1, Math.floor(player.x)));
    const pTileY = Math.max(0, Math.min(MAP_H-1, Math.floor(player.y)));
    const pZone = map[pTileY][pTileX].zone;
    if (pZone >= 0 && pZone < ZONE_AMBIENT.length) {
      const amb = ZONE_AMBIENT[pZone];
      ctx.fillStyle = `rgba(${amb.r},${amb.g},${amb.b},${amb.a})`;
      ctx.fillRect(0, 0, screenW, screenH);
    }
  }

  // No vignette: flat Caulfield style

  // HUD (screen space, not zoomed)
  drawHUD();

  // Party reactions (screen space)
  drawPartyReactions();
}

// ============================================================
// GAME LOOP
// ============================================================

let lastTime = 0;
let accumulator = 0;

function gameLoop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  const dt = timestamp - lastTime;
  lastTime = timestamp;
  accumulator += dt;

  // Fixed timestep updates
  while (accumulator >= FRAME_TIME) {
    accumulator -= FRAME_TIME;

    switch (gameState) {
      case 'title':
        // Any key to proceed
        for (const k in justPressed) {
          if (justPressed[k]) {
            // Check for saved game
            if (loadGame() && answers.length > 0 && answers.length < quizMode) {
              gameState = 'playing';
            } else {
              gameState = 'citySelect';
              selectedCity = 0;
            }
            clearJustPressed();
            break;
          }
        }
        break;

      case 'citySelect':
        if (consumeKey('ArrowUp')) {
          selectedCity = (selectedCity - 1 + CITIES.length) % CITIES.length;
        }
        if (consumeKey('ArrowDown')) {
          selectedCity = (selectedCity + 1) % CITIES.length;
        }
        if (consumeKey('Enter') || consumeKey('Space')) {
          if (CITIES[selectedCity].available) {
            chooseCity(selectedCity);
          }
        }
        break;

      case 'modeSelect':
        if (consumeKey('Digit1') || consumeKey('Numpad1')) {
          quizMode = 10; statementsPerZone = 1;
          initGame(); gameState = 'playing';
        }
        if (consumeKey('Digit2') || consumeKey('Numpad2')) {
          quizMode = 20; statementsPerZone = 2;
          initGame(); gameState = 'playing';
        }
        if (consumeKey('Digit3') || consumeKey('Numpad3')) {
          quizMode = 30; statementsPerZone = 3;
          initGame(); gameState = 'playing';
        }
        break;

      case 'playing':
        updatePlaying();
        // Hard reset with ? key
        if (consumeKey('Slash')) {
          localStorage.removeItem('stemwijzer2026_save');
          gameState = 'title';
          initGame();
          clickTarget = null;
        }
        break;

      case 'answering':
        updateAnswering();
        // Hard reset with ? key
        if (consumeKey('Slash')) {
          localStorage.removeItem('stemwijzer2026_save');
          gameState = 'title';
          initGame();
          clickTarget = null;
        }
        break;

      case 'result':
        if (consumeKey('KeyR') || consumeKey('Slash')) {
          localStorage.removeItem('stemwijzer2026_save');
          gameState = 'title';
          initGame();
        }
        break;
    }

    clearJustPressed();
  }

  // Render
  switch (gameState) {
    case 'title':
      drawTitleScreen();
      break;
    case 'citySelect':
      drawCitySelect();
      break;
    case 'modeSelect':
      drawModeSelect();
      break;
    case 'playing':
      renderPlaying();
      break;
    case 'answering':
      renderPlaying();
      drawAnswerOverlay();
      break;
    case 'result':
      drawResultScreen();
      break;
  }

  requestAnimationFrame(gameLoop);
}

// Boot: load the default city (Rotterdam) before the first frame.
swapCityData(0).then(() => {
  initGame();
  requestAnimationFrame(gameLoop);
}).catch(err => console.error(err));
