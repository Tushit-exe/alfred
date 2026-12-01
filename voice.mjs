// Alfred voice: send a voice note in Telegram, hear the answer.
// Run: node --env-file="$HOME/.jarvis/.env" ~/.jarvis/voice.mjs /path/to/project
import { spawn, execFile } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, realpathSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, sep } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const { BOT_TOKEN, CHAT_ID, GROQ_API_KEY, VOICE = "Rishi", EDGE_VOICE = "en-GB-RyanNeural", EDGE_RATE = "+20%", BRIEF_AT = "09:00",
  SITES = "", CHECK_MINUTES = "5" } = process.env;
const stop = (m) => { console.error(m); process.exit(1); };
if (!BOT_TOKEN || !CHAT_ID) stop("Run setup.mjs first.");
if (!GROQ_API_KEY) stop("Add GROQ_API_KEY to ~/.jarvis/.env first.");
if (!process.argv[2]) stop("Add the project folder after voice.mjs");

const project = realpathSync(process.argv[2]);
const secrets = realpathSync(join(homedir(), ".jarvis"));
if ((secrets + sep).startsWith(project + sep)) stop("Pick a single project folder, not your home folder.");

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function telegram(method, body, ms = 60000) {
  const form = body instanceof FormData;
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: form ? {} : { "content-type": "application/json" },
    body: form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`Telegram: ${data.description}`);
  return data.result;
}

