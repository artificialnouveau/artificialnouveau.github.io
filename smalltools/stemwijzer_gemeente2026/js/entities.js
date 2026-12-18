// ============================================================
// ENTITY CLASSES
// ============================================================

class Entity {
  constructor(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.dir = 0; // 0=down,1=up,2=left,3=right
    this.frame = 0;
    this.moving = false;
  }
  update() {
    this.frame++;
    const nx = this.x + this.vx;
    const ny = this.y + this.vy;
    const tx = Math.floor(nx), ty = Math.floor(ny);
    if (!isSolid(tx, ty)) {
      this.x = nx; this.y = ny;
    } else {
      // Try sliding
      const txo = Math.floor(this.x + this.vx), tyo = Math.floor(this.y);
      if (!isSolid(txo, tyo)) { this.x += this.vx; }
      else {
        const txo2 = Math.floor(this.x), tyo2 = Math.floor(this.y + this.vy);
        if (!isSolid(txo2, tyo2)) { this.y += this.vy; }
      }
    }
    this.vx = 0; this.vy = 0;
  }
}

class Player extends Entity {
  constructor(x, y) {
    super(x, y);
  }
  handleInput() {
    let dx = 0, dy = 0;
    // WASD or Arrow keys screen-relative (isometric)
    if (keys['KeyW'] || keys['ArrowUp']) { dx -= 1; dy -= 1; clickTarget = null; }
    if (keys['KeyS'] || keys['ArrowDown']) { dx += 1; dy += 1; clickTarget = null; }
    if (keys['KeyA'] || keys['ArrowLeft']) { dx -= 1; dy += 1; clickTarget = null; }
    if (keys['KeyD'] || keys['ArrowRight']) { dx += 1; dy -= 1; clickTarget = null; }

    // Click-to-move
    if (dx === 0 && dy === 0 && clickTarget) {
      const tdx = clickTarget.x - this.x;
      const tdy = clickTarget.y - this.y;
      const tdist = Math.sqrt(tdx * tdx + tdy * tdy);
      if (tdist < 0.3) {
        clickTarget = null;
        this.moving = false;
      } else {
        dx = tdx / tdist;
        dy = tdy / tdist;
      }
    }

    if (dx !== 0 || dy !== 0) {
      const len = Math.sqrt(dx*dx + dy*dy);
      this.vx = (dx / len) * PLAYER_SPEED / FPS * 10;
      this.vy = (dy / len) * PLAYER_SPEED / FPS * 10;
      this.moving = true;
      // Direction
      if (Math.abs(dx) > Math.abs(dy)) {
        this.dir = dx > 0 ? 3 : 2;
      } else {
        this.dir = dy > 0 ? 0 : 1;
      }
    } else {
      this.moving = false;
    }
  }
}

class NPC extends Entity {
  constructor(x, y, zoneIdx, statementIdx) {
    super(x, y);
    this.zoneIdx = zoneIdx;
    this.statementIdx = statementIdx; // global index into city.statements array
    this.homeX = x; this.homeY = y;
    this.patrolTimer = Math.random() * 200;
    this.patrolDir = 0;
    this.statementsAsked = 0;
    this.skinTone = SKIN_TONES[(zoneIdx * 3 + (statementIdx || 0)) % SKIN_TONES.length];
  }
  update() {
    // Simple patrol around home position
    this.patrolTimer++;
    if (this.patrolTimer > 120) {
      this.patrolTimer = 0;
      this.patrolDir = Math.floor(Math.random() * 5); // 0-3=dirs, 4=stand
    }
    const sp = 0.3 / FPS * 10;
    if (this.patrolDir < 4) {
      const dirs = [
        { dx: 0.5, dy: 0.5 }, { dx: -0.5, dy: -0.5 },
        { dx: -0.5, dy: 0.5 }, { dx: 0.5, dy: -0.5 }
      ];
      const d = dirs[this.patrolDir];
      const nx = this.x + d.dx * sp;
      const ny = this.y + d.dy * sp;
      // Stay close to home
      if (distSq(nx, ny, this.homeX, this.homeY) < 4) {
        this.vx = d.dx * sp;
        this.vy = d.dy * sp;
        this.moving = true;
      }
    } else {
      this.moving = false;
    }
    super.update();
  }
}

// ============================================================
// PARTY FOLLOWERS: walk with player, leave on low match
// ============================================================

