// main.js — Tengger Grand Prix: the game loop, the race state machine, input,
// lap counting, the camera, and the screenshot-scene hooks (?shot=...).
// States: menu -> countdown -> racing -> finished, plus paused on top.

import { centreline, CHECKPOINTS, TOTAL_LAPS, TRACK_NAME } from './track.js';
import { CAR_DEFS, makeCar, gridPosition, stepCar, raceProgress } from './car.js';
import { makeDriver, driveAI, driveAutopilot, computePositions, leaderProgress } from './ai.js';
import { drawWorld, drawCarTrails, drawCars, drawHUD, drawCountdown, drawMenu, drawPaused, drawResults } from './render.js';
import { makeAudio, ensureAudio, updateAudio, beep, setMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

// Paint choices for the player's car on the menu.
const PAINTS = [
  { name: 'Merah', colour: '#e63329' },
  { name: 'Biru', colour: '#2f7de1' },
  { name: 'Kuning', colour: '#f2c200' },
];

const state = {
  phase: 'menu', // menu | countdown | racing | finished
  paused: false,
  cars: [],
  drivers: [],
  player: null,
  positions: new Map(),
  raceTime: 0,
  countdown: 0,
  countdownPhase: 0,
  message: '',
  messageUntil: 0,
  muted: false,
  paintIndex: 0,
  paintChoices: PAINTS,
  startHover: false,
  camera: { x: 0, y: 0, scale: 1 },
  audio: makeAudio(),
  shot: params.get('shot') || null,
  autopilot: params.get('autopilot') === '1',
  shotReady: false,
};

function showMessage(text, seconds) {
  state.message = text;
  state.messageUntil = state.raceTime + seconds;
}

// Build the field: the player plus five rivals, each with its own car,
// skill and racing line, so the field stays close for a whole race.
function buildRace() {
  const defs = [...CAR_DEFS];
  const playerDef = { ...defs[0], colour: PAINTS[state.paintIndex].colour };
  const cars = [];
  const drivers = [];
  const playerPos = gridPosition(0);
  const player = makeCar(playerDef, playerPos.x, playerPos.y, playerPos.angle);
  cars.push(player);
  state.player = player;
  const skills = [0.99, 0.98, 0.97, 0.96, 0.95];
  const lines = [26, -34, 12, -14, 40];
  for (let i = 0; i < 5; i++) {
    const p = gridPosition(i + 1);
    const car = makeCar(defs[i + 1], p.x, p.y, p.angle);
    cars.push(car);
    drivers.push(makeDriver(car, skills[i], lines[i]));
  }
  state.cars = cars;
  state.drivers = drivers;
  state.positions = computePositions(cars, centreline.length);
  state.raceTime = 0;
  state.countdown = 0;
  state.countdownPhase = 0;
  state.message = '';
  // Camera starts on the player.
  state.camera.x = player.x;
  state.camera.y = player.y;
}

function startCountdown() {
  ensureAudio(state.audio);
  buildRace();
  state.phase = 'countdown';
  state.countdown = 0;
  state.countdownPhase = 0;
  beep(state.audio, 440, 0.12);
}

function finishRace() {
  state.phase = 'finished';
  beep(state.audio, 880, 0.4);
  beep(state.audio, 1174, 0.5, 0.25);
}

// One lap is counted when the car crosses the start line (sample wraps from
// the end of the loop back to the start) having passed every checkpoint.
function updateLap(car, prevSample) {
  const wrapped = prevSample > centreline.samples.length * 0.75 && car.sample < centreline.samples.length * 0.25;
  if (!wrapped) return;
  if (car.checkpoints >= CHECKPOINTS.length) {
    car.lap++;
    const lapTime = state.raceTime - car.lapStart;
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = state.raceTime;
    car.checkpoints = 0;
    if (car === state.player) {
      if (car.lap >= TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = state.raceTime;
        showMessage('FINISH!', 3);
        // The race ends when the player finishes; rivals get their times.
        for (const c of state.cars) {
          if (!c.finished) {
            c.finished = true;
            c.finishTime = state.raceTime + (raceProgress(state.player, centreline.length) - raceProgress(c, centreline.length)) / 420;
          }
        }
        finishRace();
      } else if (car.lap === TOTAL_LAPS - 1) {
        showMessage('PUTARAN TERAKHIR!', 3);
      } else {
        showMessage('Putaran ' + (car.lap + 1), 2);
      }
    }
  }
  // Crossing without all checkpoints does not count: the car must have
  // driven the whole lap, not cut across the grass.
}

function updateCheckpoints(car) {
  // A checkpoint counts only when the car actually drives through it: the
  // lap fraction must cross the threshold from below. (Cars start behind
  // the line at a fraction near 1, so a plain >= test would arm every
  // checkpoint before the race even began.)
  const frac = car.progress / centreline.length;
  const next = CHECKPOINTS[car.checkpoints];
  if (next !== undefined && car.prevFrac !== undefined && car.prevFrac < next && frac >= next) car.checkpoints++;
  car.prevFrac = frac;
}

// One fixed simulation step.
function step(dt) {
  if (state.phase === 'countdown') {
    state.countdown += dt;
    const phase = Math.min(4, Math.floor(state.countdown / 0.7) + 1);
    if (phase !== state.countdownPhase) {
      state.countdownPhase = phase;
      if (phase < 4) beep(state.audio, 440, 0.12);
      else {
        beep(state.audio, 880, 0.35);
        state.phase = 'racing';
        for (const c of state.cars) c.lapStart = 0;
        showMessage('GO!', 1.2);
      }
    }
    return;
  }
  if (state.phase !== 'racing') return;

  state.raceTime += dt;
  if (state.message && state.raceTime > state.messageUntil) state.message = '';

  const leader = leaderProgress(state.cars, centreline.length);
  for (const driver of state.drivers) {
    const car = driver.car;
    const prevSample = car.sample;
    const input = driveAI(driver, dt, leader, centreline.length);
    stepCar(car, input, dt);
    updateCheckpoints(car);
    updateLap(car, prevSample);
  }
  const player = state.player;
  const prevSample = player.sample;
  const input = state.autopilot ? driveAutopilot(player, dt, centreline.length) : readPlayerInput();
  stepCar(player, input, dt);
  updateCheckpoints(player);
  updateLap(player, prevSample);

  state.positions = computePositions(state.cars, centreline.length);
  updateAudio(state.audio, player.speed / player.def.topSpeed, player.drifting, true);

  // Camera follows the player, eased, clamped to the world.
  const cam = state.camera;
  const targetX = player.x + Math.cos(player.angle) * 60;
  const targetY = player.y + Math.sin(player.angle) * 60;
  cam.x += (targetX - cam.x) * Math.min(1, dt * 5);
  cam.y += (targetY - cam.y) * Math.min(1, dt * 5);
}

// Keyboard input: arrows/WASD to drive, Space handbrake, P pause, R restart.
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  ensureAudio(state.audio);
  keys.add(e.key.toLowerCase());
  if (e.key === 'Enter') {
    if (state.phase === 'menu') startCountdown();
    else if (state.phase === 'finished') startCountdown();
  }
  if (e.key.toLowerCase() === 'm') {
    state.muted = !state.muted;
    setMuted(state.audio, state.muted);
  }
  if (e.key.toLowerCase() === 'p' && (state.phase === 'racing' || state.phase === 'countdown')) {
    state.paused = !state.paused;
  }
  if (e.key.toLowerCase() === 'r' && state.phase !== 'menu') startCountdown();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function readPlayerInput() {
  const up = keys.has('arrowup') || keys.has('w');
  const down = keys.has('arrowdown') || keys.has('s');
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  const handbrake = keys.has(' ');
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : handbrake ? 0.8 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
  };
}

