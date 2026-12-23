// Replay cursor over a duel log: 60 order-playings (30 orders x 2 legs).
// Stepping is pure indexing into the precomputed deterministic log,
// so back/forward can never drift from the recorded match.
export function flattenDuelEntries(log) {
  return log.legs.flatMap((leg) => leg.entries);
}

export function replayStateAt(log, cursor) {
  const entries = flattenDuelEntries(log);
  const clamped = Math.max(0, Math.min(entries.length, cursor));
  const current = clamped > 0 ? entries[clamped - 1] : null;
  const leg = current ? current.leg : 1;
  const seatNames = current
    ? { A: current.seatABot, B: current.seatBBot }
    : { A: log.bots[0], B: log.bots[1] };
  return {
    cursor: clamped, totalSteps: entries.length, current, leg,
    orderIndex: current ? current.orderIndex : 0,
    seatBotIds: seatNames,
    capacity: current ? current.capacityAfter : { A: 24, B: 24 },
    legScore: current ? current.scoreAfter : { A: 0, B: 0 },
    finished: clamped >= entries.length,
    entries,
  };
}

export function runningTotalsAt(log, cursor) {
  const entries = flattenDuelEntries(log);
  const totals = { [log.bots[0]]: 0, [log.bots[1]]: 0 };
  for (let i = 0; i < Math.min(cursor, entries.length); i++) {
    if (entries[i].winnerBot) totals[entries[i].winnerBot] += entries[i].profit;
  }
  return totals;
}
