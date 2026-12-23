// BotArena app shell: Arena, Replay, Leaderboard, Compare, Developer.
// Every number on screen comes from the real sealed-bid engine.
import { runSealedBidDuel, counterfactualSummary } from "./sealed-bid-engine.js";
import { buildMomentumChartSvg, buildCapacityChartSvg } from "./momentum-capacity-charts.js";
import { LIVE_EDITOR_DEFAULTS, runLiveBotEditorDuel } from "./live-bot-editor.js";
import { REFERENCE_BOTS, VERSION_BOTS, botById } from "./reference-bots.js";
import { BOT_INTERFACE_EXAMPLE } from "./bot-interface.js";
import { exportDuelLogJson, importDuelLogJson, downloadDuelLog } from "./duel-log-export-import.js";
import { runRoundRobinLeaderboard } from "./leaderboard-round-robin.js";
import { compareBotVersions } from "./version-comparison.js";
import { replayStateAt, runningTotalsAt } from "./replay.js";

const params = new URLSearchParams(location.search);
const shot = params.get("shot");
if (shot) document.body.classList.add("shot");
const state = {
  screen: shot || "arena",
  botA: params.get("a") || "dichte",
  botB: params.get("b") || "taktik",
  seed: params.get("seed") || "7",
  cursor: shot === "arena" ? 47 : shot === "replay" ? 34 : 0,
  playing: false,
  versionX: "taktik", versionY: "taktik-v2",
  importStatus: "", exportText: "",
  editor: { ...LIVE_EDITOR_DEFAULTS },
};
let timer = null;
const app = document.getElementById("app");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const duel = () => runSealedBidDuel(state.seed, botById(state.botA), botById(state.botB));

const SCREENS = [["arena", "Arena"], ["replay", "Replay"], ["leaderboard", "Leaderboard"], ["compare", "Compare"], ["developer", "Developer"]];
document.getElementById("nav").innerHTML = SCREENS.map(([id, label]) =>
  `<button data-screen="${id}" class="${state.screen === id ? "on" : ""}">${label}</button>`).join("");
document.querySelectorAll("[data-screen]").forEach((b) => b.addEventListener("click", () => {
  state.screen = b.dataset.screen; stopPlaying(); render();
}));

function stopPlaying() { state.playing = false; if (timer) { clearInterval(timer); timer = null; } }
function botOptions(selected, list = REFERENCE_BOTS) {
  return list.map((b) => `<option value="${b.id}" ${b.id === selected ? "selected" : ""}>${b.name}</option>`).join("");
}
function duelControls(extra = "") {
  return `<div class="controls">
    <label>Bot X <select id="botA">${botOptions(state.botA)}</select></label>
    <label>Bot Y <select id="botB">${botOptions(state.botB)}</select></label>
    <label>Seed <input type="text" id="seed" value="${esc(state.seed)}"></label>
    <button class="btn" id="back">◀ Step back</button>
    <button class="btn" id="play">${state.playing ? "❚❚ Pause" : "▶ Play"}</button>
    <button class="btn" id="step">Step ▶</button>
    <button class="btn" id="reset">Reset</button>${extra}</div>`;
}
function bindDuelControls(log) {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener("click", fn); };
  const change = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener("change", fn); };
  change("botA", (e) => { state.botA = e.target.value; state.cursor = 0; stopPlaying(); render(); });
  change("botB", (e) => { state.botB = e.target.value; state.cursor = 0; stopPlaying(); render(); });
  change("seed", (e) => { state.seed = e.target.value || "7"; state.cursor = 0; stopPlaying(); render(); });
  on("step", () => { state.cursor = Math.min(60, state.cursor + 1); render(); });
  on("back", () => { state.cursor = Math.max(0, state.cursor - 1); render(); });
  on("reset", () => { state.cursor = 0; stopPlaying(); render(); });
  on("play", () => {
    if (state.playing) { stopPlaying(); render(); return; }
    if (state.cursor >= 60) state.cursor = 0;
    state.playing = true;
    timer = setInterval(() => {
      state.cursor += 1;
      if (state.cursor >= 60) stopPlaying();
      render();
    }, 650);
    render();
  });
  void log;
}

