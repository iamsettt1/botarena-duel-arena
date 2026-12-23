// Sealed-bid duel engine: 30 orders, played twice with seats swapped.
// Pure and deterministic — seeded PRNG only, no unseeded randomness, no clock.
// v1.1.0: per-order hash chain (chainHashForOrder / verifyHashChain) and
// counterfactual winning-bid analysis (counterfactualWinningBid).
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

// ---- Per-order hash chain -------------------------------------------------
// Every log entry carries chainHash = H(prevChainHash + canonical entry core),
// chained across both legs from a genesis hash bound to seed + bot ids.
// Editing any earlier bid, winner, capacity or score breaks every later link,
// so an imported log can be verified order by order, not just as a whole.
export function chainGenesisHash(seed, botXId, botYId) {
  return shortLogHash(`botarena-chain-genesis:${seed}:${botXId}:vs:${botYId}`);
}

export function canonicalOrderCore(entry) {
  return [
    entry.leg, entry.orderIndex, entry.size, entry.ceiling, entry.cost,
    entry.seatABot, entry.seatBBot, entry.bidA, entry.bidB,
    entry.validA, entry.validB, entry.winnerSeat, entry.winnerBot, entry.profit,
    entry.capacityBefore?.A, entry.capacityBefore?.B,
    entry.capacityAfter?.A, entry.capacityAfter?.B,
    entry.scoreAfter?.A, entry.scoreAfter?.B,
  ].join("|");
}

export function chainHashForOrder(prevChainHash, entry) {
  return shortLogHash(`${prevChainHash}|${canonicalOrderCore(entry)}`);
}

export function verifyHashChain(log) {
  if (!log || !Array.isArray(log.legs) || !Array.isArray(log.bots)) {
    return { ok: false, checked: 0, firstBadStep: null, reason: "log has no legs/bots to chain" };
  }
  let prev = chainGenesisHash(log.seed, log.bots[0], log.bots[1]);
  let step = 0;
  for (const leg of log.legs) {
    for (const entry of leg.entries) {
      step += 1;
      if (!entry.chainHash || !entry.prevChainHash) {
        return { ok: false, checked: step - 1, firstBadStep: step, reason: `step ${step} is missing its chain hash` };
      }
      if (entry.prevChainHash !== prev) {
        return { ok: false, checked: step - 1, firstBadStep: step, reason: `step ${step} prev-hash does not match step ${step - 1}` };
      }
      if (chainHashForOrder(prev, entry) !== entry.chainHash) {
        return { ok: false, checked: step - 1, firstBadStep: step, reason: `step ${step} (leg ${entry.leg} order ${entry.orderIndex}) was tampered with` };
      }
      prev = entry.chainHash;
    }
  }
  return { ok: true, checked: step, firstBadStep: null, reason: `all ${step} order links verified`, headHash: prev };
}

// ---- Counterfactual winning bid -------------------------------------------
// For one recorded order, what bid WOULD have won it for a given seat, holding
// the opponent's actual bid, both capacities-before and the tie rule fixed?
// A winning bid must be valid (cost < bid <= ceiling, capacity >= size) and
// strictly below a valid opponent bid — except Seat A, which also wins ties.
// Returns the cheapest and the most profitable (highest) winning bids, or
// explains why no valid bid could have won. This order only: winning would
// also have spent capacity, which the counterfactual does not re-simulate.
export function counterfactualWinningBid(entry, seat) {
  const other = seat === "A" ? "B" : "A";
  const cost = entry.cost;
  const capacity = entry.capacityBefore ? entry.capacityBefore[seat] : null;
  const opponentBid = other === "A" ? entry.bidA : entry.bidB;
  const opponentValid = other === "A" ? entry.validA : entry.validB;
  if (capacity !== null && capacity < entry.size) {
    return { seat, canWin: false, cheapestWinningBid: null, highestWinningBid: null,
      reason: `capacity ${capacity} < size ${entry.size}, so no bid was valid` };
  }
  if (cost + 1 > entry.ceiling) {
    return { seat, canWin: false, cheapestWinningBid: null, highestWinningBid: null,
      reason: `ceiling ${entry.ceiling} is not above cost ${cost}, so no valid bid exists` };
  }
  // Highest bid that still beats (or, for Seat A, ties) a valid opponent bid.
  let highest = entry.ceiling;
  if (opponentValid) highest = Math.min(highest, seat === "A" ? opponentBid : opponentBid - 1);
  if (highest <= cost) {
    return { seat, canWin: false, cheapestWinningBid: null, highestWinningBid: null,
      reason: seat === "B" && opponentValid && opponentBid === cost + 1
        ? `Seat A already bid cost+1 (${opponentBid}); Seat B would need a bid above cost ${cost} and below ${opponentBid} — none exists`
        : `no bid above cost ${cost} could beat the winning bid ${opponentBid}` };
  }
  return { seat, canWin: true, cheapestWinningBid: cost + 1, highestWinningBid: highest,
    reason: opponentValid
      ? (seat === "A" ? `any valid bid up to ${highest} wins (tie goes to Seat A)` : `any valid bid below ${opponentBid} wins`)
      : "the opponent had no valid bid, so any valid bid would have won" };
}

