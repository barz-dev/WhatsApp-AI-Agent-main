# Setup Tutor LlamalysAgent (OpenCode)

Dokumentasi resmi untuk mendirikan dan mengonfigurasi **LlamalysAgent**: bot WhatsApp AI Agent yang berjalan murni di atas **engine OpenCode**, dengan dua MCP server native (`wa_control` & `chrome_devtools`).

## Daftar Panduan

| No | Dokumen | Isi |
| :--- | :--- | :--- |
| 01 | [Arsitektur & Prasyarat](01_ARSITEKTUR_DAN_PRASYARAT.md) | Topologi sistem, komponen utama, spesifikasi VPS, dan dependensi software. |
| 04 | [Setup MCP Servers](04_SETUP_MCP_SERVERS.md) | Referensi teknis `wa_control` & `chrome_devtools`, manifest MCP, dan verifikasi. |
| 05 | [Setup WhatsApp Bot & Pairing](05_SETUP_WHATSAPP_BOT_DAN_PAIRING.md) | Pairing code, session store, owner, dan menjalankan bot. |
| 06 | [Panduan Deploy VPS Baru](06_PANDUAN_KHUSUS_AI_AGENT_VPS_BARU.md) | Langkah demi langkah instalasi otomatis di server baru. |
| 07 | [Maintenance, Logs & Troubleshooting](07_MAINTENANCE_LOGS_DAN_TROUBLESHOOTING.md) | Logs, diagnostik, dan solusi masalah umum. |
| 09 | [Setup OpenCode Engine](09_SETUP_OPENCODE_ENGINE.md) | Shared service, SSE, bootstrap MCP/skills/agents, model, add/edit/del model, command, troubleshooting. |
| 11 | [Docker & Pterodactyl](11_DOCKER_DAN_PTERODACTYL.md) | Menjalankan bot di Docker Compose atau panel Pterodactyl/Pelican dengan custom egg. |

## File Pendukung

- [SOUL.md](SOUL.md) dan [READY_TO_USE_SOUL.md](READY_TO_USE_SOUL.md): persona sistem siap pakai.
- [setup.sh](setup.sh): installer otomatis (dependensi OS, Node, Chrome, MCP, OpenCode, lalu service bot via systemd atau pm2 di container).
- [templates/opencode/opencode.jsonc](templates/opencode/opencode.jsonc): template project config OpenCode + permission agent.
- [templates/llamalys-bot.service](templates/llamalys-bot.service): unit systemd untuk bot WhatsApp.

## Prasyarat Singkat

- Linux (Ubuntu 22.04/24.04 disarankan), akses sudo.
- Node.js ≥ 20 (disarankan 22 LTS), Python ≥ 3.11, Google Chrome/Chromium, FFmpeg.
- Server OpenCode terpasang dan service-nya berjalan.
- Nomor WhatsApp untuk bot (pairing code).
