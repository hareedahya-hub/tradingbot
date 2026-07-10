const config = require("./config");

function nowInNewYork() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());

  const hour = parts.find((p) => p.type === "hour").value;
  const minute = parts.find((p) => p.type === "minute").value;
  return `${hour}:${minute}`;
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// Checks the current America/New_York time against the checklist's key
// session windows (8:30, 9:50-10:15, 1PM, 3PM by default -- see .env).
function isWithinTradingWindow() {
  const nowStr = nowInNewYork();
  const nowMin = toMinutes(nowStr);

  const windows = config.tradingWindows;
  if (windows.length === 0) return { ok: true, nowStr }; // no restriction configured

  for (const w of windows) {
    const start = toMinutes(w.start);
    const end = toMinutes(w.end);
    if (nowMin >= start && nowMin <= end) {
      return { ok: true, nowStr };
    }
  }
  return { ok: false, nowStr };
}

module.exports = { isWithinTradingWindow };
