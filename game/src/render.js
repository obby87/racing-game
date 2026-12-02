// Ember Ridge Grand Prix — rendering: the track is painted once to an
// offscreen canvas (grass, asphalt, lines, trees, grandstands); each frame
// draws that, then skid marks, smoke, the cars, and the HUD on top.

import { WORLD, ROAD_HALF_WIDTH, TOTAL_LAPS, CARS, toKmh, formatLapTime } from './config.js';
import { mulberry32 } from './config.js';

const CAR_LENGTH = 44;
const CAR_WIDTH = 22;

// ---------- static background ----------

function trackPath(track, ctx) {
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
}

export function buildBackground(track) {
  const bg = document.createElement('canvas');
  bg.width = WORLD.width;
  bg.height = WORLD.height;
  const ctx = bg.getContext('2d');
  const rng = mulberry32(20261203);

  // Grass: mowed stripes, then a darker apron around the whole circuit.
  ctx.fillStyle = '#3f7a34';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.fillStyle = '#3a7030';
  for (let y = 0; y < WORLD.height; y += 160) {
    if ((y / 160) % 2 === 0) ctx.fillRect(0, y, WORLD.width, 80);
  }
  // Speckles so the grass is not flat.
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(rng() * WORLD.width, rng() * WORLD.height, 3, 3);
  }

  // Gravel runoff outside the asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trackPath(track, ctx);
  ctx.strokeStyle = '#8a7a5c';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2 + 34;
  ctx.stroke();

  // Asphalt.
  trackPath(track, ctx);
  ctx.strokeStyle = '#3d3f45';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2;
  ctx.stroke();
  // Subtle asphalt tone variation along the loop.
  ctx.save();
  trackPath(track, ctx);
  ctx.clip();
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(rng() * WORLD.width, rng() * WORLD.height, 5, 5);
  }
  ctx.restore();

  // Edge lines: white outside, red/white kerbs on the corners.
  trackPath(track, ctx);
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 4;
  ctx.stroke();
  trackPath(track, ctx);
  ctx.strokeStyle = '#2c2e33';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2 - 10;
  ctx.stroke();
  // Centre dashes.
  ctx.setLineDash([26, 34]);
  trackPath(track, ctx);
  ctx.strokeStyle = 'rgba(232,232,232,0.55)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white kerbs where the track bends hardest.
  for (let i = 0; i < track.sampleCount; i += 2) {
    const s = track.samples[i];
    if (s.curvature < 0.12) continue;
    const nx = Math.cos(s.angle + Math.PI / 2);
    const ny = Math.sin(s.angle + Math.PI / 2);
    const side = ((i / 2) | 0) % 2 === 0 ? 1 : -1;
    ctx.fillStyle = side === 1 ? '#d33' : '#f2f2f2';
    ctx.fillRect(s.x + nx * side * (ROAD_HALF_WIDTH - 2) - 4, s.y + ny * side * (ROAD_HALF_WIDTH - 2) - 4, 8, 8);
  }

  // Braking boards before the hairpin (bottom-right), found by geometry.
  const hairpin = track.fractionNear(1850, 1620);
  drawBrakingBoards(ctx, track, hairpin - 0.03);

  // Start/finish: a checkered band across the road at sample 0.
  drawStartLine(ctx, track);

  // Tyre stacks guarding the outside of the hairpin and the fast kink.
  drawTyreStack(ctx, track, hairpin, 1);
  drawTyreStack(ctx, track, hairpin, -1);
  drawTyreStack(ctx, track, track.fractionNear(2100, 430), 1);

  // Trees scattered in the infield and outside, never on the road.
  for (let i = 0; i < 90; i++) {
    const x = 80 + rng() * (WORLD.width - 160);
    const y = 80 + rng() * (WORLD.height - 160);
    const near = track.nearest(x, y, 0);
    if (near.dist < ROAD_HALF_WIDTH + 90) continue;
    drawTree(ctx, x, y, 14 + rng() * 12, rng);
  }

  // Grandstand beside the start straight.
  drawGrandstand(ctx, 300, 1330, 150, 90);

  // A lake in the infield, south of the top straight, for a landmark.
  ctx.fillStyle = '#3f8fbf';
  ctx.beginPath();
  ctx.ellipse(1450, 1050, 210, 110, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#57a8d8';
  ctx.beginPath();
  ctx.ellipse(1450, 1050, 180, 88, 0.2, 0, Math.PI * 2);
  ctx.fill();

  return bg;
}

