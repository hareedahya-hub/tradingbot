# BGC Trading Bot -- Webhook Receiver (notification-only)

Receives TradingView alerts, applies risk/MLL/Daily-Loss-Guard/trading-window
checks, and sends you a push notification with the exact trade ticket
(direction, contracts, entry, stop, target). **It never places any order --
you place every trade yourself in the Tradovate app.** This is deliberate:
Alpha Futures prohibits automated/bot order execution, so this project only
ever notifies.

Pipeline: **TradingView alert -> this server -> risk checks -> push
notification to your phone -> you place the trade manually**.

Two independent signal sources feed the same webhook:

- **BGC** -- the paid Golden Pocket Pro+ / Big Gains Club indicator
  (invite-only script, `signal` values `BGC_ENTRY_LONG/SHORT`,
  `BGC_POTENTIAL_LONG/SHORT`).
- **Custom** -- `pine/custom-ict-smc-strategy.pine`, an independent,
  from-scratch implementation of liquidity sweep -> market structure shift
  -> FVG -> OTE/golden-pocket retracement (+ optional SMT divergence),
  written so signals don't depend on the BGC script (`signal` values
  `CUSTOM_ENTRY_LONG/SHORT`, `CUSTOM_POTENTIAL_LONG/SHORT`). See the
  Pine file's header comment for the concepts it implements and its honest
  limitations.

Both run in parallel right now on purpose -- every signal is tagged with
its `source` in the journal so you can compare real performance (see
`GET /stats` below) before deciding whether to keep, tighten, or drop
either one. Nothing auto-adjusts itself; the stats are report-only.

## What this does NOT do

- **Stops/targets are fixed-point placeholders** (`STOP_POINTS_*` in
  `.env`), not swing/manipulation-based stops. Both signal sources only
  tell you a setup fired -- not the exact swing levels behind it (BGC's
  script is invite-only; the custom script's real swing levels are visible
  on your chart, but the webhook payload only carries `price`).
- The custom Pine script is a heuristic rules-based approximation of the
  ICT/SMC concepts, not a certified strategy. Watch its plotted markers
  (sweep triangles, MSS labels, OTE zone boxes) against real setups on your
  chart for a while before trusting its alerts as much as BGC's.
- Futures contracts roll quarterly -- update `FRONT_MONTH_*` in `.env`
  every roll or the ticket will reference the wrong/expired contract.

## Setup

1. Install Node.js 18+ if you don't have it.
2. In this folder:
   ```
   npm install
   cp .env.example .env
   ```
3. Fill in `.env`:
   - `WEBHOOK_SECRET`: make up a long random string.
   - `NTFY_TOPIC`: your ntfy.sh topic (install the ntfy app, subscribe to a
     random topic string, put that string here).
   - The Alpha Futures account parameters (`PROFIT_TARGET`, `MAX_LOSS_LIMIT`,
     `DAILY_LOSS_GUARD`, etc.) -- match these to your actual account, not
     the defaults.

### Running it

```
npm start
```

You'll see a log line with the webhook URL, e.g.
`http://<your-host>:3000/webhook/bgc`. For real use, deploy this to an
always-on host (Render, Railway, a VPS) -- your own computer doesn't need
to stay on once it's deployed.

## Setting up the TradingView alerts

### BGC (Golden Pocket Pro+)

Four alert conditions: `BGC Entry LONG`, `BGC Entry SHORT`,
`BGC Potential LONG`, `BGC Potential SHORT`.

1. Right-click the chart (with the indicator loaded) -> **Add Alert**.
2. Condition: pick the indicator, then the specific signal.
3. Trigger: **Once per bar close** (not "Once only", or the alert
   deactivates after firing once).
4. Webhook URL: your server's public URL + `/webhook/bgc`. (Requires
   2FA enabled on your TradingView account -- Settings -> Account and
   Security -- before the Webhook URL checkbox will stick.)
5. Message field -- paste this, adjusting `signal` per alert:

   ```json
   {"secret": "YOUR_WEBHOOK_SECRET", "signal": "BGC_ENTRY_LONG", "ticker": "{{ticker}}", "price": "{{close}}", "time": "{{time}}"}
   ```

   Use `BGC_ENTRY_SHORT`, `BGC_POTENTIAL_LONG`, `BGC_POTENTIAL_SHORT` for
   the other three.

### Custom (independent ICT/SMC script)

1. Open the Pine Editor on TradingView, paste in the contents of
   `pine/custom-ict-smc-strategy.pine`, and click **Add to chart**.
2. Same alert setup as above, but pick this indicator as the condition
   and its four sub-conditions: `CUSTOM Entry LONG`, `CUSTOM Entry SHORT`,
   `CUSTOM Potential LONG`, `CUSTOM Potential SHORT`.
3. Same webhook URL (`/webhook/bgc` -- the endpoint is source-agnostic).
4. Message field, adjusting `signal` per alert:

   ```json
   {"secret": "YOUR_WEBHOOK_SECRET", "signal": "CUSTOM_ENTRY_LONG", "setup": "sweep_mss_ote", "ticker": "{{ticker}}", "price": "{{close}}", "time": "{{time}}"}
   ```

   Use `CUSTOM_ENTRY_SHORT`, `CUSTOM_POTENTIAL_LONG`, `CUSTOM_POTENTIAL_SHORT`
   for the other three. The `setup` field is what `/stats` groups by --
   keep it as `sweep_mss_ote` unless you add a second custom setup type
   later.

`secret` must match `WEBHOOK_SECRET` in your `.env` for every alert,
regardless of source.

## Tracking performance -- report only, nothing auto-adjusts

After you place (or skip) a trade, tell the bot how it turned out:

```bash
curl -X POST https://<your-host>/outcome \
  -H "Content-Type: application/json" \
  -d '{"signalId": "the id from the push notification", "pnl": 300, "note": "hit target"}'
```

Then check `GET /status` for overall account progress (profit target,
MLL, Daily Loss Guard, win rate), or `GET /stats` for a breakdown by
signal source and setup type:

```json
{
  "bySource": [
    { "source": "custom", "trades": 14, "wins": 9, "losses": 5, "winRate": 64.3, "totalPnl": 1820, "avgPnl": 130 },
    { "source": "bgc",    "trades": 22, "wins": 13, "losses": 9, "winRate": 59.1, "totalPnl": 2100, "avgPnl": 95 }
  ],
  "bySetup": [ ... same shape, grouped by source + setup ... ]
}
```

This is the actual evidence for deciding whether the custom strategy is
good enough to stand on its own, or whether BGC is still pulling more
weight -- nothing here changes risk parameters or entry criteria on its
own; that decision is always yours.

## Testing the webhook without touching anything

```bash
curl -X POST http://localhost:3000/webhook/bgc \
  -H "Content-Type: application/json" \
  -d '{"secret":"YOUR_WEBHOOK_SECRET","signal":"CUSTOM_ENTRY_LONG","setup":"sweep_mss_ote","ticker":"CME_MINI:NQ1!","price":"20500.25"}'
```

Check `logs/trades.log` -- every decision, rejection, and reason gets
written there in order.

## Risk parameters

All in `.env`. Match these to your actual Alpha Futures account rules, not
the defaults. Getting these wrong in the generous direction risks the
funded account; getting them wrong in the strict direction just means
fewer trades, which is the safer side to err on.