class PartyFollower extends Entity {
  constructor(x, y, partyIdx, slotIdx) {
    super(x, y);
    this.partyIdx = partyIdx;
    this.slotIdx = slotIdx;
    this.state = 'following'; // following, leaving, gone
    this.skinTone = SKIN_TONES[(partyIdx * 3 + 7) % SKIN_TONES.length];
    this.targetX = x;
    this.targetY = y;
    this.opacity = 1;
    this.leaveDir = 0;
    this.leaveTimer = 0;
    this.lagFactor = 0.03 + Math.random() * 0.03; // per-follower smoothing
    this.wobble = Math.random() * Math.PI * 2; // phase offset
  }
  update() {
    this.frame++;
    if (this.state === 'following') {
      // Lerp toward target slot position
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 0.05) {
        this.vx = dx * this.lagFactor;
        this.vy = dy * this.lagFactor;
        this.moving = true;
        // Face movement direction
        if (Math.abs(dx) > Math.abs(dy)) {
          this.dir = dx > 0 ? 3 : 2;
        } else {
          this.dir = dy > 0 ? 0 : 1;
        }
      } else {
        this.moving = false;
      }
      super.update();
    } else if (this.state === 'leaving') {
      this.leaveTimer++;
      // Walk away from player
      const sp = 0.4 / FPS * 10;
      const dirs = [
        { dx: 0.5, dy: 0.5 }, { dx: -0.5, dy: -0.5 },
        { dx: -0.5, dy: 0.5 }, { dx: 0.5, dy: -0.5 }
      ];
      const d = dirs[this.leaveDir];
      this.vx = d.dx * sp;
      this.vy = d.dy * sp;
      this.moving = true;
      this.dir = this.leaveDir;
      super.update();
      // Fade out over ~120 frames
      this.opacity = Math.max(0, 1 - this.leaveTimer / 120);
      if (this.leaveTimer >= 120) {
        this.state = 'gone';
        this.opacity = 0;
      }
    }
  }
}

let followers = [];

function createFollowers() {
  followers = [];
  for (let i = 0; i < city.parties.length; i++) {
    const f = new PartyFollower(player.x, player.y, i, i);
    followers.push(f);
  }
}

// ============================================================
// WANDERING CROWD: ambient pedestrians in zones
// ============================================================

// Diverse skin tones representing Rotterdam/Den Haag diaspora
const SKIN_TONES = [
  '#f5d0b0', '#e8c098', '#d4a574', '#c68c5a', '#a0704a',
  '#8a5a38', '#6b4226', '#503020', '#dbb896', '#c49a6c',
  '#b07848', '#946038', '#7a4a2a',
];

const WANDERER_COLORS = [
  { shirt: '#d04820', pants: '#1a3a6a' },
  { shirt: '#2868a8', pants: '#3a3a3a' },
  { shirt: '#e8a030', pants: '#2a4a2a' },
  { shirt: '#a03060', pants: '#484848' },
  { shirt: '#40a048', pants: '#5a3a2a' },
  { shirt: '#6838a0', pants: '#2a2a4a' },
  { shirt: '#d8d040', pants: '#1a1a3a' },
  { shirt: '#e86848', pants: '#3a5a3a' },
  { shirt: '#3898c8', pants: '#4a3a2a' },
  { shirt: '#c85888', pants: '#2a2a2a' },
  { shirt: '#58a868', pants: '#5a4838' },
  { shirt: '#d87828', pants: '#383850' },
];

