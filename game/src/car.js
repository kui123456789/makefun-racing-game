// One car on the circuit: arcade physics with a drift slide, and the AI driver that steers
// the rivals. A car is a heading, a speed and a velocity with a lateral slide; the heading
// turns with the steering, the velocity chases the heading, and a handbrake lets the tail step
// out. The AI steers toward a point ahead on the centreline and brakes for tight corners.

import { AI, BOOST, CAR, DIRT_AT, STEP, TRACK_HALF, WORLD } from './config.js';

/** Clamp a value into [min, max]. */
function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/** Wrap an angle into [-PI, PI]. */
function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export class Car {
  /**
   * @param {object} opts name, color, isPlayer, start pose {x, y, angle}, topSpeedFactor,
   *   laneOffset (AI only), braking (AI only).
   */
  constructor(opts) {
    this.name = opts.name;
    this.color = opts.color;
    this.isPlayer = opts.isPlayer;
    this.x = opts.x;
    this.y = opts.y;
    this.angle = opts.angle;
    this.speed = 0;
    /** Lateral slide velocity, px/s, perpendicular to the heading. */
    this.slide = 0;
    this.topSpeedFactor = opts.topSpeedFactor ?? 1;
    this.laneOffset = opts.laneOffset ?? 0;
    this.braking = opts.braking ?? 0.8;
    /** Seconds of boost left. */
    this.boost = 0;
    /** Seconds of shunt grace left. */
    this.grace = 0;
    /** Seconds spent off the tarmac on the current lap (for the clean-lap bonus). */
    this.dirtTime = 0;
    this.drifting = false;
    this.offTrack = false;
    /** Progress bookkeeping, filled in by race.js. */
    this.progress = 0;
    this.lap = 1;
    this.finished = false;
    this.finishTimeMs = null;
  }

  /** One physics step. `drive` is {throttle, brake, steer, drift} from input or the AI. */
  step(drive, track) {
    const near = track.nearest(this.x, this.y);
    this.offTrack = near.distance > DIRT_AT;
    if (this.offTrack) this.dirtTime += STEP;
    if (this.grace > 0) this.grace -= STEP;
    if (this.boost > 0) this.boost -= STEP;

    // Longitudinal: throttle, brake, drag, and the dirt's lower top speed.
    let top = CAR.topSpeed * this.topSpeedFactor;
    if (this.offTrack) top = Math.min(top, CAR.dirtSpeed);
    if (this.boost > 0) top += BOOST.extra;
    if (drive.throttle) this.speed += CAR.accel * STEP;
    if (drive.brake) this.speed -= CAR.accel * 1.6 * STEP;
    if (!drive.throttle) this.speed -= Math.sign(this.speed) * CAR.drag * STEP;
    if (this.speed < 0) this.speed = Math.max(this.speed, -120);
    if (this.speed > top) this.speed = Math.max(top, this.speed - CAR.accel * 2 * STEP);

    // Steering: full lock only at low speed, a gentle touch at full speed. The handbrake
    // adds yaw and lets the tail slide out.
    const speedFactor = clamp(Math.abs(this.speed) / 220, 0, 1);
    const steerAuthority = 1 - 0.45 * speedFactor;
    const yaw = drive.steer * CAR.steerRate * steerAuthority * STEP * (this.speed >= 0 ? 1 : -1);
    this.angle += yaw;
    if (drive.drift && Math.abs(this.speed) > 120) {
      this.angle += drive.steer * CAR.driftYaw * STEP;
      this.slide += -drive.steer * CAR.driftSlide * this.speed * STEP;
      this.drifting = true;
    } else {
      this.drifting = false;
    }
    // The slide decays as the tyres bite again.
    this.slide *= Math.pow(0.12, STEP);
    if (Math.abs(this.slide) < 1) this.slide = 0;

    const vx = Math.cos(this.angle) * this.speed - Math.sin(this.angle) * this.slide;
    const vy = Math.sin(this.angle) * this.speed + Math.cos(this.angle) * this.slide;
    this.x += vx * STEP;
    this.y += vy * STEP;

    // The fence: a car that runs into the world's edge bounces back into it at reduced
    // speed, instead of grinding along the boundary.
    const margin = 60;
    if (this.x < margin) {
      this.x = margin;
      this.angle = Math.PI - this.angle;
      this.speed *= 0.6;
    }
    if (this.x > WORLD.width - margin) {
      this.x = WORLD.width - margin;
      this.angle = Math.PI - this.angle;
      this.speed *= 0.6;
    }
    if (this.y < margin) {
      this.y = margin;
      this.angle = -this.angle;
      this.speed *= 0.6;
    }
    if (this.y > WORLD.height - margin) {
      this.y = WORLD.height - margin;
      this.angle = -this.angle;
      this.speed *= 0.6;
    }
  }

  /** Boost pad pickup: called by race.js when the car crosses a pad. */
  hitBoost() {
    this.boost = BOOST.seconds;
  }

  /** A shunt from another car: push apart and lose a little speed. */
  shunt(other) {
    if (this.grace > 0 && other.grace > 0) return;
    const dx = this.x - other.x;
    const dy = this.y - other.y;
    const d = Math.hypot(dx, dy) || 1;
    const overlap = CAR.radius * 2 - d;
    if (overlap <= 0) return;
    const push = overlap / 2 + 3;
    const nx = dx / d;
    const ny = dy / d;
    this.x += nx * push;
    this.y += ny * push;
    other.x -= nx * push;
    other.y -= ny * push;
    const loss = 40;
    this.speed = Math.max(0, this.speed - loss);
    other.speed = Math.max(0, other.speed - loss);
    this.grace = CAR.shuntGrace;
    other.grace = CAR.shuntGrace;
    this.shunted = true;
    other.shunted = true;
  }
}

