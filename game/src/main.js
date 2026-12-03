// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, countdown into the race, paused and finish.
//
// ?seed=N fixes the rivals and the grid jitter. ?shot=start|play|duel|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, CAR, STEP } from './config.js';
import { createRandom } from './random.js';
import { Track } from './track.js';
import { Race, PHASE_COUNTDOWN, PHASE_FINISH, PHASE_RACE, PHASE_TITLE } from './race.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_FINISH, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = new Track();
const race = new Race(track, createRandom(seed));
const renderer = createRenderer(canvas, track, createRandom(seed ^ 0x9e3779b9));
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__debugRace = {
        phase: race.phase,
        timeMs: race.timeMs,
        cars: race.cars.map((c) => ({
          name: c.name,
          x: Math.round(c.x),
          y: Math.round(c.y),
          angle: +c.angle.toFixed(2),
          speed: Math.round(c.speed),
          lap: c.lap,
          finished: c.finished,
          offTrack: c.offTrack,
          place: c.place,
        })),
      };
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, onAction);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastShunt = false;
  let lastLights = 0;
  let fanfarePlayed = false;

  function onAction(action) {
    audio.unlock();
    if (action === ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE) {
        race.startCountdown();
        screen = SCREEN_PLAY;
        fanfarePlayed = false;
        audio.beep(440);
      } else if (screen === SCREEN_FINISH) {
        race.reset();
        screen = SCREEN_TITLE;
      }
    } else if (action === ACTION_PAUSE) {
      if (screen === SCREEN_PLAY && race.phase === PHASE_RACE) {
        screen = SCREEN_PAUSED;
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
      } else if (screen === SCREEN_FINISH) {
        race.reset();
        screen = SCREEN_TITLE;
      }
    }
  }

  function frame(now) {
    const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const drive = input.drive();
    if (drive.throttle || drive.brake || drive.steer !== 0 || drive.drift) audio.unlock();
    if (screen === SCREEN_PLAY) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        race.step(drive);
        accumulator -= STEP;
      }
      // Countdown beeps and the green-light go.
      if (race.phase === PHASE_COUNTDOWN && race.lights !== lastLights) {
        lastLights = race.lights;
        if (race.lights > 0) audio.beep(440 + race.lights * 110);
      }
      if (race.phase === PHASE_RACE && lastLights !== 0) {
        lastLights = 0;
        audio.go();
      }
      // A shunt thumps once per impact.
      if (race.player.shunted && !lastShunt) audio.thump();
      lastShunt = race.player.shunted;
      race.player.shunted = false;
      audio.update(race.player.speed, CAR.topSpeed, race.player.drifting, race.phase === PHASE_RACE);
      if (race.phase === PHASE_FINISH) {
        screen = SCREEN_FINISH;
        if (!fanfarePlayed) {
          fanfarePlayed = true;
          audio.fanfare();
          const playerResult = race.results.find((r) => r.car.isPlayer);
          if (playerResult && (!best || playerResult.timeMs < best)) {
            best = playerResult.timeMs;
            saveBest(best);
          }
        }
      }
      if (race.phase === PHASE_TITLE) {
        screen = SCREEN_TITLE;
        fanfarePlayed = false;
      }
    }
    const statusText =
      screen === SCREEN_TITLE
        ? 'Ember Circuit. Press Enter to start the race.'
        : screen === SCREEN_FINISH
          ? 'Race over. Press Enter to race again.'
          : screen === SCREEN_PAUSED
            ? 'Paused.'
            : `Lap ${race.playerLap} of 3, ${race.player.place ?? 4} of 4, ${Race.formatTime(race.timeMs)}`;
    if (status.textContent !== statusText) status.textContent = statusText;
    renderer.draw(race, screen, best);
    requestAnimationFrame(frame);
  }

  // Announce the screen for the status line once, then run.
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
