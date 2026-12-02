// Ember Ridge Grand Prix — car physics and race progress: one arcade model
// shared by the player and the AI, plus lap counting with checkpoints so
// cutting a corner can never steal a lap.

import { ROAD_HALF_WIDTH, TOTAL_LAPS } from './config.js';

const TWO_PI = Math.PI * 2;

export function wrapAngle(a) {
  while (a > Math.PI) a -= TWO_PI;
  while (a < -Math.PI) a += TWO_PI;
  return a;
}

export class Car {
  constructor(def, isPlayer) {
    this.def = def;
    this.isPlayer = isPlayer;
    this.x = 0;
    this.y = 0;
    this.angle = 0;       // heading, radians
    this.speed = 0;       // forward speed, px/s (signed: negative = reversing)
    this.slide = 0;       // lateral slide velocity, px/s
    this.steer = 0;       // smoothed steering input, -1..1
    this.throttle = 0;
    this.brake = false;
    this.handbrake = false;
    this.drifting = false;
    this.offRoad = false;
    this.nearestIndex = 0;
    this.nearestDist = 0;
    // Race progress.
    this.lap = 1;
    this.lapProgress = 0;  // total distance driven this race, px (unwrapped)
    this.lastSample = 0;
    this.checkpointsHit = 0;
    this.finished = false;
    this.finishTime = 0;
    this.lapStart = 0;
    this.currentLapTime = 0;
    this.lastLapTime = 0;
    this.bestLapTime = 0;
    this.position = 1;
  }

  placeAt(x, y, angle) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.speed = 0;
    this.slide = 0;
    this.lastSample = 0;
    this.lapProgress = 0;
    this.checkpointsHit = 0;
  }

  // One physics step. `input` is {steer, throttle, brake, handbrake}.
  // `track` supplies the road. Returns nothing; reads back via the fields.
  update(dt, input, track) {
    if (this.finished) {
      // A finished car coasts gently to a stop past the line.
      this.speed *= Math.pow(0.4, dt);
      this.x += Math.cos(this.angle) * this.speed * dt;
      this.y += Math.sin(this.angle) * this.speed * dt;
      return;
    }

    const def = this.def;
    const near = track.nearest(this.x, this.y, this.nearestIndex);
    this.nearestIndex = near.index;
    this.nearestDist = near.dist;
    this.offRoad = !track.onRoad(near.dist);

    // Steering: full lock only at low speed, less as speed rises.
    const steerTarget = Math.max(-1, Math.min(1, input.steer || 0));
    const steerRate = this.handbrake ? 7 : 5.5;
    this.steer += (steerTarget - this.steer) * Math.min(1, steerRate * dt);

    const speedFactor = Math.max(0, 1 - Math.abs(this.speed) / (def.topSpeed * 1.6));
    const turnRate = def.turn * speedFactor * (this.speed >= 0 ? 1 : -1);
    this.angle += this.steer * turnRate * dt * (this.handbrake ? 1.35 : 1);
    this.angle = wrapAngle(this.angle);

    // Longitudinal: throttle, braking, reverse, drag and surface.
    const onRoadFactor = this.offRoad ? 0.55 : 1;
    const topSpeed = def.topSpeed * (this.offRoad ? 0.52 : 1);
    if (input.throttle > 0) {
      const accel = def.accel * onRoadFactor * Math.max(0.25, 1 - this.speed / topSpeed);
      this.speed += accel * input.throttle * dt;
    }
    if (input.brake) {
      if (this.speed > 12) this.speed -= def.brake * dt;
      else this.speed -= 150 * dt; // reverse, capped below
      if (this.speed < -120) this.speed = -120;
    }
    // Rolling drag + grass drag.
    const drag = this.offRoad ? 0.9 : 0.22;
    this.speed -= this.speed * drag * dt;
    if (Math.abs(this.speed) < 2 && !input.throttle && !input.brake) this.speed = 0;
    if (this.speed > topSpeed) this.speed = topSpeed;

    // Lateral slide: grip pulls the velocity back onto the heading.
    // The handbrake loosens the grip so the car drifts, leaving skid marks.
    this.drifting = input.handbrake && Math.abs(this.speed) > 120;
    const grip = def.grip * (this.drifting ? 0.45 : 1) * (this.offRoad ? 0.7 : 1);
    const forwardX = Math.cos(this.angle);
    const forwardY = Math.sin(this.angle);
    const forwardSpeed = this.speed;
    // Velocity is heading * speed plus a sideways slide that grip bleeds off.
    const vx = forwardX * forwardSpeed - forwardY * this.slide;
    const vy = forwardY * forwardSpeed + forwardX * this.slide;
    this.slide *= Math.max(0, 1 - grip * dt);
    this.x += vx * dt;
    this.y += vy * dt;

    this.advanceRace(track);
  }

  // Unwrap the nearest sample into total race distance and count laps.
  advanceRace(track) {
    const idx = this.nearestIndex;
    let delta = idx - this.lastSample;
    if (delta < -track.sampleCount / 2) delta += track.sampleCount;
    if (delta > track.sampleCount / 2) delta -= track.sampleCount;
    // Ignore jumps bigger than a few samples (a reset, a teleport).
    if (Math.abs(delta) <= 12) this.lapProgress += (delta / track.sampleCount) * track.length;
    this.lastSample = idx;

    const frac = ((this.lapProgress % track.length) + track.length) % track.length / track.length;
    // Checkpoints are hit in order as lap progress passes each one.
    const nextCheckpoint = track.checkpoints[this.checkpointsHit];
    if (nextCheckpoint !== undefined) {
      const cpFrac = nextCheckpoint / track.sampleCount;
      const threshold = (this.lap - 1) * track.length + cpFrac * track.length;
      if (this.lapProgress >= threshold && frac < cpFrac + 0.2) this.checkpointsHit++;
    }
    // Crossed the line with every checkpoint: a lap is done.
    const lineDist = this.lapProgress - (this.lap - 1) * track.length;
    if (lineDist >= track.length && this.checkpointsHit >= track.checkpoints.length) {
      this.completeLap();
    }
  }

  completeLap() {
    const lapTime = this.currentLapTime;
    this.lastLapTime = lapTime;
    if (lapTime > 0 && (this.bestLapTime === 0 || lapTime < this.bestLapTime)) {
      this.bestLapTime = lapTime;
    }
    this.currentLapTime = 0;
    this.checkpointsHit = 0;
    this.lap++;
    if (this.lap > TOTAL_LAPS) {
      this.finished = true;
      this.lap = TOTAL_LAPS;
    }
  }

  // Put the car back on the centreline, facing forward, keeping its lap.
  resetToTrack(track) {
    const s = track.samples[this.nearestIndex];
    const side = this.isPlayer ? -14 : 14;
    const nx = Math.cos(s.angle + Math.PI / 2) * side;
    const ny = Math.sin(s.angle + Math.PI / 2) * side;
    this.x = s.x + nx;
    this.y = s.y + ny;
    this.angle = s.angle;
    this.speed = 0;
    this.slide = 0;
  }
}

// Soft circle collision between two cars: push them apart, trade a little speed.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = 46;
  if (dist === 0 || dist >= min) return;
  const push = (min - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const avg = (a.speed + b.speed) / 2;
  a.speed = avg * 0.96;
  b.speed = avg * 0.96;
}
