const axios = require("axios");
const config = require("./config");
const { log } = require("./logger");

// Sends a push notification via ntfy.sh -- free, no account, no login.
// Install the ntfy app (iOS/Android) and subscribe to config.ntfyTopic.
async function sendPush({ title, message, priority = "urgent" }) {
  if (!config.ntfyTopic) {
    log("notify_skipped_no_topic", { title, message });
    return;
  }
  try {
    await axios.post(`https://ntfy.sh/${config.ntfyTopic}`, message, {
      headers: {
        Title: title,
        Priority: priority, // "urgent" makes it bypass silent/DND on most setups
        Tags: "chart_with_upwards_trend",
      },
    });
    log("notify_sent", { title, message });
  } catch (err) {
    log("notify_error", { error: err.message });
  }
}

module.exports = { sendPush };
