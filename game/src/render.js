// render.js — everything the player sees: the track and its scenery, the cars,
// the HUD (lap, speed, position, timers), the countdown lights, the menus and
// the results table. Interface panels stay off the road; the road stays clear.

import { centreline, startLine, ROAD_HALF_WIDTH, WORLD, SAMPLE_COUNT, TOTAL_LAPS, TRACK_NAME } from './track.js';
import { drawCar, speedKmh } from './car.js';

// Deterministic scenery: trees and rocks placed once, away from the road.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildScenery() {
  const rand = mulberry32(20261202);
  const trees = [];
  const rocks = [];
  const lake = { x: 1430, y: 620, rx: 300, ry: 150 };
  for (let i = 0; i < 260; i++) {
    const x = WORLD.minX + rand() * (WORLD.maxX - WORLD.minX);
    const y = WORLD.minY + rand() * (WORLD.maxY - WORLD.minY);
    // Keep scenery off the asphalt.
    let nearRoad = false;
    for (let s = 0; s < SAMPLE_COUNT; s += 6) {
      const p = centreline.samples[s];
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy < (ROAD_HALF_WIDTH + 46) * (ROAD_HALF_WIDTH + 46)) {
        nearRoad = true;
        break;
      }
    }
    if (nearRoad) continue;
    const dx = (x - lake.x) / lake.rx;
    const dy = (y - lake.y) / lake.ry;
    if (dx * dx + dy * dy < 1.15) continue;
    if (rand() < 0.82) trees.push({ x, y, r: 13 + rand() * 12, shade: rand() });
    else rocks.push({ x, y, r: 8 + rand() * 10 });
  }
  return { trees, rocks, lake };
}

const scenery = buildScenery();

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.88) {
  ctx.fillStyle = `rgba(12,18,26,${alpha})`;
  roundedRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawTrackPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(centreline.samples[0].x, centreline.samples[0].y);
  for (let i = 1; i < SAMPLE_COUNT; i++) ctx.lineTo(centreline.samples[i].x, centreline.samples[i].y);
  ctx.closePath();
}