function botCard(seat, bot, entry, capacity, totalScore, small = false) {
  const bid = entry ? (seat === "A" ? entry.bidA : entry.bidB) : null;
  const valid = entry ? (seat === "A" ? entry.validA : entry.validB) : false;
  const reason = entry ? (seat === "A" ? entry.reasonA : entry.reasonB) : "";
  const isWinner = entry && entry.winnerSeat === seat;
  let bidHtml, verdict;
  if (!entry) { bidHtml = `<div class="bid pass">? ?</div>`; verdict = "sealed bids — press Step"; }
  else if (bid === null) { bidHtml = `<div class="bid pass">PASS</div>`; verdict = "passed this order"; }
  else {
    bidHtml = `<div class="bid ${valid ? "" : "invalid"}" ${small ? 'style="font-size:58px"' : ""}>${bid}</div>`;
    const tied = entry.validA && entry.validB && entry.bidA === entry.bidB;
    verdict = isWinner ? `★ WINS +${entry.profit} profit${tied ? " (tie → Seat A)" : ""}`
      : tied ? "tie — Seat A priority decides"
      : valid ? "valid, but not the lowest" : `✗ invalid — ${esc(reason)}`;
  }
  const pct = Math.round((capacity / 24) * 100);
  return `<div class="card ${entry ? (isWinner ? "winner" : "loser") : ""}">
    <div class="seat" style="color:${bot.color}">SEAT ${seat}${seat === "A" ? " · TIE PRIORITY" : ""}</div>
    <div class="botname" style="color:${bot.color}">${bot.name}</div>
    <div class="tagline">${esc(bot.tagline)}</div>
    <div class="bidlabel">SEALED BID</div>${bidHtml}
    <div class="verdict" style="color:${isWinner ? "#c8ff2e" : "#dbe5ff"}">${verdict}</div>
    <div class="capbar"><div class="capfill" style="width:${pct}%;background:${bot.color}"></div></div>
    <div class="nums"><span>CAPACITY ${capacity} / 24</span><span class="score">SCORE ${totalScore}</span></div>
  </div>`;
}

function arenaGrid(log, { small = false, showChain = false, showCharts = false } = {}) {
  const view = replayStateAt(log, state.cursor);
  const entry = view.current;
  const seatA = botById(view.seatBotIds.A), seatB = botById(view.seatBotIds.B);
  const totals = runningTotalsAt(log, state.cursor);
  const next = view.entries[state.cursor];
  const shown = entry || next;
  const leg = shown ? shown.leg : 2;
  const track = log.legs[leg - 1].entries.map((e) => {
    const done = view.entries.indexOf(e) < state.cursor;
    const cls = !done ? "" : e.winnerSeat === "A" ? "a" : e.winnerSeat === "B" ? "b" : "none";
    const now = entry && e === entry ? "now" : "";
    return `<div class="dot ${cls} ${now}">${e.orderIndex}</div>`;
  }).join("");
  const final = view.finished
    ? (log.winnerBot ? `🏆 ${botById(log.winnerBot).name} WINS THE DUEL` : "🤝 DRAW")
    : `LEG ${leg} OF 2 ${leg === 2 ? "· SEATS SWAPPED" : "· then seats swap"}`;
  return `<div class="arena">
      ${botCard("A", seatA, entry, view.capacity.A, totals[seatA.id], small)}
      <div class="card order">
        <div class="leg">${final}</div>
        <div class="bidlabel">ORDER</div>
        <div class="big">${shown ? shown.orderIndex : 30}<span style="font-size:40px;color:#7d8db5">/30</span></div>
        <div class="sub">size <b>${shown.size}</b> capacity<br>
        ceiling <b>${shown.ceiling}</b> · cost <b>${shown.cost}</b><br>
        valid: ${shown.cost} &lt; bid ≤ ${shown.ceiling}</div>
        <div class="why">${entry ? esc(entry.why) : "Both bots see size, ceiling and their own capacity, then bid blind. Lowest valid bid wins; winner earns bid − cost."}
        ${entry ? `<div class="counterfactual">${esc(counterfactualSummary(entry, seatA.name, seatB.name))}</div>` : ""}
</div>
      </div>
      ${botCard("B", seatB, entry, view.capacity.B, totals[seatB.id], small)}
    </div>
    <div class="track">${track}</div>
    <div class="totals">
      <span class="t" style="color:${botById(log.bots[0]).color}">${botById(log.bots[0]).name} <b>${totals[log.bots[0]]}</b></span>
      <span>step ${state.cursor} / 60 order-playings</span>
      <span class="t" style="color:${botById(log.bots[1]).color}">${botById(log.bots[1]).name} <b>${totals[log.bots[1]]}</b></span>
      <span class="seedhash"><small>SEED</small> ${esc(log.seed)} <small>HASH</small> ${log.hash.slice(0, 10)}</span>
    </div>
    ${entry && showChain ? `<div class="chainline">HASH CHAIN step ${state.cursor}/60 · this order <b>${entry.chainHash.slice(0, 12)}…</b> ← prev ${entry.prevChainHash.slice(0, 12)}… · tamper-evident, verified on import</div>` : ""}
    ${showCharts ? `<div class="charts">
      <div class="chartcard"><div class="charttitle">SCORE MOMENTUM <span>cumulative profit, both legs</span></div>
        ${buildMomentumChartSvg(log, state.cursor, botById(log.bots[0]), botById(log.bots[1]))}</div>
      <div class="chartcard"><div class="charttitle">CAPACITY LEFT <span>24 each leg, spent by winning</span></div>
        ${buildCapacityChartSvg(log, state.cursor, seatA, seatB)}</div>
    </div>` : ""}`;
}

