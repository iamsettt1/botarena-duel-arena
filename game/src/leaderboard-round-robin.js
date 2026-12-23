// Round-robin leaderboard: every pair duels twice — once with each bot
// starting in Seat A (each duel itself plays both seat orders, legs 1+2).
import { runSealedBidDuel } from "./sealed-bid-engine.js";

export function runRoundRobinLeaderboard(bots, baseSeed) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, totalScore: 0, capacitySpent: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [first, second, tag] of [[bots[i], bots[j], "a"], [bots[j], bots[i], "b"]]) {
        const log = runSealedBidDuel(`${baseSeed}-${first.id}-vs-${second.id}-${tag}`, first, second);
        duels.push(log);
        for (const leg of log.legs) for (const entry of leg.entries) {
          if (entry.winnerBot) table.get(entry.winnerBot).capacitySpent += entry.size;
        }
        for (const bot of [first, second]) {
          const row = table.get(bot.id);
          row.played += 1;
          row.totalScore += log.totals[bot.id];
          if (log.winnerBot === null) { row.draws += 1; row.points += 1; }
          else if (log.winnerBot === bot.id) { row.wins += 1; row.points += 3; }
          else row.losses += 1;
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r,
      avgScore: r.played ? r.totalScore / r.played : 0,
      profitPerCapacity: r.capacitySpent ? r.totalScore / r.capacitySpent : 0 }))
    .sort((a, b) => b.points - a.points || b.avgScore - a.avgScore || a.bot.name.localeCompare(b.bot.name));
  return { rows, duels };
}