class Wanderer extends Entity {
  constructor(x, y, zoneIdx) {
    super(x, y);
    this.zoneIdx = zoneIdx;
    this.homeX = x;
    this.homeY = y;
    this.walkTimer = Math.random() * 200;
    this.walkDir = Math.floor(Math.random() * 5);
    this.colorIdx = Math.floor(Math.random() * WANDERER_COLORS.length);
    this.skinTone = SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)];
    this.scale = 0.9 + Math.random() * 0.4; // size variation
  }
  update() {
    this.walkTimer++;
    if (this.walkTimer > 80 + Math.random() * 120) {
      this.walkTimer = 0;
      this.walkDir = Math.floor(Math.random() * 6); // 0-3=dirs, 4-5=stand
    }
    const sp = 0.2 / FPS * 10;
    if (this.walkDir < 4) {
      const dirs = [
        { dx: 0.5, dy: 0.5 }, { dx: -0.5, dy: -0.5 },
        { dx: -0.5, dy: 0.5 }, { dx: 0.5, dy: -0.5 }
      ];
      const d = dirs[this.walkDir];
      const nx = this.x + d.dx * sp;
      const ny = this.y + d.dy * sp;
      // Stay within zone radius
      if (distSq(nx, ny, this.homeX, this.homeY) < 16) {
        const tx = Math.floor(nx), ty = Math.floor(ny);
        if (!isSolid(tx, ty)) {
          this.vx = d.dx * sp;
          this.vy = d.dy * sp;
          this.moving = true;
        } else {
          this.moving = false;
        }
      } else {
        // Turn back toward home
        this.walkDir = (this.walkDir + 2) % 4;
        this.moving = false;
      }
    } else {
      this.moving = false;
    }
    super.update();
  }
}

let wanderers = [];

function createWanderers() {
  wanderers = [];
  for (let zi = 0; zi < ZONES.length; zi++) {
    const z = ZONES[zi];
    // Spawn 5-8 wanderers per zone
    const count = 5 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 1 + Math.random() * (z.r - 2);
      const wx = z.cx + Math.cos(angle) * dist;
      const wy = z.cy + Math.sin(angle) * dist;
      const tx = Math.floor(wx), ty = Math.floor(wy);
      if (tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && !isSolid(tx, ty)) {
        wanderers.push(new Wanderer(wx, wy, zi));
      }
    }
  }
  // Also spawn some on paths between zones
  for (let i = 0; i < 15; i++) {
    const x = 5 + Math.random() * (MAP_W - 10);
    const y = 5 + Math.random() * (MAP_H - 10);
    const tx = Math.floor(x), ty = Math.floor(y);
    if (tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && map[ty][tx].type === 1 && map[ty][tx].zone === -1) {
      const w = new Wanderer(x, y, -1);
      w.homeX = x;
      w.homeY = y;
      wanderers.push(w);
    }
  }
}

function drawWandererSprite(sx, sy, wanderer) {
  const w = wanderer;
  const c = WANDERER_COLORS[w.colorIdx];
  const sc = w.scale;
  const s = 1.4 * sc;
  const ox = sx - 5 * s, oy = sy - 14 * s;
  const walk = w.moving ? Math.sin(w.frame * 0.3) * 1.5 : 0;

  // Body
  px(ox + 3*s, oy + 4*s, 5*s, 5*s, c.shirt);
  // Head: diverse skin tone
  px(ox + 3.5*s, oy + 0*s, 4*s, 4*s, w.skinTone);
  // Eyes
  if (w.dir !== 1) {
    px(ox + 4.5*s, oy + 1.5*s, 0.8*s, 0.8*s, '#000');
    px(ox + 6.5*s, oy + 1.5*s, 0.8*s, 0.8*s, '#000');
  }
  // Arms
  px(ox + 1*s, oy + 4.5*s, 2*s, 3.5*s, c.shirt);
  px(ox + 8*s, oy + 4.5*s, 2*s, 3.5*s, c.shirt);
  // Legs
  const legOff = Math.round(walk);
  px(ox + 3*s, oy + 9*s, 2.5*s, 3.5*s + legOff, c.pants);
  px(ox + 5.5*s, oy + 9*s, 2.5*s, 3.5*s - legOff, c.pants);
  // Shoes
  px(ox + 3*s, oy + 12.5*s + legOff, 2.5*s, 1.5*s, '#1a1a1a');
  px(ox + 5.5*s, oy + 12.5*s - legOff, 2.5*s, 1.5*s, '#1a1a1a');
  // Bold outline on body
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(Math.round(ox + 3*s), Math.round(oy + 4*s), 5*s, 5*s);
}