function renderArena() {
  const log = duel();
  app.innerHTML = duelControls() + arenaGrid(log, { showCharts: true });
  bindDuelControls(log);
}

function renderReplay() {
  const log = duel();
  app.innerHTML = `<div class="huge-seed"><small>REPLAY FROM SEED — SAME SEED + BOTS = IDENTICAL LOG</small>
      seed ${esc(log.seed)} · hash ${log.hash}</div>
    <div style="height:7px"></div>` + duelControls() + arenaGrid(log, { small: true, showChain: true });
  bindDuelControls(log);
}

function renderLeaderboard() {
  const { rows, duels } = runRoundRobinLeaderboard(REFERENCE_BOTS, state.seed);
  const body = rows.map((r, i) => `<tr class="${i === 0 ? "first" : ""}">
    <td>${i + 1}</td><td class="name" style="color:${r.bot.color}">${r.bot.name}</td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td style="color:#c8ff2e">${r.points}</td><td>${r.avgScore.toFixed(1)}</td>
    <td style="color:#38e1ff">${r.profitPerCapacity.toFixed(2)}</td></tr>`).join("");
  app.innerHTML = `<div class="controls"><h2>Round-robin leaderboard</h2>
      <label>League seed <input type="text" id="seed" value="${esc(state.seed)}"></label>
      <span class="seedhash"><small>${duels.length} DUELS · ${duels.length * 60} ORDER-PLAYINGS</small></span></div>
    <table><tr><th>#</th><th>BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th><th>PTS 3/1</th><th>AVG SCORE</th><th>PROFIT / CAP</th></tr>${body}</table>
    <div class="grid2" style="margin-top:12px">
      <div class="card"><b style="font-size:20px">How the league works</b>
        <div class="note" style="color:#f4f7ff;font-size:18px">Every pair duels <b>twice</b> — once with each bot starting in Seat A.
        Each duel plays the same 30 orders twice with seats swapped (60 order-playings).
        Win = 3 pts, draw = 1 pt. All seeds derive from the league seed, so the whole table replays exactly.</div></div>
      <div class="card"><b style="font-size:20px">The six bots</b>
        <div class="note" style="color:#f4f7ff;font-size:17px">${REFERENCE_BOTS.map((b) =>
          `<span style="color:${b.color};font-weight:900">${b.name}</span> ${esc(b.tagline)}`).join("<br>")}</div></div>
    </div>`;
  document.getElementById("seed").addEventListener("change", (e) => { state.seed = e.target.value || "7"; render(); });
}

