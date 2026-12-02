// car.js — one racing car: its physics, its drift, and how it looks.
// A car is a point with a heading and a speed. Steering turns the heading;
// the velocity follows the heading, with a slip angle when the car drifts.
// Off the asphalt the car loses grip and top speed, and throws up dust.

import { centreline, nearestSample, progressOf, ROAD_HALF_WIDTH, SAMPLE_COUNT } from './track.js';

// Pixels per second at full speed, per car class. 1 px ~= 0.55 m on this track.
const PX_TO_KMH = 0.62;

export const CAR_DEFS = [
  { id: 'garuda', name: 'Garuda GT', colour: '#e63329', dark: '#8f130c', shape: 'coupe', topSpeed: 430, accel: 300, grip: 3.1, length: 46, width: 24 },
  { id: 'komodo', name: 'Komodo', colour: '#ff7a1a', dark: '#a34d00', shape: 'longnose', topSpeed: 445, accel: 285, grip: 2.9, length: 50, width: 23 },
  { id: 'elang', name: 'Elang', colour: '#2f7de1', dark: '#17457f', shape: 'hatch', topSpeed: 420, accel: 315, grip: 3.3, length: 42, width: 25 },
  { id: 'badak', name: 'Badak', colour: '#3fae5a', dark: '#1d6b32', shape: 'pickup', topSpeed: 410, accel: 325, grip: 3.0, length: 48, width: 26 },
  { id: 'cendrawasih', name: 'Cendrawasih', colour: '#9b4dca', dark: '#5c1f86', shape: 'openwheel', topSpeed: 455, accel: 275, grip: 2.7, length: 52, width: 26 },
  { id: 'harimau', name: 'Harimau', colour: '#f2c200', dark: '#8a6d00', shape: 'compact', topSpeed: 415, accel: 310, grip: 3.4, length: 40, width: 24 },
];

export function makeCar(def, x, y, angle) {
  return {
    def,
    name: def.name,
    x, y,
    angle,
    speed: 0,
    // Slip angle: the difference between where the car points and where it
    // travels. Hard steering at speed builds slip; slip scrubs speed and
    // leaves skid marks. That is the drift.
    slip: 0,
    drifting: false,
    offTrack: false,
    sample: 0,
    lateral: 0,
    progress: 0,
    lap: 0,
    checkpoints: 0,
    finished: false,
    finishTime: null,
    bestLap: null,
    lapStart: 0,
    // Skid marks the car leaves behind: {x, y, angle, life} per rear wheel.
    skids: [],
    dust: [],
  };
}

// Place a car on the grid: staggered behind the start line, two abreast.
export function gridPosition(slot) {
  const s = centreline.samples[0];
  const back = 70 + Math.floor(slot / 2) * 62;
  const side = slot % 2 === 0 ? -30 : 30;
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  const bx = Math.cos(s.angle);
  const by = Math.sin(s.angle);
  return {
    x: s.x - bx * back + nx * side,
    y: s.y - by * back + ny * side,
    angle: s.angle,
  };
}

