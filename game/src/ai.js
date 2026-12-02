// ai.js — the rival drivers. Each AI car steers toward a point ahead on the
// centreline, brakes for corners, and runs its own racing line offset.
// A gentle rubber-band keeps the field close for a whole race: a car that
// falls behind gets a little extra pace, a car pulling away loses a little.

import { centreline, curvatureAhead, pointAhead, progressOf, ROAD_HALF_WIDTH } from './track.js';

// One AI driver per rival car. `skill` scales top speed and braking nerve;
// `line` is the lateral offset from the centreline the car prefers.
export function makeDriver(car, skill, line) {
  return { car, skill, line, targetSpeed: 0 };
}

// Steer toward a point: the signed angle between the car's heading and the
// direction to the target, clamped to full lock.
function steerToward(car, tx, ty) {
  const desired = Math.atan2(ty - car.y, tx - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return Math.max(-1, Math.min(1, diff * 2.2));
}

// One AI decision step. Returns {throttle, brake, steer} for stepCar.
export function driveAI(driver, dt, leaderProgress, trackLength) {
  const car = driver.car;
  const def = car.def;

  // Look ahead: further when fast, closer when slow.
  const look = 90 + car.speed * 0.35;
  const target = pointAhead(car.sample, look);
  const tx = target.x + Math.cos(target.angle + Math.PI / 2) * driver.line;
  const ty = target.y + Math.sin(target.angle + Math.PI / 2) * driver.line;

  // How sharp is the corner coming up? Brake early when it is tight.
  const bend = Math.abs(curvatureAhead(car.sample, 150));
  const bendFar = Math.abs(curvatureAhead(car.sample, 320));
  let cornerSpeed = def.topSpeed;
  if (bend > 0.35) cornerSpeed = def.topSpeed * 0.52;
  else if (bend > 0.2) cornerSpeed = def.topSpeed * 0.68;
  else if (bend > 0.1) cornerSpeed = def.topSpeed * 0.84;
  if (bendFar > 0.5) cornerSpeed = Math.min(cornerSpeed, def.topSpeed * 0.62);

  // Rubber-band: compare this car's race progress with the leader's.
  // Up to +/-8% pace, so the field stays close without looking fake.
  const myProgress = car.lap * trackLength + car.progress;
  const gap = leaderProgress - myProgress;
  const band = Math.max(-0.08, Math.min(0.08, gap / 4000));
  const pace = driver.skill * (1 + band);

  const targetSpeed = Math.min(cornerSpeed, def.topSpeed * pace);
  driver.targetSpeed = targetSpeed;

  const steer = steerToward(car, tx, ty);
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed * 1.06 ? 1 : 0;
  return { throttle, brake, steer };
}

// An autopilot for the player's car, used by the demo/attract mode and by the
// screenshot scenes: the same driver, at a mid-pack skill, racing its own pace
// (no rubber-band: the leader reference is its own progress).
export function driveAutopilot(car, dt, trackLength) {
  const driver = { car, skill: 0.97, line: -12, targetSpeed: 0 };
  const ownProgress = car.lap * trackLength + car.progress;
  return driveAI(driver, dt, ownProgress, trackLength);
}

// Where a car sits in the field: 1st of N, by race progress.
export function computePositions(cars, trackLength) {
  const order = [...cars].sort((a, b) => {
    const pa = a.lap * trackLength + a.progress;
    const pb = b.lap * trackLength + b.progress;
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return pb - pa;
  });
  const positions = new Map();
  order.forEach((c, i) => positions.set(c, i + 1));
  return positions;
}

// The leader's progress, for the rubber-band reference.
export function leaderProgress(cars, trackLength) {
  let best = 0;
  for (const c of cars) {
    const p = c.lap * trackLength + c.progress;
    if (p > best) best = p;
  }
  return best;
}
