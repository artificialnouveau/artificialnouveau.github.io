// ============================================================
// TILE RENDERING
// ============================================================

function getZoneColor(zone) {
  if (zone >= 0 && zone < ZONES.length) return ZONES[zone].col;
  return null;
}

function drawTile(sx, sy, tx, ty) {
  const tile = map[ty][tx];
  const t = tile.type;
  const z = tile.zone;

  // Base diamond shape
  ctx.beginPath();
  ctx.moveTo(sx, sy - ISO_H/2);
  ctx.lineTo(sx + ISO_W/2, sy);
  ctx.lineTo(sx, sy + ISO_H/2);
  ctx.lineTo(sx - ISO_W/2, sy);
  ctx.closePath();

  if (t === 0) {
    // Grass: flat color with subtle grass marks
    ctx.fillStyle = PAL.grass1;
    ctx.fill();
    // Subtle grass blade marks
    ctx.save();
    ctx.clip();
    const gh = (tx * 17 + ty * 31) % 5;
    ctx.strokeStyle = 'rgba(20,80,10,0.35)';
    ctx.lineWidth = 1;
    // Cluster 1
    const gx1 = sx - ISO_W/4 + (gh * 5);
    const gy1 = sy - 2 + (gh * 2);
    ctx.beginPath();
    ctx.moveTo(gx1, gy1); ctx.lineTo(gx1 + 1, gy1 - 5);
    ctx.moveTo(gx1 + 3, gy1 + 1); ctx.lineTo(gx1 + 4, gy1 - 4);
    ctx.moveTo(gx1 + 6, gy1 - 1); ctx.lineTo(gx1 + 7, gy1 - 6);
    ctx.stroke();
    // Cluster 2: offset position
    const gx2 = sx + (gh * 3) - 5;
    const gy2 = sy + 2 - gh;
    ctx.beginPath();
    ctx.moveTo(gx2, gy2); ctx.lineTo(gx2 + 1, gy2 - 4);
    ctx.moveTo(gx2 + 4, gy2 + 1); ctx.lineTo(gx2 + 5, gy2 - 3);
    ctx.stroke();
    ctx.restore();
    // Redraw diamond outline
    ctx.beginPath();
    ctx.moveTo(sx, sy - ISO_H/2);
    ctx.lineTo(sx + ISO_W/2, sy);
    ctx.lineTo(sx, sy + ISO_H/2);
    ctx.lineTo(sx - ISO_W/2, sy);
    ctx.closePath();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  } else if (t === 1) {
    // Path / zone floor: flat color
    const zcol = getZoneColor(z);
    if (zcol) {
      ctx.fillStyle = zcol;
      ctx.globalAlpha = 0.35;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL.path1;
      ctx.globalAlpha = 0.65;
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = PAL.path1;
      ctx.fill();
    }
    // Bold black outline
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  } else if (t === 2) {
    // Water: bold flat blue with graphic wave lines (Caulfield style)
    ctx.fillStyle = '#1050b8';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Bold white wave lines
    ctx.save();
    ctx.clip(); // clip to diamond
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    const waveOffset = ((tx + ty) % 3) * 5;
    for (let wl = -1; wl <= 1; wl++) {
      const wy = sy + wl * 6 + waveOffset - 6;
      ctx.beginPath();
      ctx.moveTo(sx - ISO_W/2 + 4, wy);
      ctx.lineTo(sx - ISO_W/4, wy - 2);
      ctx.lineTo(sx, wy);
      ctx.lineTo(sx + ISO_W/4, wy - 2);
      ctx.lineTo(sx + ISO_W/2 - 4, wy);
      ctx.stroke();
    }
    ctx.restore();
    // Re-draw bold outline on top
    ctx.beginPath();
    ctx.moveTo(sx, sy - ISO_H/2);
    ctx.lineTo(sx + ISO_W/2, sy);
    ctx.lineTo(sx, sy + ISO_H/2);
    ctx.lineTo(sx - ISO_W/2, sy);
    ctx.closePath();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (t === 3) {
    // Wall: flat with bold outline
    ctx.fillStyle = PAL.wall;
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Draw wall height
    ctx.fillStyle = PAL.wallTop;
    ctx.beginPath();
    ctx.moveTo(sx - ISO_W/2, sy);
    ctx.lineTo(sx, sy - ISO_H/2);
    ctx.lineTo(sx, sy - ISO_H/2 - 12);
    ctx.lineTo(sx - ISO_W/2, sy - 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PAL.wall;
    ctx.beginPath();
    ctx.moveTo(sx, sy - ISO_H/2);
    ctx.lineTo(sx + ISO_W/2, sy);
    ctx.lineTo(sx + ISO_W/2, sy - 12);
    ctx.lineTo(sx, sy - ISO_H/2 - 12);
    ctx.closePath();
    ctx.fill();
  }

}

// Zone decorations (drawn on specific tiles)
function drawZoneDecoration(sx, sy, tx, ty, zone) {
  if (zone < 0) return;
  const z = ZONES[zone];
  const hash = (tx * 31 + ty * 17) % 20;
  const d2 = distSq(tx, ty, z.cx, z.cy);

  switch(zone) {
    case 0: // Wonen: buildings, cranes, scaffolding, Te Huur signs, balconies
      if (hash < 2 && d2 > 9) {
        // Tall building with balconies
        const bh = 26 + (hash * 7) % 12;
        ctx.fillStyle = PAL.brick;
        ctx.fillRect(sx-8, sy-bh-8, 16, bh);
        ctx.fillStyle = PAL.roof;
        ctx.fillRect(sx-10, sy-bh-10, 20, 4);
        ctx.fillStyle = PAL.window;
        for (let wy = 0; wy < 3; wy++) {
          ctx.fillRect(sx-5, sy-bh-4 + wy*8, 4, 4);
          ctx.fillRect(sx+1, sy-bh-4 + wy*8, 4, 4);
        }
        // Balcony railing
        ctx.fillStyle = '#888';
        ctx.fillRect(sx-9, sy-bh-4+8, 18, 1);
        ctx.fillRect(sx-9, sy-bh-4+16, 18, 1);
      }
      if (hash === 3 && d2 > 4) {
        // Scaffolding
        ctx.strokeStyle = '#a0a0a0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx-6, sy-8); ctx.lineTo(sx-6, sy-32);
        ctx.moveTo(sx+6, sy-8); ctx.lineTo(sx+6, sy-32);
        ctx.moveTo(sx-6, sy-16); ctx.lineTo(sx+6, sy-16);
        ctx.moveTo(sx-6, sy-24); ctx.lineTo(sx+6, sy-24);
        ctx.stroke();
      }
      if (hash === 5) {
        // Crane
        ctx.strokeStyle = PAL.crane;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy-8); ctx.lineTo(sx, sy-45);
        ctx.moveTo(sx-15, sy-42); ctx.lineTo(sx+15, sy-42);
        ctx.stroke();
      }
      if (hash === 7 && d2 > 9) {
        // "Te Huur" sign
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx-12, sy-16, 24, 12);
        ctx.strokeStyle = '#cc3333';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx-12, sy-16, 24, 12);
        ctx.fillStyle = '#cc3333';
        ctx.font = "7px 'Inter', sans-serif";
        ctx.textAlign = 'center';
        ctx.fillText('TE HUUR', sx, sy-8);
        ctx.textAlign = 'left';
      }
      break;
    case 1: // Klimaat: trees, windmill, solar, flower beds, compost, green roofs
      if (hash < 3 && d2 > 4) {
        // Tree
        ctx.fillStyle = '#2a5520';
        ctx.beginPath(); ctx.arc(sx, sy-18, 8, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#5a3520';
        ctx.fillRect(sx-2, sy-12, 4, 12);
      }
      if (hash === 4) {
        // Windmill
        ctx.fillStyle = '#cccccc';
        ctx.fillRect(sx-2, sy-35, 4, 28);
        const angle = Date.now() * 0.002;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const a = angle + i * (Math.PI * 2 / 3);
          ctx.beginPath();
          ctx.moveTo(sx, sy-35);
          ctx.lineTo(sx + Math.cos(a)*12, sy-35 + Math.sin(a)*12);
          ctx.stroke();
        }
      }
      if (hash === 7) {
        // Solar panel
        ctx.fillStyle = PAL.solar;
        ctx.fillRect(sx-8, sy-14, 16, 8);
        ctx.fillStyle = PAL.panel;
        ctx.fillRect(sx-7, sy-13, 6, 3);
        ctx.fillRect(sx+1, sy-13, 6, 3);
      }
      if (hash === 9 && d2 > 4) {
        // Flower bed
        const flowerColors = [PAL.tulipR, PAL.tulipY, PAL.tulipP];
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = PAL.stem;
          ctx.fillRect(sx-6+i*5, sy-8, 2, 6);
          ctx.fillStyle = flowerColors[i];
          ctx.beginPath(); ctx.arc(sx-5+i*5, sy-10, 3, 0, Math.PI*2); ctx.fill();
        }
      }
      if (hash === 11 && d2 > 9) {
        // Compost bin
        ctx.fillStyle = '#5a4020';
        ctx.fillRect(sx-5, sy-12, 10, 8);
        ctx.fillStyle = '#40a040';
        ctx.fillRect(sx-4, sy-14, 8, 3);
      }
      break;
    case 2: // Veiligheid: streetlights, cameras, police car, bollards
      if (hash < 2 && d2 > 9) {
        // Streetlight
        ctx.fillStyle = '#777';
        ctx.fillRect(sx-1, sy-30, 2, 24);
        ctx.fillStyle = '#ffee80';
        ctx.beginPath(); ctx.arc(sx, sy-32, 4, 0, Math.PI*2); ctx.fill();
      }
      if (hash === 4 && d2 > 4) {
        // Security camera
        ctx.fillStyle = '#555';
        ctx.fillRect(sx-1, sy-22, 2, 16);
        ctx.fillStyle = '#333';
        ctx.fillRect(sx, sy-24, 8, 4);
        // Lens
        ctx.fillStyle = '#dd3333';
        ctx.beginPath(); ctx.arc(sx+8, sy-22, 2, 0, Math.PI*2); ctx.fill();
      }
      if (hash === 7 && d2 > 9) {
        // Police car
        ctx.fillStyle = '#3050a0';
        ctx.fillRect(sx-10, sy-10, 20, 8);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx-8, sy-12, 6, 3);
        // Light bar
        const blink = Math.sin(Date.now() * 0.008) > 0;
        ctx.fillStyle = blink ? '#3333ff' : '#ff3333';
        ctx.fillRect(sx-3, sy-14, 6, 2);
        // Wheels
        ctx.fillStyle = '#222';
        ctx.fillRect(sx-9, sy-3, 4, 3);
        ctx.fillRect(sx+5, sy-3, 4, 3);
      }
      if (hash === 10 && d2 > 4) {
        // Barrier bollards
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = '#888';
          ctx.fillRect(sx-8+i*6, sy-8, 3, 6);
          ctx.fillStyle = '#ff8800';
          ctx.fillRect(sx-8+i*6, sy-8, 3, 2);
        }
      }
      break;
    case 3: // Mobiliteit: tram tracks, bikes, bus stop, road markings
      if (hash < 3 && d2 > 4) {
        // Tram tracks
        ctx.fillStyle = '#888';
        ctx.fillRect(sx-12, sy-2, 24, 1);
        ctx.fillRect(sx-12, sy+2, 24, 1);
      }
      if (hash === 5 && d2 > 4) {
        // Parked bike
        ctx.strokeStyle = PAL.bike;
        ctx.lineWidth = 1;
        // Wheels
        ctx.beginPath(); ctx.arc(sx-4, sy-4, 4, 0, Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.arc(sx+4, sy-4, 4, 0, Math.PI*2); ctx.stroke();
        // Frame
        ctx.beginPath();
        ctx.moveTo(sx-4, sy-4); ctx.lineTo(sx, sy-10); ctx.lineTo(sx+4, sy-4);
        ctx.stroke();
        // Handlebars
        ctx.beginPath(); ctx.moveTo(sx-2, sy-10); ctx.lineTo(sx+2, sy-10); ctx.stroke();
      }
      if (hash === 8 && d2 > 9) {
        // Bus stop shelter
        ctx.fillStyle = '#60a0d0';
        ctx.fillRect(sx-8, sy-20, 16, 2);
        ctx.fillStyle = '#555';
        ctx.fillRect(sx-7, sy-18, 2, 14);
        ctx.fillRect(sx+5, sy-18, 2, 14);
        // Sign
        ctx.fillStyle = '#ffcc00';
        ctx.fillRect(sx-3, sy-26, 6, 6);
        ctx.fillStyle = '#333';
        ctx.font = "5px 'Inter', sans-serif";
        ctx.textAlign = 'center';
        ctx.fillText('H', sx, sy-22);
        ctx.textAlign = 'left';
      }
      if (hash === 11 && d2 > 4) {
        // Road marking dashes
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.6;
        ctx.fillRect(sx-10, sy, 6, 2);
        ctx.fillRect(sx+2, sy, 6, 2);
        ctx.globalAlpha = 1;
      }
      break;
    case 4: // Economie: market stalls, coins, shop awnings, crates
      if (hash < 2 && d2 > 9) {
        // Market stall
        ctx.fillStyle = '#d0a030';
        ctx.fillRect(sx-8, sy-12, 16, 6);
        ctx.fillStyle = '#cc3333';
        ctx.fillRect(sx-10, sy-16, 20, 4);
      }
      if (hash === 4 && d2 > 4) {
        // Shop awning
        ctx.fillStyle = '#cc6633';
        ctx.beginPath();
        ctx.moveTo(sx-10, sy-18); ctx.lineTo(sx+10, sy-18);
        ctx.lineTo(sx+12, sy-12); ctx.lineTo(sx-12, sy-12);
        ctx.closePath(); ctx.fill();
        // Stripes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx-6, sy-17, 3, 5);
        ctx.fillRect(sx+2, sy-17, 3, 5);
      }
      if (hash === 7 && d2 > 4) {
        // Coins / cash register
        ctx.fillStyle = '#d0a030';
        ctx.beginPath(); ctx.arc(sx-3, sy-6, 4, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(sx+3, sy-8, 3, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#b08020';
        ctx.fillStyle = '#c09028';
        ctx.font = "6px 'Inter', sans-serif";
        ctx.textAlign = 'center';
        ctx.fillText('\u20ac', sx-3, sy-4);
        ctx.textAlign = 'left';
      }
      if (hash === 10 && d2 > 9) {
        // Crates of goods
        ctx.fillStyle = '#8b6530';
        ctx.fillRect(sx-6, sy-10, 6, 6);
        ctx.fillRect(sx+1, sy-8, 5, 5);
        ctx.fillStyle = '#40a040';
        ctx.fillRect(sx-5, sy-12, 4, 3);
      }
      break;
    case 5: // Zorg: hospital cross, ambulance, wheelchair ramp, heart monitor
      if (hash === 1) {
        // Hospital building with cross
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx-10, sy-30, 20, 22);
        ctx.fillStyle = '#dd3333';
        ctx.fillRect(sx-2, sy-28, 4, 12);
        ctx.fillRect(sx-5, sy-24, 10, 4);
      }
      if (hash === 5 && d2 > 9) {
        // Ambulance
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx-10, sy-12, 20, 8);
        ctx.fillStyle = '#dd3333';
        ctx.fillRect(sx-3, sy-14, 6, 2);
        // Cross on side
        ctx.fillRect(sx+2, sy-11, 1, 5);
        ctx.fillRect(sx, sy-9, 5, 1);
        // Wheels
        ctx.fillStyle = '#222';
        ctx.fillRect(sx-8, sy-5, 4, 3);
        ctx.fillRect(sx+4, sy-5, 4, 3);
        // Light
        ctx.fillStyle = '#3388ff';
        ctx.fillRect(sx-5, sy-14, 3, 2);
      }
      if (hash === 8 && d2 > 4) {
        // Wheelchair ramp
        ctx.fillStyle = '#999';
        ctx.beginPath();
        ctx.moveTo(sx-8, sy-2); ctx.lineTo(sx+8, sy-8); ctx.lineTo(sx+8, sy-2);
        ctx.closePath(); ctx.fill();
        // Railing
        ctx.strokeStyle = '#666';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx-8, sy-4); ctx.lineTo(sx+8, sy-10);
        ctx.stroke();
      }
      if (hash === 12 && d2 > 4) {
        // Heart monitor line
        ctx.strokeStyle = '#40dd40';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx-8, sy-8);
        ctx.lineTo(sx-4, sy-8); ctx.lineTo(sx-2, sy-14);
        ctx.lineTo(sx, sy-4); ctx.lineTo(sx+2, sy-8);
        ctx.lineTo(sx+8, sy-8);
        ctx.stroke();
      }
      break;
    case 6: // Onderwijs: school, books, backpack, playground
      if (hash === 2) {
        // School building
        ctx.fillStyle = '#bb8855';
        ctx.fillRect(sx-10, sy-25, 20, 18);
        ctx.fillStyle = PAL.roof;
        ctx.fillRect(sx-12, sy-27, 24, 4);
        ctx.fillStyle = PAL.window;
        ctx.fillRect(sx-7, sy-22, 5, 5);
        ctx.fillRect(sx+2, sy-22, 5, 5);
      }
      if (hash === 5 && d2 > 4) {
        // Stack of books
        ctx.fillStyle = '#3060d0';
        ctx.fillRect(sx-5, sy-8, 10, 3);
        ctx.fillStyle = '#d03030';
        ctx.fillRect(sx-5, sy-11, 10, 3);
        ctx.fillStyle = '#30a030';
        ctx.fillRect(sx-5, sy-14, 10, 3);
      }
      if (hash === 8 && d2 > 9) {
        // Backpack
        ctx.fillStyle = '#4070b0';
        ctx.fillRect(sx-4, sy-12, 8, 10);
        ctx.fillStyle = '#305090';
        ctx.fillRect(sx-3, sy-10, 6, 4);
        // Straps
        ctx.fillStyle = '#333';
        ctx.fillRect(sx-4, sy-12, 1, 4);
        ctx.fillRect(sx+3, sy-12, 1, 4);
      }
      if (hash === 11 && d2 > 4) {
        // Playground swing
        ctx.strokeStyle = '#888';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx-6, sy-20); ctx.lineTo(sx+6, sy-20); // top bar
        ctx.moveTo(sx-3, sy-20); ctx.lineTo(sx-3, sy-6);
        ctx.moveTo(sx+3, sy-20); ctx.lineTo(sx+3, sy-6);
        ctx.stroke();
        ctx.fillStyle = '#a05030';
        ctx.fillRect(sx-5, sy-7, 4, 2);
        ctx.fillRect(sx+1, sy-7, 4, 2);
      }
      break;
    case 7: // Cultuur: theater, music notes, sports ball, art easel
      if (hash === 1) {
        // Theater
        ctx.fillStyle = '#b050b0';
        ctx.fillRect(sx-12, sy-20, 24, 14);
        ctx.fillStyle = '#8030a0';
        ctx.beginPath();
        ctx.moveTo(sx-12, sy-20); ctx.lineTo(sx, sy-30); ctx.lineTo(sx+12, sy-20);
        ctx.closePath(); ctx.fill();
      }
      if (hash === 5 && d2 > 4) {
        // Music notes
        ctx.fillStyle = '#333';
        ctx.beginPath(); ctx.arc(sx-3, sy-6, 3, 0, Math.PI*2); ctx.fill();
        ctx.fillRect(sx-1, sy-18, 2, 12);
        ctx.fillRect(sx-1, sy-18, 8, 2);
        ctx.beginPath(); ctx.arc(sx+5, sy-8, 3, 0, Math.PI*2); ctx.fill();
        ctx.fillRect(sx+7, sy-18, 2, 10);
      }
      if (hash === 8 && d2 > 4) {
        // Sports ball
        ctx.fillStyle = '#e87830';
        ctx.beginPath(); ctx.arc(sx, sy-6, 5, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(sx, sy-6, 5, 0, Math.PI*2); ctx.stroke();
      }
      if (hash === 11 && d2 > 9) {
        // Art easel
        ctx.strokeStyle = '#8b6530';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx-5, sy-4); ctx.lineTo(sx, sy-24);
        ctx.moveTo(sx+5, sy-4); ctx.lineTo(sx, sy-24);
        ctx.stroke();
        // Canvas
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx-6, sy-22, 12, 10);
        ctx.fillStyle = '#3060d0';
        ctx.fillRect(sx-4, sy-20, 4, 4);
        ctx.fillStyle = '#d0a030';
        ctx.fillRect(sx+1, sy-18, 4, 4);
      }
      break;
    case 8: // Diversiteit: flags/banners, handshake, speech bubbles, diverse figures
      if (hash < 3 && d2 > 4) {
        // Colorful flags/banners
        const flagColors = ['#e03030','#30b030','#3060d0','#d0a030','#b050b0'];
        ctx.fillStyle = '#666';
        ctx.fillRect(sx, sy-22, 2, 18);
        // Triangle flag
        ctx.fillStyle = flagColors[hash % flagColors.length];
        ctx.beginPath();
        ctx.moveTo(sx+2, sy-22); ctx.lineTo(sx+12, sy-18); ctx.lineTo(sx+2, sy-14);
        ctx.closePath(); ctx.fill();
      }
      if (hash === 5 && d2 > 4) {
        // Handshake symbol
        ctx.fillStyle = '#d4a574';
        ctx.fillRect(sx-6, sy-10, 5, 3);
        ctx.fillStyle = '#8b6530';
        ctx.fillRect(sx+1, sy-10, 5, 3);
        // Clasped area
        ctx.fillStyle = '#c09060';
        ctx.fillRect(sx-2, sy-11, 4, 5);
      }
      if (hash === 8 && d2 > 4) {
        // Speech bubbles
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.7;
        ctx.beginPath(); ctx.arc(sx-4, sy-14, 6, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(sx+5, sy-10, 5, 0, Math.PI*2); ctx.fill();
        ctx.globalAlpha = 1;
        // Dots inside
        ctx.fillStyle = '#555';
        ctx.fillRect(sx-6, sy-15, 2, 2);
        ctx.fillRect(sx-3, sy-15, 2, 2);
        ctx.fillRect(sx+3, sy-11, 2, 2);
        ctx.fillRect(sx+6, sy-11, 2, 2);
      }
      if (hash === 11 && d2 > 9) {
        // Diverse figures (silhouettes)
        const figColors = ['#d4a574','#8b6530','#f0c8a0'];
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = figColors[i];
          ctx.beginPath(); ctx.arc(sx-6+i*6, sy-14, 2, 0, Math.PI*2); ctx.fill();
          ctx.fillRect(sx-7+i*6, sy-12, 3, 6);
        }
      }
      break;
    case 9: // Bestuur: Binnenhof, columns, Dutch flag, podium, ballot box
      if (hash === 1 && d2 > 9 && d2 < 30) {
        // Binnenhof: iconic Gothic facade with tower
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5;
        // Main building body
        ctx.fillStyle = '#b89868';
        ctx.fillRect(sx-20, sy-30, 40, 22);
        ctx.strokeRect(sx-20, sy-30, 40, 22);
        // Roof
        ctx.fillStyle = '#5a5a6a';
        ctx.beginPath();
        ctx.moveTo(sx-22, sy-30);
        ctx.lineTo(sx, sy-40);
        ctx.lineTo(sx+22, sy-30);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Central tower (Ridderzaal tower)
        ctx.fillStyle = '#a08858';
        ctx.fillRect(sx-6, sy-55, 12, 25);
        ctx.strokeRect(sx-6, sy-55, 12, 25);
        // Tower pointed roof
        ctx.fillStyle = '#5a5a6a';
        ctx.beginPath();
        ctx.moveTo(sx-8, sy-55);
        ctx.lineTo(sx, sy-68);
        ctx.lineTo(sx+8, sy-55);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Tower spire
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy-68);
        ctx.lineTo(sx, sy-74);
        ctx.stroke();
        // Gothic windows on main building
        ctx.fillStyle = '#d8c878';
        ctx.lineWidth = 1;
        for (let wi = -2; wi <= 2; wi++) {
          const wx = sx + wi * 7;
          ctx.fillRect(wx-2, sy-26, 4, 6);
          ctx.strokeRect(wx-2, sy-26, 4, 6);
          // Pointed arch top
          ctx.beginPath();
          ctx.moveTo(wx-2, sy-26);
          ctx.lineTo(wx, sy-29);
          ctx.lineTo(wx+2, sy-26);
          ctx.stroke();
        }
        // Tower window (rose window)
        ctx.fillStyle = '#d8c878';
        ctx.beginPath();
        ctx.arc(sx, sy-45, 3, 0, Math.PI*2);
        ctx.fill();
        ctx.stroke();
        // Door
        ctx.fillStyle = '#4a3820';
        ctx.fillRect(sx-3, sy-14, 6, 6);
        ctx.strokeRect(sx-3, sy-14, 6, 6);
      }
      if (hash === 3 && d2 > 16) {
        // Column
        ctx.fillStyle = '#c0b8a0';
        ctx.fillRect(sx-3, sy-35, 6, 28);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx-3, sy-35, 6, 28);
        ctx.fillRect(sx-5, sy-37, 10, 4);
        ctx.strokeRect(sx-5, sy-37, 10, 4);
        ctx.fillRect(sx-5, sy-8, 10, 3);
        ctx.strokeRect(sx-5, sy-8, 10, 3);
      }
      if (hash === 6 && d2 > 9) {
        // Dutch flag
        ctx.fillStyle = '#666';
        ctx.fillRect(sx, sy-28, 2, 22);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        // Red
        ctx.fillStyle = '#ae1c28';
        ctx.fillRect(sx+2, sy-28, 10, 4);
        ctx.strokeRect(sx+2, sy-28, 10, 4);
        // White
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx+2, sy-24, 10, 4);
        ctx.strokeRect(sx+2, sy-24, 10, 4);
        // Blue
        ctx.fillStyle = '#21468b';
        ctx.fillRect(sx+2, sy-20, 10, 4);
        ctx.strokeRect(sx+2, sy-20, 10, 4);
      }
      if (hash === 10 && d2 > 9) {
        // Podium
        ctx.fillStyle = '#8b6530';
        ctx.fillRect(sx-8, sy-8, 16, 6);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx-8, sy-8, 16, 6);
        ctx.fillStyle = '#a07840';
        ctx.fillRect(sx-6, sy-14, 12, 6);
        ctx.strokeRect(sx-6, sy-14, 12, 6);
      }
      if (hash === 13 && d2 > 4) {
        // Ballot box
        ctx.fillStyle = '#cc3333';
        ctx.fillRect(sx-5, sy-14, 10, 10);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx-5, sy-14, 10, 10);
        // Slot
        ctx.fillStyle = '#222';
        ctx.fillRect(sx-3, sy-13, 6, 2);
        // Envelope sticking out
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx-2, sy-16, 4, 4);
        ctx.strokeRect(sx-2, sy-16, 4, 4);
      }
      break;
  }
}