// One physics step. Input: {throttle 0..1, brake 0..1, steer -1..1}.
// Returns nothing; the car object is updated in place.
export function stepCar(car, input, dt) {
  const def = car.def;
  const onRoad = car.lateral <= ROAD_HALF_WIDTH;
  car.offTrack = !onRoad;
  car.steerVisual = input.steer;

  const top = onRoad ? def.topSpeed : def.topSpeed * 0.42;
  const accel = onRoad ? def.accel : def.accel * 0.5;

  if (input.throttle > 0) car.speed += accel * input.throttle * dt;
  if (input.brake > 0) car.speed -= (input.brake > 0.5 ? 620 : 260) * input.brake * dt;
  // Rolling drag and a little aero drag so speed settles at the top.
  car.speed -= car.speed * 0.12 * dt;
  car.speed -= (car.speed * Math.abs(car.speed) / (top * top)) * 90 * dt;
  if (car.speed < 0) car.speed = 0;
  if (car.speed > top * 1.02) car.speed = top * 1.02;

  // Steering: sharper at low speed, gentler at full speed, weaker off-road.
  const steerAuthority = def.grip * (0.55 + 0.45 * (1 - car.speed / def.topSpeed));
  const gripFactor = onRoad ? 1 : 0.45;
  car.angle += input.steer * steerAuthority * gripFactor * dt * (car.speed > 4 ? 1 : car.speed / 4);

  // Drift: steering hard while fast builds slip; slip points the velocity
  // away from the heading and scrubs speed. Ease off the wheel to recover.
  const steerHard = Math.abs(input.steer) > 0.72 && car.speed > def.topSpeed * 0.55;
  const targetSlip = steerHard ? input.steer * 0.42 : 0;
  car.slip += (targetSlip - car.slip) * Math.min(1, dt * (steerHard ? 5 : 2.2));
  car.drifting = Math.abs(car.slip) > 0.16 && car.speed > 200;
  if (car.drifting) car.speed -= car.speed * 0.22 * dt;

  const travelAngle = car.angle + car.slip;
  car.x += Math.cos(travelAngle) * car.speed * dt;
  car.y += Math.sin(travelAngle) * car.speed * dt;

  // Skid marks from the rear wheels while drifting; dust while off-road.
  if (car.drifting && onRoad) {
    const bx = Math.cos(car.angle);
    const by = Math.sin(car.angle);
    const nx = -by;
    const ny = bx;
    const rear = def.length * 0.32;
    car.skids.push({ x: car.x - bx * rear + nx * 9, y: car.y - by * rear + ny * 9, angle: car.angle, life: 1 });
    car.skids.push({ x: car.x - bx * rear - nx * 9, y: car.y - by * rear - ny * 9, angle: car.angle, life: 1 });
    if (car.skids.length > 240) car.skids.splice(0, car.skids.length - 240);
  }
  if (!onRoad && car.speed > 60) {
    car.dust.push({ x: car.x, y: car.y, life: 1, size: 5 + Math.random() * 7 });
    if (car.dust.length > 60) car.dust.shift();
  }
  for (const s of car.skids) s.life -= dt * 0.25;
  car.skids = car.skids.filter((s) => s.life > 0);
  for (const d of car.dust) d.life -= dt * 1.4;
  car.dust = car.dust.filter((d) => d.life > 0);

  // Where the car is on the track, for laps, positions and the AI.
  const near = nearestSample(car.x, car.y);
  car.sample = near.index;
  car.lateral = near.lateral;
  car.progress = progressOf(near.index);
}

export function speedKmh(car) {
  return Math.round(car.speed * PX_TO_KMH);
}

// Overall race progress: laps completed plus distance along the current lap.
export function raceProgress(car, trackLength) {
  return car.lap * trackLength + car.progress;
}

