const express = require("express");
const config = require("./config");
const { log } = require("./logger");
const { isWithinTradingWindow } = require("./tradingWindow");
const { checkRisk, computeQuantity } = require("./riskManager");
const { resolveTradovateSymbol } = require("./symbols");
const { sendPush } = require("./notifier");
const journal = require("./journal");

const app = express();
app.use(express.json());

// Signals either the BGC Golden Pocket Pro+ indicator OR the independent
// custom ICT/SMC script (pine/custom-ict-smc-strategy.pine) can fire.
// ENTRY signals are the actionable ones; POTENTIAL signals are early
// heads-up warnings we log but do not notify a full ticket for. Every
// signal gets tagged with a "source" (bgc vs custom) so the journal can
// report which one is actually performing -- see GET /stats.
const ENTRY_SIGNALS = {
  BGC_ENTRY_LONG: "Buy",
  BGC_ENTRY_SHORT: "Sell",
  CUSTOM_ENTRY_LONG: "Buy",
  CUSTOM_ENTRY_SHORT: "Sell",
};
const POTENTIAL_SIGNALS = new Set([
  "BGC_POTENTIAL_LONG",
  "BGC_POTENTIAL_SHORT",
  "CUSTOM_POTENTIAL_LONG",
  "CUSTOM_POTENTIAL_SHORT",
]);

function sourceForSignal(signal) {
  return signal && signal.startsWith("CUSTOM_") ? "custom" : "bgc";
}

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

// Check your progress toward the profit target / MLL / Daily Loss Guard
// any time: GET /status
app.get("/status", (req, res) => {
  res.json(journal.getStatus());
});

// Report-only performance breakdown by signal source (bgc vs custom) and by
// setup type, computed from the outcomes you report via POST /outcome. This
// never auto-adjusts anything -- it just tells you what's working so you
// can decide whether to keep, tighten, or drop a source yourself.
app.get("/stats", (req, res) => {
  res.json(journal.getStatsBySource());
});

// After you manually take (or skip) a trade, tell the bot how it turned
// out so the journal and risk gates stay accurate:
// POST /outcome  { "signalId": "...", "pnl": 380, "note": "hit target" }
app.post("/outcome", (req, res) => {
  const { signalId, pnl, note } = req.body || {};
  if (typeof pnl !== "number") {
    return res.status(400).json({ ok: false, reason: "pnl must be a number (negative for a loss)" });
  }
  const status = journal.recordOutcome({ signalId, pnl, note });
  return res.json({ ok: true, status });
});

app.post("/webhook/bgc", async (req, res) => {
  const body = req.body || {};
  log("webhook_received", { body });

  // 1. Auth check -- TradingView can't send custom headers on free plans,
  // so the shared secret rides inside the JSON payload instead.
  if (!config.webhookSecret || body.secret !== config.webhookSecret) {
    log("webhook_rejected", { reason: "bad secret" });
    return res.status(401).json({ ok: false, reason: "bad secret" });
  }

  const { signal, ticker, price, setup } = body;
  const source = sourceForSignal(signal);
  const sourceLabel = source === "custom" ? "Custom ICT/SMC" : "BGC";

  // 2. Potential signals are informational only -- a light heads-up push,
  // no position sizing, no risk gate.
  if (POTENTIAL_SIGNALS.has(signal)) {
    log("signal_potential_logged", { signal, source, ticker, price });
    await sendPush({
      title: `${sourceLabel} heads-up (potential)`,
      message: `${signal} on ${ticker} near ${price} -- not confirmed yet, just a watch signal.`,
      priority: "default",
    });
    return res.json({ ok: true, action: "notified_potential", source });
  }

  // 3. Must be a recognized entry signal.
  const action = ENTRY_SIGNALS[signal];
  if (!action) {
    log("webhook_rejected", { reason: "unknown signal", signal });
    return res.status(400).json({ ok: false, reason: "unknown signal" });
  }

  // 4. Time-window filter -- only notify during the checklist's key sessions.
  const window = isWithinTradingWindow();
  if (!window.ok) {
    log("signal_rejected_time_window", { signal, ticker, nowStr: window.nowStr });
    return res.json({ ok: true, action: "rejected_outside_trading_window" });
  }

  // 5. Risk / MLL / Daily Loss Guard / profit-target gate (see journal.js).
  const risk = checkRisk();
  if (!risk.allowed) {
    log("signal_rejected_risk", { signal, source, ticker, reason: risk.reason });
    await sendPush({
      title: `${sourceLabel} signal skipped`,
      message: `${signal} on ${ticker} fired but was blocked: ${risk.reason}`,
    });
    return res.json({ ok: true, action: "rejected_by_risk_manager", reason: risk.reason, source });
  }

  // 6. Resolve symbol, compute size (capped at Alpha Futures' max position), stop, and target.
  let base, symbol, qty, spec;
  try {
    ({ base, symbol } = resolveTradovateSymbol(ticker));
    ({ qty, spec } = computeQuantity(risk.balance, base));
  } catch (err) {
    log("signal_rejected_symbol_error", { signal, ticker, error: err.message });
    return res.status(400).json({ ok: false, reason: err.message });
  }

  const entryPrice = Number(price);
  const stopDistance = spec.stopPoints;
  const targetDistance = stopDistance * config.risk.rewardRiskMultiple;
  const stopPrice = action === "Buy" ? entryPrice - stopDistance : entryPrice + stopDistance;
  const targetPrice = action === "Buy" ? entryPrice + targetDistance : entryPrice - targetDistance;

  const decision = {
    signal,
    source,
    setup: setup || null,
    base,
    symbol,
    action,
    qty,
    entryPrice,
    stopPrice,
    targetPrice,
  };
  log("trade_decision", decision);
  const signalId = journal.recordSignal(decision);

  // 7. Push the full, ready-to-enter ticket to your phone. You place it
  // yourself in the Tradovate app -- this never touches any broker API.
  const dir = action === "Buy" ? "LONG" : "SHORT";
  await sendPush({
    title: `${sourceLabel} ${dir} -- ${base}`,
    message:
      `${qty} contract(s) ${dir} ${symbol}\n` +
      `Entry: ~${entryPrice}\n` +
      `Stop: ${stopPrice}\n` +
      `Target: ${targetPrice}\n` +
      `(signal id ${signalId})`,
  });

  return res.json({ ok: true, action: "notified", decision, signalId });
});

module.exports = app;
