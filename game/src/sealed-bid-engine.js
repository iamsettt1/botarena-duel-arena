// Sealed-bid duel engine: 30 orders, played twice with seats swapped.
// Pure and deterministic — seeded PRNG only, no unseeded randomness, no clock.
import { normalizeBid, explainBidValidity } from "./bot-interface.js";

export const RULES = Object.freeze({
  ordersPerSequence: 30, capacityPerPlaying: 24, costPerUnit: 3,
  sizeMin: 1, sizeMax: 5, ceilingMin: 8, ceilingMax: 28,
  tieSeat: "A", // equal valid bids: Seat A (left) wins — shown in the UI
});

export function hashSeedText(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function seededRandom(seedText) {
  let a = hashSeedText(seedText) || 1;
  return function nextRandom() { // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrderSequence(seed) {
  const rnd = seededRandom(`orders:${seed}`);
  return Array.from({ length: RULES.ordersPerSequence }, (_, i) => ({
    index: i + 1,
    size: RULES.sizeMin + Math.floor(rnd() * 5),
    ceiling: RULES.ceilingMin + Math.floor(rnd() * 21),
  }));
}

export function shortLogHash(canonicalText) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < canonicalText.length; i++) {
    const ch = canonicalText.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

function visibleState(order, leg, seat, capacity, ownScore, opponentScore, random) {
  return {
    orderIndex: order.index, ordersLeft: RULES.ordersPerSequence - order.index + 1,
    leg, seat, size: order.size, ceiling: order.ceiling, cost: 3 * order.size,
    capacity, ownScore, opponentScore, random,
  };
}

export function playSequenceOnce(orders, seatABot, seatBBot, seed, leg) {
  const bots = { A: seatABot, B: seatBBot };
  const capacity = { A: RULES.capacityPerPlaying, B: RULES.capacityPerPlaying };
  const score = { A: 0, B: 0 };
  const random = {
    A: seededRandom(`bot:${seed}:${seatABot.id}:leg${leg}`),
    B: seededRandom(`bot:${seed}:${seatBBot.id}:leg${leg}`),
  };
  const entries = orders.map((order) => {
    const cost = 3 * order.size;
    const bid = {}, check = {};
    for (const seat of ["A", "B"]) {
      const other = seat === "A" ? "B" : "A";
      bid[seat] = normalizeBid(bots[seat].bid(
        visibleState(order, leg, seat, capacity[seat], score[seat], score[other], random[seat])));
      check[seat] = explainBidValidity(bid[seat], order, capacity[seat]);
    }
    let winner = null;
    if (check.A.valid && check.B.valid) winner = bid.A <= bid.B ? "A" : "B"; // tie -> Seat A
    else if (check.A.valid) winner = "A";
    else if (check.B.valid) winner = "B";
    const profit = winner ? bid[winner] - cost : 0;
    if (winner) { capacity[winner] -= order.size; score[winner] += profit; }
    const why = explainOutcome(order, bots, bid, check, winner);
    return {
      leg, orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost,
      seatABot: seatABot.id, seatBBot: seatBBot.id,
      bidA: bid.A, bidB: bid.B, validA: check.A.valid, validB: check.B.valid,
      reasonA: check.A.reason, reasonB: check.B.reason,
      winnerSeat: winner, winnerBot: winner ? bots[winner].id : null,
      profit, capacityAfter: { ...capacity }, scoreAfter: { ...score }, why,
    };
  });
  return { leg, seatA: seatABot.id, seatB: seatBBot.id, entries, score: { ...score }, capacityLeft: { ...capacity } };
}

export function explainOutcome(order, bots, bid, check, winner) {
  const cost = 3 * order.size;
  if (!winner) return `Nobody wins: ${bots.A.name} ${check.A.reason}; ${bots.B.name} ${check.B.reason}.`;
  const loser = winner === "A" ? "B" : "A";
  if (check.A.valid && check.B.valid && bid.A === bid.B) {
    return `Tie at ${bid.A} — Seat A priority gives it to ${bots.A.name}, profit ${bid.A} − cost ${cost} = ${bid.A - cost}.`;
  }
  if (!check[loser].valid) {
    return `${bots[winner].name} is the only valid bid (${bid[winner]}); ${bots[loser].name} ${check[loser].reason}. Profit ${bid[winner]} − ${cost} = ${bid[winner] - cost}.`;
  }
  return `${bots[winner].name} bids lower (${bid[winner]} < ${bid[loser]}), lowest valid bid wins. Profit ${bid[winner]} − cost ${cost} = ${bid[winner] - cost}.`;
}

export function runSealedBidDuel(seed, botX, botY) {
  const orders = generateOrderSequence(seed);
  const leg1 = playSequenceOnce(orders, botX, botY, seed, 1); // X in Seat A
  const leg2 = playSequenceOnce(orders, botY, botX, seed, 2); // seats swapped
  const totals = {
    [botX.id]: leg1.score.A + leg2.score.B,
    [botY.id]: leg1.score.B + leg2.score.A,
  };
  const winnerBot = totals[botX.id] === totals[botY.id] ? null
    : (totals[botX.id] > totals[botY.id] ? botX.id : botY.id);
  const log = {
    format: "botarena-duel-log/1", seed: String(seed),
    bots: [botX.id, botY.id], orders, legs: [leg1, leg2], totals, winnerBot,
  };
  log.hash = shortLogHash(JSON.stringify({ ...log, hash: undefined }));
  return log;
}
