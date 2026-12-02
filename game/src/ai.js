// Ember Ridge Grand Prix — the AI rivals: each one steers at a point ahead on
// the centreline, brakes for the corner it is about to meet, and runs a
// rubber-band target speed so the field stays close for the whole race.

import { wrapAngle } from './physics.js';

// Corner speed from curvature: a gentle bend taken flat, a hairpin at a crawl.
function cornerSpeed(curvature, topSpeed) {
  // curvature is the heading change over a 14-sample window; ~0.35 is a hairpin.
  const tightness = Math.min(1, curvature / 0.38);
  return topSpeed * (1 - 0.62 * tightness * tightness);
}

export class AiDriver {
  constructor(car, skill, laneOffset) {
    this.car = car;
    this.skill = skill;           // 0.90..0.99 — top speed and braking nerve
    this.laneOffset = laneOffset; // px off the centreline: each rival holds a line
    this.targetSpeed = 0;
    this.wobble = 0;              // small human-looking steering noise
    this.wobblePhase = Math.random() * Math.PI * 2;
  }

  // One step: return {steer, throttle, brake, handbrake} for this car.
  drive(dt, track, player, raceTime) {
    const car = this.car;
    const def = car.def;

    // Look ahead further the faster we go.
    const lookAhead = 90 + Math.abs(car.speed) * 0.55;
    const target = track.pointAhead(car.nearestIndex, lookAhead);
    const sideX = Math.cos(target.angle + Math.PI / 2) * this.laneOffset;
    const sideY = Math.sin(target.angle + Math.PI / 2) * this.laneOffset;
    const tx = target.x + sideX;
    const ty = target.y + sideY;

    const wantAngle = Math.atan2(ty - car.y, tx - car.x);
    let steer = wrapAngle(wantAngle - car.angle) * 2.4;
    // A touch of wobble so rivals do not all draw the same perfect line.
    this.wobblePhase += dt * 1.7;
    steer += Math.sin(this.wobblePhase) * 0.05;
    steer = Math.max(-1, Math.min(1, steer));

    // Brake early for the corner ahead: look at the worst bend in the next
    // 260 px and cap the speed there. That is the whole racing line.
    const ahead = track.maxCurvatureAhead(car.nearestIndex, 300);
    const limit = cornerSpeed(ahead, def.topSpeed) * this.skill;

    // Rubber band: a rival far behind the player finds a little extra pace,
    // one far ahead eases off, so the field never strings out.
    let rubber = 1;
    if (player) {
      const gap = player.lapProgress - car.lapProgress;
      if (gap > 700) rubber = 1.07;
      else if (gap > 350) rubber = 1.04;
      else if (gap < -700) rubber = 0.94;
      else if (gap < -350) rubber = 0.97;
    }
    const desired = Math.min(limit * rubber, def.topSpeed * this.skill);

    let throttle = 0;
    let brake = false;
    if (car.speed < desired) throttle = 1;
    else if (car.speed > desired + 18) brake = true;

    // Never reverse into a wall of indecision: if nearly stopped and facing
    // the wrong way, nudge forward.
    if (Math.abs(car.speed) < 8 && Math.abs(steer) > 0.9) throttle = 0.6;

    return { steer, throttle, brake, handbrake: false };
  }
}
