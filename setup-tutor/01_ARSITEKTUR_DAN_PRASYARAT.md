# 01. ARSITEKTUR DAN PRASYARAT SISTEM

Dokumen ini menjelaskan topologi arsitektur LlamalysAgent dan spesifikasi teknis yang dibutuhkan sebelum instalasi.

---

## 1. Topologi Arsitektur Sistem

```text
[ Pengguna WhatsApp ]
         │ (Pesan masuk / Quoted reply / Mention)
         ▼
[ Baileys WhatsApp Client (llamabaileys) ]
         │
         ├───► [ Listener / Filter Llama ] (plugins/llama/listener.js)
         │           │
         │           ▼
         │     [ OpencodeEngine.js ] ── (HTTP + SSE /api/event) ──► [ OpenCode Shared Service ]
         │           ▲                                                        │
         │           │ (Progress Token & Tool Events)                         │ (Panggilan Tools)
         │     [ WhatsAppStreamWriter ]                                        ▼
         │           │ (Edit status thinking & output)              [ MCP Server Lokal ]
         │           ▼                                                        │
         │     [ WhatsApp Chat UI ]                                   ├──► [ wa_control (66 tools) ]
         │                                                            │        │ (HTTP Port 5685)
         │                                                            │        ▼
         │                                                            │    [ Control API Baileys ]
         │                                                            │
         │                                                            └──► [ chrome_devtools (33 tools) ]
         │                                                                     │ (Puppeteer / CDP)
         │                                                                     ▼
         │                                                                 [ Headless Chrome ]
         │
         └───► [ Control API Server ] (Port 5685, Dilindungi Token Otentikasi)
```

---

## 2. Komponen Utama dan Fungsinya

1. **WhatsApp Bot (`LlamalysAgent`)**:
   - Berjalan pada runtime Node.js dengan `llamabaileys` (fork Baileys v7.2).
   - Menangani koneksi soket langsung ke protokol WhatsApp Multi-Device.
   - Menyediakan plugin bawaan untuk grup, owner, tools, kontrol, dan AI listener.

2. **Control API (`lib/group_control_api.js`)**:
   - Server HTTP REST internal di port `5685` (localhost only).
   - Menghubungkan MCP Python (`wa_control_server.py`) dengan instance Baileys yang aktif.
   - Diamankan dengan token rahasia acak di `control/control_token`.

3. **AI Harness OpenCode**:
   - Memakai **server OpenCode yang sudah terpasang** (shared service, default `127.0.0.1:49374`).
   - Komunikasi via HTTP Basic auth + SSE `/api/event`.
   - Project config, MCP, skills, agents, dan persona dibangun otomatis dari source LlamalysAgent.
   - Model default gratis diambil dinamis dari `/api/model/default`.

4. **Model Context Protocol (MCP)**:
   - **`wa_control` (66 Tools)**: kontrol WhatsApp (kirim teks, media, dokumen, kelola grup, ban/unban, mute/unmute, jadwal, riwayat chat, antiforward, task scheduler, delegate, media store).
   - **`chrome_devtools` (33 Tools)**: kontrol Google Chrome headless (navigasi, snapshot DOM a11y, klik/input, eksekusi JS, audit Lighthouse).
   - Opsional `autoclip` (18 tools) untuk pemotongan video.

5. **Model Provider**:
   - Dikelola oleh OpenCode (provider OpenAI-compatible: 9router, OpenRouter, OpenAI, Groq, Ollama, dll).

---

## 3. Prasyarat Perangkat Keras dan Perangkat Lunak

### A. Spesifikasi Server (VPS)
- **Sistem Operasi**: Linux Ubuntu 22.04 LTS atau 24.04 LTS (disarankan).
- **CPU**: Minimal 2 vCPU (disarankan 4 vCPU untuk headless browser).
- **RAM**: Minimal 2 GB (disarankan 4 GB+).
- **Penyimpanan**: Minimal 10 GB SSD kosong.
- **Akses**: superuser (`root` atau user dengan sudo).

### B. Dependensi Software
1. **Node.js**: `>= 20.12.0` (disarankan 22 LTS).
2. **Python**: `>= 3.11` (disarankan 3.12) untuk MCP `wa_control`.
3. **Google Chrome / Chromium**: untuk MCP `chrome_devtools`.
4. **FFmpeg**: konversi audio (PTT/voice note) dan media.
5. **Git**: clone repository dan version control.
6. **OpenCode**: binary `opencode` terpasang dan service berjalan (`opencode service start`).
