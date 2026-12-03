// Cinder Loop: the circuit the race runs on. A closed Catmull-Rom spline through a dozen
// control points is sampled into a dense centreline; everything else — the renderer, the cars'
// off-track test, the lap gates, the AI's racing line — reads the samples, never the spline.
//
// The shape is a long main straight, a hairpin at the far end, a fast downhill kink, an
// S-curve through the infield and a tightening final corner back onto the straight.

import { TRACK_HALF } from './config.js';

/** Control points of the loop, world coordinates. The loop closes back to the first point.
 *  The first point sits mid-way along the main straight, so the start line — and the grid
 *  behind it — are on straight tarmac and the launch is clean. */
const CONTROL = [
  [900, 1520],
  [1520, 1480],
  [2050, 1380],
  [2320, 1120],
  [2380, 780],
  [2200, 480],
  [1820, 330],
  [1420, 420],
  [1150, 700],
  [860, 560],
  [560, 700],
  [380, 1020],
  [330, 1450],
];

/** Samples per spline segment; 13 segments x 64 = 832 centreline samples. */
const SAMPLES_PER_SEGMENT = 64;

/** Boost pads sit at these fractions of the lap (on the main straight and out of the S). */
export const BOOST_FRACTIONS = [0.06, 0.52, 0.86];

/** Four lap gates at these fractions; a lap counts only after all four were passed in order. */
export const GATE_FRACTIONS = [0.25, 0.5, 0.75, 0.98];

/**
 * Catmull-Rom point between p1 and p2, with p0 before and p3 after, at parameter t in [0, 1].
 * The loop wraps, so a segment's neighbours are always defined.
 */
function splinePoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

/** Build the sampled centreline: [{x, y, angle, dist}] with dist the distance along the loop. */
function buildSamples() {
  const points = [];
  const n = CONTROL.length;
  for (let seg = 0; seg < n; seg += 1) {
    const p0 = CONTROL[(seg - 1 + n) % n];
    const p1 = CONTROL[seg];
    const p2 = CONTROL[(seg + 1) % n];
    const p3 = CONTROL[(seg + 2) % n];
    for (let i = 0; i < SAMPLES_PER_SEGMENT; i += 1) {
      points.push(splinePoint(p0, p1, p2, p3, i / SAMPLES_PER_SEGMENT));
    }
  }
  const samples = [];
  let dist = 0;
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    const [x, y] = points[i];
    const angle = Math.atan2(next[1] - y, next[0] - x);
    samples.push({ x, y, angle, dist });
    dist += Math.hypot(next[0] - x, next[1] - y);
  }
  return { samples, length: dist };
}

export class Track {
  constructor() {
    const { samples, length } = buildSamples();
    this.samples = samples;
    this.length = length;
    this.count = samples.length;
    /** World bounds of the whole loop, for the minimap. */
    this.minX = Math.min(...samples.map((s) => s.x)) - TRACK_HALF - 40;
    this.maxX = Math.max(...samples.map((s) => s.x)) + TRACK_HALF + 40;
    this.minY = Math.min(...samples.map((s) => s.y)) - TRACK_HALF - 40;
    this.maxY = Math.max(...samples.map((s) => s.y)) + TRACK_HALF + 40;
    /** Boost pads as world spots: {x, y, angle, dist}. */
    this.boostPads = BOOST_FRACTIONS.map((f) => {
      const s = this.pointAt(f * length);
      return { x: s.x, y: s.y, angle: s.angle, dist: f * length };
    });
    /** Lap gates as distances along the loop. */
    this.gates = GATE_FRACTIONS.map((f) => f * length);
  }

  /** Centreline sample nearest to (x, y), by brute force over the 832 samples. */
  nearest(x, y) {
    let best = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < this.count; i += 1) {
      const s = this.samples[i];
      const dx = s.x - x;
      const dy = s.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    return { index: best, sample: this.samples[best], distance: Math.sqrt(bestD2) };
  }

  /** Centreline point at a distance along the loop (wraps). Samples are spaced by arc
   *  length, not uniformly, so this binary-searches the sample list by its stored distance
   *  and interpolates within the segment. */
  pointAt(dist) {
    const d = ((dist % this.length) + this.length) % this.length;
    let lo = 0;
    let hi = this.count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.samples[mid].dist <= d) lo = mid;
      else hi = mid - 1;
    }
    const s = this.samples[lo];
    const next = this.samples[(lo + 1) % this.count];
    const segLen = (next.dist - s.dist + this.length) % this.length;
    const f = segLen > 0 ? (d - s.dist) / segLen : 0;
    return {
      x: s.x + (next.x - s.x) * f,
      y: s.y + (next.y - s.y) * f,
      angle: s.angle,
      dist: d,
    };
  }

  /** How sharply the loop turns at a distance: 0 on a straight, up to ~1 in the hairpin. */
  curvatureAt(dist) {
    const a = this.pointAt(dist).angle;
    const b = this.pointAt(dist + 90).angle;
    let diff = b - a;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return Math.abs(diff);
  }

  /** Start-line pose: the sample at distance 0, facing along the loop. */
  startPose() {
    const s = this.samples[0];
    return { x: s.x, y: s.y, angle: s.angle };
  }
}