// Short notices are text only, so Alfred stays quick.
async function say(message, aloud = true) {
  console.log("Alfred:", message);
  await telegram("sendMessage", { chat_id: CHAT_ID, text: message.slice(0, 4000) });
  if (!aloud) return;
  const dir = mkdtempSync(join(tmpdir(), "alfred-"));
  try {
    const spoken = message.replace(/[*_`#>]/g, "").slice(0, 900);
    let audio = join(dir, "a.mp3"), type = "audio/mpeg";
    try {
      await run(join(secrets, "tts", "bin", "edge-tts"),
        [`--voice=${EDGE_VOICE}`, `--rate=${EDGE_RATE}`, `--text=${spoken}`, `--write-media=${audio}`],
        { timeout: 60000 });
    } catch (err) {
      console.error("Natural voice unavailable, using the Mac voice:", String(err.stderr || err.code).trim().slice(-200));
      const aiff = join(dir, "a.aiff");
      const speak = (voice) => run("say", [...voice, "-r", process.env.RATE || "200", "-o", aiff, "--", spoken]);
      await speak(["-v", VOICE]).catch(() => speak([]));
      audio = join(dir, "a.m4a");
      type = "audio/mp4";
      await run("afconvert", ["-f", "m4af", "-d", "aac", aiff, audio]);
    }
    const form = new FormData();
    form.append("chat_id", CHAT_ID);
    form.append("voice", new Blob([readFileSync(audio)], { type }), type === "audio/mpeg" ? "alfred.mp3" : "alfred.m4a");
    await telegram("sendVoice", form);
  } catch (err) {
    console.error("Voice reply failed:", err.message);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function transcribe(fileId) {
  const file = await telegram("getFile", { file_id: fileId });
  const audio = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`);
  if (!audio.ok) throw new Error("Could not download the voice note");
  const form = new FormData();
  form.append("model", "whisper-large-v3-turbo");
  form.append("language", "en");
  form.append("file", new Blob([await audio.arrayBuffer()]), "voice.ogg");
  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${GROQ_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Groq returned HTTP ${res.status}`);
  return (await res.json()).text.trim();
}

let session, started = 0, pending;

function askClaude(prompt, canEdit) {
  const tools = canEdit ? "Read,Glob,Grep,Edit,Write" : "Read,Glob,Grep";
  const args = ["-p", "--restricted", "--strict-mcp-config", "--output-format", "json",
    "--tools", tools, "--allowedTools", tools, "--permission-mode", canEdit ? "acceptEdits" : "dontAsk",
    "--append-system-prompt", "You are Alfred, a courteous butler. Address the user as Sir. Your reply is read aloud, so answer in plain speech under 100 words. Say honestly what you could not do."];
  if (session) args.push("--resume", session);
  const env = { ...process.env };
  delete env.BOT_TOKEN;
  delete env.GROQ_API_KEY;
  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, { cwd: project, env, timeout: 600000 });
    let out = "", errors = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (errors += d));
    child.on("error", reject);
    child.on("close", () => {
      try {
        const data = JSON.parse(out);
        if (data.is_error) return reject(new Error(data.result || data.subtype));
        session = data.session_id;
        resolve(data.result);
      } catch { reject(new Error(errors.trim().slice(-300) || "Claude Code stopped without a reply")); }
    });
    child.stdin.end(prompt);
  });
}

async function work(prompt, canEdit) {
  started = Date.now();
  const updates = setInterval(() => {
    say(`Still working, Sir. ${Math.round((Date.now() - started) / 60000)} minutes so far.`, false).catch(() => {});
  }, 120000);
  try {
    await say("Right away, Sir.", false);
    await say(await askClaude(prompt, canEdit));
  } catch (err) {
    await say(`I'm afraid that failed, Sir. ${err.message}`).catch(() => {});
  } finally {
    clearInterval(updates);
    started = 0;
  }
}

// Tasks and the last briefing date are kept in one small file.
const taskFile = join(secrets, "tasks.json");
const load = () => existsSync(taskFile) ? JSON.parse(readFileSync(taskFile, "utf8")) : { tasks: [], briefed: "" };
const save = (data) => writeFileSync(taskFile, JSON.stringify(data, null, 2));
const numbers = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function list(tasks) {
  if (!tasks.length) return "You have no pending tasks.";
  const count = tasks.length === 1 ? "1 pending task" : `${tasks.length} pending tasks`;
  return `You have ${count}.\n${tasks.map((t, i) => `${i + 1}. ${t}.`).join("\n")}`;
}

function taskCommand(text, word) {
  const data = load();
  if (/^add (a )?task\b/i.test(word)) {
    const task = text.replace(/^\W*add\W+(a\W+)?task\b[\s:,.\-]*/i, "").replace(/[.\s]+$/, "");
    if (!task) return say("Tell me the task after saying add task, Sir.");
    data.tasks.push(task);
    save(data);
    return say(`Added, Sir. Task ${data.tasks.length}: ${task}.`);
  }
  const done = text.toLowerCase().match(/^\W*(?:done|complete|remove)(?:\W+task)?(?:\W+number)?\W+(\d+|[a-z]+)\W*$/);
  if (done) {
    const n = Number(done[1]) || numbers.indexOf(done[1]) + 1;
    if (!data.tasks[n - 1]) return say("I couldn't find that task number, Sir. Say my tasks to hear the list.");
    const [finished] = data.tasks.splice(n - 1, 1);
    save(data);
    return say(`Well done, Sir. I've cleared: ${finished}.`);
  }
  if (["tasks", "my tasks", "list tasks", "briefing"].includes(word)) return say(list(data.tasks));
}

async function briefing() {
  const now = new Date();
  const today = now.toLocaleDateString("en-CA");
  const time = now.toTimeString().slice(0, 5);
  const data = load();
  if (data.briefed === today || time < BRIEF_AT) return;
  await say(`Here is your briefing for ${now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}, Sir. ${list(data.tasks)}`);
  save({ ...load(), briefed: today });
}

// Website watchman: two failed checks in a row count as down.
const sites = SITES.split(",").map((url) => url.trim()).filter(Boolean)
  .map((url) => ({ url, name: url.replace(/^https?:\/\//, "").replace(/\/$/, ""), fails: 0, since: 0 }));

async function check(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    await res.body?.cancel();
    return res.ok ? "" : `it returned error ${res.status}`;
  } catch (err) {
    return err.name === "TimeoutError" ? "it did not answer within 20 seconds" : "I could not connect";
  }
}

let watching = false;
async function watch() {
  if (watching) return;
  watching = true;
  for (const site of sites) {
    try {
      const problem = await check(site.url);
      if (problem) {
        site.fails++;
        if (site.fails >= 2 && !site.since) {
          await say(`Sir, ${site.name} appears to be down: ${problem}.`);
          site.since = Date.now();
        }
      } else {
        if (site.since) {
          await say(`Good news, Sir. ${site.name} is back up after about ${Math.round((Date.now() - site.since) / 60000)} minutes.`);
          site.since = 0;
        }
        site.fails = 0;
      }
    } catch (err) {
      console.error("Website alert failed:", err.message);
    }
  }
  watching = false;
}

async function report() {
  const lines = await Promise.all(sites.map(async (site) => {
    const problem = await check(site.url);
    return problem ? `${site.name} has a problem: ${problem}.` : `${site.name} is up.`;
  }));
  return say(lines.join(" ") || "No websites are set up yet, Sir.");
}

async function handle(message) {
  // Only you, only in your private chat, and nothing forwarded.
  if (String(message.chat.id) !== CHAT_ID || String(message.from?.id) !== CHAT_ID) return;
  if (message.forward_origin) return say("I don't act on forwarded messages, Sir.");
  let text = message.text?.trim();
  if (message.voice) {
    if (message.voice.duration > 120) return say("Please keep it under two minutes, Sir.");
    text = await transcribe(message.voice.file_id);
    console.log("You:", text);
  }
  if (!text) return;
  const word = text.toLowerCase().replace(/[^a-z\s]/g, "").trim();

  if (/^(check( my| the)? (web ?)?sites?|(web ?)?site status)$/.test(word)) return report();
  const handled = taskCommand(text, word);
  if (handled) return handled;

  if (word === "status") return say(started ? `Working for ${Math.round((Date.now() - started) / 60000)} minutes, Sir.` : "I'm free, Sir.");
  if (started) return say("I'm still on the last task, Sir. Say status for an update.");
  if (pending && word === "yes") { const task = pending; pending = undefined; work(task, true); return; }
  if (pending && word === "no") { pending = undefined; return say("Cancelled, Sir."); }
  pending = undefined;
  if (word === "new task") { session = undefined; return say("Starting fresh, Sir."); }
  if (/^change\b/.test(word)) {
    pending = text;
    return say(`I heard: ${text}. This will edit files. Reply yes to proceed or no to cancel.`);
  }
  work(text, false); // not awaited, so status still works
}

// Skip anything sent while Alfred was off.
const old = await telegram("getUpdates", { offset: -1 });
let offset = old.length ? old.at(-1).update_id + 1 : 0;
await say(`Alfred is listening, Sir. Project: ${project.split(sep).pop()}.`);

if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(BRIEF_AT)) stop("BRIEF_AT must look like 09:00 or 18:30.");
console.log(`Daily briefing time: ${BRIEF_AT}`);
let briefingNow = false;
async function checkBriefing() {
  if (briefingNow) return;
  briefingNow = true;
  await briefing().catch((e) => console.error("Briefing failed:", e.message));
  briefingNow = false;
}
checkBriefing();
setInterval(checkBriefing, 30000);

if (!(Number(CHECK_MINUTES) >= 1)) stop("CHECK_MINUTES must be 1 or more.");
if (sites.length) console.log(`Watching every ${CHECK_MINUTES} minutes: ${sites.map((s) => s.name).join(", ")}`);
watch();
setInterval(watch, Number(CHECK_MINUTES) * 60000);

while (true) {
  try {
    const updates = await telegram("getUpdates", { offset, timeout: 30, allowed_updates: ["message"] }, 45000);
    for (const update of updates) {
      offset = update.update_id + 1;
      if (update.message) await handle(update.message).catch((e) => say(`Something went wrong, Sir. ${e.message}`));
    }
  } catch (err) {
    console.error(err.message);
    await wait(5000);
  }
}
