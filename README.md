# Tengger Grand Prix

[![best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/blue-tama/tengger-grand-prix/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/blue-tama/tengger-grand-prix/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A complete 2D top-down racing game that runs offline in a desktop browser from
static files — no build step, no network requests. Race three laps around
**Sirkuit Bromo**, a 4.2 km circuit that loops past the Kawah Bromo crater
viewpoint and the shores of Danau Ranu, against five rival drivers who each
drive a different car with its own pace, grip and racing line.

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and open
http://localhost:8080). Pick a paint colour, click **MULAI BALAPAN** or press
Enter, wait for the lights, and go.

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake |
| ← → / A D | Steer |
| Space | Handbrake (kick the tail out into a drift) |
| M | Sound on/off |
| P | Pause |
| R | Restart the race |

Everything is also clickable with the mouse: the paint choice, the start
button, and the race-again button on the results screen.

## The race

- **3 laps** of Sirkuit Bromo against five rivals: Komodo, Elang, Badak,
  Cendrawasih and Harimau. Each car is drawn with its own silhouette — a
  long-nose GT, a hatchback, a pickup, an open-wheeler, a compact — and each
  has its own top speed, acceleration and grip.
- **Corners reward braking early.** The hairpin at the crater and the
  S-curves by the lake punish late braking; the AI brakes for them too, and a
  gentle rubber-band keeps the field close for the whole race instead of
  letting anyone run away with it.
- **Off the asphalt you are slow.** Run wide onto the grass and the car loses
  grip and top speed and throws up dust. Cut a corner and the lap does not
  count — checkpoints around the circuit must all be passed before the
  start/finish line registers a lap.
- **Drift with feel.** Steer hard at speed and the tail steps out: the car
  slides, scrubs speed, leaves skid marks and plays a tyre-scrape sound. Ease
  off the wheel to catch it.
- **A start that feels like a start.** Three red lights, then green, with
  beeps — jump it and you are still standing still while the field goes.
- **HUD off the road.** Lap counter, position, race time and best lap sit in
  a panel top-left; a big speed readout with a speed bar top-right; a live
  minimap bottom-right. A chequered flag and a results table with every
  driver's total and best lap end the race.

Sound is synthesised live with WebAudio oscillators (engine hum that follows
your speed, tyre scrape, countdown beeps) — no audio files, and the game
plays fully muted if the browser has no audio.

## The cars

| Car | Shape | Character |
| --- | --- | --- |
| Garuda GT (you) | sleek coupe | balanced all-rounder |
| Komodo | long-nose GT | fastest in a straight line, lazier in corners |
| Elang | hatchback | sharpest turn-in, lower top speed |
| Badak | pickup | strong acceleration, wide and steady |
| Cendrawasih | open-wheeler | highest top speed, least grip |
| Harimau | compact | grippy and nimble, mid-pack pace |

## Structure

```
main.ts            entry program: copies game/ + screenshots/ to /output,
                   writes /output/dossier.json (Node stdlib only)
serve.ts           tiny static server for local play
game/
  index.html       page + styles, loads the game
  src/
    track.js       the Sirkuit Bromo circuit: centreline, checkpoints, laps
    car.js         car physics, drift, off-track slowdown, car silhouettes
    ai.js          rival drivers, braking, rubber-band, positions
    render.js      track/scenery, HUD, countdown, menus, results, minimap
    audio.js       WebAudio engine, skid and beep synthesis
    main.js        game loop, race states, input, camera, shot scenes
screenshots/      real renders of the game running in a browser
vendor/
  makefun-game.ts  make.fun dossier library, copied unchanged from the kit
```

## Credits

Original game, art, track and sounds — made from scratch for the
best-racing-game-20261202-2000 bounty. No commercial game's names, art,
music or tracks are used. Licensed MIT.
