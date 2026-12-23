// Version comparison: version X and version Y face the SAME opponents
// on the SAME seeds, so every point of difference is the version change.
import { runSealedBidDuel } from "./sealed-bid-engine.js";

export function compareBotVersions(versionX, versionY, opponents, baseSeed) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0;
  opponents.forEach((opponent, k) => {
    const seed = `${baseSeed}-opp${k + 1}`;
    const logX = runSealedBidDuel(seed, versionX, opponent);
    const logY = runSealedBidDuel(seed, versionY, opponent);
    totalX += logX.totals[versionX.id];
    totalY += logY.totals[versionY.id];
    perOpponent.push({
      opponent, seed,
      scoreX: logX.totals[versionX.id], scoreY: logY.totals[versionY.id],
      oppVsX: logX.totals[opponent.id], oppVsY: logY.totals[opponent.id],
      resultX: logX.winnerBot === null ? "draw" : logX.winnerBot === versionX.id ? "win" : "loss",
      resultY: logY.winnerBot === null ? "draw" : logY.winnerBot === versionY.id ? "win" : "loss",
      hashX: logX.hash, hashY: logY.hash,
    });
    // Align the two runs order-by-order (same seed => same 30 orders, both legs).
    for (let leg = 0; leg < 2; leg++) {
      for (let i = 0; i < 30; i++) {
        const ex = logX.legs[leg].entries[i];
        const ey = logY.legs[leg].entries[i];
        const outcomeX = ex.winnerBot === versionX.id ? `won +${ex.profit}` : ex.winnerBot === null ? "nobody" : "lost";
        const outcomeY = ey.winnerBot === versionY.id ? `won +${ey.profit}` : ey.winnerBot === null ? "nobody" : "lost";
        if (outcomeX !== outcomeY) {
          changedOrders.push({
            opponent: opponent.name, leg: leg + 1, orderIndex: ex.orderIndex,
            size: ex.size, ceiling: ex.ceiling, outcomeX, outcomeY,
          });
        }
      }
    }
  });
  return { versionX, versionY, perOpponent, changedOrders, totalX, totalY, diff: totalY - totalX };
}
