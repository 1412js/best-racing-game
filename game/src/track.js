// The circuit: a closed Catmull-Rom spline through hand-picked control points, sampled into a
// dense polyline with cumulative arc lengths. Everything that needs a position on the track
// (car physics, AI, lap progress, road and kerb drawing) works from this one table, so the
// centreline the cars follow and the line the player sees are exactly the same line.
//
// The shape: a long start/finish straight with a gentle chicane, a tight right-hander at its
// end, a climb up the right side, a deep U-shaped hairpin that dives into the infield and climbs
// back out, then a fast sweep west and down the left side.

const POINTS = [
  { x: 650, y: 850 },
  { x: 850, y: 850 },
  { x: 950, y: 872 },
  { x: 1050, y: 834 },
  { x: 1180, y: 853 },
  { x: 1330, y: 850 },
  { x: 1410, y: 834 },
  { x: 1454, y: 790 },
  { x: 1470, y: 730 },
  { x: 1470, y: 500 },
  { x: 1470, y: 370 },
  { x: 1385, y: 225 },
  { x: 1300, y: 200 },
  { x: 1150, y: 200 },
  { x: 1020, y: 200 },
  { x: 1001, y: 202 },
  { x: 965, y: 215 },
  { x: 936, y: 239 },
  { x: 917, y: 272 },
  { x: 910, y: 310 },
  { x: 910, y: 380 },
  { x: 910, y: 440 },
  { x: 897, y: 490 },
  { x: 860, y: 527 },
  { x: 810, y: 540 },
  { x: 760, y: 527 },
  { x: 723, y: 490 },
  { x: 710, y: 440 },
  { x: 710, y: 380 },
  { x: 710, y: 310 },
  { x: 703, y: 272 },
  { x: 684, y: 239 },
  { x: 655, y: 215 },
  { x: 619, y: 202 },
  { x: 600, y: 200 },
  { x: 480, y: 210 },
  { x: 400, y: 200 },
  { x: 255, y: 285 },
  { x: 230, y: 500 },
  { x: 230, y: 680 },
  { x: 315, y: 825 },
  { x: 400, y: 850 },
];


const TAU = Math.PI * 2;

