require("dotenv").config();

function bool(v, fallback) {
  if (v === undefined) return fallback;
  return String(v).toLowerCase() === "true";
}

function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// Point value per contract, in account currency, for symbols we know how
// to size. Extend this table if you trade other instruments.
// NQ/MNQ = Nasdaq-100 futures, ES/MES = S&P 500 futures.
const CONTRACT_SPECS = {
  NQ: { pointValue: 20, stopPoints: num(process.env.STOP_POINTS_NQ, 15), kind: "mini" },
  MNQ: { pointValue: 2, stopPoints: num(process.env.STOP_POINTS_MNQ, 15), kind: "micro" },
  ES: { pointValue: 50, stopPoints: num(process.env.STOP_POINTS_ES, 6), kind: "mini" },
  MES: { pointValue: 5, stopPoints: num(process.env.STOP_POINTS_MES, 6), kind: "micro" },
};

function parseWindows(raw) {
  if (!raw) return [];
  return raw.split(",").map((range) => {
    const [start, end] = range.trim().split("-");
    return { start, end };
  });
}

module.exports = {
  port: num(process.env.PORT, 3000),
  webhookSecret: process.env.WEBHOOK_SECRET || "",

  // Push notification (ntfy.sh) -- free, no login, no account needed.
  // Install the ntfy app and subscribe to this exact topic name.
  ntfyTopic: process.env.NTFY_TOPIC || "",

  risk: {
    riskPerTradePercent: num(process.env.RISK_PER_TRADE_PERCENT, 0.5),
    maxTradesPerDay: num(process.env.MAX_TRADES_PER_DAY, 4),
    rewardRiskMultiple: num(process.env.REWARD_RISK_MULTIPLE, 2),
  },

  // Real Alpha Futures Zero 100K parameters (update if you're on a
  // different account size/plan -- see help.alpha-futures.com).
  account: {
    startingBalance: num(process.env.ACCOUNT_STARTING_BALANCE, 100000),
    profitTarget: num(process.env.PROFIT_TARGET, 6000),
    maxLossLimit: num(process.env.MAX_LOSS_LIMIT, 3000), // EOD-trailing, freezes at startingBalance
    dailyLossGuard: num(process.env.DAILY_LOSS_GUARD, 2000),
    maxMinis: num(process.env.MAX_MINIS, 6),
    maxMicros: num(process.env.MAX_MICROS, 60),
  },

  contractSpecs: CONTRACT_SPECS,
  tradingWindows: parseWindows(process.env.TRADING_WINDOWS),

  frontMonth: {
    NQ: process.env.FRONT_MONTH_NQ || "",
    MNQ: process.env.FRONT_MONTH_MNQ || "",
    ES: process.env.FRONT_MONTH_ES || "",
    MES: process.env.FRONT_MONTH_MES || "",
  },
};