function updateFollowers() {
  // Calculate slot positions in an arc behind the player
  const activeFollowers = followers.filter(f => f.state === 'following');
  const total = activeFollowers.length;
  for (let i = 0; i < total; i++) {
    const f = activeFollowers[i];
    // Arc behind player: opposite of player direction
    const angle = Math.PI + (i - (total - 1) / 2) * 0.3;
    // Direction offset based on player facing
    const dirAngles = [Math.PI / 2, -Math.PI / 2, 0, Math.PI]; // down, up, left, right reversed
    const baseAngle = dirAngles[player.dir] || 0;
    const dist = 2.0 + (i % 3) * 0.8; // rows of depth
    f.targetX = player.x + Math.cos(baseAngle + angle) * dist + Math.sin(f.wobble + f.frame * 0.01) * 0.3;
    f.targetY = player.y + Math.sin(baseAngle + angle) * dist + Math.cos(f.wobble + f.frame * 0.01) * 0.3;
    f.update();
  }
  // Update leaving followers
  for (const f of followers) {
    if (f.state === 'leaving') f.update();
  }
}

function getLeaveThreshold() {
  const answered = countAnswered();
  if (answered <= 5) return 25;
  if (answered <= 15) return 35;
  if (answered <= 25) return 40;
  return 45;
}

function recalcRunningScores() {
  if (answers.length === 0) return;
  const threshold = getLeaveThreshold();
  for (const f of followers) {
    if (f.state !== 'following') continue;
    const p = city.parties[f.partyIdx];
    let score = 0, maxScore = 0;
    for (const a of answers) {
      const partyPos = p.pos[a.stmtIdx];
      const weight = a.belangrijk ? 2 : 1;
      score += a.answer * partyPos * weight;
      maxScore += Math.abs(partyPos) * weight;
    }
    const pct = maxScore > 0 ? Math.round(((score + maxScore) / (2 * maxScore)) * 100) : 50;
    if (pct < threshold) {
      // This party leaves
      f.state = 'leaving';
      f.leaveTimer = 0;
      // Walk away from player
      const dx = f.x - player.x;
      const dy = f.y - player.y;
      if (Math.abs(dx) > Math.abs(dy)) {
        f.leaveDir = dx > 0 ? 3 : 2;
      } else {
        f.leaveDir = dy > 0 ? 0 : 1;
      }
    }
  }
}

function drawFollowerSprite(sx, sy, follower) {
  const f = follower;
  const p = city.parties[f.partyIdx];
  const oldAlpha = ctx.globalAlpha;
  ctx.globalAlpha = f.opacity;

  const s = 1.5; // smaller than player
  const ox = sx - 6 * s, oy = sy - 16 * s;
  const walk = f.moving ? Math.sin(f.frame * 0.3) * 1.5 : 0;

  // Body in party color
  px(ox + 4*s, oy + 4*s, 5*s, 5*s, p.colors[0]);
  // Head: diverse skin tone
  px(ox + 4.5*s, oy + 0*s, 4*s, 4.5*s, f.skinTone);
  // Eyes
  if (f.dir !== 1) {
    px(ox + 5.5*s, oy + 2*s, 1*s, 1*s, PAL.outline);
    px(ox + 7.5*s, oy + 2*s, 1*s, 1*s, PAL.outline);
  }
  // Legs
  const legOff = Math.round(walk);
  px(ox + 4*s, oy + 9*s, 2.5*s, 4*s + legOff, '#444466');
  px(ox + 6.5*s, oy + 9*s, 2.5*s, 4*s - legOff, '#444466');
  // Shoes
  px(ox + 4*s, oy + 13*s + legOff, 2.5*s, 1.5*s, PAL.shoes);
  px(ox + 6.5*s, oy + 13*s - legOff, 2.5*s, 1.5*s, PAL.shoes);

  // Wave gesture when leaving
  if (f.state === 'leaving' && f.leaveTimer < 60) {
    const waveY = Math.sin(f.leaveTimer * 0.3) * 2;
    px(ox + 10*s, oy + 1*s + waveY, 2*s, 3*s, f.skinTone); // raised hand
  }

  // Party avatar above head: larger and higher
  drawPartyAvatar(sx - 8, oy - 26, f.partyIdx, 16);

  // Party abbreviation label: big, floating above
  const abbr = p.abbr;
  ctx.font = "bold 11px 'Inter', sans-serif";
  ctx.textAlign = 'center';
  const tw = ctx.measureText(abbr).width;
  const labelY = oy - 30;
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(sx - tw/2 - 3, labelY - 10, tw + 6, 14);
  ctx.fillStyle = p.colors[0];
  ctx.fillText(abbr, sx, labelY);
  ctx.textAlign = 'left';

  ctx.globalAlpha = oldAlpha;
}

