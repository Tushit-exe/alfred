// Run once: node setup.mjs
import { createInterface } from "node:readline/promises";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const stop = (message) => { console.error("\n" + message); process.exit(1); };
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 6)) stop("Please update Node.js to 20.6 or newer.");

const here = dirname(fileURLToPath(import.meta.url));
const jarvis = join(homedir(), ".jarvis");
const claude = join(homedir(), ".claude");
const settingsFile = join(claude, "settings.json");

// Read settings first, so a broken file stops us before anything changes.
let settings = {};
if (existsSync(settingsFile)) {
  try { settings = JSON.parse(readFileSync(settingsFile, "utf8")); }
  catch { stop(`${settingsFile} is not valid JSON. Nothing was changed.`); }
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const token = (await rl.question("Bot token from BotFather: ")).trim();
await rl.question("Send any message to your new bot in Telegram, then press Enter. ");

const api = async (method, body) => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json();
  if (!data.ok) stop(`Telegram said: ${data.description}`);
  return data.result;
};

const chat = (await api("getUpdates")).reverse().find((u) => u.message?.chat.type === "private")?.message.chat;
if (!chat) stop("No message found. Message your bot, then run this again.");

let username = (await rl.question("Your Telegram username for calls (Enter to skip calls): ")).trim();
if (username && !username.startsWith("@")) username = "@" + username;
rl.close();

mkdirSync(jarvis, { recursive: true });
copyFileSync(join(here, "notify.mjs"), join(jarvis, "notify.mjs"));
const envFile = join(jarvis, ".env");
writeFileSync(envFile, `BOT_TOKEN=${token}\nCHAT_ID=${chat.id}\nTG_USERNAME=${username}\nCALL_AFTER_MIN=3\n`);
chmodSync(envFile, 0o600);

mkdirSync(claude, { recursive: true });
if (existsSync(settingsFile)) copyFileSync(settingsFile, `${settingsFile}.backup-${Date.now()}`);
const command = `node --env-file="${envFile}" "${join(jarvis, "notify.mjs")}"`;
settings.hooks ||= {};
for (const event of ["UserPromptSubmit", "Notification", "Stop"]) {
  settings.hooks[event] ||= [];
  if (!JSON.stringify(settings.hooks[event]).includes("notify.mjs")) {
    settings.hooks[event].push({ hooks: [{ type: "command", command }] });
  }
}
writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + "\n");

await api("sendMessage", { chat_id: chat.id, text: "Alfred is set up and ready." });
console.log("\nDone. Check Telegram for a message, then restart Claude Code.");
