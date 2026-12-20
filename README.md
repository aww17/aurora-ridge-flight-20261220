# Aurora Ridge — Dawn Rescue Flight

[![make.fun competition](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/aww17/aurora-ridge-flight-20261220/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/aww17/aurora-ridge-flight-20261220/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

A chase-view flight game over a dawn mountain valley, built for the
[make.fun best flight game competition](https://make.fun/c/best-flight-game-20261220-1200).

Thread the aurora rings along the river, drop supplies to Kestrel village
with a predicted-impact marker, mind fuel, crosswind gusts and the stall,
then land north on runway 36. Three sorties: Dawn Rings, Rescue Drop and
Storm Landing. Lit instruments throughout — compass tape, speed and
altitude tapes, artificial horizon, throttle/fuel/hull bars, gear lamps,
wind readout and a valley minimap. All sound is synthesised in the browser;
the game is static files with no network requests.

## Play

Serve `game/` with any static HTTP server and open it in a desktop browser,
or run `node serve.ts` and open http://localhost:8080.

- A / D or ← → — bank and turn
- ↑ / ↓ — climb / descend
- W / S — throttle · Shift — boost · B — air brake
- G — landing gear · Space — drop supply crate
- Mouse held — steer · C — chase/cockpit camera · P — pause · M — sound

## Layout

- `game/` — the playable game (`index.html` plus ES modules in `game/src/`)
- `screenshots/` — renders of the game's own code
- `main.ts` — hands the entry in, writing the dossier with `vendor/makefun-game.ts`

MIT licensed. Original idea, art, names and sound.