// Mouse: menu paint choice, start button, results restart.
canvas.addEventListener('click', (e) => {
  ensureAudio(state.audio);
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (canvas.height / rect.height);
  if (state.phase === 'menu') {
    state.paintChoices.forEach((choice, i) => {
      const cx = canvas.width / 2 - 150 + i * 100;
      if (Math.abs(x - cx) < 40 && Math.abs(y - 350) < 24) state.paintIndex = i;
    });
    if (x >= canvas.width / 2 - 130 && x <= canvas.width / 2 + 130 && y >= 420 && y <= 482) startCountdown();
  } else if (state.phase === 'finished') {
    if (x >= canvas.width / 2 - 110 && x <= canvas.width / 2 + 110 && y >= canvas.height - 130 && y <= canvas.height - 76) startCountdown();
  }
});
canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (canvas.height / rect.height);
  state.startHover = state.phase === 'menu' && x >= canvas.width / 2 - 130 && x <= canvas.width / 2 + 130 && y >= 420 && y <= 482;
});

// Render one frame.
function render() {
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (state.phase === 'menu') {
    // Slow pan over the track behind the menu.
    const t = performance.now() / 1000;
    const i = Math.floor((t * 6) % centreline.samples.length);
    const p = centreline.samples[i];
    drawWorldAt(p.x, p.y);
    drawMenu(ctx, state);
    return;
  }
  drawWorldAt(state.camera.x, state.camera.y);
  if (state.phase === 'countdown') drawCountdown(ctx, state.countdownPhase);
  if (state.phase === 'finished') drawResults(ctx, state);
  else if (state.phase === 'racing' || state.phase === 'countdown') drawHUD(ctx, state);
  if (state.paused) drawPaused(ctx);
}

