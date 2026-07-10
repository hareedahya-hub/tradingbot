# BGC Trading Bot -- Webhook Receiver

Receives TradingView alerts from the **Golden Pocket Pro+ / Big Gains Club**
indicator, applies risk management and a trading-window filter, then (once
you turn off dry-run) places bracket orders on Tradovate.

Pipeline: **TradingView alert -> this server -> risk checks -> Tradovate
order**.

## What this does NOT do yet

This is a v1 scaffold, not a finished black box. Read this before trusting
it with real money:

- **Stops/targets are fixed-point placeholders**, not the real swing/
  manipulation-low logic from the checklist. The Golden Pocket Pro+ script
  is invite-only, so its alert only tells us a signal fired -- not the exact
  price levels behind it. Real swing-based stops would need their own
  market-structure detection against live bars, which is a follow-on
  project, not this one.
- It does not independently verify all 5 checklist conditions (key level,
  manipulation, SMT divergence, displacement, equal-highs/lows target) --
  it trusts the indicator's own "Entry" signal to mean those already lined
  up. If you want a second opinion, use "Potential" alerts as an early
  heads-up and confirm manually before the "Entry" fires.
- Futures contracts roll quarterly -- you must update `FRONT_MONTH_*` in
  `.env` every roll or it'll try to trade the wrong/expired contract.

## Setup

1. Install Node.js 18+ if you don't have it.
2. In this folder:
   ```
   npm install
   cp .env.example .env
   ```
3. Fill in `.env`:
   - `WEBHOOK_SECRET`: make up a long random string.
   - `TRADOVATE_*`: your Tradovate login + API keys (see below). Leave
     these blank for now if you just want to test the logging/risk logic
     in dry-run -- the bot skips live balance checks when it can't
     authenticate and `DRY_RUN=true`.
   - Leave `DRY_RUN=true` until you've watched it log decisions for a
     while and they look right.

### Getting Tradovate API credentials

1. Log into tradovate.com, go to **Settings -> API Access**, and enable the
   API add-on (paid, separate from your funded/eval account).
2. Generate an API key -- this gives you a `cid` and `sec` for `.env`.
3. Once you can authenticate, call `GET /account/list` (or check the
   Tradovate community forum examples) to find your `accountId` and
   `accountSpec` for the specific account you want this bot trading.
4. Start on the **demo** environment (`TRADOVATE_ENV=demo`) -- never point
   this at your live/funded account until you've watched it behave
   correctly on demo first.

### Running it

```
npm start
```

You'll see a log line with the webhook URL, e.g.
`http://<your-host>:3000/webhook/bgc`.

For local testing, TradingView needs a public URL, not `localhost`. Use a
tunnel tool like `ngrok` (`ngrok http 3000`) to get a temporary public URL,
or deploy this to a small always-on host (Render, Railway, a VPS) for
real use -- your computer needs to be on and this process running for
alerts to ever reach it.

## Setting up the TradingView alerts

You have four alert conditions available on the Golden Pocket Pro+
indicator: `BGC Entry LONG`, `BGC Entry SHORT`, `BGC Potential LONG`,
`BGC Potential SHORT`. Create one alert per condition:

1. Right-click the chart (with the indicator loaded) -> **Add Alert**.
2. Condition: pick the indicator, then the specific signal (e.g. "BGC Entry
   LONG").
3. Webhook URL: your server's public URL + `/webhook/bgc`.
4. Message field -- paste this, adjusting `signal` per alert:

   ```json
   {"secret": "YOUR_WEBHOOK_SECRET", "signal": "BGC_ENTRY_LONG", "ticker": "{{ticker}}", "price": "{{close}}", "time": "{{time}}"}
   ```

   Use `BGC_ENTRY_SHORT`, `BGC_POTENTIAL_LONG`, `BGC_POTENTIAL_SHORT` for
   the other three alerts respectively. `secret` must match `WEBHOOK_SECRET`
   in your `.env`.

## Testing without touching Tradovate at all

With `DRY_RUN=true`, hit the endpoint yourself to see the full decision
pipeline (time window, risk check, position sizing, stop/target) without
placing anything:

```bash
curl -X POST http://localhost:3000/webhook/bgc \
  -H "Content-Type: application/json" \
  -d '{"secret":"YOUR_WEBHOOK_SECRET","signal":"BGC_ENTRY_LONG","ticker":"CME_MINI:NQ1!","price":"20500.25"}'
```

Check `logs/trades.log` -- every decision, rejection, and reason gets
written there in order, so you can review a week of would-have-been trades
before ever risking money.

## Risk parameters

All in `.env`. The daily-loss and trailing-drawdown percentages are
placeholders -- put in your actual prop firm's rules, not the defaults.
Getting these wrong in the generous direction risks the funded account;
getting them wrong in the strict direction just means fewer trades, which
is the safer side to err on.
