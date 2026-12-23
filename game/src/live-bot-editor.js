// Live bot editor: build a bot from safe numeric parameters —
// no user code is ever executed. buildCustomBot(params) returns a normal defineBot() bot, so an
// edited bot duels through the exact same sealed-bid engine as the built-ins.
//   margin            profit points the bot wants above cost (1..12)
//   minCeilingRatio   only bid when ceiling >= cost * ratio (1.0..2.5)
//   endgameAggression in the last 10 orders, margin and ratio demands drop
//                     by this much (0..10): spend capacity or lose it
import { defineBot } from "./bot-interface.js";
import { runSealedBidDuel } from "./sealed-bid-engine.js";

export const LIVE_EDITOR_DEFAULTS = Object.freeze({
  margin: 3, minCeilingRatio: 1.4, endgameAggression: 2, opponentId: "taktik",
});

export function clampEditorParams(params) {
  const num = (v, lo, hi, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
  };
  return {
    margin: Math.round(num(params.margin, 1, 12, LIVE_EDITOR_DEFAULTS.margin)),
    minCeilingRatio: Math.round(num(params.minCeilingRatio, 1, 2.5, LIVE_EDITOR_DEFAULTS.minCeilingRatio) * 10) / 10,
    endgameAggression: Math.round(num(params.endgameAggression, 0, 10, LIVE_EDITOR_DEFAULTS.endgameAggression)),
  };
}

export function buildCustomBot(rawParams) {
  const p = clampEditorParams(rawParams);
  return defineBot({
    id: "custom-editor-bot",
    name: "YourBot",
    color: "#ffffff",
    tagline: `live-edited: margin +${p.margin}, ceiling ≥ ${p.minCeilingRatio}×cost, endgame −${p.endgameAggression}`,
    bid(state) {
      if (state.capacity < state.size || state.ceiling <= state.cost) return null;
      const endgame = state.ordersLeft <= 10;
      const wantedMargin = endgame ? Math.max(1, p.margin - p.endgameAggression) : p.margin;
      const wantedRatio = endgame
        ? Math.max(1, p.minCeilingRatio - p.endgameAggression * 0.1)
        : p.minCeilingRatio;
      if (state.ceiling < state.cost * wantedRatio) return null; // order too poor
      const bid = state.cost + wantedMargin;
      return bid <= state.ceiling ? bid : null;
    },
  });
}

// Duel the edited bot against a chosen built-in on the current seed.
export function runLiveBotEditorDuel(rawParams, opponentBot, seed) {
  const customBot = buildCustomBot(rawParams);
  const log = runSealedBidDuel(seed, customBot, opponentBot);
  const customScore = log.totals[customBot.id];
  const opponentScore = log.totals[opponentBot.id];
  return {
    customBot, opponentBot, log, customScore, opponentScore,
    verdict: customScore > opponentScore ? "YourBot WINS"
      : customScore < opponentScore ? `${opponentBot.name} wins` : "DRAW",
  };
}
