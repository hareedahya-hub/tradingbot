const config = require("./config");
const journal = require("./journal");

// Position sizing: risk a fixed % of current account balance off the
// symbol's stop distance, then hard-cap at Alpha Futures' max position
// rules so a sizing bug can never suggest more than the account is
// allowed to hold regardless.
function computeQuantity(balance, symbol) {
  const spec = config.contractSpecs[symbol];
  if (!spec) {
    throw new Error(`No contract spec for symbol "${symbol}" -- add it to config.js`);
  }

  const riskAmount = balance * (config.risk.riskPerTradePercent / 100);
  const riskPerContract = spec.stopPoints * spec.pointValue;
  let qty = Math.max(1, Math.floor(riskAmount / riskPerContract));

  const cap = spec.kind === "micro" ? config.account.maxMicros : config.account.maxMinis;
  if (qty > cap) qty = cap;

  return { qty, spec };
}

// checkRisk() lives in journal.js -- it's the single source of truth for
// account balance, MLL, Daily Loss Guard, and profit target, all driven by
// the trades you report back rather than a live broker connection.
module.exports = { checkRisk: journal.checkRisk, computeQuantity };
