// Duel log export / import: the full replayable record as JSON, including
// the per-order hash chain. Import verifies the whole-log hash, every chain
// link (verifyHashChain) and a fresh replay from seed + bot ids; any tamper
// with a single bid breaks the chain at that order and is reported.
import { runSealedBidDuel, shortLogHash, verifyHashChain } from "./sealed-bid-engine.js";
import { botById } from "./reference-bots.js";

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(jsonText) {
  let parsed;
  try { parsed = JSON.parse(jsonText); } catch { throw new Error("Not valid JSON."); }
  if (!parsed || !["botarena-duel-log/1", "botarena-duel-log/2"].includes(parsed.format)) {
    throw new Error("Not a botarena-duel-log document.");
  }
  if (!Array.isArray(parsed.bots) || parsed.bots.length !== 2 || parsed.seed === undefined) {
    throw new Error("Log is missing seed or the two bot ids.");
  }
  const recomputed = shortLogHash(JSON.stringify({ ...parsed, hash: undefined }));
  const replayed = runSealedBidDuel(parsed.seed, botById(parsed.bots[0]), botById(parsed.bots[1]));
  const chain = verifyHashChain(parsed);
  return {
    log: parsed,
    hashMatches: recomputed === parsed.hash,
    replayMatches: replayed.hash === parsed.hash,
    replayedHash: replayed.hash,
    chainOk: chain.ok,
    chainChecked: chain.checked,
    chainReason: chain.reason,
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
