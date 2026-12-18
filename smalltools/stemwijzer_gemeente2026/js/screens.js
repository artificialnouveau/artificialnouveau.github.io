// ============================================================
// RENDERING: UI SCREENS
// ============================================================

function drawTitleScreen() {
  const midX = screenW / 2;
  const groundY = screenH * (isMobile ? 0.78 : 0.72);
  const LINE = 4;
  const bldgScale = isMobile ? 0.5 : 1.0; // scale building heights on mobile

  // --- White/cream Mondrian background ---
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(0, 0, screenW, screenH);

  // --- Buildings skyline with Mondrian primary colors + bold black outlines ---
  const mondrianCols = ['#d42020','#1858a8','#f0c820','#f5f0e8','#d42020','#1858a8','#f0c820','#f5f0e8'];
  const bldgs = [
    { x: 0.02, w: 0.06, h: 0.18 },
    { x: 0.07, w: 0.05, h: 0.30 },
    { x: 0.11, w: 0.04, h: 0.14 },
    { x: 0.14, w: 0.06, h: 0.38 },
    { x: 0.19, w: 0.05, h: 0.22 },
    { x: 0.23, w: 0.04, h: 0.12 },
    { x: 0.27, w: 0.07, h: 0.28 },
    { x: 0.33, w: 0.05, h: 0.42 },
    { x: 0.37, w: 0.04, h: 0.16 },
    { x: 0.41, w: 0.06, h: 0.24 },
    // Center gap for title readability
    { x: 0.56, w: 0.05, h: 0.20 },
    { x: 0.60, w: 0.06, h: 0.36 },
    { x: 0.65, w: 0.04, h: 0.14 },
    { x: 0.68, w: 0.07, h: 0.44 },
    { x: 0.74, w: 0.05, h: 0.26 },
    { x: 0.78, w: 0.04, h: 0.16 },
    { x: 0.82, w: 0.06, h: 0.32 },
    { x: 0.87, w: 0.04, h: 0.18 },
    { x: 0.90, w: 0.05, h: 0.24 },
    { x: 0.94, w: 0.05, h: 0.12 },
  ];

  for (let i = 0; i < bldgs.length; i++) {
    const b = bldgs[i];
    const bx = b.x * screenW;
    const bw = b.w * screenW;
    const bh = b.h * screenH * bldgScale;
    const col = mondrianCols[i % mondrianCols.length];

    // Building fill
    ctx.fillStyle = col;
    ctx.fillRect(bx, groundY - bh, bw, bh);

    // Bold black outline
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, groundY - bh, bw, bh);

    // Windows: white squares with black outlines (Mondrian grid feel)
    const winS = Math.max(6, bw * 0.22);
    const winGap = winS * 2.4;
    for (let wy = groundY - bh + winS * 1.5; wy < groundY - winS; wy += winGap) {
      for (let wx = bx + winS * 0.8; wx < bx + bw - winS * 0.5; wx += winGap) {
        ctx.fillStyle = col === '#f5f0e8' ? '#1858a8' : '#f5f0e8';
        ctx.fillRect(wx, wy, winS * 0.7, winS * 0.9);
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 1;
        ctx.strokeRect(wx, wy, winS * 0.7, winS * 0.9);
      }
    }
  }

  // --- Pointed roofs on some shorter buildings ---
  const roofBldgs = [2, 5, 8, 12, 15, 17];
  for (const i of roofBldgs) {
    if (i >= bldgs.length) continue;
    const b = bldgs[i];
    const bx = b.x * screenW;
    const bw = b.w * screenW;
    const bh = b.h * screenH * bldgScale;
    ctx.fillStyle = '#d42020';
    ctx.beginPath();
    ctx.moveTo(bx, groundY - bh);
    ctx.lineTo(bx + bw / 2, groundY - bh - bw * 0.5);
    ctx.lineTo(bx + bw, groundY - bh);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // --- Ground: Mondrian yellow block with black border ---
  ctx.fillStyle = '#f0c820';
  ctx.fillRect(0, groundY, screenW, screenH * 0.08);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, groundY - LINE / 2, screenW, LINE);

  // --- Water at bottom: Mondrian blue ---
  ctx.fillStyle = '#1858a8';
  ctx.fillRect(0, groundY + screenH * 0.08, screenW, screenH * 0.25);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, groundY + screenH * 0.13 - LINE / 2, screenW, LINE);

  // --- Title text: on white panel with bold black border ---
  ctx.textAlign = 'center';
  const titleY = screenH * (isMobile ? 0.18 : 0.22);

  const panelW = Math.min(580, screenW - 30);
  const panelH = isMobile ? 120 : 155;
  const px = midX - panelW / 2, py = titleY - (isMobile ? 40 : 52);
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(px, py, panelW, panelH);
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 4;
  ctx.strokeRect(px, py, panelW, panelH);

  const mainFs = isMobile ? Math.min(36, screenW * 0.09) : 52;
  const subFs = isMobile ? Math.min(24, screenW * 0.06) : 34;
  ctx.fillStyle = '#1a1a1a';
  ctx.font = `bold ${mainFs}px 'Inter', sans-serif`;
  ctx.fillText(t('title_main'), midX, titleY);

  ctx.fillStyle = '#d42020';
  ctx.font = `bold ${subFs}px 'Inter', sans-serif`;
  ctx.fillText(t('title_sub'), midX, titleY + mainFs * 0.8);

  ctx.fillStyle = '#606060';
  ctx.font = `400 ${isMobile ? 12 : 15}px 'Inter', sans-serif`;
  ctx.fillText(t('title_date'), midX, titleY + mainFs * 0.8 + subFs * 0.9);

  // --- Prompt on water ---
  ctx.font = `600 ${isMobile ? 14 : 17}px 'Inter', sans-serif`;
  ctx.fillStyle = '#f5f0e8';
  ctx.fillText(isMobile ? (showEnglish ? 'Tap to start' : 'Tik om te beginnen') : t('title_prompt'), midX, screenH * 0.90);

  // Disclaimer
  ctx.font = `400 ${isMobile ? 9 : 11}px 'Inter', sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText(t('title_disclaimer'), midX, screenH * 0.96);
}

function drawModeSelect() {
  const LINE = 6;
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(0, 0, screenW, screenH);

  ctx.fillStyle = '#f0c820'; ctx.fillRect(0, 0, screenW * 0.12, screenH * 0.20);
  ctx.fillStyle = '#1858a8'; ctx.fillRect(screenW * 0.88, screenH * 0.75, screenW * 0.12, screenH * 0.25);
  ctx.fillStyle = '#d42020'; ctx.fillRect(0, screenH * 0.88, screenW * 0.10, screenH * 0.12);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(screenW * 0.12 - LINE / 2, 0, LINE, screenH * 0.20);
  ctx.fillRect(0, screenH * 0.20 - LINE / 2, screenW * 0.12, LINE);

  ctx.textAlign = 'center';
  ctx.font = "bold 36px 'Inter', sans-serif";
  ctx.fillStyle = '#1a1a1a';
  ctx.fillText(t('mode_title'), screenW/2, screenH * 0.18);

  const modeCols = ['#f0c820', '#1858a8', '#d42020'];
  const modes = [
    { key: '1', label: t('mode_quick'), count: 10, desc: t('mode_quick_desc') },
    { key: '2', label: t('mode_normal'), count: 20, desc: t('mode_normal_desc') },
    { key: '3', label: t('mode_full'), count: 30, desc: t('mode_full_desc') },
  ];

  for (let i = 0; i < modes.length; i++) {
    const m = modes[i];
    const modeGap = isMobile ? 80 : 100;
    const y = screenH * 0.30 + i * modeGap;
    const boxW = Math.min(400, screenW - 40), boxH = isMobile ? 60 : 70;
    const bx = screenW/2 - boxW/2;

    ctx.fillStyle = '#f5f0e8';
    ctx.fillRect(bx, y, boxW, boxH);
    ctx.fillStyle = modeCols[i];
    ctx.fillRect(bx, y, 12, boxH);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, y, boxW, boxH);

    ctx.fillStyle = modeCols[i];
    ctx.font = "bold 24px 'Inter', sans-serif";
    ctx.textAlign = 'left';
    ctx.fillText(`[${m.key}]`, bx + 22, y + 30);

    ctx.fillStyle = '#1a1a1a';
    ctx.font = "bold 22px 'Inter', sans-serif";
    ctx.fillText(m.label, bx + 75, y + 30);

    ctx.fillStyle = '#606060';
    ctx.font = "14px 'Inter', sans-serif";
    ctx.fillText(m.desc, bx + 75, y + 52);
  }

  ctx.textAlign = 'center';
  ctx.font = "14px 'Inter', sans-serif";
  ctx.fillStyle = '#808080';
  ctx.fillText(isMobile ? t('mode_hint_mobile') : t('mode_hint_desktop'), screenW/2, screenH * 0.85);
}

function drawCitySelect() {
  const LINE = 6;
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(0, 0, screenW, screenH);

  ctx.fillStyle = '#d42020'; ctx.fillRect(0, 0, screenW * 0.08, screenH * 0.4);
  ctx.fillStyle = '#1858a8'; ctx.fillRect(screenW * 0.92, 0, screenW * 0.08, screenH * 0.25);
  ctx.fillStyle = '#f0c820'; ctx.fillRect(0, screenH * 0.85, screenW * 0.15, screenH * 0.15);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(screenW * 0.08 - LINE / 2, 0, LINE, screenH);
  ctx.fillRect(screenW * 0.92 - LINE / 2, 0, LINE, screenH);
  ctx.fillRect(0, screenH * 0.85 - LINE / 2, screenW, LINE);

  const titleFs = isMobile ? Math.min(28, screenW * 0.07) : 36;
  ctx.textAlign = 'center';
  ctx.font = `bold ${titleFs}px 'Inter', sans-serif`;
  ctx.fillStyle = '#1a1a1a';
  ctx.fillText(t('city_title'), screenW/2, screenH * 0.10);

  ctx.font = `${isMobile ? 12 : 14}px 'Inter', sans-serif`;
  ctx.fillStyle = '#606060';
  ctx.fillText(t('city_subtitle'), screenW/2, screenH * 0.10 + 28);

  const boxW = Math.min(400, screenW - 40), boxH = isMobile ? 44 : 52;
  const boxGap = isMobile ? 50 : 62;
  const startY = screenH * (isMobile ? 0.18 : 0.22);
  for (let i = 0; i < CITIES.length; i++) {
    const c = CITIES[i];
    const y = startY + i * boxGap;
    const bx = screenW/2 - boxW/2;
    const isSelected = i === selectedCity;
    const isAvailable = c.available;

    ctx.fillStyle = isSelected ? '#d42020' : '#f5f0e8';
    ctx.fillRect(bx, y, boxW, boxH);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = isSelected ? 4 : 2;
    ctx.strokeRect(bx, y, boxW, boxH);

    if (isSelected) {
      ctx.fillStyle = '#f5f0e8';
      ctx.font = `bold ${isMobile ? 16 : 20}px 'Inter', sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText('\u25b6', bx + 10, y + boxH * 0.58);
    }

    ctx.textAlign = 'left';
    const nameFs = isMobile ? 16 : (isSelected ? 22 : 20);
    ctx.font = isSelected ? `bold ${nameFs}px 'Inter', sans-serif` : `${nameFs}px 'Inter', sans-serif`;
    ctx.fillStyle = isSelected ? '#f5f0e8' : (isAvailable ? '#1a1a1a' : '#999');
    ctx.fillText(c.name, bx + 34, y + (isMobile ? boxH * 0.42 : 25));

    if (!isMobile || boxH >= 44) {
      ctx.font = `${isMobile ? 11 : 13}px 'Inter', sans-serif`;
      ctx.fillStyle = isSelected ? 'rgba(255,255,255,0.8)' : (isAvailable ? '#1858a8' : '#999');
      ctx.fillText(isAvailable ? t('city_available') : t('city_soon'), bx + 34, y + (isMobile ? boxH * 0.82 : 43));
    }
  }

  const lastBoxY = startY + (CITIES.length - 1) * boxGap + boxH;
  ctx.textAlign = 'center';
  ctx.font = `${isMobile ? 11 : 14}px 'Inter', sans-serif`;
  ctx.fillStyle = '#808080';
  ctx.fillText(t('city_hint'), screenW/2, lastBoxY + 20);
}