/**
 * The AI driver: aim at a point ahead on the centreline (offset into its own lane), brake
 * when the corner ahead is tight, and ease off when a rival is directly ahead. Returns a
 * drive object in the same shape the keyboard produces. `tune` overrides the look-ahead and
 * the corner braking for the screenshot autopilot, which drives the player's car.
 */
export function aiDrive(car, track, rivals, playerProgress, tune = {}) {
  const near = track.nearest(car.x, car.y);
  // Off the tarmac, aim straight at the nearest centreline point so the car turns back
  // onto the track at once; on it, aim at a point ahead in its own lane.
  const lookAhead = car.offTrack ? 0 : (tune.lookAhead ?? AI.lookAhead);
  const lookDist = near.sample.dist + lookAhead;
  const target = track.pointAt(lookDist);
  // Lateral lane offset, perpendicular to the track direction.
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  const tx = target.x + nx * car.laneOffset;
  const ty = target.y + ny * car.laneOffset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(wantAngle - car.angle);
  let steer = clamp(diff * 2.2, -1, 1);

  // Brake for a tight corner ahead, harder for the cautious rivals: scan the next 420 px
  // for the sharpest turn and slow to what the car can actually steer through there.
  // (At full speed the car turns on a ~330 px radius; the hairpin needs ~125 px.)
  const braking = tune.braking ?? car.braking;
  let corner = 0;
  for (const ahead of [120, 220, 320, 420]) {
    corner = Math.max(corner, track.curvatureAt(near.sample.dist + ahead));
  }
  let wantSpeed =
    CAR.topSpeed * car.topSpeedFactor * Math.max(0.3, 1 - corner * braking * 1.9);
  if (car.offTrack) wantSpeed = Math.min(wantSpeed, 300);
  // Rubber-band: a rival a long way behind the player finds a little extra pace.
  const behind = playerProgress - car.progress;
  const banded = wantSpeed * (1 + clamp(behind / track.length, 0, 1) * AI.rubberBand);
  let throttle = car.speed < banded;
  let brake = car.speed > banded * 1.05;

  // Lift off when a car is right in front, instead of ramming it, and steer around it.
  for (const other of rivals) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 0 && ahead < 110 && Math.abs(side) < 42) {
      if (other.speed < car.speed) {
        throttle = false;
        brake = car.speed > other.speed + 40;
      }
      // Swerve to the emptier side instead of sitting on its bumper.
      steer = clamp(steer + (side >= 0 ? -0.55 : 0.55) * Math.min(1, (110 - ahead) / 60), -1, 1);
    }
  }
  return { throttle, brake, steer, drift: false };
}
