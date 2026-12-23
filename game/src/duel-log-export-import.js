// Duel log export / import: the full replayable record as JSON.
// Exporting then importing must reproduce the identical hash.
import { runSealedBidDuel, shortLogHash } from "./sealed-bid-engine.js";
import { botById } from "./reference-bots.js";

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(jsonText) {
  let parsed;
  try { parsed = JSON.parse(jsonText); } catch { throw new Error("Not valid JSON."); }
  if (!parsed || parsed.format !== "botarena-duel-log/1") {
    throw new Error("Not a botarena-duel-log/1 document.");
  }
  if (!Array.isArray(parsed.bots) || parsed.bots.length !== 2 || parsed.seed === undefined) {
    throw new Error("Log is missing seed or the two bot ids.");
  }
  const recomputed = shortLogHash(JSON.stringify({ ...parsed, hash: undefined }));
  const replayed = runSealedBidDuel(parsed.seed, botById(parsed.bots[0]), botById(parsed.bots[1]));
  return {
    log: parsed,
    hashMatches: recomputed === parsed.hash,
    replayMatches: replayed.hash === parsed.hash,
    replayedHash: replayed.hash,
  };
}

export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `botarena-seed-${log.seed}-${log.hash}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}
