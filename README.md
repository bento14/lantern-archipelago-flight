# Lantern Archipelago — Festival Air-Mail

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/bento14/lantern-archipelago-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/bento14/lantern-archipelago-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

An original flight game for the [make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261220-1200).
You fly the festival air-mail plane — saffron spine, teal wings, glowing
lantern pods — over an island archipelago with a harbour town, a striped
lighthouse, a smoking volcano and one honest runway: 36.

Three sorties: **Dawn Lantern Run** in first light, **Monsoon Parcel**
through rain squalls and gusting crosswind, and **Midnight Festival Post**
under stars with the town lit below. Thread every gold sky-ring (the
dashed inner guide pays a clean-centre combo), mind throttle, stall,
fuel, thermals and hull, then land on runway 36 and brake to a stop for
a graded debrief and an itemised score ledger.

## Play

Serve `game/` with any static HTTP server and open `index.html` in
desktop Chrome. No network requests, no build step, no assets — every
pixel and sound is drawn and synthesised by the game's own code.

Controls: W/S throttle · ↑/↓ pitch · A/D bank · G gear · F flaps ·
B/Space brake · C chase/cockpit camera · M mouse-steer · P pause ·
R restart. Pick a sortie with 1/2/3 (or click its card), press ENTER
to roll, rotate at 65 knots.

## Layout

- `game/` — the playable game (`index.html` + `src/*.js`, one job per
  file: config, world, state, input, physics, render, hud, audio, main)
- `main.ts` — Node 22 hand-in program; copies `game/` and
  `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
  `dossier.json` via the kit's `vendor/makefun-game.ts`, unchanged
- `screenshots/` — real renders of the game in a browser, all gameplay:
  dawn ring, monsoon ring, midnight cockpit on final, dawn final approach

MIT licensed.