function drawHUD() {
  const total = quizMode;
  const done = countAnswered();

  // Top-left: progress
  drawGlassPanel(10, 10, 220, 50, 10, PAL.uiBorder);

  ctx.textAlign = 'left';
  ctx.font = "bold 14px 'Inter', sans-serif";
  ctx.fillStyle = PAL.uiText;
  ctx.fillText(`${showEnglish ? 'Statements' : 'Stellingen'}: ${done} / ${total}`, 20, 30);

  // Progress bar
  ctx.fillStyle = '#333';
  ctx.fillRect(20, 40, 190, 10);
  ctx.fillStyle = PAL.eens;
  ctx.fillRect(20, 40, (done / total) * 190, 10);

  // Zone indicator
  const tz = Math.floor(player.y) >= 0 && Math.floor(player.y) < MAP_H &&
             Math.floor(player.x) >= 0 && Math.floor(player.x) < MAP_W
             ? map[Math.floor(player.y)][Math.floor(player.x)].zone : -1;
  if (tz >= 0) {
    drawGlassPanel(10, 68, 220, 25, 8, ZONES[tz].col);
    ctx.font = "12px 'Inter', sans-serif";
    ctx.fillStyle = ZONES[tz].col;
    ctx.fillText(t(THEME_KEYS[tz]) + (isZoneComplete(tz) ? ' \u2713' : ''), 20, 84);
  }

  if (isMobile) {
    // Mobile: zoom + / - buttons and reset button
    const btnS = 40;
    const btnX = screenW - btnS - 10;
    // Zoom +
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(btnX, 10, btnS, btnS);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(btnX, 10, btnS, btnS);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = "bold 22px 'Inter', sans-serif";
    ctx.fillText('+', btnX + btnS/2, 37);
    // Zoom -
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(btnX, 56, btnS, btnS);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(btnX, 56, btnS, btnS);
    ctx.fillStyle = '#fff';
    ctx.fillText('\u2013', btnX + btnS/2, 83);
    // Reset button
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(btnX, 102, btnS, btnS);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(btnX, 102, btnS, btnS);
    ctx.fillStyle = '#fff'; ctx.font = "16px 'Inter', sans-serif";
    ctx.fillText('\u21bb', btnX + btnS/2, 129);
  } else {
    // Zoom indicator
    ctx.textAlign = 'right';
    ctx.font = "12px 'Inter', sans-serif";
    ctx.fillStyle = PAL.uiText;
    const zoomPct = Math.round(zoomLevel * 100);
    ctx.fillText(`Zoom: ${zoomPct}%  [+/-]`, screenW - 15, 25);
  }

  // Controls hint (bottom)
  ctx.textAlign = 'center';
  ctx.font = "12px 'Inter', sans-serif";
  ctx.fillStyle = 'rgba(200,200,200,0.5)';
  if (isMobile) {
    ctx.fillText(showEnglish
      ? 'Swipe = move | Tap NPC = talk | Pinch = zoom'
      : 'Swipe = bewegen | Tik NPC = praten | Knijp = zoom', screenW/2, screenH - 10);
  } else {
    ctx.fillText(showEnglish
      ? 'WASD/click = move | I/click = talk | +/- = zoom | ? = reset'
      : 'WASD/klik = bewegen | I/klik = praten | +/- = zoom | ? = reset', screenW/2, screenH - 15);
  }
}