// ============================================================
// PARTY REACTIONS: parties react to your choices
// ============================================================

let partyReactions = []; // { partyIdx, text, timer, maxTimer, agree }

const AGREE_REACTIONS_NL = [
  'Eindelijk iemand met hersenen!', 'Dit staat letterlijk in ons programma!',
  'Wij gaan dit op een poster zetten.', 'Onze stagiair heeft dit ook bedacht!',
  'Precies! Zie pagina 47 van ons verkiezingsprogramma.', 'U bent welkom op ons congres!',
  'Dit gaan we tweeten!', 'Daar krijgt u een gratis balpen voor.',
  'Wacht, dit is precies wat onze fractievoorzitter gisteren zei na twee wijntjes.',
  'Gefeliciteerd, u denkt als een politicus!', 'Mooi! Nu nog 3 miljard vinden.',
  'Top! We hadden al een persbericht klaar.', 'U snapt het. De rest van Nederland niet.',
];
const DISAGREE_REACTIONS_NL = [
  'Heeft u ons programma wel gelezen? Nee? Wij ook niet.', 'Jammer, maar we respecteren uw foute mening.',
  'Daar gaan we een commissie voor oprichten.', 'Onze wethouder is het hier niet mee eens, maar die is het nergens mee eens.',
  'Dit gaat ons pijn doen bij de peilingen.', 'We gaan dit intern bespreken (lees: negeren).',
  'Uw mening is genoteerd en zal worden gearchiveerd.', 'Hmm, heeft u overwogen om op een andere partij te stemmen?',
  'Dit is waarom wij 14 vergaderingen per week hebben.', 'Genoteerd! *verscheurt briefje*',
  'We komen hier in de volgende raadsvergadering op terug. Over 6 maanden.',
  'Dit standpunt is in strijd met onze kernwaarden (die we vorige week hebben gewijzigd).',
];
const NEUTRAL_REACTIONS_NL = [
  'Ah, de beroemde Nederlandse consensus.', 'Een polderstandpunt, heel verstandig.',
  'Wij noemen dit "strategische ambiguiteit".', 'Onze fractie is het hier ook niet over eens.',
  'Dit is precies waarom vergaderingen 4 uur duren.', 'Genuanceerd! Daar winnen we geen zetel mee.',
  'U zou een goede politicus zijn.', 'We gaan hier een werkgroep voor oprichten.',
];
const AGREE_REACTIONS_EN = [
  'Finally someone with a brain!', 'This is literally in our manifesto!',
  'We\'re putting this on a poster.', 'Our intern came up with this too!',
  'Exactly! See page 47 of our election program.', 'You\'re welcome at our congress!',
  'We\'re tweeting this!', 'You get a free pen for that.',
  'Wait, this is exactly what our party leader said after two glasses of wine.',
  'Congratulations, you think like a politician!', 'Great! Now we just need to find 3 billion.',
  'Perfect! We already had a press release ready.', 'You get it. The rest of the country doesn\'t.',
];
const DISAGREE_REACTIONS_EN = [
  'Have you read our manifesto? No? Neither have we.', 'Too bad, but we respect your wrong opinion.',
  'We\'ll set up a committee for that.', 'Our alderman disagrees, but he disagrees with everything.',
  'This will hurt us in the polls.', 'We\'ll discuss this internally (read: ignore it).',
  'Your opinion has been noted and will be archived.', 'Hmm, have you considered voting for a different party?',
  'This is why we have 14 meetings a week.', 'Noted! *tears up note*',
  'We\'ll get back to this at the next council meeting. In 6 months.',
  'This position contradicts our core values (which we changed last week).',
];
const NEUTRAL_REACTIONS_EN = [
  'Ah, the famous Dutch consensus.', 'A middle-ground position, very wise.',
  'We call this "strategic ambiguity".', 'Our own caucus can\'t agree on this either.',
  'This is exactly why meetings last 4 hours.', 'Nuanced! That won\'t win us any seats.',
  'You\'d make a great politician.', 'We\'re setting up a working group for this.',
];
function getReactions(type) {
  if (type === 'agree') return showEnglish ? AGREE_REACTIONS_EN : AGREE_REACTIONS_NL;
  if (type === 'disagree') return showEnglish ? DISAGREE_REACTIONS_EN : DISAGREE_REACTIONS_NL;
  return showEnglish ? NEUTRAL_REACTIONS_EN : NEUTRAL_REACTIONS_NL;
}

