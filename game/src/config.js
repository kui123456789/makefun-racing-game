// Ember Circuit — every tuning number and colour in one place.
// The world is a fixed 2600x1800 logical area; the camera follows the player car and the
// renderer scales the 1280x720 viewport, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

/** The world the track sits in: bigger than the loop, so a car that runs wide has runoff
 *  grass to turn around in before it meets the fence. */
export const WORLD = { width: 2800, height: 2000 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps that win the race. */
export const RACE_LAPS = 3;

/** How many cars line up on the grid, player included. */
export const FIELD_SIZE = 4;

/** Track half-width in world pixels (the drivable ribbon is twice this). */
export const TRACK_HALF = 58;

/** Off-track: beyond this distance from the centreline the car is on dirt. */
export const DIRT_AT = 52;

export const CAR = {
  /** Length/width of the car body, world pixels. */
  length: 44,
  width: 22,
  /** Collision radius used car-to-car. */
  radius: 17,
  /** Acceleration in px/s^2 with the throttle down. */
  accel: 430,
  /** Top speed on tarmac, px/s. */
  topSpeed: 540,
  /** Top speed on dirt, px/s. */
  dirtSpeed: 250,
  /** How fast the car sheds speed with no throttle, px/s^2. */
  drag: 150,
  /** Steering rate at full lock, radians per second, scaled by speed in car.js. */
  steerRate: 3.0,
  /** Handbrake drift: extra yaw and a lateral slide while held. */
  driftYaw: 1.35,
  driftSlide: 0.55,
  /** Seconds of invulnerability after a shunt, so one crash is not a pile-up. */
  shuntGrace: 0.8,
};

export const AI = {
  /** Base top-speed factor per rival (they play differently). */
  speedFactors: [0.97, 0.93, 0.89],
  /** How far ahead of itself each rival aims, world pixels. */
  lookAhead: 150,
  /** Rubber-band: rivals behind the player gain up to this much speed. */
  rubberBand: 0.06,
  /** Lateral offset each rival holds from the centreline, px. */
  laneOffsets: [-26, 22, -8],
  /** How eagerly a rival brakes for a tight corner, 0..1. */
  braking: [0.9, 0.75, 0.6],
};

export const BOOST = {
  /** Seconds a boost pad's push lasts. */
  seconds: 1.4,
  /** Extra top speed while boosting, px/s. */
  extra: 210,
};

/** Points the lap timer awards for a clean lap (no dirt time), shown on the results screen. */
export const CLEAN_LAP_BONUS = 250;

export const PALETTE = {
  grass: '#1e4d2b',
  grassDark: '#184023',
  sand: '#8a6d3b',
  tarmac: '#3a3f4a',
  tarmacEdge: '#e8e8e8',
  kerbRed: '#d43d2a',
  kerbWhite: '#f2f2f2',
  startLine: '#f5f5f5',
  startCheck: '#151515',
  player: '#ff5340',
  rivals: ['#2f9dff', '#ffc93c', '#a06bff'],
  hudPanel: 'rgba(12, 16, 24, 0.72)',
  hudText: '#f4f6f8',
  hudMuted: '#9aa5b1',
  hudGold: '#ffc93c',
  title: '#ffd166',
  sky: '#0d1526',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best race time is kept between visits (this browser only). */
export const BEST_KEY = 'ember-circuit.best-ms';