// Draw one car, top-down, with its own silhouette. The canvas is already
// translated to the car's position and rotated to its heading.
export function drawCar(ctx, car) {
  const def = car.def;
  const L = def.length;
  const W = def.width;
  const halfL = L / 2;
  const halfW = W / 2;

  ctx.save();
  // Soft shadow under the car.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 4, halfL + 2, halfW + 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tyres: four dark blocks, turned with the front wheels when steering.
  ctx.fillStyle = '#161616';
  const tyre = (tx, ty, turn) => {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(turn);
    ctx.fillRect(-7, -4, 14, 8);
    ctx.restore();
  };
  const frontTurn = (car.steerVisual || 0) * 0.35;
  tyre(halfL * 0.55, -halfW - 1, frontTurn);
  tyre(halfL * 0.55, halfW + 1, frontTurn);
  tyre(-halfL * 0.55, -halfW - 1, 0);
  tyre(-halfL * 0.55, halfW + 1, 0);

  // Body silhouette, one per shape. All are original drawings.
  ctx.fillStyle = def.colour;
  ctx.strokeStyle = def.dark;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (def.shape === 'coupe') {
    // Sleek coupe: pointed nose, tapered tail, rear spoiler.
    ctx.moveTo(halfL, 0);
    ctx.quadraticCurveTo(halfL * 0.7, -halfW, halfL * 0.1, -halfW * 0.92);
    ctx.lineTo(-halfL * 0.75, -halfW * 0.85);
    ctx.quadraticCurveTo(-halfL, -halfW * 0.6, -halfL, 0);
    ctx.quadraticCurveTo(-halfL, halfW * 0.6, -halfL * 0.75, halfW * 0.85);
    ctx.lineTo(halfL * 0.1, halfW * 0.92);
    ctx.quadraticCurveTo(halfL * 0.7, halfW, halfL, 0);
  } else if (def.shape === 'longnose') {
    // Long-nose GT: stretched bonnet, slim cabin.
    ctx.moveTo(halfL, 0);
    ctx.lineTo(halfL * 0.55, -halfW * 0.8);
    ctx.lineTo(-halfL * 0.2, -halfW * 0.9);
    ctx.lineTo(-halfL * 0.85, -halfW * 0.7);
    ctx.lineTo(-halfL, 0);
    ctx.lineTo(-halfL * 0.85, halfW * 0.7);
    ctx.lineTo(-halfL * 0.2, halfW * 0.9);
    ctx.lineTo(halfL * 0.55, halfW * 0.8);
  } else if (def.shape === 'hatch') {
    // Hatchback: short, upright, chopped tail.
    ctx.moveTo(halfL * 0.8, -halfW * 0.7);
    ctx.quadraticCurveTo(halfL, -halfW * 0.4, halfL, 0);
    ctx.quadraticCurveTo(halfL, halfW * 0.4, halfL * 0.8, halfW * 0.7);
    ctx.lineTo(-halfL * 0.85, halfW * 0.95);
    ctx.lineTo(-halfL, 0);
    ctx.lineTo(-halfL * 0.85, -halfW * 0.95);
  } else if (def.shape === 'pickup') {
    // Pickup: cab up front, open bed at the back.
    ctx.moveTo(halfL, -halfW * 0.75);
    ctx.lineTo(halfL * 0.35, -halfW);
    ctx.lineTo(-halfL * 0.15, -halfW);
    ctx.lineTo(-halfL * 0.15, -halfW * 0.7);
    ctx.lineTo(-halfL, -halfW * 0.7);
    ctx.lineTo(-halfL, halfW * 0.7);
    ctx.lineTo(-halfL * 0.15, halfW * 0.7);
    ctx.lineTo(-halfL * 0.15, halfW);
    ctx.lineTo(halfL * 0.35, halfW);
    ctx.lineTo(halfL, halfW * 0.75);
    ctx.closePath();
  } else if (def.shape === 'openwheel') {
    // Open-wheeler: narrow spine, wide front and rear wings, exposed wheels.
    ctx.moveTo(halfL, 0);
    ctx.lineTo(halfL * 0.6, -halfW * 0.45);
    ctx.lineTo(-halfL * 0.5, -halfW * 0.45);
    ctx.lineTo(-halfL * 0.85, -halfW * 0.3);
    ctx.lineTo(-halfL, 0);
    ctx.lineTo(-halfL * 0.85, halfW * 0.3);
    ctx.lineTo(-halfL * 0.5, halfW * 0.45);
    ctx.lineTo(halfL * 0.6, halfW * 0.45);
  } else {
    // Compact: small, rounded, upright.
    ctx.moveTo(halfL * 0.75, 0);
    ctx.quadraticCurveTo(halfL * 0.6, -halfW, halfL * 0.1, -halfW);
    ctx.lineTo(-halfL * 0.7, -halfW * 0.9);
    ctx.quadraticCurveTo(-halfL, -halfW * 0.7, -halfL, 0);
    ctx.quadraticCurveTo(-halfL, halfW * 0.7, -halfL * 0.7, halfW * 0.9);
    ctx.lineTo(halfL * 0.1, halfW);
    ctx.quadraticCurveTo(halfL * 0.6, halfW, halfL * 0.75, 0);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cabin / cockpit, darker glass.
  ctx.fillStyle = 'rgba(20,28,38,0.85)';
  ctx.beginPath();
  if (def.shape === 'openwheel') {
    ctx.ellipse(halfL * 0.05, 0, 9, 6, 0, 0, Math.PI * 2);
  } else if (def.shape === 'pickup') {
    ctx.fillRect(halfL * 0.05, -halfW * 0.62, halfL * 0.42, halfW * 1.24);
  } else {
    ctx.ellipse(-halfL * 0.05, 0, halfL * 0.34, halfW * 0.62, 0, 0, Math.PI * 2);
  }
  ctx.fill();

  // Racing stripe down the middle, so cars read at a glance.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-halfL * 0.15, -2.5, halfL * 0.9, 5);
  // Rear wing / spoiler for the coupe and the open-wheeler.
  if (def.shape === 'coupe' || def.shape === 'openwheel' || def.shape === 'longnose') {
    ctx.fillStyle = def.dark;
    ctx.fillRect(-halfL - 2, -halfW * 0.95, 5, halfW * 1.9);
  }
  // Headlight dots at the nose.
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(halfL - 4, -halfW * 0.55, 3, 4);
  ctx.fillRect(halfL - 4, halfW * 0.55 - 4, 3, 4);

  ctx.restore();
}
