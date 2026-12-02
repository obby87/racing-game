// Ember Ridge Grand Prix — the game itself: states, the race, the loop.
// Title -> countdown -> racing -> results. The same step() drives the live
// game and the staged screenshots (see shots.js).

import { CARS, RIVALS, TOTAL_LAPS, WORLD, toKmh } from './config.js';
import { Track } from './track.js';
import { Car, collideCars } from './physics.js';
import { AiDriver } from './ai.js';
import { Input, KEYS } from './input.js';
import { SoundBank } from './audio.js';
import { buildBackground, drawCar, drawHud, drawTitle, drawPause, drawResults } from './render.js';

const STEP = 1 / 60;
const GRID_SPACING = 7; // samples between grid rows

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = new Track();
    this.background = buildBackground(this.track);
    this.input = new Input(canvas);
    this.sound = new SoundBank();
    this.phase = 'title'; // title | countdown | racing | paused | finished
    this.selectedCar = 0;
    this.bestEver = this.loadBestLap();
    this.cars = [];
    this.player = null;
    this.drivers = new Map();
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownLights = 0;
    this.countdownGo = false;
    this.message = '';
    this.messageUntil = 0;
    this.brakeWarning = false;
    this.skidMarks = [];
    this.smoke = [];
    this.carCards = [];
    this.mouse = this.input.mouse;
    this.frozen = false; // shot mode: render once, then stop
    this.lastTimestamp = 0;
    this.accumulator = 0;
    this.selfTest = new URLSearchParams(window.location.search).has('selftest');

    this.input.onKey = () => this.sound.ensure();

    // Pre-build the grid so the title screen shows the cars parked on it.
    this.buildField();
    this.placeOnGrid();
  }

  loadBestLap() {
    try {
      const v = Number(window.localStorage.getItem('ember-ridge-best-lap'));
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      return 0;
    }
  }

  saveBestLap() {
    try {
      if (this.player.bestLapTime > 0 && (this.bestEver === 0 || this.player.bestLapTime < this.bestEver)) {
        this.bestEver = this.player.bestLapTime;
        window.localStorage.setItem('ember-ridge-best-lap', String(this.bestEver));
      }
    } catch {
      // Storage unavailable (private mode, file://): the race still counts.
    }
  }

  buildField() {
    this.cars = [];
    this.drivers = new Map();
    const playerDef = CARS[this.selectedCar];
    this.player = new Car(playerDef, true);
    this.player.name = 'You';
    this.cars.push(this.player);
    RIVALS.forEach((rival, i) => {
      const def = CARS[i % CARS.length];
      const car = new Car(def, false);
      car.name = rival.name;
      // Rivals run the same car models but tuned by skill, not by model.
      car.def = { ...def, topSpeed: def.topSpeed * rival.skill, accel: def.accel * rival.skill };
      this.cars.push(car);
      this.drivers.set(car, new AiDriver(car, rival.skill, (i % 2 === 0 ? -1 : 1) * (14 + i * 5)));
    });
  }

  // Two columns on the start straight, player at the back: a comeback race.
  placeOnGrid() {
    const start = this.track.startSample();
    const order = [...this.cars].reverse(); // player last, rivals ahead
    order.forEach((car, i) => {
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      const idx = (start - 8 - row * GRID_SPACING + this.track.sampleCount * 2) % this.track.sampleCount;
      const s = this.track.samples[idx];
      const nx = Math.cos(s.angle + Math.PI / 2) * side * 26;
      const ny = Math.sin(s.angle + Math.PI / 2) * side * 26;
      car.placeAt(s.x + nx, s.y + ny, s.angle);
      car.nearestIndex = idx;
      car.lastSample = idx;
      car.lap = 1;
      car.lapProgress = 0;
      car.checkpointsHit = 0;
      car.finished = false;
      car.finishTime = 0;
      car.currentLapTime = 0;
      car.lastLapTime = 0;
      car.bestLapTime = 0;
      car.position = i + 1; // grid order: rivals ahead, the player at the back
    });
  }

  // Put a car at a point along the lap, mid-race (used by the shot stager).
  placeAtFraction(car, frac, lap, lateral) {
    const idx = Math.floor(frac * this.track.sampleCount) % this.track.sampleCount;
    const s = this.track.samples[idx];
    const nx = Math.cos(s.angle + Math.PI / 2) * lateral;
    const ny = Math.sin(s.angle + Math.PI / 2) * lateral;
    car.placeAt(s.x + nx, s.y + ny, s.angle);
    car.nearestIndex = idx;
    car.lastSample = idx;
    car.lap = lap;
    car.lapProgress = (lap - 1) * this.track.length + frac * this.track.length;
    car.checkpointsHit = this.track.checkpoints.filter((cp) => cp / this.track.sampleCount < frac).length;
    car.speed = 240;
  }

  startRace() {
    this.buildField();
    this.placeOnGrid();
    this.skidMarks = [];
    this.smoke = [];
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownLights = 0;
    this.countdownGo = false;
    this.message = '';
    this.brakeWarning = false;
    this.phase = 'countdown';
    this.sound.ensure();
  }

  showMessage(text, seconds) {
    this.message = text;
    this.messageUntil = this.raceTime + seconds;
  }

  // One fixed step of the race. `playerInput` is the driving input for the
  // player car; the AI drives itself. Used by the live loop and by shots.js.
  step(dt, playerInput) {
    if (this.phase === 'countdown') {
      this.countdownT += dt;
      const lights = Math.min(3, Math.floor(this.countdownT / 0.8) + (this.countdownT > 0.05 ? 1 : 0));
      if (lights > this.countdownLights && lights <= 3) {
        this.countdownLights = lights;
        this.sound.countdownTick(false);
      }
      if (this.countdownT >= 2.4 && !this.countdownGo) {
        this.countdownGo = true;
        this.sound.countdownTick(true);
      }
      if (this.countdownT >= 2.7) {
        this.phase = 'racing';
        this.showMessage('GO!', 1.2);
      }
      return;
    }
    if (this.phase !== 'racing') return;

    this.raceTime += dt;
    for (const car of this.cars) {
      car.currentLapTime += dt;
      if (car.isPlayer) {
        car.update(dt, playerInput, this.track);
      } else {
        const driver = this.drivers.get(car);
        const input = driver.drive(dt, this.track, this.player, this.raceTime);
        car.update(dt, input, this.track);
      }
      // Skid marks and smoke while drifting or braking hard.
      if (car.drifting || (car.isPlayer && playerInput.brake && Math.abs(car.speed) > 160)) {
        this.addSkidMark(car);
        if (car.drifting) this.addSmoke(car);
      }
    }
    // Car-to-car contact.
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        collideCars(this.cars[i], this.cars[j]);
      }
    }
    // Lap events for the player.
    const p = this.player;
    if (p.lastLapTime > 0 && p.currentLapTime === 0 && p.lap <= TOTAL_LAPS && !p.finished) {
      // A lap just completed (completeLap zeroed currentLapTime).
      this.sound.lapChime();
      this.saveBestLap();
      if (p.lap === TOTAL_LAPS) this.showMessage('FINAL LAP!', 2.5);
      else this.showMessage(`LAP ${p.lap} — ${this.formatTime(p.lastLapTime)}`, 2.5);
    }
    if (p.finished && p.finishTime === 0) {
      p.finishTime = this.raceTime;
      this.sound.finishFanfare();
      this.saveBestLap();
    }
    // Positions: finished cars by finish time, then by distance driven.
    const ranked = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.lapProgress - a.lapProgress;
    });
    ranked.forEach((car, i) => { car.position = i + 1; });

    // Brake warning: a sharp corner is coming and the player is still flat out.
    const ahead = this.track.maxCurvatureAhead(p.nearestIndex, 320);
    const limit = p.def.topSpeed * (1 - 0.62 * Math.pow(Math.min(1, ahead / 0.38), 2));
    this.brakeWarning = ahead > 0.14 && p.speed > limit * 1.08 && !p.offRoad;

    // Finish: once the player crosses the line, the results screen follows.
    if (p.finished) {
      this.phase = 'finished';
    }

    // Age the marks and smoke.
    this.skidMarks = this.skidMarks.filter((m) => (m.life -= dt) > 0);
    for (const s of this.smoke) {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.size += 26 * dt;
    }
    this.smoke = this.smoke.filter((s) => s.life > 0);

    // Engine and skid audio follow the player.
    this.sound.updateEngine(Math.abs(p.speed) / p.def.topSpeed, p.drifting, true);
  }

  formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }

  addSkidMark(car) {
    if (this.skidMarks.length > 420) this.skidMarks.shift();
    const back = -14;
    const bx = car.x + Math.cos(car.angle) * back;
    const by = car.y + Math.sin(car.angle) * back;
    const px = Math.cos(car.angle + Math.PI / 2);
    const py = Math.sin(car.angle + Math.PI / 2);
    for (const side of [-1, 1]) {
      this.skidMarks.push({ x: bx + px * side * 9, y: by + py * side * 9, angle: car.angle, life: 7 });
    }
  }

  addSmoke(car) {
    if (this.smoke.length > 90) return;
    const back = -16;
    const bx = car.x + Math.cos(car.angle) * back + (Math.random() - 0.5) * 10;
    const by = car.y + Math.sin(car.angle) * back + (Math.random() - 0.5) * 10;
    this.smoke.push({ x: bx, y: by, vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.5) * 22, life: 0.8, size: 9 });
  }

  // ----- frame handling -----

  handleKeys() {
    const input = this.input;
    if (input.wasPressed(KEYS.mute)) {
      const muted = this.sound.toggleMute();
      this.showMessage(muted ? 'SOUND OFF' : 'SOUND ON', 1);
    }
    if (this.phase === 'title') {
      if (input.wasPressed(['Digit1'])) this.selectedCar = 0;
      if (input.wasPressed(['Digit2'])) this.selectedCar = 1;
      if (input.wasPressed(['Digit3'])) this.selectedCar = 2;
      if (input.mouse.clicked) {
        for (const card of this.carCards) {
          if (this.mouse.x >= card.x && this.mouse.x <= card.x + card.w
            && this.mouse.y >= card.y && this.mouse.y <= card.y + card.h) {
            this.selectedCar = card.index;
            this.sound.ensure();
          }
        }
      }
      if (input.wasPressed(KEYS.confirm)) this.startRace();
    } else if (this.phase === 'racing' || this.phase === 'countdown') {
      if (input.wasPressed(KEYS.pause)) {
        this.pausedFrom = this.phase;
        this.phase = 'paused';
      }
      if (input.wasPressed(KEYS.reset) && this.phase === 'racing') {
        this.player.resetToTrack(this.track);
        this.showMessage('BACK ON TRACK', 1.2);
      }
    } else if (this.phase === 'paused') {
      if (input.wasPressed(KEYS.pause)) this.phase = this.pausedFrom || 'racing';
      if (input.wasPressed(KEYS.reset)) {
        this.player.resetToTrack(this.track);
        this.phase = this.pausedFrom || 'racing';
      }
    } else if (this.phase === 'finished') {
      if (input.wasPressed(KEYS.confirm)) this.startRace();
      if (input.wasPressed(['KeyT'])) {
        this.buildField();
        this.placeOnGrid();
        this.phase = 'title';
      }
    }
  }

  frame(timestamp) {
    if (this.frozen) return;
    const dtMs = Math.min(100, timestamp - (this.lastTimestamp || timestamp));
    this.lastTimestamp = timestamp;
    this.accumulator += dtMs / 1000;
    this.handleKeys();
    let playerInput = { steer: 0, throttle: 0, brake: false, handbrake: false };
    if (this.phase === 'racing') playerInput = this.input.driving();
    let steps = 0;
    while (this.accumulator >= STEP && steps < 5) {
      this.step(STEP, playerInput);
      this.accumulator -= STEP;
      steps++;
    }
    if (steps === 5) this.accumulator = 0;
    this.render();
    this.input.endFrame();
    if (!this.selfTest) {
      window.requestAnimationFrame((t) => this.frame(t));
    }
  }

  render() {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Camera: follow the player, look a little way down the road.
    const scale = 0.82;
    const lookX = Math.cos(this.player.angle) * Math.abs(this.player.speed) * 0.22;
    const lookY = Math.sin(this.player.angle) * Math.abs(this.player.speed) * 0.22;
    let cx = this.player.x + lookX - W / 2 / scale;
    let cy = this.player.y + lookY - H / 2 / scale;
    // Never show past the edge of the painted world (it is black out there).
    cx = Math.max(0, Math.min(WORLD.width - W / scale, cx));
    cy = Math.max(0, Math.min(WORLD.height - H / scale, cy));

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    ctx.drawImage(this.background, 0, 0);
    // Skid marks.
    ctx.strokeStyle = 'rgba(20,20,22,0.55)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const m of this.skidMarks) {
      ctx.globalAlpha = Math.min(1, m.life / 3);
      ctx.beginPath();
      ctx.moveTo(m.x - Math.cos(m.angle) * 7, m.y - Math.sin(m.angle) * 7);
      ctx.lineTo(m.x + Math.cos(m.angle) * 7, m.y + Math.sin(m.angle) * 7);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Smoke.
    for (const s of this.smoke) {
      ctx.fillStyle = `rgba(230,230,230,${Math.max(0, s.life * 0.55)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    // Cars: rivals first, the player on top.
    for (const car of this.cars) {
      if (!car.isPlayer) drawCar(ctx, car, false);
    }
    drawCar(ctx, this.player, true);
    ctx.restore();

    if (this.phase === 'title') drawTitle(ctx, this);
    else if (this.phase === 'paused') drawPause(ctx, this);
    else if (this.phase === 'finished') drawResults(ctx, this);
    else drawHud(ctx, this);
  }

  // A headless self-check (?selftest=1): drive the field with the AI for a
  // while and report whether laps, positions and the renderer behave.
  // Results land in document.title and #selftest for the shell to read.
  runSelfTest() {
    const out = [];
    const check = (name, ok, detail = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
    check('track samples', this.track.sampleCount > 200, `${this.track.sampleCount} samples, ${Math.round(this.track.length)}px lap`);
    check('checkpoints', this.track.checkpoints.length === 3);
    this.startRace();
    this.phase = 'racing';
    const auto = new AiDriver(this.player, 1.0, 0);
    for (let i = 0; i < 60 * 240; i++) {
      const input = auto.drive(STEP, this.track, this.player, i * STEP);
      this.step(STEP, input);
      if (this.player.finished) break;
    }
    check('player completes 3 laps', this.player.finished, `lap ${this.player.lap}, progress ${Math.round(this.player.lapProgress)}px`);
    check('best lap recorded', this.player.bestLapTime > 0, this.formatTime(this.player.bestLapTime));
    check('positions assigned', this.cars.every((c) => c.position >= 1 && c.position <= 6));
    check('no NaN in car state', this.cars.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.speed)));
    check('cars stayed near the road', this.cars.every((c) => c.nearestDist < 400), `max dist ${Math.round(Math.max(...this.cars.map((c) => c.nearestDist)))}px`);
    this.render();
    const pixels = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
    let varied = 0;
    for (let i = 0; i < pixels.length; i += 4013 * 4) {
      // Any channel above a low threshold counts: the results screen dims
      // the track behind it, so the bar must sit below the dimmed grass.
      if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 25) varied++;
    }
    check('canvas painted', varied > 20, `${varied} bright samples`);
    const el = document.getElementById('selftest');
    if (el) el.textContent = out.join('\n');
    document.title = out.every((l) => l.startsWith('PASS')) ? 'SELFTEST OK' : 'SELFTEST FAIL';
  }
}