// Draw zone label when player is nearby
function drawZoneLabel(zone, sx, sy) {
  const z = ZONES[zone];
  const label = t(THEME_KEYS[zone]);
  ctx.font = "bold 14px 'Inter', sans-serif";
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  const tw = ctx.measureText(label).width;
  ctx.fillRect(sx - tw/2 - 6, sy - 50, tw + 12, 20);
  ctx.fillStyle = z.col;
  ctx.fillText(label, sx, sy - 36);
}

function drawZoneGroundLabel(zone, sx, sy) {
  const z = ZONES[zone];
  const name = t(THEME_KEYS[zone]).toUpperCase();
  const done = isZoneComplete(zone);

  ctx.save();
  ctx.translate(sx, sy);
  ctx.transform(1, 0, 0, 0.5, 0, 0); // squash vertically to look flat

  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';

  // Dark background band for readability
  const tw = ctx.measureText(name).width;
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(-tw/2 - 6, -22, tw + 12, 28);

  // Text: bright white with zone-colored outline effect
  ctx.globalAlpha = done ? 0.5 : 1;

  // Outline (draw text offset in dark color)
  ctx.fillStyle = '#000000';
  ctx.fillText(name, -1, -1);
  ctx.fillText(name, 1, -1);
  ctx.fillText(name, -1, 1);
  ctx.fillText(name, 1, 1);

  // Main text in white
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name, 0, 0);

  // Checkmark if done: colored by answer
  if (done) {
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = getZoneAnswerColor(zone);
    ctx.font = 'bold 20px monospace';
    ctx.fillText('\u2713', 0, 20);
  }

  ctx.restore();
}