function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function lerpPoint(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * The centripetal Catmull-Rom point for segment p1->p2, with p0 and p3 as its neighbours.
 * Centripetal parameterisation (alpha 0.5) keeps tight hand-picked corners from looping or
 * forming a cusp, which plain uniform Catmull-Rom does when segment lengths vary.
 */
function splineAt(p0, p1, p2, p3, t) {
  const alpha = 0.5;
  const knot = (a, b) => Math.max(1e-4, Math.hypot(b.x - a.x, b.y - a.y) ** alpha);
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const tt = t1 + (t2 - t1) * t;

  const a1 = lerpPoint(p0, p1, (tt - t0) / (t1 - t0));
  const a2 = lerpPoint(p1, p2, (tt - t1) / (t2 - t1));
  const a3 = lerpPoint(p2, p3, (tt - t2) / (t3 - t2));
  const b1 = lerpPoint(a1, a2, (tt - t0) / (t2 - t0));
  const b2 = lerpPoint(a2, a3, (tt - t1) / (t3 - t1));
  return lerpPoint(b1, b2, (tt - t1) / (t2 - t1));
}

/** A short-angle helper: turns any angle into -PI..PI for steering comparisons. */
export function wrapAngle(angle) {
  let value = angle % TAU;
  if (value > Math.PI) value -= TAU;
  if (value < -Math.PI) value += TAU;
  return value;
}

/**
 * Build the circuit. `samples` is the closed polyline (the first point is not repeated); `cum[i]`
 * is the distance along the track to sample i and `total` is the lap length.
 */
export function createTrack() {
  const count = POINTS.length;
  const samples = [];
  const cum = [];

  for (let index = 0; index < count; index += 1) {
    const p0 = POINTS[(index - 1 + count) % count];
    const p1 = POINTS[index];
    const p2 = POINTS[(index + 1) % count];
    const p3 = POINTS[(index + 2) % count];
    // About one sample every four world units: dense enough to look smooth and to make the
    // nearest-sample lookup accurate without a very large table.
    const steps = Math.max(10, Math.ceil(distance(p1, p2) / 4));
    for (let step = 0; step < steps; step += 1) {
      const point = splineAt(p0, p1, p2, p3, step / steps);
      if (samples.length > 0) cum.push(cum[cum.length - 1] + distance(samples[samples.length - 1], point));
      else cum.push(0);
      samples.push(point);
    }
  }

  const n = samples.length;
  const total = cum[n - 1] + distance(samples[n - 1], samples[0]);

  function pointAt(distanceAlong) {
    let d = distanceAlong % total;
    if (d < 0) d += total;
    // Binary search for the sample whose cumulative length brackets d.
    let low = 0;
    let high = n - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (cum[mid] <= d) low = mid;
      else high = mid - 1;
    }
    const next = (low + 1) % n;
    const span = (next === 0 ? total : cum[next]) - cum[low];
    const t = span > 0 ? (d - cum[low]) / span : 0;
    const a = samples[low];
    const b = samples[next];
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      heading: Math.atan2(b.y - a.y, b.x - a.x),
      index: low,
    };
  }

  /** A point at `distanceAlong`, shifted `lateral` units to the left of the direction of travel. */
  function offsetAt(distanceAlong, lateral) {
    const point = pointAt(distanceAlong);
    return {
      x: point.x - Math.sin(point.heading) * lateral,
      y: point.y + Math.cos(point.heading) * lateral,
      heading: point.heading,
    };
  }

  function distanceFromIndex(index) {
    return cum[index];
  }

  function headingAt(index) {
    const next = (index + 1) % n;
    return Math.atan2(samples[next].y - samples[index].y, samples[next].x - samples[index].x);
  }

  /**
   * The polyline sample nearest to (x, y). `hint` is the previous index: searching a small
   * window around it is enough at racing speed, and it keeps two nearby parts of the circuit
   * from stealing each other's progress. If the hint is lost the search falls back to all samples.
   */
  function nearest(x, y, hint) {
    let bestIndex = 0;
    let bestSquared = Infinity;
    let start = 0;
    let end = n - 1;
    if (hint >= 0 && hint < n) {
      start = hint - 55;
      end = hint + 55;
    }
    for (let step = start; step <= end; step += 1) {
      const index = ((step % n) + n) % n;
      const dx = samples[index].x - x;
      const dy = samples[index].y - y;
      const squared = dx * dx + dy * dy;
      if (squared < bestSquared) {
        bestSquared = squared;
        bestIndex = index;
      }
    }
    // A big jump (a reset, a hard push, a spin across the grass) may be outside the window.
    if (bestSquared > 260 * 260) {
      for (let index = 0; index < n; index += 1) {
        const dx = samples[index].x - x;
        const dy = samples[index].y - y;
        const squared = dx * dx + dy * dy;
        if (squared < bestSquared) {
          bestSquared = squared;
          bestIndex = index;
        }
      }
    }
    const point = samples[bestIndex];
    const angle = headingAt(bestIndex);
    const lateral = (x - point.x) * -Math.sin(angle) + (y - point.y) * Math.cos(angle);
    return {
      index: bestIndex,
      progress: cum[bestIndex],
      distance: Math.sqrt(bestSquared),
      lateral,
      heading: angle,
    };
  }

  /** How sharply the line bends between two distances, in radians: AI uses it to slow for corners. */
  function bendBetween(fromDistance, toDistance) {
    const a = pointAt(fromDistance).heading;
    const b = pointAt(toDistance).heading;
    return Math.abs(wrapAngle(b - a));
  }

  return {
    points: POINTS,
    samples,
    cum,
    count: n,
    total,
    pointAt,
    offsetAt,
    distanceFromIndex,
    headingAt,
    nearest,
    bendBetween,
  };
}
