# Alfred

A personal assistant for macOS, run from Telegram and built on Claude Code with Node.js.

## What it does

- Texts you when Claude Code stops or needs attention
- Holds a conversation by voice or text, including questions about a project folder, and replies aloud
- Remembers facts about you and your recent conversation, across restarts
- Sets one-time reminders
- Searches the web on request
- Switches between project folders you have approved
- Edits files only after you tap Confirm or reply yes
- Keeps a task list and sends a daily briefing
- Watches websites and reports outages and recovery

## Requirements

- macOS, Node.js 20.6 or newer, Python 3
- Claude Code, signed in
- A Telegram bot (from @BotFather) and your Telegram account
- A Groq API key for speech to text

## Setup

1. Message your bot, then run `node setup.mjs`. It creates `~/.jarvis/.env` and adds Claude Code hooks.
2. Copy the voice assistant: `cp voice.mjs ~/.jarvis/`
3. Add `GROQ_API_KEY`, and `SITES` if you want website checks, to `~/.jarvis/.env`. See `.env.example`.
4. Install the voice: `python3 -m venv ~/.jarvis/tts && ~/.jarvis/tts/bin/pip install edge-tts`
5. Start it:

```bash
caffeinate -i node --env-file="$HOME/.jarvis/.env" ~/.jarvis/voice.mjs /path/to/project
```

Running `setup.mjs` again overwrites `.env`, so back up your extra settings first.

## Commands

| Say or type | Result |
|---|---|
| Any question or chat | Answered without editing files |
| `Change ...` then Confirm | Edits files in the current project |
| `Search ...` or `Look up ...` | Answers from a web search |
| `Projects`, `Switch to <name>` | Lists or changes the project folder |
| `Status` | Whether a task is running |
| `New conversation` | Clears the recent chat, keeps remembered facts |
| `Add task ...`, `My tasks`, `Done one` | Manages the task list |
| `Check my website` | Checks the sites in `SITES` |
| `Remember that ...` | Saves a fact |
| `Show memory`, `Forget two`, `Forget everything` | Manages saved facts |
| `Remind me to ... at 5 pm`, `in 10 minutes`, `tomorrow at 9` | Sets a reminder |
| `My reminders`, `Cancel reminder one` | Manages reminders |

## Safety and privacy

- Web search runs separately, without file tools, saved facts, tasks or chat history, and its answers are not fed into later conversations
- Alfred can switch only to the folder given at start and those in `PROJECTS`
- Facts and the last 8 exchanges are stored unencrypted in `~/.jarvis/memory.json` and sent to Claude with your messages. Do not tell Alfred passwords or keys; the filter for these is basic
- Alfred may save a fact on his own and says so. He skips this when the reply needed to open files
- Accepts commands only from the configured private chat and ignores forwarded messages
- Claude Code runs in restricted mode, without shell commands
- Turn on Telegram two-step verification
- Audio goes to Groq, spoken replies to Microsoft's online voice service (through the unofficial `edge-tts`), messages through Telegram, and project content to Claude

## Known limitations

- Reminders are one-time, and ring only while the Mac is awake and Alfred is running
- The Mac must be on, awake and online
- Optional calls use CallMeBot (free for personal use) and have not worked reliably: they disconnected on answer in testing
- Website checks cover only whether the address responds

Built with help from Claude.