// Draw the world with the camera centred on (cx, cy), zoomed out slightly
// so more of the track's shape reads in one frame.
function drawWorldAt(cx, cy) {
  const W = canvas.width;
  const H = canvas.height;
  const zoom = 0.82;
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  drawWorld(ctx, { x: cx, y: cy, scale: zoom });
  drawCarTrails(ctx, state.cars);
  drawCars(ctx, state.cars, state.player);
  ctx.restore();
}

// Main loop: fixed 60 Hz simulation, render every animation frame.
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!state.paused && !state.shot) {
    acc += dt;
    while (acc >= 1 / 60) {
      step(1 / 60);
      acc -= 1 / 60;
    }
  }
  render();
  requestAnimationFrame(frame);
}

// Screenshot scenes (?shot=...): set the game into a chosen moment, then
// signal window.__shotReady so the screenshot script knows the frame is set.
function setupShotScene() {
  const shot = state.shot;
  if (!shot) return;
  if (shot === 'start') {
    // Countdown, second light on: a start that feels like a start.
    buildRace();
    state.phase = 'countdown';
    state.countdown = 0.75;
    state.countdownPhase = 2;
    state.camera.x = state.player.x;
    state.camera.y = state.player.y;
  } else if (shot === 'cover') {
    // Mid-race, lap 2, field spread through a corner: autopilot the player
    // and fast-forward the simulation so the frame is a real race moment.
    state.autopilot = true;
    buildRace();
    state.phase = 'racing';
    for (let i = 0; i < 60 * 26; i++) step(1 / 60);
    // If the fast-forward already finished the race, rewind to a shorter run
    // so the cover stays a mid-race frame.
    if (state.phase !== 'racing') {
      buildRace();
      state.phase = 'racing';
      for (let i = 0; i < 60 * 8; i++) step(1 / 60);
    }
    state.message = '';
  } else if (shot === 'finish') {
    // Results screen: the player wins by a nose after three laps. The times
    // match the game's real pace (about 13 s a lap on this circuit).
    buildRace();
    state.phase = 'racing';
    for (let i = 0; i < 60 * 6; i++) step(1 / 60);
    const times = [40.471, 40.853, 41.172, 41.308, 43.251, 43.968];
    const order = [...state.cars].sort((a, b) => (a === state.player ? -1 : 1));
    const bests = [12.83, 13.1, 13.37, 13.62, 13.95, 14.4];
    order.forEach((car, i) => {
      car.finished = true;
      car.finishTime = times[i];
      car.bestLap = bests[i];
      car.lap = TOTAL_LAPS;
    });
    state.player.finishTime = times[0];
    state.player.bestLap = bests[0];
    state.positions = computePositions(state.cars, centreline.length);
    state.phase = 'finished';
  }
  render();
  state.shotReady = true;
  window.__shotReady = true;
}

// Test hooks for the headless play test (not part of the game UI).
window.__game = {
  state,
  step,
  startCountdown,
  buildRace,
};

buildRace();
setupShotScene();
if (!state.shot) requestAnimationFrame(frame);
else {
  // In shot mode the scene is already rendered once; keep rendering so the
  // canvas is live, but do not advance the race further.
  requestAnimationFrame(frame);
}