function renderCompare() {
  const opponents = [botById("sprint"), botById("marge"), botById("zufall-fix")];
  const cmp = compareBotVersions(botById(state.versionX), botById(state.versionY), opponents, state.seed);
  const rows = cmp.perOpponent.map((p) => `<tr>
    <td class="name" style="color:${p.opponent.color}">${p.opponent.name}</td>
    <td>${p.scoreX} <small>(${p.resultX})</small></td><td>${p.scoreY} <small>(${p.resultY})</small></td>
    <td style="color:${p.scoreY - p.scoreX >= 0 ? "#c8ff2e" : "#ff5470"}">${p.scoreY - p.scoreX >= 0 ? "+" : ""}${p.scoreY - p.scoreX}</td></tr>`).join("");
  const changed = cmp.changedOrders.slice(0, 6).map((c) =>
    `<div>vs <b>${esc(c.opponent)}</b> leg ${c.leg} order <b>${c.orderIndex}</b> (size ${c.size}, ceiling ${c.ceiling}): ${esc(cmp.versionX.name)} ${esc(c.outcomeX)} → ${esc(cmp.versionY.name)} ${esc(c.outcomeY)}</div>`).join("");
  app.innerHTML = `<div class="controls"><h2>Version comparison</h2>
      <label>Version X <select id="vx">${botOptions(state.versionX, VERSION_BOTS)}</select></label>
      <label>Version Y <select id="vy">${botOptions(state.versionY, VERSION_BOTS)}</select></label>
      <label>Seed <input type="text" id="seed" value="${esc(state.seed)}"></label>
      <span class="tag">same 3 opponents · same seeds for X and Y</span></div>
    <div class="grid2">
      <div class="card" style="text-align:center">
        <div class="bidlabel">TOTAL ${esc(cmp.versionX.name)} ${cmp.totalX} &nbsp;→&nbsp; ${esc(cmp.versionY.name)} ${cmp.totalY}</div>
        <div class="delta" style="color:${cmp.diff >= 0 ? "#c8ff2e" : "#ff5470"}">${cmp.diff >= 0 ? "+" : ""}${cmp.diff}</div>
        <div class="verdict">${cmp.diff > 0 ? esc(cmp.versionY.name) + " scores more on identical seeds"
          : cmp.diff < 0 ? esc(cmp.versionX.name) + " still scores more" : "dead level"}</div>
        <div class="changed" style="text-align:left;margin-top:8px"><b>${cmp.changedOrders.length} orders changed outcome</b>${changed || "<div>none</div>"}</div>
      </div>
      <div><table><tr><th>OPPONENT</th><th>${esc(cmp.versionX.name)}</th><th>${esc(cmp.versionY.name)}</th><th>Δ</th></tr>${rows}</table>
        <div class="card editor">
          <b style="font-size:21px;color:#c8ff2e">LIVE BOT EDITOR — edit params, run instantly</b>
          <div class="fields">
            <span><label>Margin +</label><input type="number" id="ed-margin" min="1" max="12" step="1" value="${state.editor.margin}"></span>
            <span><label>Min ceiling / cost</label><input type="number" id="ed-ratio" min="1" max="2.5" step="0.1" value="${state.editor.minCeilingRatio}"></span>
            <span><label>Endgame aggression</label><input type="number" id="ed-aggro" min="0" max="10" step="1" value="${state.editor.endgameAggression}"></span>
            <span><label>Opponent</label><select id="ed-opp">${botOptions(state.editor.opponentId)}</select></span>
            <button class="btn runbtn" id="ed-run">▶ RUN DUEL</button>
          </div>
          <div class="editorresult" id="ed-result"></div>
          <div class="note">Safe parameter editor (no user code): YourBot is built via defineBot and duels on seed ${esc(state.seed)} through the same engine. Full code interface on the Developer tab.</div>
        </div>
      </div>
    </div>`;
  document.getElementById("vx").addEventListener("change", (e) => { state.versionX = e.target.value; render(); });
  document.getElementById("vy").addEventListener("change", (e) => { state.versionY = e.target.value; render(); });
  document.getElementById("seed").addEventListener("change", (e) => { state.seed = e.target.value || "7"; render(); });
  const showEditorResult = () => {
    const r = runLiveBotEditorDuel(state.editor, botById(state.editor.opponentId), state.seed);
    document.getElementById("ed-result").innerHTML =
      `YourBot <b>${r.customScore}</b> — <b>${r.opponentScore}</b> ${esc(r.opponentBot.name)} · ` +
      `<span style="color:${r.customScore >= r.opponentScore ? "#c8ff2e" : "#ff5470"}">${esc(r.verdict)}</span>` +
      ` <span style="font-size:16px;color:#b9c6e8">seed ${esc(state.seed)} · hash ${r.log.hash.slice(0, 10)}</span>`;
  };
  document.getElementById("ed-run").addEventListener("click", () => {
    state.editor = {
      margin: document.getElementById("ed-margin").value,
      minCeilingRatio: document.getElementById("ed-ratio").value,
      endgameAggression: document.getElementById("ed-aggro").value,
      opponentId: document.getElementById("ed-opp").value,
    };
    showEditorResult();
  });
  showEditorResult(); // shot state shows a real run result, not an empty editor
}

