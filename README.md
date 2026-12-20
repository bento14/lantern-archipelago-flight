# Lantern Archipelago — Festival Air-Mail

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/bento14/lantern-archipelago-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/bento14/lantern-archipelago-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

An original browser flight game entered in the make.fun flight-game bounty.
You pilot the festival mail plane — saffron fuselage, teal wings, lit lantern
pods under each wing — around an island archipelago with a harbour town, a
striped lighthouse sweeping its beam, a smoking volcano, palm cays and one
runway: 36.

## Sorties

- **Dawn Lantern Run** — first light, a gentle sea breeze, six gold rings.
- **Monsoon Parcel** — rain squalls, gusting crosswind drift, less fuel.
- **Midnight Festival Post** — stars, lit windows, lanterns on the water,
  landing by edge lights and the PAPI.

Thread every gold ring (the dashed inner guide pays a clean-centre combo),
watch throttle, stall speed, fuel, thermals and hull, then return, land on
runway 36 and brake to a stop for a graded landing and an itemised ledger.

## Play

Serve `game/` from any static HTTP server and open `index.html` in desktop
Chrome. No build step, no network requests, no external assets: terrain,
aircraft, instruments and sound are all drawn and synthesised by the code.

Controls: W/S throttle, arrow keys pitch, A/D bank, G gear, F flaps,
B or Space brake, C chase/cockpit camera, M mouse-steer, P pause, R restart.
Choose a sortie with 1/2/3 or a click, press ENTER to roll, rotate at 65 kt.

## Layout

- `game/index.html` plus `game/src/` modules with one job each: `config`
  (sorties and constants), `world` (archipelago), `state`, `input`,
  `physics` (fixed-timestep flight model), `render` (pseudo-3D canvas),
  `hud` (tapes, compass, chart, debrief), `audio` (synthesised sound),
  `main` (loop and state machine).
- `main.ts` — Node 22 hand-in program; copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json` via the kit's
  `vendor/makefun-game.ts`, unchanged.
- `screenshots/` — four real gameplay renders: dawn ring, monsoon ring,
  midnight cockpit, final approach.

MIT licensed.
