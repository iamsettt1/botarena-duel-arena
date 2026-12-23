// Momentum + capacity curves as inline SVG (no libraries, no network).
// buildMomentumChartSvg: cumulative score of both bots across all 60
// order-playings, drawn up to the replay cursor. buildCapacityChartSvg:
// capacity left (24 -> 0) for both seats across the current leg's 30 orders.
// Series are labelled with bot names and end values in large text so the
// curves stay readable even at screenshot-thumbnail size.
import { flattenDuelEntries } from "./replay.js";

const W = 640, H = 96, PAD_L = 36, PAD_R = 118, PAD_T = 15, PAD_B = 20;

function polyline(points, color, width = 4.5) {
  const pts = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
}

function frame(maxY, yLabel, xMax, xLabel) {
  const baseY = H - PAD_B, topY = PAD_T;
  const midY = (baseY + topY) / 2;
  return `
    <line x1="${PAD_L}" y1="${topY}" x2="${PAD_L}" y2="${baseY}" stroke="#33477c" stroke-width="2"/>
    <line x1="${PAD_L}" y1="${baseY}" x2="${W - PAD_R}" y2="${baseY}" stroke="#33477c" stroke-width="2"/>
    <line x1="${PAD_L}" y1="${midY}" x2="${W - PAD_R}" y2="${midY}" stroke="#26355e" stroke-width="1" stroke-dasharray="4 5"/>
    <text x="${PAD_L - 5}" y="${topY + 5}" fill="#b9c6e8" font-size="15" font-weight="800" text-anchor="end">${maxY}</text>
    <text x="${PAD_L - 5}" y="${baseY + 5}" fill="#b9c6e8" font-size="15" font-weight="800" text-anchor="end">0</text>
    <text x="${PAD_L}" y="${H - 4}" fill="#b9c6e8" font-size="14" font-weight="800">${yLabel}</text>
    <text x="${W - PAD_R}" y="${H - 4}" fill="#b9c6e8" font-size="14" font-weight="800" text-anchor="end">${xLabel} ${xMax}</text>`;
}

const xAt = (i, xMax) => PAD_L + (i / xMax) * (W - PAD_L - PAD_R);
const yAt = (v, maxY) => (H - PAD_B) - (v / Math.max(1, maxY)) * (H - PAD_B - PAD_T);

function separatedLabelYs(y1, y2) {
  if (Math.abs(y1 - y2) >= 24) return [y1, y2];
  const mid = (y1 + y2) / 2;
  return y1 <= y2 ? [mid - 12, mid + 12] : [mid + 12, mid - 12];
}

function endLabel(x, y, color, text, labelY = y) {
  const clampedY = Math.max(16, Math.min(H - PAD_B, labelY));
  return `<circle cx="${x}" cy="${y}" r="5" fill="${color}"/>
    <text x="${x + 9}" y="${clampedY + 6}" fill="${color}" font-size="19" font-weight="900">${text}</text>`;
}

// Cumulative totals per bot after each of the 60 order-playings (index 0 = start).
export function momentumSeries(log) {
  const totals = { [log.bots[0]]: [0], [log.bots[1]]: [0] };
  const running = { [log.bots[0]]: 0, [log.bots[1]]: 0 };
  for (const entry of flattenDuelEntries(log)) {
    if (entry.winnerBot) running[entry.winnerBot] += entry.profit;
    totals[log.bots[0]].push(running[log.bots[0]]);
    totals[log.bots[1]].push(running[log.bots[1]]);
  }
  return totals;
}

export function buildMomentumChartSvg(log, cursor, botX, botY) {
  const series = momentumSeries(log);
  const upto = Math.max(0, Math.min(60, cursor));
  const maxY = Math.max(10, ...series[botX.id], ...series[botY.id]);
  const line = (bot) => polyline(
    series[bot.id].slice(0, upto + 1).map((v, i) => [xAt(i, 60), yAt(v, maxY)]), bot.color);
  const endX = xAt(upto, 60);
  const legSplit = `<line x1="${xAt(30, 60)}" y1="${PAD_T}" x2="${xAt(30, 60)}" y2="${H - PAD_B}" stroke="#ffe14f" stroke-width="1.5" stroke-dasharray="3 4"/>
    <text x="${xAt(30, 60)}" y="${PAD_T - 3}" fill="#ffe14f" font-size="12" font-weight="900" text-anchor="middle">SEATS SWAP</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="86" role="img" aria-label="Score momentum chart">
    ${frame(maxY, "score", 60, "step")}${legSplit}${line(botX)}${line(botY)}
    ${(() => { const [ly1, ly2] = separatedLabelYs(yAt(series[botX.id][upto], maxY), yAt(series[botY.id][upto], maxY));
      return endLabel(endX, yAt(series[botX.id][upto], maxY), botX.color, `${botX.name} ${series[botX.id][upto]}`, ly1)
        + endLabel(endX, yAt(series[botY.id][upto], maxY), botY.color, `${botY.name} ${series[botY.id][upto]}`, ly2); })()}
  </svg>`;
}

// Capacity left per seat across the current leg (resets to 24 each leg).
export function capacitySeries(log, leg) {
  const entries = log.legs[leg - 1].entries;
  return {
    A: [24, ...entries.map((e) => e.capacityAfter.A)],
    B: [24, ...entries.map((e) => e.capacityAfter.B)],
  };
}

export function buildCapacityChartSvg(log, cursor, seatABot, seatBBot) {
  const leg = cursor > 30 ? 2 : 1;
  const within = Math.max(0, Math.min(30, cursor - (leg - 1) * 30));
  const series = capacitySeries(log, leg);
  const line = (seat, bot) => polyline(
    series[seat].slice(0, within + 1).map((v, i) => [xAt(i, 30), yAt(v, 24)]), bot.color);
  const endX = xAt(within, 30);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="86" role="img" aria-label="Capacity depletion chart">
    ${frame(24, `capacity left · leg ${leg}`, 30, "order")}
    ${line("A", seatABot)}${line("B", seatBBot)}
    ${(() => { const [ly1, ly2] = separatedLabelYs(yAt(series.A[within], 24), yAt(series.B[within], 24));
      return endLabel(endX, yAt(series.A[within], 24), seatABot.color, `${seatABot.name} ${series.A[within]}`, ly1)
        + endLabel(endX, yAt(series.B[within], 24), seatBBot.color, `${seatBBot.name} ${series.B[within]}`, ly2); })()}
  </svg>`;
}
