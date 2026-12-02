// Ember Ridge Grand Prix — the circuit: sampling the spline, measuring progress
// along it, and answering "where on the track is this point?" for cars, AI and laps.

import { TRACK_POINTS, ROAD_HALF_WIDTH, CHECKPOINT_FRACTIONS } from './config.js';

// One Catmull-Rom segment between p1 and p2, with p0 and p3 as neighbours.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor() {
    this.samples = [];   // {x, y, angle, dist, curvature}
    this.length = 0;
    this.sampleCount = 0;
    this.buildSamples();
    this.checkpoints = CHECKPOINT_FRACTIONS.map((f) => Math.floor(f * this.sampleCount));
  }

  buildSamples() {
    const pts = TRACK_POINTS;
    const perSegment = 48;
    const raw = [];
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[(i - 1 + pts.length) % pts.length];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      const p3 = pts[(i + 2) % pts.length];
      for (let s = 0; s < perSegment; s++) raw.push(catmullRom(p0, p1, p2, p3, s / perSegment));
    }
    // Cumulative distance and heading per sample.
    let dist = 0;
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i];
      const b = raw[(i + 1) % raw.length];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.samples.push({ x: a[0], y: a[1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]), dist, curvature: 0 });
      dist += seg;
    }
    this.length = dist;
    this.sampleCount = this.samples.length;
    // Curvature: how sharply the heading changes over a short window ahead.
    // The AI and the braking hints both read this.
    const window = 14;
    for (let i = 0; i < this.sampleCount; i++) {
      const a1 = this.samples[i].angle;
      const a2 = this.samples[(i + window) % this.sampleCount].angle;
      let d = a2 - a1;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.samples[i].curvature = Math.abs(d);
    }
    // Normalise distances to the loop: the last sample's dist is the lap length.
    this.length = this.samples[this.sampleCount - 1].dist
      + Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]);

    // Start/finish belongs mid-way along the left straight, not at a corner:
    // rotate the loop so the sample nearest (520, 1100) becomes sample 0.
    let pivot = 0;
    let bestPivot = Infinity;
    for (let i = 0; i < this.sampleCount; i++) {
      const dx = this.samples[i].x - 520;
      const dy = this.samples[i].y - 1100;
      const d = dx * dx + dy * dy;
      if (d < bestPivot) { bestPivot = d; pivot = i; }
    }
    if (pivot !== 0) {
      this.samples = [...this.samples.slice(pivot), ...this.samples.slice(0, pivot)];
      let dist = 0;
      for (let i = 0; i < this.sampleCount; i++) {
        const a = this.samples[i];
        const b = this.samples[(i + 1) % this.sampleCount];
        a.dist = dist;
        dist += Math.hypot(b.x - a.x, b.y - a.y);
      }
      this.length = dist;
    }
  }

  // Lap fraction (0..1) of the sample nearest a world point: finds corners
  // and braking zones by geometry instead of hard-coding a fraction.
  fractionNear(x, y) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.sampleCount; i++) {
      const s = this.samples[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return best / this.sampleCount;
  }

  // The centreline sample nearest a point, starting the search near a hint
  // index (cars move a little per frame, so the hint stays close and cheap).
  nearest(x, y, hint = 0) {
    let best = hint;
    let bestDist = Infinity;
    const span = 40;
    for (let k = -span; k <= span; k++) {
      const i = (hint + k + this.sampleCount * 4) % this.sampleCount;
      const s = this.samples[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    // If the hint was stale (a reset, a big jump), fall back to a full scan.
    if (bestDist > ROAD_HALF_WIDTH * ROAD_HALF_WIDTH * 9) {
      for (let i = 0; i < this.sampleCount; i++) {
        const s = this.samples[i];
        const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d < bestDist) { bestDist = d; best = i; }
      }
    }
    return { index: best, dist: Math.sqrt(bestDist) };
  }

  // Distance along the lap of a sample index, in px.
  distanceAt(index) {
    return this.samples[((index % this.sampleCount) + this.sampleCount) % this.sampleCount].dist;
  }

  // A point on the centreline a given distance ahead of a sample.
  pointAhead(index, aheadPx) {
    const start = this.distanceAt(index);
    let target = start + aheadPx;
    while (target >= this.length) target -= this.length;
    // Binary search the sample whose dist brackets the target.
    let lo = 0;
    let hi = this.sampleCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].dist < target) lo = mid + 1;
      else hi = mid;
    }
    return this.samples[lo];
  }

  // The sharpest curvature in the next `aheadPx` of track from a sample.
  // Used to set the AI's corner speed and to warn the player.
  maxCurvatureAhead(index, aheadPx) {
    let max = 0;
    let walked = 0;
    let i = index;
    while (walked < aheadPx) {
      const s = this.samples[i];
      if (s.curvature > max) max = s.curvature;
      walked += this.length / this.sampleCount;
      i = (i + 1) % this.sampleCount;
    }
    return max;
  }

  // Is a point on the asphalt? `dist` is its distance to the centreline.
  onRoad(dist) {
    return dist <= ROAD_HALF_WIDTH;
  }

  // Start/finish sits on the left straight: sample 0 is near the first
  // control point, so the grid forms just behind it.
  startSample() {
    return 0;
  }
}