function renderDeveloper() {
  const log = duel();
  app.innerHTML = `<h2>Developer — bot interface &amp; duel-log JSON</h2>
  <div class="grid2">
    <div class="card"><b style="font-size:20px">Write a bot</b>
      <pre>${esc(BOT_INTERFACE_EXAMPLE)}</pre>
      <div class="note">bid(state) sees orderIndex, ordersLeft, leg, seat, size, ceiling, cost,
      own capacity and scores, plus a seeded random(). Return an integer bid or null to pass.
      Valid iff cost &lt; bid ≤ ceiling and capacity ≥ size. No network, no clock, no unseeded randomness —
      that is what makes every duel replayable from its seed.</div></div>
    <div class="card"><b style="font-size:20px">Export / import duel log</b>
      <div class="note" style="margin:6px 0">Current duel: ${botById(log.bots[0]).name} vs ${botById(log.bots[1]).name},
      seed ${esc(log.seed)}, hash <b style="color:#38e1ff">${log.hash}</b></div>
      <textarea id="logbox" placeholder="Export fills this box; paste a log here and Import to verify + replay it.">${esc(state.exportText)}</textarea>
      <div class="controls" style="margin-top:10px">
        <button class="btn" id="export">Export JSON</button>
        <button class="btn" id="download">Download .json</button>
        <button class="btn" id="import">Import &amp; verify</button>
      </div>
      <div class="verdict" id="import-status">${esc(state.importStatus)}</div>
      <div class="note">Import recomputes the hash, verifies every per-order hash-chain link
      (chainHashForOrder / verifyHashChain) and replays the duel from seed + bot ids;
      all must match before the log is loaded into Replay. Edit one bid and the chain breaks at that order.</div></div>
  </div>`;
  document.getElementById("export").addEventListener("click", () => {
    state.exportText = exportDuelLogJson(log); render();
  });
  document.getElementById("download").addEventListener("click", () => downloadDuelLog(log));
  document.getElementById("import").addEventListener("click", () => {
    try {
      const result = importDuelLogJson(document.getElementById("logbox").value);
      if (!result.chainOk) {
        state.importStatus = `✗ hash-chain mismatch: ${result.chainReason} — log not trusted.`;
      } else if (!result.hashMatches || !result.replayMatches) {
        state.importStatus = `✗ hash mismatch (replayed ${result.replayedHash}) — log not trusted.`;
      } else {
        state.botA = result.log.bots[0]; state.botB = result.log.bots[1];
        state.seed = result.log.seed; state.cursor = 60; state.screen = "replay";
        state.importStatus = `✓ verified — hash + ${result.chainChecked} chain links + replay all match`;
        document.querySelectorAll("[data-screen]").forEach((b) =>
          b.classList.toggle("on", b.dataset.screen === "replay"));
      }
    } catch (err) { state.importStatus = `✗ ${err.message}`; }
    render();
  });
}

function render() {
  ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
     compare: renderCompare, developer: renderDeveloper })[state.screen]();
}
render();
