// The race itself: the grid, the countdown lights, lap gates, positions, the clock and the
// finish. A lap counts when the car crosses the start line having passed all four gates in
// order, so cutting a corner cannot skip a lap. Positions come from total progress: laps
// completed, then distance along the loop.

import { AI, CAR, RACE_LAPS, STEP, TRACK_HALF } from './config.js';
import { Car, aiDrive } from './car.js';
import { PALETTE } from './config.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISH = 'finish';

const RIVAL_NAMES = ['Vex Marlowe', 'Juno Park', 'Kade Osei'];

export class Race {
  constructor(track, random) {
    this.track = track;
    this.random = random;
    this.phase = PHASE_TITLE;
    this.countdown = 0;
    this.lights = 0;
    this.timeMs = 0;
    this.cars = [];
    this.results = [];
    this.message = '';
    this.messageUntil = 0;
    this.buildGrid();
  }

  /** Line the cars up on the grid: two rows behind the start line, player at the back.
   *  Spots sit on the centreline itself (a point behind the line, offset sideways), so no
   *  car starts on the dirt where the track curves away from the start-line tangent. */
  buildGrid() {
    const spots = [];
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        const p = this.track.pointAt(-(30 + row * 62));
        const sideX = -Math.sin(p.angle);
        const sideY = Math.cos(p.angle);
        const lateral = col === 0 ? -26 : 26;
        // Each car faces the way the track heads at its own spot, not the start line's
        // direction: the grid sits in the final corner, where the two differ by ~50°.
        spots.push({ x: p.x + sideX * lateral, y: p.y + sideY * lateral, angle: p.angle });
      }
    }
    // Rivals take the front row and the first spot of the second; the player starts last.
    const order = [1, 0, 3, 2];
    this.cars = [];
    for (let i = 0; i < 3; i += 1) {
      const spot = spots[order[i]];
      this.cars.push(
        new Car({
          name: RIVAL_NAMES[i],
          color: PALETTE.rivals[i],
          isPlayer: false,
          x: spot.x + this.random.range(-6, 6),
          y: spot.y + this.random.range(-6, 6),
          angle: spot.angle,
          topSpeedFactor: AI.speedFactors[i],
          laneOffset: AI.laneOffsets[i],
          braking: AI.braking[i],
        }),
      );
    }
    const playerSpot = spots[order[3]];
    this.player = new Car({
      name: 'You',
      color: PALETTE.player,
      isPlayer: true,
      x: playerSpot.x,
      y: playerSpot.y,
      angle: playerSpot.angle,
      topSpeedFactor: 1,
    });
    this.cars.push(this.player);
    for (const car of this.cars) {
      car.progress = 0;
      car.gateIndex = 0;
      car.lap = 1;
      car.lastDist = 0;
      car.totalProgress = 0;
    }
  }

  /** Reset to a fresh grid and back to the title screen. */
  reset() {
    this.phase = PHASE_TITLE;
    this.countdown = 0;
    this.lights = 0;
    this.timeMs = 0;
    this.results = [];
    this.message = '';
    this.buildGrid();
  }

  /** Start the countdown lights. */
  startCountdown() {
    this.phase = PHASE_COUNTDOWN;
    this.countdown = 3.6;
    this.lights = 0;
  }

  /** Advance the race one fixed step. `drive` is the player's input for this step. */
  step(drive) {
    if (this.phase === PHASE_COUNTDOWN) {
      this.countdown -= STEP;
      this.lights = Math.min(3, Math.floor((3.6 - this.countdown) / 0.9) + 1);
      if (this.countdown <= 0.6) {
        this.phase = PHASE_RACE;
        this.lights = 0;
      }
      return;
    }
    if (this.phase !== PHASE_RACE) return;
    this.timeMs += STEP * 1000;

    for (const car of this.cars) {
      const input = car.isPlayer ? drive : aiDrive(car, this.track, this.cars, this.player.totalProgress);
      car.step(input, this.track);
      // A finished car keeps cruising its cool-down lap instead of freezing on the line.
      if (car.finished) continue;
      this.updateProgress(car);
      this.checkBoost(car);
    }
    this.collide();
    this.updatePositions();

    if (this.player.finished && this.results.length === 0) {
      this.finishRace();
    }
    // Rivals that finish after the player still get a recorded time.
    for (const car of this.cars) {
      if (car.finished && !this.results.find((r) => r.car === car)) {
        this.results.push({ car, timeMs: car.finishTimeMs, place: 0 });
      }
    }
    if (this.results.length > 0 && this.cars.every((c) => c.finished)) {
      this.phase = PHASE_FINISH;
      this.orderResults();
    }
    // If the player finished and the stragglers take too long, call it after 20 seconds.
    if (this.player.finished && this.timeMs - this.player.finishTimeMs > 20000) {
      for (const car of this.cars) {
        if (!car.finished) {
          car.finished = true;
          car.finishTimeMs = this.timeMs;
          this.results.push({ car, timeMs: car.finishTimeMs, place: 0 });
        }
      }
      this.phase = PHASE_FINISH;
      this.orderResults();
    }
  }

  /** Lap gates and total progress for one car. */
  updateProgress(car) {
    const near = this.track.nearest(car.x, car.y);
    const dist = near.sample.dist;
    // Crossed the start line since last step?
    if (car.lastDist > this.track.length * 0.9 && dist < this.track.length * 0.1) {
      if (car.gateIndex >= this.track.gates.length) {
        car.lap += 1;
        car.gateIndex = 0;
        if (car.lap > RACE_LAPS) {
          car.finished = true;
          car.finishTimeMs = this.timeMs;
          if (car.isPlayer) {
            const clean = car.dirtTime < 0.5;
            this.message = clean ? 'CLEAN RACE — no dirt time!' : 'FINISH!';
            this.messageUntil = this.timeMs + 2500;
          }
        } else if (car.isPlayer) {
          this.message = car.lap === RACE_LAPS ? 'FINAL LAP!' : `LAP ${car.lap}/${RACE_LAPS}`;
          this.messageUntil = this.timeMs + 1800;
        }
        car.dirtTime = 0;
      }
    }
    // Gates in order.
    if (car.gateIndex < this.track.gates.length) {
      const gate = this.track.gates[car.gateIndex];
      const crossed =
        car.lastDist < gate && dist >= gate && dist - car.lastDist < this.track.length / 2;
      if (crossed) car.gateIndex += 1;
    }
    car.lastDist = dist;
    car.totalProgress = (car.lap - 1) * this.track.length + dist;
    if (car.finished) car.totalProgress = RACE_LAPS * this.track.length;
  }

  /** Boost pads: a car crossing one within a step gets the push. */
  checkBoost(car) {
    for (const pad of this.track.boostPads) {
      const dx = car.x - pad.x;
      const dy = car.y - pad.y;
      if (Math.hypot(dx, dy) < TRACK_HALF - 8) {
        const along = Math.abs(((car.totalProgress - pad.dist) % this.track.length + this.track.length) % this.track.length);
        if (along < 30 || along > this.track.length - 30) {
          if (car.boost <= 0) car.hitBoost();
        }
      }
    }
  }

  /** Car-to-car shunts, pairwise. */
  collide() {
    for (let i = 0; i < this.cars.length; i += 1) {
      for (let j = i + 1; j < this.cars.length; j += 1) {
        const a = this.cars[i];
        const b = this.cars[j];
        if (a.finished || b.finished) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (Math.hypot(dx, dy) < CAR.radius * 2) a.shunt(b);
      }
    }
  }

  /** Rank every car by total progress; the player's place is what the HUD shows. A car
   *  that finished ranks by its finish time, so the order on the line is the order shown. */
  updatePositions() {
    const ranked = [...this.cars].sort((a, b) => {
      if (b.totalProgress !== a.totalProgress) return b.totalProgress - a.totalProgress;
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    });
    ranked.forEach((car, i) => {
      car.place = i + 1;
    });
  }

  finishRace() {
    this.results.push({ car: this.player, timeMs: this.player.finishTimeMs, place: 0 });
  }

  /** Order the results table by finish time, then assign places. */
  orderResults() {
    this.results.sort((a, b) => a.timeMs - b.timeMs);
    this.results.forEach((r, i) => {
      r.place = i + 1;
    });
  }

  /** The player's current lap, clamped to the race length. */
  get playerLap() {
    return Math.min(this.player.lap, RACE_LAPS);
  }

  /** Race time as mm:ss.mmm. */
  static formatTime(ms) {
    const total = Math.floor(ms);
    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor((total % 60000) / 1000);
    const millis = total % 1000;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
  }
}
