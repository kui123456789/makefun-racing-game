// The screenshot scenes behind ?shot=start|play|duel|finish. Each one plays the real rules
// forward from a fresh grid for a fixed amount of race time, steered by an autopilot (the same
// driver the rivals use, with the player's top speed and no lane offset), so the frame is what
// a real race looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { aiDrive } from './car.js';
import { PHASE_FINISH, PHASE_RACE } from './race.js';
import { SCREEN_FINISH, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 24;
const DUEL_SECONDS = 34;
const FINISH_LIMIT_SECONDS = 400;

/**
 * Drive the player car with the autopilot for `seconds` of race time (countdown included),
 * then return the screen to draw over it.
 */
function driveFor(race, seconds) {
  race.startCountdown();
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.phase === PHASE_FINISH) break;
    const drive = aiDrive(race.player, race.track, race.cars, race.player.totalProgress, {
      lookAhead: 150,
      braking: 0.85,
    });
    // The autopilot never drifts; give it the player's pace instead of a rival's.
    race.step(drive);
  }
}

/**
 * Set `race` to the named scene (start, play, duel or finish; any other name is start) and
 * return the screen to draw over it.
 */
export function stageShot(name, race) {
  race.reset();
  if (name === 'play') {
    driveFor(race, PLAY_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'duel') {
    driveFor(race, DUEL_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'finish') {
    driveFor(race, FINISH_LIMIT_SECONDS);
    // If the autopilot somehow never finished, force the table: the shot must show the
    // results screen, so finish every car that is still out.
    if (race.phase !== PHASE_FINISH) {
      for (const car of race.cars) {
        if (!car.finished) {
          car.finished = true;
          car.finishTimeMs = race.timeMs + 3000;
          race.results.push({ car, timeMs: car.finishTimeMs, place: 0 });
        }
      }
      race.phase = PHASE_FINISH;
      race.orderResults();
    }
    return { screen: SCREEN_FINISH };
  }
  return { screen: SCREEN_TITLE };
}
