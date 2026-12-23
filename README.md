# BotArena — a replayable duel arena for autonomous bots

![repo](https://img.shields.io/badge/iamsettt1-botarena--duel--arena-blue)
![version](https://img.shields.io/badge/botarena--duel--arena-v1.0.0-green)
![license](https://img.shields.io/badge/botarena--duel--arena-MIT-orange)

Repository: https://github.com/iamsettt1/botarena-duel-arena · Version: v1.0.0

Two autonomous bots duel over 30 sealed-bid orders. Every match is fully
deterministic: the same seed and the same two bots always produce the identical
log, identified by a short hash shown on screen.

## Rules

- 30 orders per sequence; each order has size 1–5 (capacity) and a ceiling of 8–28 points.
- Each bot starts each playing with 24 capacity. Cost is 3 points per capacity unit.
- Both bots see the order's size and ceiling and their own remaining capacity, then
  submit a hidden integer bid, or pass.
- A bid is valid iff `cost < bid <= ceiling` and the bot's capacity covers the size.
- The lowest valid bid wins; equal valid bids go to Seat A (left, shown in the UI).
  No valid bid: nobody wins the order.
- The winner spends capacity equal to the size and earns `bid - cost` profit.
- The same 30 orders are played twice, with seats swapped. Higher total wins; equal is a draw.

## How to open

No build step, no dependencies, no network. Either open `game/index.html` in a
browser, or serve it locally:

```sh
node serve.ts        # then open http://localhost:8080
```

Screens: **Arena** (live duel, play/pause/step forward/back), **Replay** (step a
match from its seed, with a why-won/lost explanation per order and the seed + log
hash in large type), **Leaderboard** (round-robin: every pair duels twice, once
with each bot starting in Seat A; W/D/L, 3/1 league points, average score),
**Compare** (version X vs version Y against the same 3 opponents on the same
seeds, with score diff and the orders whose outcome changed), and **Developer**
(bot interface plus JSON duel-log export/import).

Screenshot states: `?shot=arena|replay|leaderboard|compare&seed=7`.

## Bot interface

A bot is a plain object created with `defineBot` from `game/src/bot-interface.js`.
Its `bid(state)` receives the visible state and returns an integer bid, or
`null` to pass:

```js
import { defineBot } from "./bot-interface.js";

export const myBot = defineBot({
  id: "my-bot", name: "MyBot",
  tagline: "bids cost + 2 when it fits",
  bid(state) {           // state: orderIndex, ordersLeft, leg, seat, size,
                         // ceiling, cost, capacity, ownScore,
                         // opponentScore, random (seeded, deterministic)
    if (state.capacity < state.size) return null; // pass
    const bid = state.cost + 2;
    return bid <= state.ceiling ? bid : null;
  }
});
```

## Add a bot

1. Write your bot with `defineBot` in `game/src/reference-bots.js` (or a new
   module under `game/src/`).
2. Add it to the `REFERENCE_BOTS` array — it immediately appears in the Arena,
   Replay and Leaderboard.
3. Keep it deterministic: use `state.random()` (seeded by the engine) instead of
   any unseeded randomness or clock, so duels stay replayable from their seed.

Built-in bots: **Sprint** (low bids, high volume), **Marge** (margin hunter),
**Taktik** (adapts to capacity vs orders left; v2 in Compare), **Zufall-fix**
(seeded random), **Dichte** (profit-per-capacity density), **Endspurt**
(endgame sniper).

## Duel-log export / import

On the Developer screen, Export produces the full duel log as JSON
(`botarena-duel-log/1`: seed, bot ids, orders, both legs with every bid, totals,
hash). Import recomputes the hash and replays the duel from seed + bot ids;
both must match before the log is loaded into Replay.

## Layout

- `game/index.html` + `game/src/*.js` — the app (ES modules, browser stdlib only)
  - `bot-interface.js` — `defineBot`, bid validation
  - `sealed-bid-engine.js` — seeded PRNG, order generation, duel runner, log hash
  - `reference-bots.js` — the six built-in bots (+ Taktik v2)
  - `duel-log-export-import.js` — JSON export/import with hash verification
  - `leaderboard-round-robin.js`, `version-comparison.js`, `replay.js`, `app.js`
- `main.ts` — Node 22 stdlib entrypoint: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `serve.ts` — tiny local static server; `shots.json` — screenshot states
- `screenshots/` — 1-arena, 2-replay, 3-leaderboard, 4-compare (1280×800)

Built for make.fun (referral code: 9j3w1sg2). MIT licensed — see `LICENSE`.
