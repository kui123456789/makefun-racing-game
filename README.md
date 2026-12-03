# Ember Circuit — Sunset Grand Prix

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/kui123456789/makefun-racing-game/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/kui123456789/makefun-racing-game/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

An original top-down racing game for make.fun's **best-racing-game-20261202-2000** bounty. Race the red car around **Cinder Loop** — a sunset circuit with a hairpin, a fast kink and an S-curve — against three rivals over 3 laps. Brake early for the corners, ride the cyan boost chevrons, drift with Space, and keep it on the tarmac: dirt is slow.

## How to play

- **Arrows / WASD** — steer, accelerate, brake
- **Space** — drift (handbrake: extra yaw, tail slides, sparks fly)
- **P / Esc** — pause
- **Enter** — start the race, or race again after the finish

Win by finishing 3 laps first. The HUD shows your lap, position, race time, speed and boost, plus a live minimap. A clean lap (no dirt time) is called out on the results screen, and your best race time is kept in the browser.

## Run it

No build step, no network: every file the game loads lives under `game/`.

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` from any static server.

## Files

- `game/index.html` — the page, one canvas
- `game/src/main.js` — boot, the fixed-step loop, screens
- `game/src/track.js` — Cinder Loop: a Catmull-Rom spline sampled into a centreline
- `game/src/car.js` — car physics, drift, and the AI driver
- `game/src/race.js` — grid, countdown lights, lap gates, positions, results
- `game/src/render.js` — camera, circuit, cars, HUD, minimap, screens
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesised WebAudio engine, skid, thump and fanfare
- `game/src/random.js` — seeded random, so `?seed=N` replays a race
- `game/src/shots.js` — the `?shot=start|play|duel|finish` screenshot scenes
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`

## License

MIT — see [LICENSE](LICENSE).
