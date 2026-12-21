# LlamalysAgent (v0.8.0) — OpenCode Edition

Autonomous WhatsApp AI Agent built on `llamabaileys` (a Baileys v7.2 fork) Multi-Device socket, running on the **OpenCode engine harness** with dual native Model Context Protocol (MCP) servers (`wa_control` + `chrome_devtools`, 99 tools).

[![Node.js Version](https://img.shields.io/badge/Node.js-20%2B-green.svg)](https://nodejs.org)
[![Python Version](https://img.shields.io/badge/Python-3.11%2B-blue.svg)](https://python.org)
[![Engine](https://img.shields.io/badge/Engine-OpenCode-purple.svg)](https://opencode.ai)
[![MCP Protocol](https://img.shields.io/badge/MCP-Dual%20Server%20(99%20Tools)-orange.svg)](https://modelcontextprotocol.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Evolution: Successor to the Legacy "Noppo" Architecture

LlamalysAgent is the complete rewrite and structural evolution of an earlier WhatsApp AI bot prototype developed under the project name **Noppo**.

### Why Noppo Was Deprecated
- **Monolithic & Coupled Design**: message handling, raw socket manipulation, prompt construction, and external tool calls lived in tangled handler loops.
- **Fragmented Tooling**: tool interactions were scattered across helper scripts without a unified protocol.
- **Session Drift & State Pollution**: ongoing chat context across groups caused collisions, dropped turns, and memory leaks.
- **Poor Maintainability**: small changes to instructions or capabilities broke unrelated commands.

### The LlamalysAgent Solution
- **Single AI Harness**: all AI turns run through the **OpenCode** engine (shared HTTP + SSE service) with per-chat session bindings, model catalog, MCP, and skills.
- **Clean Layer Separation**: the Baileys socket gateway, the internal HTTP Control API, and the AI harness operate independently.
- **Industry Standard Protocols**: external tools conform to the **Model Context Protocol (MCP)** via stdio JSON-RPC.
- **Dedicated Streaming Manager**: `WhatsAppStreamWriter` handles thinking progress, tool telemetry, and debounced message edits without hammering WhatsApp rate limits.
- **Modular Deployment**: self-contained runbooks and a one-click installer in `setup-tutor/`.

---

## Architectural Overview

```text
[ WhatsApp Mobile / Web Users ]
               │
               ▼
   [ llamabaileys Multi-Device Client ] ── (Incoming Message / Mention / Quoted Context)
               │
               ├──► [ Llama Trigger & Listener ] (plugins/llama/listener.js)
               │           │
               │           ▼
               │     [ OpencodeEngine.js ] ──► [ OpenCode Shared Service :49374 ]
               │           │                              │
               │           ▲                              │ (MCP Tool Calls)
               │     [ WhatsAppStreamWriter ] ◄────────────┤
               │           │ (Debounced message editing)  ▼
               │           ▼                    [ 2 Native MCP Servers ]
               │     [ WhatsApp Chat UI ]          │
               │                                  ├──► [ wa_control (66 tools) ]
               │                                  │        │ (HTTP Port 5685)
               │                                  │        ▼
               │                                  │    [ Control API Baileys ]
               │                                  │
               │                                  └──► [ chrome_devtools (33 tools) ]
               │                                           │ (CDP / Headless)
               │                                           ▼
               │                                       [ Google Chrome ]
               │
               └──► [ Local Control API ] (Port 5685, Protected by Runtime Token)
```

---

## Core Capabilities

### 1. Dual Native MCP Servers (99 Tools)

#### A. WhatsApp Control MCP (`wa_control` — 66 tools)
- **Messaging, mentions & media**: `wa_send_message` (real `mentions` ping and `reply_to` quoted replies), `wa_send_carousel` (2–10 image cards, automatic fallback), `wa_location_get`, `wa_send_file`, `wa_send_document`, `wa_send_image`, `wa_send_video`, `wa_send_voice` (auto PTT), `wa_send_sticker`.
- **Contact & group management**: `wa_contact_search`, `wa_group_tagall`, `wa_group_list`, `wa_group_info`, `wa_group_members`, `wa_group_setting`, `wa_group_members_action`, `wa_group_rename`, `wa_group_description`, group photo get/set/remove, `wa_group_schedule`, `wa_group_invite`, `wa_group_join`, `wa_group_leave`.
- **Group delegate & autonomous scheduler**: `wa_delegate_grant/revoke/list` (Owner-only "Tangan Kanan"), `wa_task_schedule/list/cancel/run_now` (persistent WIB scheduler for reminders, scheduled group open/close, and Owner-only autonomous `agent_task`).
- **Sticker library & reactions**: `wa_sticker_save/list/send/delete`, `wa_react`, `wa_sticker_react` (sticker annotation).
- **Moderation**: `wa_ban_user`, `wa_unban_user`, `wa_banned_list`, `wa_mute_user`, `wa_unmute_user`, `wa_muted_list`.
- **History, anti-forward & media store**: `wa_message_recent`, `wa_message_search`, `wa_message_thread`, `wa_message_delete_own`, `wa_antiforward_status`, `wa_antiforward_exempt`, `wa_media_save/list/get/delete`.

#### B. Chrome DevTools MCP (`chrome_devtools` — 33 tools)
Headless Google Chrome automation via CDP: `navigate_page`, `new_page`, `list_pages`, `take_snapshot` (a11y tree), `take_screenshot`, `wait_for`, `click`, `fill`, `fill_form`, `type_text`, `press_key`, `evaluate_script`, `list_console_messages`, `list_network_requests`, `lighthouse_audit`.

### 2. OpenCode Orchestration
- **`OpencodeEngine.js`**: connects to the installed OpenCode shared service via HTTP Basic auth + SSE `/api/event`. Project config, MCP (`wa_control`, `chrome_devtools`), repo skills, agents (`wa-owner` / `wa-delegate` / `wa-user`), permission guardrails, dynamic default model (`/api/model/default`), and model variants (`#variant`). Sessions persist in `opencode_session_bindings.json`.
- **Role-based agents**: Owner gets full shell/edit/read plus MCP; Delegate gets group MCP + read; User gets limited read + web + MCP. Sensitive paths (`.env`, `control_token`, `models.json`, `session/`) are denied to the model.
- **Strict isolation**: one chat = one session binding; per-chat concurrency guard; album buffering for multi-image turns.

### 3. Automatic OpenCode Bootstrap
`OpencodeBootstrap.js` generates `~/.llamalys-opencode/.opencode/opencode.jsonc` from the repo template (MCP from `mcp/servers.json`, skills from `skills/`, persona `soul.md`, agents), disables the global `rea` MCP only for the bot location, reloads the location, and fetches the free default model from the server. No manual MCP/skills/agent setup in OpenCode.

### 4. Mention, LID, & Quoted Reply Context Enrichment
`PromptContextHelper.js` strips invisible WhatsApp Unicode directional isolates, preserves tagged mentions (`@~name`, `@number`), resolves `@lid` identities to phone numbers/pushnames, and injects quoted reply context automatically.

---

## Documentation & Deployment Runbooks (`setup-tutor/`)

| Guide | Purpose |
| :--- | :--- |
| [Setup Overview](setup-tutor/README.md) | Master index and quickstart checklist. |
| [01. Architecture & Prerequisites](setup-tutor/01_ARSITEKTUR_DAN_PRASYARAT.md) | System topology, components, OS/hardware specs. |
| [04. MCP Deep Dive](setup-tutor/04_SETUP_MCP_SERVERS.md) | Technical reference for `wa_control` & `chrome_devtools`, manifest, verification. |
| [05. WhatsApp Bot & Pairing](setup-tutor/05_SETUP_WHATSAPP_BOT_DAN_PAIRING.md) | Pairing code flow, session store, owner config. |
| [06. VPS Deployment SOP](setup-tutor/06_PANDUAN_KHUSUS_AI_AGENT_VPS_BARU.md) | Step-by-step autonomous deployment. |
| [07. Maintenance & Troubleshooting](setup-tutor/07_MAINTENANCE_LOGS_DAN_TROUBLESHOOTING.md) | Logs, diagnostics, admin commands, common issues. |
| [09. Setup OpenCode Engine](setup-tutor/09_SETUP_OPENCODE_ENGINE.md) | Shared service, SSE, auto-bootstrap, models, commands, troubleshooting. |
| [Ready-to-Use SOUL.md](setup-tutor/READY_TO_USE_SOUL.md) | Production system prompt with Llama persona and moderation rules. |
| [One-Click Installer](setup-tutor/setup.sh) | Automated installer for dependencies, OpenCode, systemd/pm2 service, MCP. |

---

## Quick Start (New Server Deployment)

### 1. Clone the Repository
```bash
git clone https://github.com/glarceny/LlamalysAgent.git
cd LlamalysAgent
```

> **Prerequisite**: OpenCode is installed/detected by `setup.sh`, its shared service is started, and its project config is generated automatically. Bot and OpenCode service should run as the same user/HOME.

### 2. Run the Automated Installer
```bash
bash setup-tutor/setup.sh
# atau langsung isi nomor (pairing otomatis):
OWNER_NUMBER=628xxx BOT_NUMBER=628yyy bash setup-tutor/setup.sh
```
The script will:
1. Install base OS packages (Node.js 22 LTS, Python 3, Google Chrome headless, FFmpeg).
2. Create `~/venv-bot` with `httpx` + `mcp` and install npm dependencies for the bot and `mcp/chrome-devtools`.
3. Detect/auto-install **OpenCode**, start its service, generate the dynamic project config, and validate `mcp list`/agents.
4. Register `llamalys-bot.service` and execute MCP smoke tests.

### 3. Configure Owner Number & Launch Bot
Set your WhatsApp owner number in `control/settings.js`, then run:
```bash
node index.js
```
Enter the 8-digit pairing code in WhatsApp (**Linked Devices → Link a Device → Link with phone number instead**).

### 4. Docker (optional)
```bash
docker compose up -d --build
# first pairing (interactive):
PAIRING_NUMBER=628xxx PAIR_ONLY=1 docker compose run --rm bot
docker compose up -d
```
Pterodactyl/Pelican is supported with a custom egg: see [11_DOCKER_DAN_PTERODACTYL.md](setup-tutor/11_DOCKER_DAN_PTERODACTYL.md).

---

## In-Chat Administration Commands

Owner-only commands (also usable in groups where the Owner is present):

### Global
| Command | Description |
| :--- | :--- |
| `.llama on` / `.llama off` | Enables or pauses Llama AI agent responses. |
| `.llama setresponse [own\|all]` | Restricts responses to Owner only or allows all users. |
| `.llama status` | Shows OpenCode server status, model, agents, MCP, SSE, bindings. |
| `.llama skills` | Lists all independent bot skills in `skills/`. |
| `.llama help` | Displays the complete command reference. |

### OpenCode
| Command | Description |
| :--- | :--- |
| `.llama opencode status` | Server status, active/default model, agents, MCP, SSE, bindings. |
| `.llama opencode models [free]` | Lists models (free `opencode/*` first). |
| `.llama opencode model [num\|provider/model#variant]` | Shows or switches the active model. |
| `.llama opencode variant [nama\|nomor\|default]` | Lists/sets the model's reasoning variant. |
| `.llama opencode agents` | Lists `wa-owner`, `wa-delegate`, `wa-user`. |
| `.llama opencode sessions` / `resume [num\|id]` | Lists/rebinds per-chat sessions. |
| `.llama opencode new` / `reset` | Removes the chat binding; next message creates a fresh session. |
| `.llama opencode kill [all]` | Interrupts active turns via API. |
| `.llama opencode mcp` / `tools` | Shows MCP servers and project config/skills summary. |
| `.llama opencode providers` / `server` | Lists providers and shared-service URL/status. |
| `.llama opencode addmodel [...]` | 7-step wizard or inline provider/model registration. |
| `.llama opencode editmodel` / `delmodel` | Edits/removes custom provider models. |

Every OpenCode subcommand also works without the namespace, e.g. `.llama models`, `.llama kill all`, `.llama agents`.

### Moderation
| Command | Description |
| :--- | :--- |
| `.ban` / `.unban` / `.listban` | Bans/unbans users from all bot responses (Owner-only). |
| `.mute` / `.unmute` / `.listmute` | Auto-deletes every message from muted users in groups (requires bot Admin). |

---

## Directory Layout

```text
LlamalysAgent/
├── control/                             # HTTP Control API & bot settings
│   └── settings.js                      # Owner numbers, bot name, pairing config
├── lib/                                 # Database managers, media store, group helpers
│   ├── banned_manager.js                # Global bot ban manager + LID/Owner protection
│   ├── muted_manager.js                 # Per-group mute manager + admin checks
│   ├── group_control_api.js             # Internal REST bridge for WhatsApp MCP
│   └── message_cache.js                 # In-memory message store and quoted resolver
├── llama-agent/                         # OpenCode engine integration
│   ├── engine/OpencodeEngine.js         # HTTP/SSE client for OpenCode shared service
│   ├── opencode/                        # Client, SSE, bootstrap, models, providers, agents, wizard
│   ├── permissions/RoleManager.js       # OWNER / DELEGATE / USER resolution
│   ├── sessions/SessionManager.js       # Per-chat session key helpers
│   ├── streaming/WhatsAppStreamWriter.js# Debounced WhatsApp message editor
│   ├── utils/PromptContextHelper.js     # Mention, LID, media, location & quoted context
│   ├── utils/SkillManager.js            # skills/ scanner & prompt catalog
│   └── config/ConfigManager.js          # Bot settings (enabled, response mode, model)
├── mcp/                                 # Model Context Protocol servers
│   ├── servers.json                     # MCP manifest (OpenCode auto-discovery)
│   ├── wa_control_server.py             # WhatsApp MCP server (66 tools, Python stdio)
│   ├── chrome_devtools_server.js        # Chrome DevTools MCP runner (33 tools, Node.js stdio)
│   ├── smoke_test.py                    # WhatsApp MCP verification
│   └── smoke_test_chrome.py             # Chrome DevTools MCP verification
├── plugins/                             # Extensible plugin system (18 plugins)
│   ├── llama/listener.js                # AI trigger & concurrency guard
│   ├── llama/llama.js                  # OpenCode admin & control commands
│   ├── grup/mute.js                     # Group mute & auto-delete hook
│   ├── owner/ban.js                     # Bot ban/unban commands
│   └── kontrol/kontrol.js              # HTTP control API lifecycle
├── setup-tutor/                         # Deployment guides & one-click installer
│   └── templates/opencode/              # OpenCode project config + agent permissions
├── skills/                              # Portable independent skills
│   ├── skills.md                        # Master skills registry
│   ├── autoclip/                        # Video clipping skill
│   ├── taste-skill/                     # Frontend design taste skill
│   └── template-cloner/                 # TemplateSpec v2 cloner skill
├── CHANGELOG.md                         # Release notes
├── index.js                             # Baileys socket connection & reconnect lifecycle
├── stenly.js                            # Message dispatcher & command router
└── package.json                         # Project manifest (v0.8.0)
```

---

## License

This project is licensed under the [MIT License](LICENSE).