function drawNPCPrompt() {
  if (!nearNPC) return;
  const zi = nearNPC.zoneIdx;
  const npcAnswered = answers.find(a => a.stmtIdx === nearNPC.statementIdx);
  if (npcAnswered) {
    // This NPC's question already answered: show checkmark
    const s = worldToScreen(nearNPC.x, nearNPC.y);
    const sx = s.x - camera.x, sy = s.y - camera.y - 50;
    const ansColor = npcAnswered.answer > 0 ? PAL.eens : (npcAnswered.answer < 0 ? PAL.oneens : PAL.neutraal);
    ctx.textAlign = 'center';
    ctx.font = "bold 16px 'Inter', sans-serif";
    ctx.fillStyle = ansColor;
    ctx.fillText('\u2713 ' + (showEnglish ? 'Answered' : 'Beantwoord'), sx, sy);
    return;
  }

  const s = worldToScreen(nearNPC.x, nearNPC.y);
  const sx = s.x - camera.x, sy = s.y - camera.y - 70;

  // Speech bubble: flat Caulfield with funny greeting + word wrap
  const greetings = showEnglish ? (city.greetingsEn[zi] || ['Hello!']) : (city.greetings[zi] || ['Hallo!']);
  const greetIdx = Math.floor(Date.now() / 8000) % greetings.length;
  const greetText = greetings[greetIdx];
  const hint = isMobile ? (showEnglish ? '[Tap]' : '[Tik]') : '(I)';

  ctx.font = "14px 'Inter', sans-serif";
  const maxBubbleW = Math.min(280, screenW / zoomLevel - 40);
  const words = greetText.split(' ');
  const lines = [];
  let curLine = '';
  for (const w of words) {
    const test = curLine ? curLine + ' ' + w : w;
    if (ctx.measureText(test).width > maxBubbleW && curLine) {
      lines.push(curLine);
      curLine = w;
    } else {
      curLine = test;
    }
  }
  if (curLine) lines.push(curLine);
  lines.push(hint);

  const lineH = 18;
  const bubbleH = lines.length * lineH + 10;
  let bubbleW = 0;
  ctx.font = "bold 14px 'Inter', sans-serif";
  for (const l of lines) bubbleW = Math.max(bubbleW, ctx.measureText(l).width);
  bubbleW += 20;

  const bx = sx - bubbleW / 2;
  const byTop = sy - bubbleH + 6;

  // Flat panel
  ctx.fillStyle = PAL.uiBg;
  ctx.fillRect(bx, byTop, bubbleW, bubbleH);
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx, byTop, bubbleW, bubbleH);
  // Color accent
  ctx.fillStyle = ZONES[zi].col;
  ctx.fillRect(bx, byTop, 4, bubbleH);

  // Arrow
  ctx.fillStyle = PAL.uiBg;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx - 5, byTop + bubbleH); ctx.lineTo(sx + 5, byTop + bubbleH); ctx.lineTo(sx, byTop + bubbleH + 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  // Text lines
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.uiText;
  ctx.font = "bold 14px 'Inter', sans-serif";
  for (let li = 0; li < lines.length; li++) {
    const isHint = li === lines.length - 1;
    ctx.font = isHint ? "12px 'Inter', sans-serif" : "bold 14px 'Inter', sans-serif";
    ctx.fillStyle = isHint ? ZONES[zi].col : PAL.uiText;
    ctx.fillText(lines[li], sx, byTop + 16 + li * lineH);
  }
}

