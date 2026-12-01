# Alfred

A personal assistant for macOS, run from Telegram and built on Claude Code with Node.js.

## What it does

- Texts you when Claude Code stops or needs attention
- Takes voice or text questions about a project folder, and replies aloud
- Edits files only after you confirm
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
| Any question | Answered without editing files |
| `Change ...` then `yes` | Edits files in the project |
| `Status` | Whether a task is running |
| `New task` | Starts a fresh conversation |
| `Add task ...`, `My tasks`, `Done one` | Manages the task list |
| `Check my website` | Checks the sites in `SITES` |

## Safety and privacy

- Accepts commands only from the configured private chat and ignores forwarded messages
- Claude Code runs in restricted mode, without shell commands
- Turn on Telegram two-step verification
- Audio goes to Groq, spoken replies to Microsoft's online voice service (through the unofficial `edge-tts`), messages through Telegram, and project content to Claude

## Known limitations

- The Mac must be on, awake and online
- Optional calls use CallMeBot (free for personal use) and have not worked reliably: they disconnected on answer in testing
- Website checks cover only whether the address responds

Built with help from Claude.
