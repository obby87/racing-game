// Ember Ridge Grand Prix — configuration: the circuit, the cars, the race rules.
// Every number here is original to this game. The track is a closed loop of
// Catmull-Rom control points; the spline is sampled in track.js.

export const WORLD = { width: 2800, height: 1950 };

// The circuit: start/finish on the long left straight, a fast top straight,
// a sweeping right side, then a tight hairpin before the bottom straight.
// Points are ordered in the direction the cars drive.
export const TRACK_POINTS = [
  [520, 1500], [520, 720], [680, 420], [1150, 330], [1650, 340],
  [2100, 430], [2380, 720], [2400, 1120], [2180, 1420], [1850, 1620],
  [1350, 1620], [850, 1600],
];

export const ROAD_HALF_WIDTH = 56;
export const TOTAL_LAPS = 3;
export const AI_COUNT = 5;

// Race rules: a lap only counts after the car passes every checkpoint.
export const CHECKPOINT_FRACTIONS = [0.25, 0.5, 0.75];

// Three cars that play differently. Pick one on the title screen.
export const CARS = [
  {
    id: 'astra',
    name: 'Astra Swift',
    tag: 'Top speed',
    color: '#e63b2e',
    dark: '#8f1d14',
    accent: '#ffd23f',
    topSpeed: 342,      // px/s — fastest on the straights
    accel: 235,
    brake: 430,
    grip: 2.6,          // lower grip: slides wide if you brake late
    turn: 2.55,
  },
  {
    id: 'terra',
    name: 'Terra Grip',
    tag: 'Cornering',
    color: '#2e7de6',
    dark: '#17457f',
    accent: '#7fe3ff',
    topSpeed: 305,
    accel: 265,         // strongest launch off the line
    brake: 470,
    grip: 3.6,          // sticks: brake late, carry speed through corners
    turn: 2.9,
  },
  {
    id: 'vela',
    name: 'Vela Balance',
    tag: 'All-rounder',
    color: '#f2a007',
    dark: '#8a5c00',
    accent: '#ffffff',
    topSpeed: 324,
    accel: 250,
    brake: 450,
    grip: 3.1,
    turn: 2.7,
  },
];

// The AI field: five rivals with their own colours, names and skill.
export const RIVALS = [
  { name: 'Mira',  color: '#7b4fd0', dark: '#452a7d', accent: '#e0c8ff', skill: 0.985 },
  { name: 'Knox',  color: '#18a058', dark: '#0d5c32', accent: '#b8ffd9', skill: 0.965 },
  { name: 'Juno',  color: '#e06ba7', dark: '#7d2f56', accent: '#ffd7ea', skill: 0.945 },
  { name: 'Reyes', color: '#3fb8c9', dark: '#1d6a76', accent: '#d2f6fb', skill: 0.925 },
  { name: 'Odin',  color: '#8a8f98', dark: '#4a4e55', accent: '#f2f2f2', skill: 0.905 },
];

export const PLAYER_COLORS = { name: 'You', color: '#e63b2e' };

// Deterministic random numbers (seeded) so screenshots stage the same way twice.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Speed shown to the player: the game's px/s mapped to a believable km/h.
export function toKmh(pxPerSecond) {
  return Math.round(pxPerSecond * 0.62);
}

export function formatLapTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
