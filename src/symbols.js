const config = require("./config");

// TradingView tickers look like "CME_MINI:NQ1!", "NQ1!", "NASDAQ:NQ1!", etc.
// Pull out the base root symbol (NQ, MNQ, ES, MES) regardless of exchange
// prefix or continuous-contract suffix.
function extractBaseSymbol(tvTicker) {
  const afterColon = tvTicker.includes(":") ? tvTicker.split(":")[1] : tvTicker;
  const root = afterColon.replace(/[0-9!]+$/g, ""); // strip trailing "1!" etc.
  return root.toUpperCase();
}

// Resolves a TradingView ticker to the actual Tradovate contract symbol,
// using the front-month mapping in .env.
function resolveTradovateSymbol(tvTicker) {
  const base = extractBaseSymbol(tvTicker);
  const resolved = config.frontMonth[base];
  if (!resolved) {
    throw new Error(
      `No front-month mapping for base symbol "${base}" (from ticker "${tvTicker}"). ` +
        `Add FRONT_MONTH_${base} to your .env.`
    );
  }
  return { base, symbol: resolved };
}

module.exports = { extractBaseSymbol, resolveTradovateSymbol };