export function counterfactualSummary(entry, nameA, nameB) {
  const names = { A: nameA, B: nameB };
  const range = (cf) => cf.cheapestWinningBid === cf.highestWinningBid
    ? `bid ${cf.cheapestWinningBid}` : `any bid ${cf.cheapestWinningBid}–${cf.highestWinningBid}`;
  if (!entry.winnerSeat) {
    const parts = ["A", "B"].map((seat) => {
      const cf = counterfactualWinningBid(entry, seat);
      return cf.canWin
        ? `${names[seat]} could have won with ${range(cf)} (cheapest winning bid ${cf.cheapestWinningBid})`
        : `${names[seat]} could not win: ${cf.reason}`;
    });
    return `Counterfactual: ${parts.join("; ")}.`;
  }
  const loser = entry.winnerSeat === "A" ? "B" : "A";
  const cf = counterfactualWinningBid(entry, loser);
  if (!cf.canWin) return `Counterfactual: no valid bid could have won it for ${names[loser]} — ${cf.reason}.`;
  const actual = loser === "A" ? entry.bidA : entry.bidB;
  const actualNote = actual === null ? `${names[loser]} passed`
    : (loser === "A" ? entry.validA : entry.validB)
      ? `${names[loser]} bid ${actual}` : `${names[loser]}'s bid ${actual} was invalid`;
  return `Counterfactual: ${actualNote}, but ${range(cf)} would have won ` +
    `(cheapest winning bid ${cf.cheapestWinningBid}, best profit at ${cf.highestWinningBid}).`;
}

function visibleState(order, leg, seat, capacity, ownScore, opponentScore, random) {
  return {
    orderIndex: order.index, ordersLeft: RULES.ordersPerSequence - order.index + 1,
    leg, seat, size: order.size, ceiling: order.ceiling, cost: 3 * order.size,
    capacity, ownScore, opponentScore, random,
  };
}

export function playSequenceOnce(orders, seatABot, seatBBot, seed, leg, startChainHash) {
  const bots = { A: seatABot, B: seatBBot };
  const capacity = { A: RULES.capacityPerPlaying, B: RULES.capacityPerPlaying };
  const score = { A: 0, B: 0 };
  const random = {
    A: seededRandom(`bot:${seed}:${seatABot.id}:leg${leg}`),
    B: seededRandom(`bot:${seed}:${seatBBot.id}:leg${leg}`),
  };
  let prevChainHash = startChainHash || chainGenesisHash(seed, seatABot.id, seatBBot.id);
  const entries = orders.map((order) => {
    const cost = 3 * order.size;
    const capacityBefore = { ...capacity };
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
    const entry = {
      leg, orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost,
      seatABot: seatABot.id, seatBBot: seatBBot.id,
      bidA: bid.A, bidB: bid.B, validA: check.A.valid, validB: check.B.valid,
      reasonA: check.A.reason, reasonB: check.B.reason,
      winnerSeat: winner, winnerBot: winner ? bots[winner].id : null,
      profit, capacityBefore, capacityAfter: { ...capacity }, scoreAfter: { ...score }, why,
      prevChainHash,
    };
    entry.chainHash = chainHashForOrder(prevChainHash, entry);
    prevChainHash = entry.chainHash;
    return entry;
  });
  return { leg, seatA: seatABot.id, seatB: seatBBot.id, entries, score: { ...score },
    capacityLeft: { ...capacity }, endChainHash: prevChainHash };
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
  const genesis = chainGenesisHash(seed, botX.id, botY.id);
  const leg1 = playSequenceOnce(orders, botX, botY, seed, 1, genesis); // X in Seat A
  const leg2 = playSequenceOnce(orders, botY, botX, seed, 2, leg1.endChainHash); // seats swapped, chain continues
  const totals = {
    [botX.id]: leg1.score.A + leg2.score.B,
    [botY.id]: leg1.score.B + leg2.score.A,
  };
  const winnerBot = totals[botX.id] === totals[botY.id] ? null
    : (totals[botX.id] > totals[botY.id] ? botX.id : botY.id);
  const log = {
    format: "botarena-duel-log/2", seed: String(seed),
    bots: [botX.id, botY.id], orders, legs: [leg1, leg2], totals, winnerBot,
    chainGenesis: genesis, chainHead: leg2.endChainHash,
  };
  log.hash = shortLogHash(JSON.stringify({ ...log, hash: undefined }));
  return log;
}