function triggerPartyReactions(stmtIdx, playerAnswer) {
  // Pick 2-3 random parties to react
  const numReactions = 2 + Math.floor(Math.random() * 2); // 2 or 3
  const available = [];
  for (let i = 0; i < city.parties.length; i++) {
    const partyPos = city.parties[i].pos[stmtIdx];
    available.push({ idx: i, pos: partyPos });
  }
  // Shuffle
  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [available[i], available[j]] = [available[j], available[i]];
  }

  // Try to pick a mix: prefer at least one who agrees and one who disagrees
  const agreers = available.filter(a => a.pos === playerAnswer && playerAnswer !== 0);
  const disagreers = available.filter(a => a.pos === -playerAnswer && playerAnswer !== 0);
  const neutrals = available.filter(a => a.pos === 0);

  const picked = [];
  if (agreers.length > 0) picked.push(agreers[0]);
  if (disagreers.length > 0) picked.push(disagreers[0]);
  // Fill remaining slots randomly from those not yet picked
  const pickedIdxs = new Set(picked.map(p => p.idx));
  for (const a of available) {
    if (picked.length >= numReactions) break;
    if (!pickedIdxs.has(a.idx)) {
      picked.push(a);
      pickedIdxs.add(a.idx);
    }
  }

  // Create reaction bubbles with staggered timing
  for (let i = 0; i < picked.length; i++) {
    const p = picked[i];
    const partyPos = p.pos;
    let text, agree;
    if (partyPos === playerAnswer && playerAnswer !== 0) {
      const arr = getReactions('agree');
      text = arr[Math.floor(Math.random() * arr.length)];
      agree = 1;
    } else if (partyPos === -playerAnswer && playerAnswer !== 0) {
      const arr = getReactions('disagree');
      text = arr[Math.floor(Math.random() * arr.length)];
      agree = -1;
    } else {
      const arr = getReactions('neutral');
      text = arr[Math.floor(Math.random() * arr.length)];
      agree = 0;
    }
    const maxTimer = 840; // ~14 seconds at 60fps
    partyReactions.push({
      partyIdx: p.idx,
      text: text,
      timer: maxTimer + i * 50, // stagger appearance
      maxTimer: maxTimer,
      agree: agree
    });
  }
}

function drawPartyReactions() {
  if (partyReactions.length === 0) return;

  const margin = 12;
  let yOffset = 100; // start below HUD

  for (let i = partyReactions.length - 1; i >= 0; i--) {
    const r = partyReactions[i];
    r.timer--;
    if (r.timer <= 0) {
      partyReactions.splice(i, 1);
      continue;
    }

    // Only show when timer is below maxTimer (stagger delay)
    if (r.timer > r.maxTimer) continue;

    const p = city.parties[r.partyIdx];
    const fadeIn = Math.min(1, (r.maxTimer - r.timer) / 15);
    const fadeOut = Math.min(1, r.timer / 20);
    const alpha = Math.min(fadeIn, fadeOut);

    ctx.globalAlpha = alpha;

    // Slide in from right
    const slideX = (1 - fadeIn) * 60;

    const bx = screenW - 280 + slideX;
    const by = yOffset;

    // Flat Caulfield reaction panel
    ctx.fillStyle = PAL.uiBg;
    ctx.fillRect(bx, by, 260, 50);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, 260, 50);

    // Party color accent bar
    ctx.fillStyle = p.colors[0];
    ctx.fillRect(bx, by, 5, 50);

    // Party name
    ctx.font = "bold 11px 'Inter', sans-serif";
    ctx.textAlign = 'left';
    ctx.fillStyle = '#000000';
    ctx.fillText(p.abbr, bx + 14, by + 16);

    // Reaction text
    ctx.font = "10px 'Inter', sans-serif";
    ctx.fillStyle = '#404040';
    // Word wrap
    const maxW = 230;
    const words = r.text.split(' ');
    let line = '';
    let ly = by + 32;
    for (const word of words) {
      const test = line + (line ? ' ' : '') + word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, bx + 14, ly);
        line = word;
        ly += 13;
      } else {
        line = test;
      }
    }
    ctx.fillText(line, bx + 14, ly);

    yOffset += 58;
    ctx.globalAlpha = 1;
  }
}
