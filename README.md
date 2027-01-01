<div align="center">

<img src="assets/logo.svg" alt="MiMo Agent Logo" width="180">

# MiMo Agent

### Autonomous WhatsApp AI Agent — OpenCode Edition

A self-hosted WhatsApp AI agent powered by **Baileys**, **OpenCode**, and **Model Context Protocol (MCP)**.

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](https://python.org)
[![OpenCode](https://img.shields.io/badge/Engine-OpenCode-7C3AED)](https://opencode.ai)
[![MCP](https://img.shields.io/badge/MCP-99%20Tools-F97316)](https://modelcontextprotocol.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![M8ven Verified](https://m8ven.ai/badge/mcp/barz-dev-whatsapp-ai-agent-main-js4v74?variant=verified&v=eacd4fcc7abf75342d8937fc9e8a0c5a)](https://m8ven.ai/mcp/barz-dev-whatsapp-ai-agent-main-js4v74?s=readme)

[Quick Start](#quick-start) · [Features](#features) · [Commands](#commands) · [Architecture](#architecture) · [Documentation](#documentation)

</div>

---

## Overview

**MiMo Agent** turns a WhatsApp number into an autonomous AI agent that can chat, use tools, manage groups, browse the web, work with media, and run scheduled tasks.

AI providers and models are managed through **OpenCode**. Use an existing OpenCode provider, add your own provider with a Base URL and API key, then switch models directly from WhatsApp.

## Features

| Area | Highlights |
| --- | --- |
| **WhatsApp** | Multi-device Baileys connection, pairing-code login, private and group chats |
| **AI Engine** | OpenCode shared service, per-chat sessions, streaming responses, model variants |
| **Providers** | Built-in OpenCode providers plus custom Base URL + API key providers |
| **MCP Tools** | 99 tools across WhatsApp Control and Chrome DevTools servers |
| **Automation** | Scheduled reminders, group actions, and owner-approved autonomous tasks |
| **Moderation** | Ban, mute, anti-link, and anti-forward protection |
| **Media** | Images, video, voice, documents, stickers, carousels, and sound stickers |
| **Deployment** | One-click VPS installer with systemd or PM2, plus Docker support |

## Quick Start

### VPS

```bash
apt update && apt install -y git curl
git clone https://github.com/barz-dev/WhatsApp-AI-Agent-main.git
cd WhatsApp-AI-Agent-main
bash setup-tutor/setup.sh
```

The installer will:

1. Install Node.js, Python, Chrome, FFmpeg, and other dependencies.
2. Install and configure OpenCode.
3. Ask for the **Owner number**, then the **Bot number**.
4. Pair WhatsApp using a pairing code.
5. Automatically follow the [developer WhatsApp channel](https://whatsapp.com/channel/0029Vb8KMS32phHVPVQEXu1c).
6. Start MiMo Agent through **systemd** or **PM2**.

If a previous session exists, setup lets you choose:

```text
1. Pakai sesi lama
2. Pakai nomor bot baru (pairing ulang)
```

Choosing a new bot number backs up the old session before pairing the new number.

### Manual Run

```bash
npm install
node index.js
```

On first run, MiMo Agent asks for the Owner and Bot numbers, pairs directly to the Bot number, and automatically follows the developer WhatsApp channel after connecting.

### Docker

```bash
docker compose up -d --build
```

For first-time interactive pairing:

```bash
PAIRING_NUMBER=628xxx PAIR_ONLY=1 docker compose run --rm bot
docker compose up -d
```

## OpenCode Providers & Models

MiMo Agent uses OpenCode as its AI engine and provider layer.

- Use providers and models already available in OpenCode.
- Add a custom provider using a **Base URL** and **API key**.
- View free and paid models from WhatsApp.
- Switch the active model or reasoning variant without restarting the bot.

```text
.mimo opencode models
.mimo opencode models free
.mimo opencode model <number|provider/model>
.mimo opencode addmodel
.mimo opencode providers
```

## Commands

### MiMo Agent

| Command | Description |
| --- | --- |
| `.mimo on` / `.mimo off` | Enable or pause AI responses |
| `.mimo status` | Show OpenCode, model, agent, MCP, and session status |
| `.mimo skills` | List available skills |
| `.mimo setresponse own\|all` | Restrict responses to Owner or allow everyone |
| `.mimo help` | Show the complete command reference |

### OpenCode

| Command | Description |
| --- | --- |
| `.mimo opencode status` | Server and active-model status |
| `.mimo opencode models [free]` | List available models |
| `.mimo opencode model <number\|provider/model#variant>` | Switch model |
| `.mimo opencode variant` | View or change reasoning variant |
| `.mimo opencode providers` | List providers |
| `.mimo opencode addmodel` | Add a custom provider/model |
| `.mimo opencode editmodel` | Edit a custom provider/model |
| `.mimo opencode delmodel` | Delete a custom model |
| `.mimo opencode agents` | List OpenCode agents |
| `.mimo opencode sessions` | List chat sessions |
| `.mimo opencode new` / `reset` | Start a fresh session |
| `.mimo opencode kill` | Stop the current AI process |
| `.mimo opencode mcp` / `tools` | Show MCP and tool status |

### Bot & Moderation

| Command | Description |
| --- | --- |
| `.menu` / `.allmenu` | Show the bot menu |
| `.ping` | Check latency and system status |
| `.owner` | Show Owner information |
| `.public` / `.self` | Switch public/self mode |
| `.ban` / `.unban` / `.listban` | Manage banned users |
| `.mute` / `.unmute` / `.listmute` | Manage muted group users |
| `.antilink on\|off` | Toggle group-link protection |
| `.antiforward on\|off` | Toggle forwarded-channel protection |
| `.hd` | Upscale an image |
| `.soundsticker` | Convert replied audio into a sound sticker |

## Architecture

```mermaid
flowchart LR
    WA[WhatsApp Users] --> BAILEYS[Baileys Multi-Device]
    BAILEYS --> LISTENER[MiMo Listener]
    LISTENER --> ENGINE[OpenCode Engine]
    ENGINE --> PROVIDERS[AI Providers & Models]
    ENGINE --> MCP[MCP Servers]
    MCP --> CONTROL[WhatsApp Control API]
    MCP --> CHROME[Chrome DevTools]
    CONTROL --> BAILEYS
    ENGINE --> STREAM[Streaming Writer]
    STREAM --> WA
```

### Core Components

- **`index.js`** — WhatsApp connection, pairing wizard, and reconnect lifecycle.
- **`mimo.js`** — Message dispatcher and command router.
- **`mimo-agent/`** — OpenCode integration, sessions, permissions, streaming, and utilities.
- **`plugins/mimo/`** — AI listener and `.mimo` administration commands.
- **`mcp/`** — WhatsApp Control and Chrome DevTools MCP servers.
- **`setup-tutor/`** — Installer and deployment documentation.
- **`skills/`** — Portable skills available to the agent.

## Documentation

| Guide | Purpose |
| --- | --- |
| [Setup Overview](setup-tutor/README.md) | Installation index and quick-start checklist |
| [Architecture & Prerequisites](setup-tutor/01_ARSITEKTUR_DAN_PRASYARAT.md) | System topology and requirements |
| [MCP Servers](setup-tutor/04_SETUP_MCP_SERVERS.md) | WhatsApp Control and Chrome DevTools MCP |
| [WhatsApp Pairing](setup-tutor/05_SETUP_WHATSAPP_BOT_DAN_PAIRING.md) | Pairing flow and session handling |
| [VPS Deployment](setup-tutor/06_PANDUAN_KHUSUS_AI_AGENT_VPS_BARU.md) | Complete VPS deployment guide |
| [Maintenance](setup-tutor/07_MAINTENANCE_LOGS_DAN_TROUBLESHOOTING.md) | Logs, diagnostics, and troubleshooting |
| [OpenCode Engine](setup-tutor/09_SETUP_OPENCODE_ENGINE.md) | Providers, models, agents, and commands |
| [Docker & Pterodactyl](setup-tutor/11_DOCKER_DAN_PTERODACTYL.md) | Container deployment |

## Project Layout

```text
WhatsApp-AI-Agent-main/
├── control/                 # Bot settings and control configuration
├── docker/                  # Container entrypoints
├── lib/                     # Database, media, moderation, and group helpers
├── mcp/                     # MCP servers and manifest
├── mimo-agent/              # OpenCode engine integration
│   ├── config/              # Runtime settings
│   ├── engine/              # OpenCode HTTP/SSE client
│   ├── opencode/            # Models, providers, agents, and bootstrap
│   ├── permissions/         # Owner, delegate, and user roles
│   ├── sessions/            # Per-chat session management
│   ├── streaming/           # WhatsApp streaming responses
│   └── utils/               # Context, media, skills, and rich cards
├── plugins/
│   ├── grup/                # Group moderation
│   ├── kontrol/             # Internal control API
│   ├── main/                # Menu, owner, and ping
│   ├── mimo/                # AI listener and .mimo commands
│   ├── owner/               # Owner-only commands
│   └── tools/               # Media and utility commands
├── setup-tutor/             # Installer and deployment guides
├── skills/                  # Portable agent skills
├── index.js                 # Pairing and WhatsApp connection
├── mimo.js                  # Message dispatcher and command router
└── package.json
```

## License

This project is licensed under the [MIT License](LICENSE).