function drawStartLine(ctx, track) {
  const s = track.samples[0];
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  const fx = Math.cos(s.angle);
  const fy = Math.sin(s.angle);
  const half = ROAD_HALF_WIDTH;
  const cell = 9;
  for (let row = -1; row <= 1; row++) {
    for (let i = 0; i < Math.floor((half * 2) / cell); i++) {
      const across = -half + i * cell;
      const along = row * cell;
      ctx.fillStyle = (row + i) % 2 === 0 ? '#111' : '#f5f5f5';
      ctx.fillRect(s.x + nx * across + fx * along, s.y + ny * across + fy * along, cell, cell);
    }
  }
}

function drawBrakingBoards(ctx, track, frac) {
  const idx = Math.floor(frac * track.sampleCount);
  for (let k = 0; k < 3; k++) {
    const s = track.samples[(idx - k * 6 + track.sampleCount) % track.sampleCount];
    const nx = Math.cos(s.angle + Math.PI / 2);
    const ny = Math.sin(s.angle + Math.PI / 2);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${3 - k}`, s.x + nx * (ROAD_HALF_WIDTH + 26), s.y + ny * (ROAD_HALF_WIDTH + 26));
  }
}

function drawTyreStack(ctx, track, frac, side) {
  const idx = Math.floor(frac * track.sampleCount);
  const s = track.samples[idx];
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  for (let k = -1; k <= 1; k++) {
    const along = track.samples[(idx + k * 4 + track.sampleCount) % track.sampleCount];
    const x = along.x + nx * side * (ROAD_HALF_WIDTH + 16);
    const y = along.y + ny * side * (ROAD_HALF_WIDTH + 16);
    ctx.fillStyle = '#1c1c1e';
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTree(ctx, x, y, r, rng) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.arc(x + 4, y + 5, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rng() > 0.5 ? '#2c6b24' : '#357a2b';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4c8a3a';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

function drawGrandstand(ctx, x, y, w, h) {
  ctx.fillStyle = '#5b6068';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#7d838c';
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 6, y + 8 + i * 20, w - 12, 12);
  ctx.fillStyle = '#e63b2e';
  ctx.fillRect(x, y - 18, w, 18);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EMBER RIDGE', x + w / 2, y - 9);
}

// ---------- cars ----------

export function drawCar(ctx, car, isPlayer, highlight) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.def.color;
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();
  // Nose taper.
  ctx.fillStyle = car.def.dark;
  ctx.beginPath();
  ctx.moveTo(CAR_LENGTH / 2 - 6, -CAR_WIDTH / 2 + 3);
  ctx.lineTo(CAR_LENGTH / 2 + 4, -4);
  ctx.lineTo(CAR_LENGTH / 2 + 4, 4);
  ctx.lineTo(CAR_LENGTH / 2 - 6, CAR_WIDTH / 2 - 3);
  ctx.closePath();
  ctx.fill();
  // Racing stripe.
  ctx.fillStyle = car.def.accent;
  ctx.fillRect(-CAR_LENGTH / 2 + 8, -3, CAR_LENGTH - 20, 6);
  // Windshield and rear window.
  ctx.fillStyle = '#1a2530';
  ctx.beginPath();
  ctx.roundRect(2, -CAR_WIDTH / 2 + 3, 10, CAR_WIDTH - 6, 3);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#111';
  for (const [wx, wy] of [[-13, -CAR_WIDTH / 2 - 2], [11, -CAR_WIDTH / 2 - 2], [-13, CAR_WIDTH / 2 - 2], [11, CAR_WIDTH / 2 - 2]]) {
    ctx.fillRect(wx, wy, 10, 5);
  }
  // Headlights.
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(CAR_LENGTH / 2 - 1, -CAR_WIDTH / 2 + 4, 3, 4);
  ctx.fillRect(CAR_LENGTH / 2 - 1, CAR_WIDTH / 2 - 8, 3, 4);
  // Player marker: a white ring so your car is findable in a crowd.
  if (isPlayer) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (highlight) {
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- HUD ----------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,14,20,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawHud(ctx, game) {
  const W = game.canvas.width;
  const H = game.canvas.height;
  const player = game.player;
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap and position.
  panel(ctx, 16, 14, 250, 92);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 30, 52);
  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = player.position === 1 ? '#ffd23f' : '#fff';
  ctx.fillText(`${ordinal(player.position)}  /  ${game.cars.length}`, 30, 88);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '15px sans-serif';
  ctx.fillText(player.finished ? 'FINISHED' : `CHECKPOINT ${player.checkpointsHit}/3`, 168, 86);

  // Top-centre: race clock and lap times.
  panel(ctx, W / 2 - 170, 14, 340, 92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(formatLapTime(game.raceTime), W / 2, 48);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#9fb2c8';
  ctx.fillText(`LAST  ${formatLapTime(player.lastLapTime)}`, W / 2 - 78, 82);
  ctx.fillText(`BEST  ${formatLapTime(player.bestLapTime)}`, W / 2 + 78, 82);

  // Minimap, top-right.
  drawMinimap(ctx, game, W - 216, 14, 200, 140);

  // Bottom-right: speed.
  panel(ctx, W - 216, H - 108, 200, 92);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(String(toKmh(Math.abs(player.speed))), W - 66, H - 42);
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#9fb2c8';
  ctx.fillText('km/h', W - 30, H - 42);
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = player.offRoad ? '#ff9d5c' : '#7fe3a0';
  ctx.fillText(player.offRoad ? 'OFF TRACK' : player.drifting ? 'DRIFT!' : 'ON TRACK', W - 200, H - 26);

  // Brake warning: a tight corner is coming and you are still flat out.
  if (game.brakeWarning) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5c47';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('BRAKE!', W / 2, H - 130);
  }

  // Bottom-left: controls, fading after the first lap.
  if (game.raceTime < 25 && game.phase === 'racing') {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('W/↑ accelerate · S/↓ brake · A/D steer · SPACE drift · R reset · P pause · M mute', 18, H - 20);
  }

  // Centre message (lap completed, final lap, wrong way…).
  if (game.message && game.messageUntil > game.raceTime) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(game.message, W / 2, 170);
  }

  // Countdown lights.
  if (game.phase === 'countdown') {
    const lights = game.countdownLights;
    for (let i = 0; i < 3; i++) {
      const x = W / 2 - 90 + i * 90;
      ctx.beginPath();
      ctx.arc(x, 220, 34, 0, Math.PI * 2);
      ctx.fillStyle = i < lights ? '#ff3b30' : '#2a2f36';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (game.countdownGo) {
      ctx.fillStyle = '#37d67a';
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GO!', W / 2, 330);
    }
  }
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

function drawMinimap(ctx, game, x, y, w, h) {
  panel(ctx, x, y, w, h);
  const scale = Math.min((w - 24) / WORLD.width, (h - 24) / WORLD.height);
  const ox = x + 12 + ((w - 24) - WORLD.width * scale) / 2;
  const oy = y + 12 + ((h - 24) - WORLD.height * scale) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.clip();
  ctx.strokeStyle = '#cfd6de';
  ctx.lineWidth = 5;
  ctx.beginPath();
  game.track.samples.forEach((s, i) => {
    const px = ox + s.x * scale;
    const py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  const s0 = game.track.samples[0];
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ox + s0.x * scale - 6, oy + s0.y * scale);
  ctx.lineTo(ox + s0.x * scale + 6, oy + s0.y * scale);
  ctx.stroke();
  // Dots: rivals grey, you white with a ring.
  for (const car of game.cars) {
    if (car.isPlayer) continue;
    ctx.fillStyle = car.def.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(ox + game.player.x * scale, oy + game.player.y * scale, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

// ---------- screens ----------

export function drawTitle(ctx, game) {
  const W = game.canvas.width;
  const H = game.canvas.height;
  ctx.fillStyle = 'rgba(8,12,18,0.82)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('EMBER RIDGE', W / 2, 120);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('GRAND PRIX', W / 2, 168);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '19px sans-serif';
  ctx.fillText('3 laps · 5 rivals · one hairpin that punishes late braking', W / 2, 205);

  // Car cards: click one, or press 1 / 2 / 3, then Enter to race.
  const cardW = 300;
  const cardH = 190;
  const gap = 30;
  const total = CARS.length * cardW + (CARS.length - 1) * gap;
  const startX = (W - total) / 2;
  game.carCards = [];
  CARS.forEach((car, i) => {
    const x = startX + i * (cardW + gap);
    const y = 250;
    const selected = game.selectedCar === i;
    const hover = game.mouse.x >= x && game.mouse.x <= x + cardW
      && game.mouse.y >= y && game.mouse.y <= y + cardH;
    game.carCards.push({ x, y, w: cardW, h: cardH, index: i });
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23f' : hover ? '#fff' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    // A drawn top view of the car.
    ctx.save();
    ctx.translate(x + cardW / 2, y + 78);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(-22, -44, 44, 88, 10);
    ctx.fill();
    ctx.fillStyle = car.accent;
    ctx.fillRect(-5, -36, 10, 72);
    ctx.fillStyle = '#1a2530';
    ctx.beginPath();
    ctx.roundRect(-17, -8, 34, 22, 4);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(car.name, x + cardW / 2, y + 140);
    ctx.fillStyle = '#ffd23f';
    ctx.font = '16px sans-serif';
    ctx.fillText(car.tag, x + cardW / 2, y + 164);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '13px sans-serif';
    ctx.fillText(`Top ${toKmh(car.topSpeed)} km/h · Grip ${car.grip.toFixed(1)}`, x + cardW / 2, y + 182);
  });

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('Click a car, then press ENTER — or just press ENTER to race', W / 2, 490);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '16px sans-serif';
  ctx.fillText('WASD / arrows to drive · SPACE to drift · R to reset to the track · P to pause', W / 2, 524);
  ctx.fillText('Brake before the hairpin. The boards count 3 — 2 — 1.', W / 2, 552);
  if (game.bestEver > 0) {
    ctx.fillStyle = '#ffd23f';
    ctx.font = '16px sans-serif';
    ctx.fillText(`Your best lap here: ${formatLapTime(game.bestEver)}`, W / 2, 586);
  }
}

export function drawPause(ctx, game) {
  const W = game.canvas.width;
  const H = game.canvas.height;
  ctx.fillStyle = 'rgba(8,12,18,0.6)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 20);
  ctx.fillStyle = '#9fb2c8';
  ctx.font = '19px sans-serif';
  ctx.fillText('Press P to keep racing · R to reset to the track', W / 2, H / 2 + 22);
}

export function drawResults(ctx, game) {
  const W = game.canvas.width;
  const H = game.canvas.height;
  ctx.fillStyle = 'rgba(8,12,18,0.78)';
  ctx.fillRect(0, 0, W, H);
  const standings = [...game.cars].sort((a, b) => b.lapProgress - a.lapProgress);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 52px sans-serif';
  const you = standings.findIndex((c) => c.isPlayer) + 1;
  ctx.fillText(you === 1 ? 'YOU WIN!' : `YOU FINISHED ${ordinal(you).toUpperCase()}`, W / 2, 130);
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  ctx.fillText(`Your best lap: ${formatLapTime(game.player.bestLapTime)}`, W / 2, 168);

  const panelW = 520;
  const panelH = 60 + standings.length * 44;
  const px = W / 2 - panelW / 2;
  const py = 200;
  panel(ctx, px, py, panelW, panelH);
  ctx.font = 'bold 20px sans-serif';
  standings.forEach((car, i) => {
    const y = py + 52 + i * 44;
    ctx.textAlign = 'left';
    ctx.fillStyle = car.isPlayer ? '#ffd23f' : '#fff';
    ctx.fillText(`${i + 1}. ${car.name}`, px + 30, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fb2c8';
    ctx.fillText(car.finished ? formatLapTime(car.finishTime) : `LAP ${car.lap}`, px + panelW - 30, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('Press ENTER to race again · T for the title screen', W / 2, py + panelH + 46);
}
