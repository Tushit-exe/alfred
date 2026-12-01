// Alfred notifier: Claude Code runs this from its hooks.
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";

const { BOT_TOKEN, CHAT_ID, TG_USERNAME, CALL_AFTER_MIN = "3" } = process.env;

let input = {};
try { input = JSON.parse(readFileSync(0, "utf8")); } catch {}

const event = input.hook_event_name;
const project = basename(input.cwd || "your project");
const id = String(input.session_id || "default").replace(/[^\w-]/g, "");
const timer = join(tmpdir(), `jarvis-${id}`);

async function send(label, url, options = {}) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(50000) });
    if (!res.ok) console.error(`${label} failed: HTTP ${res.status}`);
  } catch (err) {
    console.error(`${label} failed: ${err.name}`);
  }
}

const text = (message) =>
  send("Text", `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT_ID, text: message }),
  });

const call = (message) =>
  send("Call", "https://api.callmebot.com/start.php?" + new URLSearchParams({
    user: TG_USERNAME, text: message, lang: "en-IN-Standard-B", rpt: "2",
  }));

if (event === "UserPromptSubmit") {
  writeFileSync(timer, String(Date.now())); // print nothing here
} else if (event === "Notification") {
  await text(`Alfred: ${project} needs you. ${input.message || ""}`);
} else if (event === "Stop") {
  let minutes = 0;
  try { minutes = (Date.now() - Number(readFileSync(timer, "utf8"))) / 60000; } catch {}
  const message = `Alfred: work on ${project} has stopped after ${Math.round(minutes)} minutes. Please check it.`;
  await text(message);
  if (TG_USERNAME && minutes >= Number(CALL_AFTER_MIN)) await call(message);
}
