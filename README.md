# Garuda Mail Run: Dawn Airmail Over the Archipelago

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/abdulkemal76-tech/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/abdulkemal76-tech/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

A flight game made for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261126-0057).

You are a 1936 airmail pilot flying a vintage mail plane island-hopping
across Indonesia at dawn. Pick up airmail sacks, deliver them to short island
strips — Krakatau, Bromo, Raja Ampat — before the monsoon closes in.

## What makes it different

- **Wind + weight-and-balance:** the mail load shifts the plane's centre of
  gravity. Heavy parcels make her nose-heavy and sluggish; a light load makes
  her twitchy. Short-field landings must be flown at the right speed with the
  right load.
- **Fuel and monsoon planning:** choose which islands to serve before the
  monsoon cells close in; the cells push the plane around.
- **A dawn that changes:** the sky brightens as the sun rises over the
  archipelago; soft landings score, hard ones break the old girl.

## How to play

Serve `game/` with any static server and open `game/index.html` in desktop
Chrome. No network requests, no build step, sounds via WebAudio only.

- `W` / `S` — throttle up / down
- Arrow keys or mouse — steer
- `F` — flaps, `P` — pause, `Enter` — start, `R` — fly again
- Deliver all five sacks before the monsoon closes in. Land gently: a sink
  rate past the limit ends the day.

## Layout

- `main.ts` — hands the game in (copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json`)
- `game/` — the playable game, plain static files
- `screenshots/` — real renders of the game's own code
- `vendor/makefun-game.ts` — the kit's library, unchanged
