// track.js — the Sirkuit Bromo circuit: its centreline, road geometry and lap logic.
// The track is a closed loop built from hand-placed control points, smoothed with
// Catmull-Rom sampling. Everything about "where am I on the track" lives here.

export const TRACK_NAME = 'Sirkuit Bromo';
export const TRACK_LENGTH_METRES = 4200;
export const ROAD_HALF_WIDTH = 58;
export const TOTAL_LAPS = 3;

// Control points of the circuit, in world coordinates. The loop runs clockwise:
// start/finish straight along the south, a hairpin up at the crater viewpoint,
// sweeping S-curves past the lake on the north side, then a fast downhill kink.
const CONTROL_POINTS = [
  [420, 1180],
  [760, 1290],
  [1180, 1300],
  [1560, 1220],
  [1900, 1060],
  [2140, 820],
  [2220, 560],
  [2060, 330],
  [1760, 210],
  [1380, 220],
  [1060, 330],
  [820, 520],
  [700, 760],
  [560, 980],
];

// How many interpolated samples each control-point segment produces.
const SAMPLES_PER_SEGMENT = 26;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed loop into a dense polyline. Each sample carries its point,
// its heading, and the distance travelled along the track up to that sample.
function buildCentreline() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      samples.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Cumulative distance and heading per sample, computed from a snapshot
  // of the raw points so no converted sample is read as a point again.
  const raw = samples.map((p) => [p[0], p[1]]);
  let dist = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const seg = Math.hypot(dx, dy);
    samples[i] = { x: a[0], y: a[1], angle: Math.atan2(dy, dx), dist, seg };
    dist += seg;
  }
  return { samples, length: dist };
}

export const centreline = buildCentreline();
export const SAMPLE_COUNT = centreline.samples.length;

// World bounds, for the camera clamp and the background.
export const WORLD = { minX: 180, minY: 60, maxX: 2480, maxY: 1560 };

// Checkpoints: fractions of a lap a car must pass, in order, before the
// start/finish line counts as a lap. Four of them, evenly spread.
export const CHECKPOINTS = [0.25, 0.5, 0.75];

// Find the nearest centreline sample to a point. A coarse grid keeps this cheap:
// the track is split into cells and each cell remembers its nearby samples.
const CELL = 240;
const grid = new Map();
function gridKey(cx, cy) {
  return cx + ',' + cy;
}
for (let i = 0; i < SAMPLE_COUNT; i++) {
  const s = centreline.samples[i];
  const cx = Math.floor(s.x / CELL);
  const cy = Math.floor(s.y / CELL);
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const key = gridKey(cx + ox, cy + oy);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(i);
    }
  }
}

// Nearest sample index to (x, y), plus the lateral distance from the centreline.
export function nearestSample(x, y) {
  const cx = Math.floor(x / CELL);
  const cy = Math.floor(y / CELL);
  const candidates = grid.get(gridKey(cx, cy));
  let best = -1;
  let bestD2 = Infinity;
  const scan = (list) => {
    for (const i of list) {
      const s = centreline.samples[i];
      const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
  };
  if (candidates) scan(candidates);
  if (best < 0) {
    // Off the grid (should not happen inside the world); fall back to a full scan.
    for (let i = 0; i < SAMPLE_COUNT; i++) scan([i]);
  }
  return { index: best, lateral: Math.sqrt(bestD2) };
}

// Progress along the track in metres, for a sample index.
export function progressOf(index) {
  return centreline.samples[index].dist;
}

// The point on the centreline a given distance ahead of a sample, for AI lookahead.
// Walks forward accumulating segment lengths, so it works across the lap wrap.
export function pointAhead(index, metres) {
  let i = index;
  let left = metres;
  while (left > 0) {
    const seg = centreline.samples[i].seg;
    if (seg >= left) break;
    left -= seg;
    i = (i + 1) % SAMPLE_COUNT;
  }
  return centreline.samples[i];
}

// Curvature ahead: the heading change over the next stretch, for braking decisions.
export function curvatureAhead(index, metres) {
  const now = centreline.samples[index].angle;
  const ahead = pointAhead(index, metres);
  let diff = ahead.angle - now;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff;
}

// Start/finish line: the segment between sample 0 and its neighbours, drawn as
// a chequered strip across the road at the first sample.
export function startLine() {
  const s = centreline.samples[0];
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  return { x: s.x, y: s.y, angle: s.angle, nx, ny };
}