function drawAnswerOverlay() {
  if (currentStatementIdx < 0) return;
  const stmt = city.statements[currentStatementIdx];
  const theme = THEMES[stmt.theme];

  // Animate overlay transition
  overlayTransition = Math.min(1, overlayTransition + 1/15);
  const eased = 1 - Math.pow(1 - overlayTransition, 3); // ease-out cubic

  // Dim overlay
  ctx.fillStyle = `rgba(0,0,0,${0.3 * eased})`;
  ctx.fillRect(0, 0, screenW, screenH);

  // Panel: flat Caulfield style, responsive
  const pw = Math.min(650, screenW - 20);
  const ph = Math.min(480, screenH - 30);
  const px0 = (screenW - pw) / 2;
  const slideOffset = (1 - eased) * 30;
  const py = (screenH - ph) / 2 + slideOffset;
  const swipeOffsetX = overlaySwipeX;

  ctx.globalAlpha = eased;
  ctx.save();
  if (swipeOffsetX > 0) ctx.translate(swipeOffsetX, 0);

  // Flat panel with bold black border
  ctx.fillStyle = '#f0eade';
  ctx.fillRect(px0, py, pw, ph);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 3;
  ctx.strokeRect(px0, py, pw, ph);

  // Theme header
  ctx.fillStyle = ZONES[stmt.theme].col;
  ctx.fillRect(px0, py, pw, 40);
  ctx.textAlign = 'center';
  ctx.font = "bold 18px 'Inter', sans-serif";
  ctx.fillStyle = '#ffffff';
  ctx.fillText(t(THEME_KEYS[stmt.theme]), screenW/2, py + 26);

  // Statement number + translate toggle
  const trans = city.translations[currentStatementIdx];
  ctx.font = "13px 'Inter', sans-serif";
  ctx.fillStyle = '#607080';
  ctx.fillText(`${t('answer_statement')} ${countAnswered() + 1} ${t('answer_of')} ${quizMode}`, screenW/2, py + 60);

  // Statement text: word wrap
  const stmtText = stmt.text;
  ctx.font = "16px 'Inter', sans-serif";
  ctx.fillStyle = '#2a3a4a';
  const maxWidth = pw - 60;
  const words = stmtText.split(' ');
  let line = '', lineY = py + 85;
  for (const word of words) {
    const test = line + (line ? ' ' : '') + word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, screenW/2, lineY);
      line = word;
      lineY += 22;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, screenW/2, lineY);

  // Tab bar
  const tabNames = ['Stem', 'Partijen', 'Meer weten', 'Argumenten'];
  const tabY = py + 160;
  const tabH = 30;
  const tabW = pw / 4;

  for (let i = 0; i < 4; i++) {
    const tx = px0 + i * tabW;
    const isActive = answerTab === i;

    ctx.fillStyle = isActive ? '#f0eade' : '#d8ccb8';
    ctx.fillRect(tx, tabY, tabW, tabH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx, tabY, tabW, tabH);

    // Active tab bottom highlight: bold zone color
    if (isActive) {
      ctx.fillStyle = ZONES[stmt.theme].col;
      ctx.fillRect(tx, tabY + tabH - 3, tabW, 3);
    }

    ctx.textAlign = 'center';
    ctx.font = isActive ? "bold 12px 'Inter', sans-serif" : "12px 'Inter', sans-serif";
    ctx.fillStyle = isActive ? '#000000' : '#606060';
    ctx.fillText(tabNames[i], tx + tabW/2, tabY + 19);
  }

  // Tab content area
  const contentY = tabY + tabH + 10;
  const contentH = py + ph - contentY - 15;

  if (answerTab === 0) {
    // Stem tab: answer buttons
    const btnY = contentY + 20;
    const btnGap = isMobile ? 8 : 20;
    const btnW = Math.min(150, (pw - 40 - btnGap * 2) / 3), btnH = 45;
    const totalBtnW = btnW * 3 + btnGap * 2;
    const startX = (screenW - totalBtnW) / 2;

    const buttons = showEnglish ? [
      { key: '1', label: 'Agree', col: PAL.eens },
      { key: '2', label: 'Neither', col: PAL.neutraal },
      { key: '3', label: 'Disagree', col: PAL.oneens },
    ] : [
      { key: '1', label: 'Eens', col: PAL.eens },
      { key: '2', label: 'Geen van beide', col: PAL.neutraal },
      { key: '3', label: 'Oneens', col: PAL.oneens },
    ];

    for (let i = 0; i < 3; i++) {
      const bx = startX + i * (btnW + btnGap);
      const btn = buttons[i];

      ctx.fillStyle = btn.col;
      ctx.globalAlpha = 0.3;
      ctx.fillRect(bx, btnY, btnW, btnH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = btn.col;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, btnY, btnW, btnH);

      ctx.textAlign = 'center';
      ctx.font = "bold 13px 'Inter', sans-serif";
      ctx.fillStyle = btn.col;
      ctx.fillText(btn.label, bx + btnW/2, btnY + 28);
    }

    // Extra belangrijk toggle
    const tbY = btnY + btnH + 30;
    ctx.font = "14px 'Inter', sans-serif";
    ctx.textAlign = 'center';
    if (extraBelangrijk) {
      ctx.fillStyle = PAL.belangrijk;
      ctx.fillText('\u2605 Extra belangrijk', screenW/2, tbY);
    } else {
      ctx.fillStyle = '#708090';
      ctx.fillText('\u2606 Extra belangrijk?', screenW/2, tbY);
    }

  } else if (answerTab === 1) {
    // Partijen tab: party positions
    ctx.save();
    ctx.beginPath();
    ctx.rect(px0 + 10, contentY, pw - 20, contentH);
    ctx.clip();

    const colW = (pw - 40) / 3;
    const rowH = 18;
    let cy = contentY + 5;

    // Header
    ctx.font = "bold 11px 'Inter', sans-serif";
    ctx.textAlign = 'left';
    ctx.fillStyle = '#607080';
    ctx.fillText(showEnglish ? 'Party' : 'Partij', px0 + 20, cy + 12);
    ctx.textAlign = 'center';
    ctx.fillText(showEnglish ? 'Position' : 'Positie', px0 + pw - 80, cy + 12);
    cy += rowH + 4;

    // Separator
    ctx.fillStyle = 'rgba(100,120,140,0.3)';
    ctx.fillRect(px0 + 20, cy - 2, pw - 40, 1);

    for (let i = 0; i < city.parties.length; i++) {
      if (cy + rowH > contentY + contentH) break;
      const p = city.parties[i];
      const pos = p.pos[currentStatementIdx];

      ctx.textAlign = 'left';
      ctx.font = "11px 'Inter', sans-serif";
      ctx.fillStyle = '#2a3a4a';
      ctx.fillText(p.abbr, px0 + 20, cy + 12);

      // Position dot
      const dotX = px0 + pw - 80;
      if (pos === 1) {
        ctx.fillStyle = PAL.eens;
        ctx.beginPath(); ctx.arc(dotX - 10, cy + 8, 5, 0, Math.PI*2); ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = PAL.eens;
        ctx.fillText(showEnglish ? 'Agree' : 'Eens', dotX, cy + 12);
      } else if (pos === -1) {
        ctx.fillStyle = PAL.oneens;
        ctx.beginPath(); ctx.arc(dotX - 10, cy + 8, 5, 0, Math.PI*2); ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = PAL.oneens;
        ctx.fillText(showEnglish ? 'Disagree' : 'Oneens', dotX, cy + 12);
      } else {
        ctx.fillStyle = PAL.neutraal;
        ctx.beginPath(); ctx.arc(dotX - 10, cy + 8, 5, 0, Math.PI*2); ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillStyle = PAL.neutraal;
        ctx.fillText(showEnglish ? 'Neutral' : 'Neutraal', dotX, cy + 12);
      }

      cy += rowH;
    }

    ctx.restore();

  } else if (answerTab === 2) {
    // Meer weten tab: explanation
    ctx.font = "14px 'Inter', sans-serif";
    ctx.fillStyle = '#3a4a5a';
    ctx.textAlign = 'center';
    const explText = showEnglish
      ? (trans.explanation || 'No extra information available.')
      : (stmt.explanation || 'Geen extra informatie beschikbaar.');
    const explWords = explText.split(' ');
    let eLine = '', eLineY = contentY + 25;
    const eMaxW = pw - 60;
    for (const word of explWords) {
      const test = eLine + (eLine ? ' ' : '') + word;
      if (ctx.measureText(test).width > eMaxW && eLine) {
        ctx.fillText(eLine, screenW/2, eLineY);
        eLine = word;
        eLineY += 22;
      } else {
        eLine = test;
      }
    }
    ctx.fillText(eLine, screenW/2, eLineY);

  } else if (answerTab === 3) {
    // Argumenten tab: pro/contra
    const argsNL = stmt.arguments || { pro: 'Geen argumenten beschikbaar.', contra: 'Geen argumenten beschikbaar.' };
    const argsEN = trans.arguments || { pro: 'No arguments available.', contra: 'No arguments available.' };
    const args = showEnglish ? argsEN : argsNL;
    const argMaxW = pw - 80;
    let argY = contentY + 20;

    // Pro
    ctx.font = "bold 14px 'Inter', sans-serif";
    ctx.fillStyle = PAL.eens;
    ctx.textAlign = 'left';
    ctx.fillText(showEnglish ? 'For:' : 'Voor:', px0 + 30, argY);
    argY += 22;

    ctx.font = "13px 'Inter', sans-serif";
    ctx.fillStyle = '#3a4a5a';
    const proWords = args.pro.split(' ');
    let pLine = '';
    for (const word of proWords) {
      const test = pLine + (pLine ? ' ' : '') + word;
      if (ctx.measureText(test).width > argMaxW && pLine) {
        ctx.fillText(pLine, px0 + 30, argY);
        pLine = word;
        argY += 20;
      } else {
        pLine = test;
      }
    }
    ctx.fillText(pLine, px0 + 30, argY);
    argY += 30;

    // Contra
    ctx.font = "bold 14px 'Inter', sans-serif";
    ctx.fillStyle = PAL.oneens;
    ctx.fillText(showEnglish ? 'Against:' : 'Tegen:', px0 + 30, argY);
    argY += 24;

    ctx.font = "13px 'Inter', sans-serif";
    ctx.fillStyle = '#3a4a5a';
    const conWords = args.contra.split(' ');
    let cLine = '';
    for (const word of conWords) {
      const test = cLine + (cLine ? ' ' : '') + word;
      if (ctx.measureText(test).width > argMaxW && cLine) {
        ctx.fillText(cLine, px0 + 30, argY);
        cLine = word;
        argY += 20;
      } else {
        cLine = test;
      }
    }
    ctx.fillText(cLine, px0 + 30, argY);
  }

  // Tab navigation hint at bottom
  ctx.textAlign = 'center';
  ctx.font = "11px 'Inter', sans-serif";
  ctx.fillStyle = '#606070';
  if (isMobile) {
    ctx.fillText(showEnglish ? '\u2192 swipe right to close' : '\u2192 swipe rechts om te sluiten', screenW/2, py + ph - 5);
  } else {
    ctx.fillText('\u2190 \u2192 wissel tab', screenW/2, py + ph - 5);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawNavigationArrows() {
  const pulse = 0.5 + Math.sin(Date.now() * 0.005) * 0.3;

  for (let zi = 0; zi < 10; zi++) {
    if (isZoneComplete(zi)) continue;

    const target = ZONES[zi];
    const dx = target.npcX - player.x;
    const dy = target.npcY - player.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist < 5) continue; // Close enough, no arrow needed

    // Draw pulsing arrow on ground near player pointing toward target
    const angle = Math.atan2(dy, dx);
    const arrowDist = 3; // tiles from player
    const ax = player.x + Math.cos(angle) * arrowDist;
    const ay = player.y + Math.sin(angle) * arrowDist;

    const s = worldToScreen(ax, ay);
    const sx = s.x - camera.x;
    const sy = s.y - camera.y;

    // Arrow shape pointing in direction
    ctx.save();
    ctx.translate(sx, sy);
    // Convert world angle to screen angle (isometric adjustment)
    const screenAngle = Math.atan2(
      Math.sin(angle) + Math.cos(angle),
      Math.cos(angle) - Math.sin(angle)
    );
    ctx.rotate(screenAngle);

    ctx.globalAlpha = pulse;
    ctx.fillStyle = ZONES[zi].col;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-2, -6);
    ctx.lineTo(-2, -2);
    ctx.lineTo(-10, -2);
    ctx.lineTo(-10, 2);
    ctx.lineTo(-2, 2);
    ctx.lineTo(-2, 6);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = pulse * 0.7;
    ctx.font = "bold 9px 'Inter', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.rotate(-screenAngle); // un-rotate for text
    ctx.fillText(t(THEME_KEYS[zi]), 0, -10);

    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function drawResultScreen() {
  const LINE = 5;
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(0, 0, screenW, screenH);

  const results = calculateResults();

  // Red header bar
  ctx.fillStyle = '#d42020';
  ctx.fillRect(0, 0, screenW, 55);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 55 - LINE / 2, screenW, LINE);

  ctx.textAlign = 'center';
  ctx.font = "bold 26px 'Inter', sans-serif";
  ctx.fillStyle = '#f5f0e8';
  ctx.fillText(t('result_title'), screenW/2, 35);

  ctx.font = "13px 'Inter', sans-serif";
  ctx.fillStyle = '#606060';
  ctx.fillText('StemWijzer ' + CITIES[selectedCity].name + ' 2026 \u2014 ' + t('illustrative'), screenW/2, 73);

  // Horizontal bar chart
  const chartTop = 88;
  const chartBottom = screenH - 65;
  const chartH = chartBottom - chartTop;
  const chartLeft = 20;
  const chartRight = screenW - 20;
  const chartW = chartRight - chartLeft;

  const numParties = results.length;
  const barPad = 3;
  const barH = Math.min(36, Math.floor((chartH - barPad * (numParties + 1)) / numParties));
  const avatarS = Math.max(14, Math.min(24, barH - 4)); // party logo size
  const labelW = avatarS + Math.min(70, screenW * 0.15) + 8; // logo + abbreviation + gap
  const pctLabelW = 45; // space for percentage text
  const maxBarW = chartW - labelW - pctLabelW - 10;

  resultRowRects = [];

  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const p = city.parties[r.partyIdx];
    const by = chartTop + barPad + i * (barH + barPad);
    const barW = Math.max(2, (r.pct / 100) * maxBarW);

    resultRowRects.push({ x: chartLeft, y: by, w: chartW, h: barH, partyIdx: r.partyIdx });

    // Party logo/avatar
    drawPartyAvatar(chartLeft, by + (barH - avatarS) / 2, r.partyIdx, avatarS);

    // Party abbreviation label: styled as hyperlink (blue + underline)
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const labelSize = Math.max(10, Math.min(14, barH * 0.55));
    ctx.font = `bold ${labelSize}px 'Inter', sans-serif`;
    ctx.fillStyle = p.url ? '#1858a8' : (i < 3 ? '#d42020' : '#1a1a1a');
    const abbrX = chartLeft + labelW - 6;
    const abbrY = by + barH / 2;
    ctx.fillText(p.abbr, abbrX, abbrY);
    // Underline to show it's a link
    if (p.url) {
      const tw = ctx.measureText(p.abbr).width;
      ctx.strokeStyle = '#1858a8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(abbrX - tw, abbrY + labelSize * 0.45);
      ctx.lineTo(abbrX, abbrY + labelSize * 0.45);
      ctx.stroke();
    }

    // Bar background (light gray)
    ctx.fillStyle = '#e0dcd4';
    ctx.fillRect(chartLeft + labelW, by, maxBarW, barH);

    // Filled bar with party color
    ctx.fillStyle = p.colors[0];
    ctx.fillRect(chartLeft + labelW, by, barW, barH);

    // Subtle border on bar
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = i < 3 ? 2 : 1;
    ctx.strokeRect(chartLeft + labelW, by, barW, barH);

    // Medal for top 3
    if (i < 3) {
      const medal = i === 0 ? '\ud83e\udd47' : i === 1 ? '\ud83e\udd48' : '\ud83e\udd49';
      ctx.font = `${Math.max(10, barH * 0.6)}px 'Inter', sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(medal, chartLeft + labelW + barW + 3, by + barH / 2 + 1);
    }

    // Percentage text
    ctx.textAlign = 'left';
    ctx.font = `bold ${labelSize}px 'Inter', sans-serif`;
    ctx.fillStyle = i < 3 ? '#d42020' : '#1a1a1a';
    const pctX = chartLeft + labelW + maxBarW + 6;
    ctx.fillText(`${r.pct}%`, pctX, by + barH / 2);
  }
  ctx.textBaseline = 'alphabetic';

  // Bottom bar
  ctx.fillStyle = '#1858a8';
  ctx.fillRect(0, screenH - 55, screenW * 0.25, 55);
  ctx.fillStyle = '#f0c820';
  ctx.fillRect(screenW * 0.75, screenH - 55, screenW * 0.25, 55);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, screenH - 55 - LINE / 2, screenW, LINE);

  ctx.textAlign = 'center';
  ctx.font = "bold 14px 'Inter', sans-serif";
  ctx.fillStyle = '#1a1a1a';
  ctx.fillText(t('result_restart'), screenW/2, screenH - 32);

  ctx.font = "11px 'Inter', sans-serif";
  ctx.fillStyle = '#606060';
  ctx.fillText(t('result_click_hint'), screenW/2, screenH - 16);

  ctx.font = "9px 'Inter', sans-serif";
  ctx.fillStyle = '#808080';
  ctx.fillText(t('result_disclaimer'), screenW/2, screenH - 4);
}
