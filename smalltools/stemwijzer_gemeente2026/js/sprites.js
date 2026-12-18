// ============================================================
// SPRITE SYSTEM
// ============================================================

// Draw a pixel on the canvas at scale
function px(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

// Player sprite (facing direction: 0=down, 1=up, 2=left, 3=right)
function drawPlayerSprite(sx, sy, dir, frame) {
  const s = 2; // pixel scale
  const ox = sx - 8 * s, oy = sy - 20 * s;
  const walk = Math.sin(frame * 0.3) * 2;
  // Body
  px(ox + 5*s, oy + 4*s, 6*s, 6*s, PAL.shirt); // torso
  // Legs
  const legOff = Math.round(walk);
  px(ox + 5*s, oy + 10*s, 3*s, 5*s + legOff, PAL.pants);
  px(ox + 8*s, oy + 10*s, 3*s, 5*s - legOff, PAL.pants);
  // Shoes
  px(ox + 5*s, oy + 15*s + legOff, 3*s, 2*s, PAL.shoes);
  px(ox + 8*s, oy + 15*s - legOff, 3*s, 2*s, PAL.shoes);
  // Arms
  if (dir === 2) {
    px(ox + 3*s, oy + 5*s, 2*s, 5*s, PAL.skin);
  } else if (dir === 3) {
    px(ox + 11*s, oy + 5*s, 2*s, 5*s, PAL.skin);
  } else {
    px(ox + 3*s, oy + 5*s, 2*s, 4*s + Math.round(walk*0.5), PAL.skin);
    px(ox + 11*s, oy + 5*s, 2*s, 4*s - Math.round(walk*0.5), PAL.skin);
  }

  // Head: hyperrealistic at high zoom
  if (zoomLevel >= 3 && dir !== 1) {
    px(ox + 6*s, oy + 0*s, 4*s, 2*s, PAL.hair); // hair
    const headCX = ox + 8*s;
    const headCY = oy + 2.5*s;
    const headW = 4*s;
    const headH = 5*s;
    drawDetailedFace(headCX, headCY, headW, headH, PAL.skin, false);
  } else {
    px(ox + 6*s, oy + 0*s, 4*s, 5*s, PAL.skin); // head
    px(ox + 6*s, oy + 0*s, 4*s, 2*s, PAL.hair); // hair
    if (dir !== 1) {
      px(ox + 7*s, oy + 2*s, 1*s, 1*s, PAL.outline);
      px(ox + 9*s, oy + 2*s, 1*s, 1*s, PAL.outline);
    }
  }
}

// NPC sprites: each zone has a themed NPC
const NPC_STYLES = [
  { hat: '#e87830', shirt: '#d09060', item: 'hardhat' },   // Builder
  { hat: '#40a040', shirt: '#308030', item: 'leaf' },       // Green activist
  { hat: '#3050a0', shirt: '#3050a0', item: 'badge' },     // Officer
  { hat: '#cc3333', shirt: '#dddd40', item: 'helmet' },    // Cyclist
  { hat: '#d0a030', shirt: '#a08030', item: 'apron' },     // Shopkeeper
  { hat: '#ffffff', shirt: '#ffffff', item: 'stethoscope' }, // Doctor
  { hat: '#5070b0', shirt: '#405090', item: 'book' },      // Teacher
  { hat: '#b040b0', shirt: '#9030a0', item: 'beret' },     // Artist
  { hat: '#d0a060', shirt: '#c09050', item: 'banner' },    // Community leader
  { hat: '#555570', shirt: '#404060', item: 'chain' },     // Official
];

function drawDetailedFace(cx, cy, headW, headH, skinColor, isNPC) {
  // Draw hyperrealistic face details when zoomed in
  const fw = headW, fh = headH;

  // Face shape: rounded with jaw
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy - fh * 0.05, fw * 0.5, fh * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cheek blush
  ctx.fillStyle = 'rgba(220,140,140,0.3)';
  ctx.beginPath();
  ctx.ellipse(cx - fw * 0.28, cy + fh * 0.12, fw * 0.14, fh * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + fw * 0.28, cy + fh * 0.12, fw * 0.14, fh * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = '#3a2a1a';
  ctx.lineWidth = Math.max(1, fw * 0.06);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - fw * 0.28, cy - fh * 0.22);
  ctx.quadraticCurveTo(cx - fw * 0.15, cy - fh * 0.3, cx - fw * 0.05, cy - fh * 0.22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + fw * 0.05, cy - fh * 0.22);
  ctx.quadraticCurveTo(cx + fw * 0.15, cy - fh * 0.3, cx + fw * 0.28, cy - fh * 0.22);
  ctx.stroke();

  // Eye whites
  ctx.fillStyle = '#f8f8f0';
  ctx.beginPath();
  ctx.ellipse(cx - fw * 0.17, cy - fh * 0.08, fw * 0.12, fh * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + fw * 0.17, cy - fh * 0.08, fw * 0.12, fh * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Irises
  const irisColor = isNPC ? '#4a7a3a' : '#3a5a8a';
  ctx.fillStyle = irisColor;
  ctx.beginPath();
  ctx.ellipse(cx - fw * 0.17, cy - fh * 0.07, fw * 0.07, fh * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + fw * 0.17, cy - fh * 0.07, fw * 0.07, fh * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pupils
  ctx.fillStyle = '#111111';
  ctx.beginPath();
  ctx.arc(cx - fw * 0.17, cy - fh * 0.07, fw * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + fw * 0.17, cy - fh * 0.07, fw * 0.035, 0, Math.PI * 2);
  ctx.fill();

  // Eye shine
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - fw * 0.14, cy - fh * 0.1, fw * 0.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + fw * 0.14, cy - fh * 0.1, fw * 0.02, 0, Math.PI * 2);
  ctx.fill();

  // Nose
  ctx.strokeStyle = 'rgba(60,40,30,0.4)';
  ctx.lineWidth = Math.max(1, fw * 0.03);
  ctx.beginPath();
  ctx.moveTo(cx, cy - fh * 0.02);
  ctx.quadraticCurveTo(cx + fw * 0.06, cy + fh * 0.1, cx, cy + fh * 0.12);
  ctx.stroke();

  // Mouth
  ctx.strokeStyle = '#8a4a3a';
  ctx.lineWidth = Math.max(1, fw * 0.04);
  ctx.beginPath();
  ctx.moveTo(cx - fw * 0.12, cy + fh * 0.24);
  ctx.quadraticCurveTo(cx, cy + fh * 0.32, cx + fw * 0.12, cy + fh * 0.24);
  ctx.stroke();

  // Eyelids (subtle)
  ctx.strokeStyle = 'rgba(60,40,30,0.2)';
  ctx.lineWidth = Math.max(1, fw * 0.02);
  ctx.beginPath();
  ctx.arc(cx - fw * 0.17, cy - fh * 0.08, fw * 0.12, Math.PI + 0.3, -0.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + fw * 0.17, cy - fh * 0.08, fw * 0.12, Math.PI + 0.3, -0.3);
  ctx.stroke();
}

function drawNPCSprite(sx, sy, zoneIdx, frame, highlight, skinTone) {
  skinTone = skinTone || PAL.npcSkin;
  const s = 3; // larger than player so they stand out
  const ox = sx - 8 * s, oy = sy - 22 * s;
  const style = NPC_STYLES[zoneIdx] || NPC_STYLES[0];
  const bob = Math.sin(frame * 0.05) * 2;

  // Glow if highlight
  if (highlight) {
    ctx.fillStyle = 'rgba(255,220,100,0.25)';
    ctx.beginPath();
    ctx.arc(sx, sy - 8*s, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body
  px(ox + 5*s, oy + 6*s + bob, 6*s, 6*s, style.shirt);
  // Legs
  px(ox + 5*s, oy + 12*s + bob, 3*s, 5*s, '#444466');
  px(ox + 8*s, oy + 12*s + bob, 3*s, 5*s, '#444466');
  // Shoes
  px(ox + 5*s, oy + 17*s + bob, 3*s, 2*s, PAL.shoes);
  px(ox + 8*s, oy + 17*s + bob, 3*s, 2*s, PAL.shoes);
  // Arms
  px(ox + 3*s, oy + 7*s + bob, 2*s, 4*s, skinTone);
  px(ox + 11*s, oy + 7*s + bob, 2*s, 4*s, skinTone);

  // Head: hyperrealistic at high zoom, pixel at normal
  if (zoomLevel >= 3) {
    // Hat/headwear
    px(ox + 5*s, oy + 0*s + bob, 6*s, 2*s, style.hat);
    // Detailed face
    const headCX = ox + 8*s;
    const headCY = oy + 3.5*s + bob;
    const headW = 4*s;
    const headH = 5*s;
    drawDetailedFace(headCX, headCY, headW, headH, skinTone, true);
  } else {
    // Head
    px(ox + 6*s, oy + 1*s + bob, 4*s, 5*s, skinTone);
    // Hat/headwear
    px(ox + 5*s, oy + 0*s + bob, 6*s, 2*s, style.hat);
    // Eyes
    px(ox + 7*s, oy + 3*s + bob, 1*s, 1*s, PAL.npcOutline);
    px(ox + 9*s, oy + 3*s + bob, 1*s, 1*s, PAL.npcOutline);
  }
}

// ============================================================
// PARTY AVATAR SYSTEM: 21 procedural 16px icons
// ============================================================

const avatarCache = {};

function drawPartyAvatar(x, y, partyIdx, size) {
  const p = city.parties[partyIdx];
  const s = size / 16;

  // Background circle
  ctx.fillStyle = p.colors[0];
  ctx.beginPath();
  ctx.arc(x + size/2, y + size/2, size/2, 0, Math.PI * 2);
  ctx.fill();

  // Symbol
  ctx.fillStyle = '#ffffff';
  const cx = x + size/2, cy = y + size/2;

  switch(p.symbol) {
    case 'skyline':
      // City skyline
      ctx.fillRect(cx-6*s, cy-2*s, 3*s, 6*s);
      ctx.fillRect(cx-2*s, cy-5*s, 3*s, 9*s);
      ctx.fillRect(cx+2*s, cy-1*s, 3*s, 5*s);
      ctx.fillRect(cx+0*s, cy-7*s, 1*s, 3*s); // antenna
      break;
    case 'sunleaf':
      ctx.fillStyle = '#ffdd00';
      ctx.beginPath(); ctx.arc(cx, cy-2*s, 3*s, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#40cc40';
      ctx.beginPath(); ctx.ellipse(cx, cy+3*s, 4*s, 2*s, 0, 0, Math.PI*2); ctx.fill();
      break;
    case 'eagle':
      ctx.beginPath();
      ctx.moveTo(cx, cy-5*s); ctx.lineTo(cx+5*s, cy); ctx.lineTo(cx+3*s, cy+4*s);
      ctx.lineTo(cx, cy+2*s); ctx.lineTo(cx-3*s, cy+4*s); ctx.lineTo(cx-5*s, cy);
      ctx.closePath(); ctx.fill();
      break;
    case 'diamond':
      ctx.beginPath();
      ctx.moveTo(cx, cy-6*s); ctx.lineTo(cx+5*s, cy);
      ctx.lineTo(cx, cy+6*s); ctx.lineTo(cx-5*s, cy);
      ctx.closePath(); ctx.fill();
      break;
    case 'speech':
      ctx.beginPath();
      ctx.arc(cx, cy-1*s, 5*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx-2*s, cy+3*s); ctx.lineTo(cx+1*s, cy+3*s);
      ctx.lineTo(cx-1*s, cy+6*s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.colors[0];
      ctx.fillRect(cx-2*s, cy-2*s, 1*s, 1*s);
      ctx.fillRect(cx+1*s, cy-2*s, 1*s, 1*s);
      break;
    case 'bolt':
      ctx.beginPath();
      ctx.moveTo(cx+1*s, cy-6*s); ctx.lineTo(cx-2*s, cy);
      ctx.lineTo(cx+1*s, cy); ctx.lineTo(cx-1*s, cy+6*s);
      ctx.lineTo(cx+2*s, cy); ctx.lineTo(cx-1*s, cy);
      ctx.closePath(); ctx.fill();
      break;
    case 'paw':
      ctx.beginPath(); ctx.arc(cx, cy+1*s, 3*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx-3*s, cy-2*s, 1.5*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx-1*s, cy-4*s, 1.5*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+2*s, cy-4*s, 1.5*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+4*s, cy-2*s, 1.5*s, 0, Math.PI*2); ctx.fill();
      break;
    case 'fist':
      ctx.fillStyle = p.colors[1] || '#e03080';
      ctx.fillRect(cx-3*s, cy-4*s, 6*s, 8*s);
      ctx.fillRect(cx-1*s, cy-6*s, 2*s, 3*s); // thumb up
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx-2*s, cy-3*s, 4*s, 1*s);
      ctx.fillRect(cx-2*s, cy-1*s, 4*s, 1*s);
      ctx.fillRect(cx-2*s, cy+1*s, 4*s, 1*s);
      break;
    case 'fifty':
      ctx.font = `bold ${8*s}px 'Inter', sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('50', cx, cy);
      break;
    case 'cross':
      ctx.fillRect(cx-1*s, cy-5*s, 2*s, 10*s);
      ctx.fillRect(cx-4*s, cy-3*s, 8*s, 2*s);
      break;
    case 'tomato':
      ctx.fillStyle = '#dd0000';
      ctx.beginPath(); ctx.arc(cx, cy+1*s, 5*s, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#00aa00';
      ctx.fillRect(cx-1*s, cy-5*s, 2*s, 2*s);
      ctx.fillRect(cx-3*s, cy-4*s, 6*s, 1*s);
      break;
    case 'shield':
      ctx.beginPath();
      ctx.moveTo(cx-5*s, cy-5*s); ctx.lineTo(cx+5*s, cy-5*s);
      ctx.lineTo(cx+5*s, cy+1*s); ctx.lineTo(cx, cy+6*s);
      ctx.lineTo(cx-5*s, cy+1*s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.colors[0];
      ctx.beginPath();
      ctx.moveTo(cx-3*s, cy-3*s); ctx.lineTo(cx+3*s, cy-3*s);
      ctx.lineTo(cx+3*s, cy); ctx.lineTo(cx, cy+3*s);
      ctx.lineTo(cx-3*s, cy); ctx.closePath(); ctx.fill();
      break;
    case 'owl':
      ctx.beginPath(); ctx.arc(cx, cy, 5*s, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = p.colors[0];
      ctx.beginPath(); ctx.arc(cx-2*s, cy-1*s, 2*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+2*s, cy-1*s, 2*s, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#ffcc00';
      ctx.beginPath(); ctx.arc(cx-2*s, cy-1*s, 1*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+2*s, cy-1*s, 1*s, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#ff8800';
      ctx.beginPath();
      ctx.moveTo(cx, cy+1*s); ctx.lineTo(cx-1*s, cy+3*s); ctx.lineTo(cx+1*s, cy+3*s);
      ctx.closePath(); ctx.fill();
      break;
    case 'ball':
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx, cy, 5*s, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#333';
      ctx.lineWidth = s;
      ctx.beginPath(); ctx.arc(cx, cy, 5*s, 0, Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx-5*s, cy); ctx.lineTo(cx+5*s, cy); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 5*s, -0.5, 0.5); ctx.stroke();
      break;
    case 'dove':
      ctx.beginPath();
      ctx.ellipse(cx, cy, 5*s, 3*s, -0.2, 0, Math.PI*2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx+3*s, cy-1*s); ctx.lineTo(cx+6*s, cy-4*s);
      ctx.lineTo(cx+5*s, cy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffaa00';
      ctx.fillRect(cx-5*s, cy-1*s, 2*s, 1*s);
      break;
    case 'heart':
      ctx.fillStyle = '#ff3050';
      ctx.beginPath();
      ctx.arc(cx-2.5*s, cy-1*s, 3*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath();
      ctx.arc(cx+2.5*s, cy-1*s, 3*s, 0, Math.PI*2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx-5*s, cy); ctx.lineTo(cx, cy+5*s); ctx.lineTo(cx+5*s, cy);
      ctx.closePath(); ctx.fill();
      break;
    case 'star':
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * 72 - 90) * Math.PI / 180;
        const r = 5*s;
        ctx.lineTo(cx + Math.cos(a)*r, cy + Math.sin(a)*r);
        const a2 = ((i * 72) + 36 - 90) * Math.PI / 180;
        ctx.lineTo(cx + Math.cos(a2)*r*0.4, cy + Math.sin(a2)*r*0.4);
      }
      ctx.closePath(); ctx.fill();
      break;
    case 'arrow':
      ctx.beginPath();
      ctx.moveTo(cx+5*s, cy); ctx.lineTo(cx, cy-4*s);
      ctx.lineTo(cx, cy-2*s); ctx.lineTo(cx-5*s, cy-2*s);
      ctx.lineTo(cx-5*s, cy+2*s); ctx.lineTo(cx, cy+2*s);
      ctx.lineTo(cx, cy+4*s); ctx.closePath(); ctx.fill();
      break;
    case 'bible':
      ctx.fillRect(cx-4*s, cy-5*s, 8*s, 10*s);
      ctx.fillStyle = p.colors[0];
      ctx.fillRect(cx-3*s, cy-4*s, 6*s, 8*s);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx-0.5*s, cy-3*s, 1*s, 4*s);
      ctx.fillRect(cx-2*s, cy-1.5*s, 4*s, 1*s);
      break;
    case 'rainbow':
      const rainbowColors = ['#ff0000','#ff8800','#ffff00','#00cc00','#0066ff','#8800cc'];
      for (let i = 0; i < 6; i++) {
        ctx.strokeStyle = rainbowColors[i];
        ctx.lineWidth = s;
        ctx.beginPath();
        ctx.arc(cx, cy+2*s, (6-i)*s, Math.PI, 0);
        ctx.stroke();
      }
      break;
    case 'house':
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx-4*s, cy-1*s, 8*s, 6*s);
      ctx.beginPath();
      ctx.moveTo(cx-5*s, cy-1*s); ctx.lineTo(cx, cy-6*s); ctx.lineTo(cx+5*s, cy-1*s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.colors[0];
      ctx.fillRect(cx-1*s, cy+1*s, 2*s, 4*s); // door
      break;
    default:
      // Render emoji or text symbol
      if (p.symbol) {
        ctx.font = `${size * 0.65}px 'Inter', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(p.symbol, cx, cy);
        ctx.textBaseline = 'alphabetic';
      }
      break;
  }
}
