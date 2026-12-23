// Six deterministic reference bots, each a different bidding idea.
import { defineBot } from "./bot-interface.js";

const fits = (s) => s.capacity >= s.size && s.ceiling > s.cost;
const clampBid = (s, wanted) => (wanted > s.cost && wanted <= s.ceiling ? wanted : null);

export const sprintBot = defineBot({
  id: "sprint", name: "Sprint", color: "#c8ff2e",
  tagline: "low bids, high volume — cost+1 on everything that fits",
  bid(s) { return fits(s) ? clampBid(s, s.cost + 1) : null; },
});

export const margeBot = defineBot({
  id: "marge", name: "Marge", color: "#ff7a1a",
  tagline: "margin hunter — only rich orders, bids mid-ceiling",
  bid(s) {
    if (!fits(s)) return null;
    const headroom = s.ceiling - s.cost;
    if (headroom < 5) return null;
    return clampBid(s, s.cost + Math.ceil(headroom * 0.55));
  },
});

export function makeTaktikBot(version) {
  return defineBot({
    id: version === 2 ? "taktik-v2" : "taktik",
    name: version === 2 ? "Taktik v2" : "Taktik",
    color: "#38e1ff",
    tagline: version === 2
      ? "v2: prices capacity scarcity, spends hard in the endgame"
      : "adapts to capacity vs orders left",
    bid(s) {
      if (!fits(s)) return null;
      const headroom = s.ceiling - s.cost;
      const scarcity = s.capacity / Math.max(1, s.ordersLeft); // cap per order left
      let wantedProfit;
      if (version === 2) {
        if (s.ordersLeft <= 6) wantedProfit = 1;                    // spend it or lose it
        else if (scarcity > 1.6) wantedProfit = 2;                  // plenty of capacity
        else if (scarcity > 0.9) wantedProfit = Math.max(2, Math.round(headroom * 0.3));
        else wantedProfit = Math.max(4, Math.round(headroom * 0.45)); // scarce: demand margin
        if (s.size >= 4 && scarcity < 0.9 && headroom < 6) return null; // skip fat low orders
      } else {
        wantedProfit = scarcity > 1.2 ? 2 : Math.max(3, Math.round(headroom * 0.4));
      }
      return clampBid(s, s.cost + Math.min(wantedProfit, headroom));
    },
  });
}
export const taktikBot = makeTaktikBot(1);
export const taktikV2Bot = makeTaktikBot(2);

export const zufallFixBot = defineBot({
  id: "zufall-fix", name: "Zufall-fix", color: "#ff4fd8",
  tagline: "seeded random bids — same seed, same bids, every time",
  bid(s) {
    if (!fits(s)) return null;
    if (s.random() < 0.15) return null;
    const headroom = s.ceiling - s.cost;
    return clampBid(s, s.cost + 1 + Math.floor(s.random() * headroom));
  },
});

export const dichteBot = defineBot({
  id: "dichte", name: "Dichte", color: "#ffe14f",
  tagline: "value density — profit per capacity unit must clear a bar",
  bid(s) {
    if (!fits(s)) return null;
    const wantedProfit = Math.ceil(s.size * 1.4);
    if (s.ceiling - s.cost < wantedProfit) return null;
    return clampBid(s, s.cost + wantedProfit);
  },
});

export const endspurtBot = defineBot({
  id: "endspurt", name: "Endspurt", color: "#7dff9a",
  tagline: "endgame sniper — picky early, ruthless in the last 10 orders",
  bid(s) {
    if (!fits(s)) return null;
    const headroom = s.ceiling - s.cost;
    if (s.ordersLeft > 10) return headroom >= 9 ? clampBid(s, s.cost + 3) : null;
    return clampBid(s, s.cost + 1);
  },
});

export const REFERENCE_BOTS = [sprintBot, margeBot, taktikBot, zufallFixBot, dichteBot, endspurtBot];
export const VERSION_BOTS = [taktikBot, taktikV2Bot, sprintBot, margeBot, dichteBot, endspurtBot, zufallFixBot];
export const botById = (id) => [...REFERENCE_BOTS, taktikV2Bot].find((b) => b.id === id) || sprintBot;
