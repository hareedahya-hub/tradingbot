const fs = require("fs");
const path = require("path");
const config = require("./config");

const JOURNAL_PATH = path.join(__dirname, "..", "journal.json");

function defaultState() {
  const startingBalance = config.account.startingBalance;
  return {
    startingBalance,
    currentBalance: startingBalance,
    balanceHigh: startingBalance, // ratchets up on every recorded outcome
    dayKey: null,
    dayStartBalance: startingBalance,
    signals: [], // every signal we ever notified on
    trades: [], // outcomes you report back (win/loss/scratch)
  };
}

function load() {
  if (!fs.existsSync(JOURNAL_PATH)) {
    const state = defaultState();
    save(state);
    return state;
  }
  return JSON.parse(fs.readFileSync(JOURNAL_PATH, "utf8"));
}

function save(state) {
  fs.writeFileSync(JOURNAL_PATH, JSON.stringify(state, null, 2));
}

function todayKey() {
  return new Date().toLocaleDateString("en-US", { timeZone: "America/New_York" });
}

function rollDayIfNeeded(state) {
  const key = todayKey();
  if (state.dayKey !== key) {
    state.dayKey = key;
    state.dayStartBalance = state.currentBalance;
  }
}

// MLL trails the account balance high, but freezes once it would push the
// floor past the starting balance (Alpha Futures' actual EOD-trailing MLL
// mechanic). We ratchet on every recorded trade outcome rather than
// strictly once-per-day, which is a deliberate, slightly-more-conservative
// simplification -- it can only make the floor freeze a little earlier
// than the real rule, never later.
function mllFloor(state) {
  return Math.min(state.balanceHigh - config.account.maxLossLimit, state.startingBalance);
}

function recordSignal(signal) {
  const state = load();
  rollDayIfNeeded(state);
  const entry = { id: Date.now().toString(36), ts: new Date().toISOString(), ...signal };
  state.signals.push(entry);
  save(state);
  return entry.id;
}

// Call this yourself (or have Claude do it in chat) after you know how a
// trade actually turned out: recordOutcome({ pnl: 380, note: "hit target" })
function recordOutcome({ signalId, pnl, note }) {
  const state = load();
  rollDayIfNeeded(state);

  state.currentBalance += pnl;
  if (state.currentBalance > state.balanceHigh) state.balanceHigh = state.currentBalance;

  state.trades.push({
    ts: new Date().toISOString(),
    signalId: signalId || null,
    pnl,
    note: note || "",
    balanceAfter: state.currentBalance,
  });

  save(state);
  return getStatus();
}

function getStatus() {
  const state = load();
  rollDayIfNeeded(state);
  save(state);

  const floor = mllFloor(state);
  const distanceToMLL = state.currentBalance - floor;

  const dailyLossSoFar = Math.max(0, state.dayStartBalance - state.currentBalance);
  const distanceToDailyGuard = config.account.dailyLossGuard - dailyLossSoFar;

  const totalProfit = state.currentBalance - state.startingBalance;
  const percentToTarget = Math.min(100, Math.max(0, (totalProfit / config.account.profitTarget) * 100));

  const wins = state.trades.filter((t) => t.pnl > 0).length;
  const losses = state.trades.filter((t) => t.pnl < 0).length;
  const scratches = state.trades.filter((t) => t.pnl === 0).length;
  const winRate = state.trades.length ? (wins / state.trades.length) * 100 : null;

  return {
    startingBalance: state.startingBalance,
    currentBalance: state.currentBalance,
    balanceHigh: state.balanceHigh,
    mllFloor: floor,
    distanceToMLL,
    dayStartBalance: state.dayStartBalance,
    dailyLossSoFar,
    distanceToDailyGuard,
    profitTarget: config.account.profitTarget,
    totalProfit,
    percentToTarget,
    tradeCount: state.trades.length,
    wins,
    losses,
    scratches,
    winRate,
  };
}

// Used by riskManager before allowing a new signal to notify/trade.
function checkRisk() {
  const status = getStatus();
  const state = load();

  if (status.distanceToMLL <= 0) {
    return { allowed: false, reason: "Maximum Loss Limit reached -- account would be liquidated." };
  }
  if (status.distanceToDailyGuard <= 0) {
    return { allowed: false, reason: `Daily Loss Guard ($${config.account.dailyLossGuard}) reached for today.` };
  }
  if (status.totalProfit >= status.profitTarget) {
    return { allowed: false, reason: "Profit target already reached -- stop trading and lock it in." };
  }

  const tradesToday = state.trades.filter((t) => {
    const d = new Date(t.ts).toLocaleDateString("en-US", { timeZone: "America/New_York" });
    return d === todayKey();
  }).length;
  if (tradesToday >= config.risk.maxTradesPerDay) {
    return { allowed: false, reason: `Already ${tradesToday} trades logged today (max ${config.risk.maxTradesPerDay}).` };
  }

  return { allowed: true, reason: null, balance: status.currentBalance };
}

module.exports = { recordSignal, recordOutcome, getStatus, checkRisk, JOURNAL_PATH };