// The world: grass, lake, road, kerbs, start line, scenery.
export function drawWorld(ctx, camera) {
  const { x: cx, y: cy, scale } = camera;
  const W = ctx.canvas.width / scale;
  const H = ctx.canvas.height / scale;
  const vx = cx - W / 2;
  const vy = cy - H / 2;

  // Grass.
  ctx.fillStyle = '#3f7a3a';
  ctx.fillRect(vx - 20, vy - 20, W + 40, H + 40);
  // Mown stripes, for a sense of speed.
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let i = 0; i < 8; i++) {
    const y = WORLD.minY + i * 190;
    if (y > vy - 200 && y < vy + H + 200) ctx.fillRect(vx - 20, y, W + 40, 95);
  }

  // Lake Ranu (north side of the circuit).
  ctx.fillStyle = '#2f7fae';
  ctx.beginPath();
  ctx.ellipse(scenery.lake.x, scenery.lake.y, scenery.lake.rx, scenery.lake.ry, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7ec3e8';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.ellipse(scenery.lake.x - 70, scenery.lake.y - 30, 90, 22, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#eaf6ff';
  ctx.font = 'italic 600 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Danau Ranu', scenery.lake.x, scenery.lake.y + 8);

  // Road: dark asphalt with a lighter edge and a dashed centre line.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawTrackPath(ctx);
  ctx.strokeStyle = '#2b2f36';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2 + 14;
  ctx.stroke();
  drawTrackPath(ctx);
  ctx.strokeStyle = '#43484f';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2;
  ctx.stroke();
  // Red/white kerb on the outside edge.
  drawTrackPath(ctx);
  ctx.strokeStyle = '#d8d8d8';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2 + 4;
  ctx.setLineDash([26, 26]);
  ctx.stroke();
  ctx.setLineDash([]);
  drawTrackPath(ctx);
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 3;
  ctx.setLineDash([30, 34]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish line: chequered strip across the road.
  const sl = startLine();
  const sq = 11.5;
  for (let row = -1; row <= 1; row++) {
    for (let col = 0; col < 10; col++) {
      const across = -ROAD_HALF_WIDTH + col * (ROAD_HALF_WIDTH * 2 / 10);
      const along = row * sq;
      const px = sl.x + sl.nx * across + Math.cos(sl.angle) * along;
      const py = sl.y + sl.ny * across + Math.sin(sl.angle) * along;
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#fff';
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(sl.angle);
      ctx.fillRect(-sq / 2 - 1, -sq / 2, sq + 2, sq);
      ctx.restore();
    }
  }

  // Trees and rocks.
  for (const t of scenery.trees) {
    if (t.x < vx - 60 || t.x > vx + W + 60 || t.y < vy - 60 || t.y > vy + H + 60) continue;
    ctx.fillStyle = t.shade < 0.5 ? '#2c6b2f' : '#35853a';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const r of scenery.rocks) {
    if (r.x < vx - 60 || r.x > vx + W + 60 || r.y < vy - 60 || r.y > vy + H + 60) continue;
    ctx.fillStyle = '#8d8d8d';
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crater viewpoint label near the hairpin.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▲ Kawah Bromo', 1760, 130);
}

// Skid marks and dust, drawn under the cars.
export function drawCarTrails(ctx, cars) {
  for (const car of cars) {
    for (const s of car.skids) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = `rgba(20,20,20,${0.5 * s.life})`;
      ctx.fillRect(-8, -2.5, 16, 5);
      ctx.restore();
    }
    for (const d of car.dust) {
      ctx.fillStyle = `rgba(214,196,160,${0.5 * d.life})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.size * (1.6 - d.life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawCars(ctx, cars, player) {
  // Draw the field back-to-front by position so the leader is on top.
  const sorted = [...cars].sort((a, b) => (a === player ? 1 : b === player ? -1 : 0));
  for (const car of sorted) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle + car.slip * 0.6);
    drawCar(ctx, car);
    ctx.restore();
    // Name tag above each rival, and a marker above the player. A dark pill
    // behind the text keeps tags readable when cars bunch up.
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = car === player ? '▼ KAMU' : car.name;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(10,14,20,0.65)';
    roundedRect(ctx, -tw / 2 - 5, -50, tw + 10, 19, 9);
    ctx.fill();
    if (car === player) {
      ctx.fillStyle = '#ffe14d';
      ctx.fillText('▼ KAMU', 0, -36);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fillText(car.name, 0, -36);
    }
    ctx.restore();
  }
}

// Format a time in seconds as M:SS.mmm.
export function formatTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + s.toFixed(3).padStart(6, '0');
}

// ---------------------------------------------------------------- HUD & screens

// The race HUD: lap, position, timers top-left; speed top-right; minimap
// bottom-right. Everything sits on panels at the screen edges, off the road.
export function drawHUD(ctx, state) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const player = state.player;
  const pos = state.positions.get(player) || 1;
  const lapShown = Math.min(player.lap + 1, TOTAL_LAPS);

  // Top-left: race info.
  panel(ctx, 16, 14, 250, 128, 0.88);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillText('LAP ' + lapShown + '/' + TOTAL_LAPS, 32, 48);
  ctx.fillStyle = pos === 1 ? '#ffd94d' : '#ffffff';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('POS ' + pos + '/' + state.cars.length, 32, 82);
  ctx.fillStyle = '#cfe3ff';
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText('Waktu  ' + formatTime(state.raceTime), 32, 110);
  ctx.fillText('Lap terbaik  ' + formatTime(player.bestLap), 32, 132);

  // Top-right: speed. The number is right-aligned clear of the unit label.
  panel(ctx, W - 216, 14, 200, 96, 0.88);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px system-ui, sans-serif';
  ctx.fillText(String(speedKmh(player)), W - 104, 62);
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3ff';
  ctx.fillText('km/jam', W - 32, 62);
  // Speed bar.
  const frac = Math.min(1, player.speed / player.def.topSpeed);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  roundedRect(ctx, W - 200, 78, 168, 12, 6);
  ctx.fill();
  ctx.fillStyle = player.drifting ? '#ff9d2e' : '#37d67a';
  roundedRect(ctx, W - 200, 78, 168 * frac, 12, 6);
  ctx.fill();
  if (player.drifting) {
    ctx.fillStyle = '#ff9d2e';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DRIFT!', W - 116, 128);
  }
  if (player.offTrack) {
    ctx.fillStyle = '#ffb02e';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OFF TRACK — pelan!', W / 2, 60);
  }

  // Bottom-right: minimap.
  const mw = 190;
  const mh = 110;
  const mx = W - mw - 16;
  const my = H - mh - 16;
  panel(ctx, mx, my, mw, mh, 0.8);
  ctx.save();
  ctx.beginPath();
  roundedRect(ctx, mx, my, mw, mh, 12);
  ctx.clip();
  const sx = mw / (WORLD.maxX - WORLD.minX);
  const sy = mh / (WORLD.maxY - WORLD.minY);
  const toMap = (x, y) => [mx + (x - WORLD.minX) * sx, my + (y - WORLD.minY) * sy];
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  centreline.samples.forEach((p, i) => {
    const [px, py] = toMap(p.x, p.y);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of state.cars) {
    const [px, py] = toMap(car.x, car.y);
    ctx.fillStyle = car === player ? '#ffe14d' : car.def.colour;
    ctx.beginPath();
    ctx.arc(px, py, car === player ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();

  // Bottom-left: controls reminder + mute state.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '500 14px system-ui, sans-serif';
  ctx.fillText('↑/W gas   ↓/S rem   ← → / A D belok   Spasi rem tangan   M suara ' + (state.muted ? '(mati)' : '(nyala)') + '   P jeda', 18, H - 18);

  // Centre messages.
  if (state.message) {
    ctx.textAlign = 'center';
    ctx.font = '800 40px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(state.message, W / 2, 150);
    ctx.shadowBlur = 0;
  }
}

// Countdown lights: three red lamps, then green. A real start feels like one.
export function drawCountdown(ctx, phase) {
  const W = ctx.canvas.width;
  ctx.save();
  panel(ctx, W / 2 - 150, 90, 300, 92, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cfe3ff';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('START', W / 2, 116);
  for (let i = 0; i < 3; i++) {
    const cx = W / 2 - 72 + i * 72;
    const lit = phase >= i + 1;
    ctx.beginPath();
    ctx.arc(cx, 148, 22, 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#ff2e2e' : '#3a1111';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (lit) {
      ctx.fillStyle = 'rgba(255,46,46,0.35)';
      ctx.beginPath();
      ctx.arc(cx, 148, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (phase >= 4) {
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillStyle = '#37d67a';
    ctx.fillText('GO!', W / 2, 260);
  }
  ctx.restore();
}

// Title / menu screen, drawn over a slowly panning view of the track.
export function drawMenu(ctx, state) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = 'rgba(8,14,20,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe14d';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('TENGGER GRAND PRIX', W / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText(TRACK_NAME + '  •  3 putaran  •  6 mobil  •  4,2 km', W / 2, 196);
  ctx.font = '500 19px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3ff';
  ctx.fillText('Balapan mengelilingi Kawah Bromo dan Danau Ranu. Rem lebih awal di tikungan,', W / 2, 240);
  ctx.fillText('jaga kecepatan di luar aspal, dan rebut garis finis lebih dulu dari 5 rival.', W / 2, 268);

  // Car colour choice (mouse-usable).
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Pilih warna mobilmu:', W / 2, 330);
  state.paintChoices.forEach((choice, i) => {
    const x = W / 2 - 150 + i * 100;
    const y = 350;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = choice.colour;
    roundedRect(ctx, -34, -16, 68, 32, 10);
    ctx.fill();
    if (state.paintIndex === i) {
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 4;
      roundedRect(ctx, -40, -22, 80, 44, 12);
      ctx.stroke();
    }
    ctx.restore();
  });

  // Start button.
  const bx = W / 2 - 130;
  const by = 420;
  ctx.fillStyle = state.startHover ? '#ffcf3d' : '#ffe14d';
  roundedRect(ctx, bx, by, 260, 62, 14);
  ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText('▶  MULAI BALAPAN', W / 2, by + 41);
  ctx.fillStyle = '#cfe3ff';
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText('atau tekan ENTER', W / 2, by + 92);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillText('Kontrol: ↑/W gas • ↓/S rem • ← →/A D setir • Spasi rem tangan • M suara • P jeda • R ulang', W / 2, H - 60);
  ctx.fillText('Lawan: Komodo, Elang, Badak, Cendrawasih, Harimau — masing-masing punya kecepatan dan gaya sendiri.', W / 2, H - 32);
}

// Pause overlay.
export function drawPaused(ctx) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = 'rgba(8,14,20,0.6)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText('JEDA', W / 2, H / 2 - 10);
  ctx.font = '500 20px system-ui, sans-serif';
  ctx.fillStyle = '#cfe3ff';
  ctx.fillText('Tekan P untuk lanjut, R untuk mulai ulang', W / 2, H / 2 + 32);
}

// Results table after the chequered flag.
export function drawResults(ctx, state) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = 'rgba(8,14,20,0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  const playerPos = state.positions.get(state.player) || 1;
  ctx.fillStyle = playerPos === 1 ? '#ffe14d' : '#ffffff';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText(playerPos === 1 ? '🏆 KAMU MENANG!' : 'FINISH — Posisi ' + playerPos + ' dari ' + state.cars.length, W / 2, 110);
  ctx.fillStyle = '#cfe3ff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(TRACK_NAME + '  •  Waktu total kamu: ' + formatTime(state.player.finishTime) + '  •  Lap terbaik: ' + formatTime(state.player.bestLap), W / 2, 148);

  const rows = [...state.cars].sort((a, b) => (a.finishTime || 1e9) - (b.finishTime || 1e9));
  const tableW = 620;
  const tableX = W / 2 - tableW / 2;
  const tableY = 190;
  panel(ctx, tableX, tableY, tableW, 60 + rows.length * 44, 0.92);
  ctx.textAlign = 'left';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = '#9db8d6';
  ctx.fillText('POS', tableX + 24, tableY + 38);
  ctx.fillText('PEMBALAP', tableX + 100, tableY + 38);
  ctx.fillText('WAKTU', tableX + 420, tableY + 38);
  ctx.fillText('LAP TERBAIK', tableX + 520, tableY + 38);
  rows.forEach((car, i) => {
    const y = tableY + 38 + (i + 1) * 44;
    ctx.fillStyle = car === state.player ? '#ffe14d' : '#ffffff';
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText(String(i + 1), tableX + 24, y);
    ctx.fillStyle = car.def.colour;
    ctx.fillRect(tableX + 62, y - 14, 22, 14);
    ctx.fillStyle = car === state.player ? '#ffe14d' : '#ffffff';
    ctx.fillText(car.name + (car === state.player ? '  (kamu)' : ''), tableX + 100, y);
    ctx.fillText(formatTime(car.finishTime), tableX + 420, y);
    ctx.fillText(formatTime(car.bestLap), tableX + 520, y);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe14d';
  roundedRect(ctx, W / 2 - 110, H - 130, 220, 54, 12);
  ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('BALAPAN LAGI', W / 2, H - 96);
  ctx.fillStyle = '#cfe3ff';
  ctx.font = '500 16px system-ui, sans-serif';
  ctx.fillText('Tekan ENTER atau klik tombol di atas', W / 2, H - 52);
}
