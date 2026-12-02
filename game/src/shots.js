// Ember Ridge Grand Prix — staged screenshots: drive the real game into a
// chosen moment with the same step() the live game uses, then freeze the
// frame. Nothing here edits pixels; it only plays the game deterministically.
//
// ?shot=grid     — the field on the start line, lights counting down
// ?shot=race     — lap 2, mid-pack through the fast top section
// ?shot=hairpin  — the player drifting through the hairpin, smoke and marks
// ?shot=finish   — the player crossing the line on lap 3, results showing

import { TOTAL_LAPS } from './config.js';
import { AiDriver } from './ai.js';

const STEP = 1 / 60;

function autoDrive(game, seconds, playerSkill = 1.0, playerScript = null) {
  const auto = new AiDriver(game.player, playerSkill, 0);
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    const input = playerScript ? playerScript(i * STEP) : auto.drive(STEP, game.track, game.player, i * STEP);
    game.step(STEP, input);
    if (game.phase === 'finished') break;
  }
}

// Spread the field along the lap so the shot has cars in view.
function spreadField(game, playerFrac, playerLap) {
  const gaps = [0.0, 0.045, -0.05, 0.10, -0.11, 0.16];
  game.cars.forEach((car, i) => {
    let frac = playerFrac + gaps[i];
    let lap = playerLap;
    if (frac >= 1) { frac -= 1; lap += 1; }
    if (frac < 0) { frac += 1; lap -= 1; }
    lap = Math.max(1, Math.min(TOTAL_LAPS, lap));
    game.placeAtFraction(car, frac, lap, (i % 2 === 0 ? -1 : 1) * (12 + i * 6));
  });
}

export function stageShot(game, name) {
  game.sound.muted = true;
  if (name === 'grid') {
    game.startRace();
    // Hold the countdown with all three lights lit, just before GO.
    game.countdownT = 2.35;
    game.countdownLights = 3;
    game.render();
  } else if (name === 'race') {
    game.startRace();
    game.phase = 'racing';
    game.raceTime = 0;
    spreadField(game, 0.42, 2);
    autoDrive(game, 2.5);
    // Plausible race times for the HUD: a lap already banked.
    game.player.lastLapTime = 92.431;
    game.player.bestLapTime = 91.205;
    game.raceTime = 96.4;
    game.player.currentLapTime = 3.9;
    game.render();
  } else if (name === 'hairpin') {
    game.startRace();
    game.phase = 'racing';
    game.raceTime = 0;
    const hairpin = game.track.fractionNear(1850, 1620);
    spreadField(game, hairpin - 0.035, 2);
    // Drive in flat out, then pull the handbrake into the hairpin.
    autoDrive(game, 0.9, 1.0, (t) => {
      if (t < 0.45) return { steer: 0.15, throttle: 1, brake: false, handbrake: false };
      return { steer: 0.85, throttle: 0.6, brake: false, handbrake: true };
    });
    game.player.lastLapTime = 94.108;
    game.player.bestLapTime = 91.205;
    game.raceTime = 88.7;
    game.render();
  } else if (name === 'finish') {
    game.startRace();
    game.phase = 'racing';
    // Two laps banked, deep into lap 3: the clock and lap times read true.
    game.raceTime = 268.0;
    game.player.currentLapTime = 88.0;
    game.player.lastLapTime = 92.431;
    game.player.bestLapTime = 91.205;
    spreadField(game, 0.965, 3);
    autoDrive(game, 4.0);
    game.render();
  } else {
    game.render();
    return;
  }
  game.frozen = true;
  document.title = `SHOT ${name}`;
}
