# Ember Ridge Grand Prix

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/obby87/racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/obby87/racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A complete, original top-down circuit racer that runs offline in a desktop
browser from static files — built for the make.fun bounty
[“Make the best racing game”](https://make.fun/bounty/best-racing-game-20261202-2000)
(`best-racing-game-20261202-2000`).

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). No network request, no build step.

- **Pick a car** on the title screen — click a card or press `1` / `2` / `3`:
  - **Astra Swift** — fastest on the straights, slides wide if you brake late
  - **Terra Grip** — strongest launch and cornering, lower top speed
  - **Vela Balance** — the all-rounder
- Press **Enter** to race. **3 laps** against **5 rivals** (Mira, Knox, Juno,
  Reyes, Odin) on the Ember Ridge circuit.
- **WASD / arrow keys** to drive, **Space** to drift (handbrake),
  **S / ↓** to brake and reverse, **R** to reset to the track, **P** to pause,
  **M** to mute.

## The circuit

A full loop with character: a long start straight, a fast top straight, a
sweeping right side, and a tight hairpin at the bottom that punishes late
braking — the yellow boards count **3 — 2 — 1** before it. A lap only counts
after you pass every checkpoint, so cutting across the infield never steals
a lap. The rivals rubber-band to the player, so the field stays close for
the whole race.

The HUD shows the lap counter, your position in the field, race / last /
best lap times, speed in km/h, a live minimap, and a **BRAKE!** warning when
a sharp corner is coming and you are still flat out. Engine, skid, lap and
countdown sounds are synthesized live with WebAudio — there are no audio
files.

## Layout

- `game/index.html` — the page; `game/src/` — the game's own source:
  - `config.js` — the circuit, the cars, the race rules
  - `track.js` — the spline, lap distance, checkpoints
  - `physics.js` — the arcade car model and lap counting
  - `ai.js` — the rival drivers (racing line, braking, rubber-banding)
  - `render.js` — the painted track, the cars, the HUD, the screens
  - `audio.js` — synthesized engine, skid and chimes
  - `input.js` — keyboard and mouse
  - `main.js` — the game loop and race states
  - `shots.js` — staged screenshots (drives the real game, then freezes)
- `main.ts` — the entry program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` (Node 22, standard library only).
- `vendor/makefun-game.ts` — the kit's library, unchanged.
- `screenshots/` — real renders of the game's own code (the first by name
  is the cover).

## Screenshots

The shots are staged by driving the real game: `game/index.html?shot=grid`,
`?shot=race`, `?shot=hairpin`, `?shot=finish`. A headless self-check is at
`game/index.html?selftest=1` — it drives the field with the AI for three
laps and reports whether laps, positions and rendering behave.

## Entry

This repository is an entry for the make.fun bounty
[best-racing-game-20261202-2000](https://make.fun/bounty/best-racing-game-20261202-2000)
("Make the best racing game").

## License

MIT — see `LICENSE`.
