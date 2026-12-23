// Bot interface for BotArena: a bot is a plain object made by defineBot().
// Its bid(visibleState) returns an integer bid, or null / "pass" to pass.
// visibleState = { orderIndex, ordersLeft, leg, seat, size, ceiling, cost,
//                  capacity, ownScore, opponentScore, random }
// Only size, ceiling and own capacity are private-match facts a bot may use;
// random() is a seeded deterministic function supplied by the engine.
export function defineBot({ id, name, tagline, color, bid }) {
  if (!id || !name || typeof bid !== "function") {
    throw new Error("defineBot needs id, name and a bid(state) function");
  }
  return Object.freeze({ id, name, tagline: tagline || "", color: color || "#ffffff", bid });
}

export function normalizeBid(rawBid) {
  if (rawBid === null || rawBid === undefined || rawBid === "pass") return null;
  const value = Number(rawBid);
  return Number.isFinite(value) ? Math.trunc(value) : null;
}

export function explainBidValidity(bid, order, capacity) {
  const cost = 3 * order.size;
  if (bid === null) return { valid: false, reason: "passed" };
  if (capacity < order.size) return { valid: false, reason: `capacity ${capacity} < size ${order.size}` };
  if (bid <= cost) return { valid: false, reason: `bid ${bid} is not above cost ${cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} exceeds ceiling ${order.ceiling}` };
  return { valid: true, reason: `valid: cost ${cost} < bid ${bid} <= ceiling ${order.ceiling}` };
}

export const BOT_INTERFACE_EXAMPLE = [
  "import { defineBot } from './bot-interface.js';",
  "",
  "export const myBot = defineBot({",
  "  id: 'my-bot', name: 'MyBot',",
  "  tagline: 'bids cost + 2 when it fits',",
  "  bid(state) {           // state: size, ceiling, cost,",
  "    if (state.capacity < state.size) return null; // pass",
  "    const bid = state.cost + 2;",
  "    return bid <= state.ceiling ? bid : null;",
  "  }",
  "});",
  "// Add it to REFERENCE_BOTS in reference-bots.js — done.",
].join("\n");
