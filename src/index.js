const app = require("./server");
const config = require("./config");
const { log } = require("./logger");

app.listen(config.port, () => {
  log("server_started", {
    port: config.port,
    ntfyTopic: config.ntfyTopic ? "configured" : "MISSING",
  });
  console.log(
    `\nBGC webhook receiver listening on port ${config.port}\n` +
      `Push notifications: ${config.ntfyTopic ? `ntfy.sh/${config.ntfyTopic}` : "NOT CONFIGURED -- set NTFY_TOPIC in .env"}\n` +
      `Webhook URL to give TradingView: http://<your-host>:${config.port}/webhook/bgc\n` +
      `Check progress any time: http://localhost:${config.port}/status\n`
  );
});
