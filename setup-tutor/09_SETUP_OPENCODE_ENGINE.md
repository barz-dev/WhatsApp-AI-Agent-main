# 09. SETUP OPENCODE ENGINE

Dokumen ini menjelaskan cara menyiapkan **engine OpenCode** pada LlamalysAgent.
Engine ini menangani sesi, model, agent, permission, MCP, skills, dan command AI.

> Ringkas: engine `opencode` memakai **server OpenCode yang sudah terpasang** (shared service),
> tetapi **seluruh konfigurasi engine** (MCP, skills, agent, permission, persona) berasal dari
> source code LlamalysAgent dan dibuat otomatis oleh bot. Tidak perlu setup manual di sisi OpenCode.

---

## 1. Arsitektur

```text
WhatsApp Trigger
   │
   ▼
plugins/llama/listener.js
   │  trigger AI (reply / mention / nama llama)
   ▼
llama-agent/engine/OpencodeEngine.js
   │
   ├─ OpencodeBootstrap  → generate /root/.llamalys-opencode/.opencode/opencode.jsonc
   │                        (MCP, skills, instructions, agents, permissions)
   ├─ OpencodeClient     → HTTP Basic auth ke shared service OpenCode
   ├─ OpencodeEvents     → SSE GET /api/event (filter sessionID)
   ├─ OpencodeSessions   → binding chat → sessionID
   ├─ OpencodeModels     → default model dinamis + model kustom
   └─ WhatsAppStreamWriter → edit pesan placeholder menjadi jawaban
   │
   ▼
OpenCode shared server (default: http://127.0.0.1:49374, port dinamis)
```

### Batas independensi

| Komponen | Milik |
|---|---|
| Engine code (`llama-agent/opencode/*`) | **Repo LlamalysAgent** |
| Project config (MCP/skills/agents/permissions) | **Dibuat dari repo** |
| MCP `wa_control` & `chrome_devtools` | **Repo LlamalysAgent** (`mcp/`) |
| Skills (`autoclip`, `taste-skill`, `template-cloner`) | **Repo LlamalysAgent** (`skills/`) |
| Persona (`llama-agent/soul.md`) | **Repo LlamalysAgent** |
| Session binding & model pilihan | **Repo LlamalysAgent** |
| Binary + proses OpenCode | Sistem (sesuai desain: server langsung) |
| Providers/credentials global OpenCode | Shared service (tidak diubah bot) |

Global `~/.config/opencode/opencode.jsonc` **tidak diubah**. MCP global seperti `rea`
dinonaktifkan **hanya untuk lokasi kerja bot** melalui project config.

---

## 2. Prasyarat

- Node.js 20+ (dipakai bot) — sudah terpasang untuk LlamalysAgent.
- OpenCode v2.x (dideteksi/diinstal otomatis oleh `setup.sh`, best-effort).
- Shared service OpenCode berjalan.
- Bot LlamalysAgent berjalan (agar Control API `:5685` hidup untuk MCP `wa_control`).

### Instalasi OpenCode (jika belum)

```bash
# Resmi
curl -fsSL https://opencode.ai/install | bash

# Verifikasi
opencode --version
opencode service status
```

Jika `opencode` tidak berada di `PATH`, bot otomatis mencari path absolut
(`$HOME/.opencode/bin/opencode`, `$HOME/.local/bin/opencode`, `/usr/local/bin/opencode`,
`/usr/bin/opencode`, lalu `PATH`). Anda juga bisa set `OPENCODE_BIN=/path/ke/opencode`
di environment service. Unit systemd template menambahkan `{{USER_HOME}}/.opencode/bin`
ke `PATH`.

### Quick start VPS baru (dari nol)

```bash
git clone https://github.com/glarceny/LlamalysAgent.git
cd LlamalysAgent
bash setup-tutor/setup.sh
```

`setup.sh` akan:
1. Memasang dependensi OS/Node/Python/Chrome.
2. Mendeteksi OpenCode; jika belum ada, mencoba **instalasi resmi otomatis** lalu `service start`.
3. Membuat project config OpenCode dengan path dinamis (`$HOME`), termasuk MCP, skills,
   agents, dan permission.
4. Memvalidasi `opencode mcp list` + `opencode debug agents`.
5. Memasang service systemd dan menjalankan smoke test.

Setelah bot pairing, aktifkan engine:

```text
/llama engine opencode
/llama opencode status
```

> Jika mesin tidak mengizinkan instalasi otomatis (offline/restricted), instal manual dengan
> perintah `curl` di atas; sisa langkah tetap otomatis oleh bot/setup.sh.

### Prasyarat yang tetap harus dipenuhi (bukan config manual OpenCode)

| Prasyarat | Siapa yang menyiapkan |
|---|---|
| Bot & service OpenCode berjalan sebagai **user/HOME yang sama** | `setup.sh` (jalankan sebagai user bot); atau set `OPENCODE_SERVICE_CONFIG`/`OPENCODE_BIN` |
| Binary OpenCode | `setup.sh` auto-install (best-effort); manual `curl` jika offline |
| Python `mcp`/`httpx` untuk `wa_control` | `setup.sh` membuat `$HOME/venv-bot` + `mcp` |
| Chrome/Chromium untuk `chrome_devtools` | `setup.sh` (atau `CHROME_PATH`) |
| Bot WhatsApp berjalan (Control API `:5685`) | Jalankan `node index.js` + pairing |

**Tidak perlu** mengedit `~/.config/opencode/opencode.jsonc`, menambah MCP manual, atau
mengarahkan skills: bot menulis project config sendiri dan me-reload location OpenCode.

Cek kesiapan kapan saja:

```text
/llama opencode status
```

Kartu status menampilkan `Binary`, `Python MCP`, `Chrome`, `Skills`, `MCP Servers`, dan `Agents`.

---

## 3. Cara kerja otomatis (tanpa setup manual OpenCode)

Saat engine `opencode` dipakai pertama kali (atau setiap config berubah), bot otomatis:

1. Membaca password service dari `$HOME/.config/opencode/service.json` (override: `OPENCODE_SERVICE_CONFIG`).
2. Menemukan URL service via `opencode service status` (binary dicari dinamis; override: `OPENCODE_BIN`).
3. Menulis `$HOME/.llamalys-opencode/.opencode/opencode.jsonc` (override: `LLAMA_OPENCODE_WORKDIR`) dari template repo. Placeholder `{{PYTHON}}`, `{{NODE}}`, `{{CHROME}}`, `{{REPO}}`, dan `{{WORKDIR}}` diisi otomatis sesuai mesin:
   - `instructions`: `llama-agent/soul.md`
   - `skills`: **auto-discovery** — semua folder `skills/*/SKILL.md` di repo
   - `mcp.servers`: **auto-discovery** dari manifest `mcp/servers.json` (mis. `wa_control` + `chrome_devtools`), `rea` disabled
   - `agents`: `wa-owner`, `wa-delegate`, `wa-user` + permission rules
4. Memanggil `POST /api/location/reload` agar service memuat config lokasi bot.
5. Mengambil **model default dinamis** dari `GET /api/model/default`
   (fallback: model `providerID=opencode` dengan biaya 0).
6. Membuat sesi `POST /api/session` dengan `location`, `agent`, `model`.
7. Mengirim prompt `POST /api/session/{id}/prompt` dan streaming dari `GET /api/event`.

Tidak ada langkah "route skills" manual. Semua berasal dari source repo.

### Auto-discovery MCP & skills (menambah tanpa edit config)

- **Skills**: buat folder `skills/<nama>/SKILL.md` (dengan frontmatter `description`). Bootstrap
  memindai folder tersebut dan menulisnya ke array `skills` project config. Skill baru otomatis
  terbaca pada turn OpenCode berikutnya / setelah `ensureProjectConfig`.
- **MCP**: tambahkan entry ke `mcp/servers.json`:

```json
{
  "servers": {
    "my_mcp": {
      "type": "local",
      "command": ["{{NODE}}", "{{REPO}}/mcp/my_server.js"],
      "environment": {},
      "disabled": false
    }
  }
}
```

Placeholder `{{REPO}}`, `{{WORKDIR}}`, `{{PYTHON}}`, `{{NODE}}`, `{{CHROME}}` diisi otomatis.
Bootstrap me-merge manifest ke `mcp.servers` project config; `rea` global tetap disabled untuk
lokasi bot. Server baru otomatis dimuat setelah reload location.

Cek hasilnya:

```bash
cd "$HOME/.llamalys-opencode"
opencode debug config | grep -A5 '"skills"'
opencode mcp list
```

### Lokasi runtime

```text
/root/.llamalys-opencode/
└── .opencode/
    ├── opencode.jsonc            # digenerate otomatis (jangan diedit manual)
    └── providers.runtime.json    # overlay provider dari /llama opencode addmodel
```

Binding sesi:

```text
llama-agent/sessions/store/opencode_session_bindings.json
```

---

## 4. Konfigurasi manual (fallback / audit)

Jika ingin memeriksa atau membuat manual:

```bash
REPO="${BOT_DIR:-/root/LlamalysAgent}"   # ganti sesuai lokasi clone
WORKDIR=/root/.llamalys-opencode
mkdir -p "$WORKDIR/.opencode"
sed -e "s|{{REPO}}|$REPO|g" -e "s|{{WORKDIR}}|$WORKDIR|g" \
  "$REPO/setup-tutor/templates/opencode/opencode.jsonc" \
  > "$WORKDIR/.opencode/opencode.jsonc"

cd "$WORKDIR"
opencode mcp list
opencode debug agents
opencode debug config
```

Yang diharapkan:

- `wa_control` dan `chrome_devtools` → `connected`
- `rea` → `disabled` (hanya di lokasi bot)
- Agent `wa-owner`, `wa-delegate`, `wa-user` muncul
- `skills` berisi 3 path repo
- `instructions` berisi `llama-agent/soul.md`

---

## 5. Model

### Default otomatis

Saat pertama dipakai:

- Bot membaca `GET /api/model/default` (mis. `opencode/tinsel-alpha-free`).
- Jika kosong (transien saat reload), bot retry dan fallback ke model gratis `opencode/*`.

Perintah:

```text
/llama opencode model            # tampilkan model aktif + default + daftar
/llama opencode models           # daftar lengkap (gratis dikelompokkan lebih dulu)
/llama opencode models free      # hanya model gratis OpenCode
/llama opencode model <nomor>    # pilih berdasarkan nomor
/llama opencode model provider/model#variant
/llama opencode variant                    # lihat variant model aktif + yang sedang dipakai
/llama opencode variant high               # pakai variant reasoning "high" (sesuai katalog model)
/llama opencode variant 2                  # pakai variant nomor 2 dari daftar
/llama opencode variant default            # hapus pilihan variant (default model)
```

Daftar model menampilkan penanda `[DEFAULT]` / `[AKTIF]`, label `[GRATIS]`, ID
`provider/model`, provider, dan context window.

### Menambah model kustom (wizard 7 langkah)

```text
/llama opencode addmodel
```

Wizard menanyakan berurutan:

1. **Provider ID** (mis. `9router`)
2. **Nama tampilan model**
3. **Endpoint Base URL**
4. **API Key** (`-` jika tidak perlu)
5. **Model ID teknis**
6. **Context window** (`-` = default 128000)
7. **Max output tokens** (`-` = default 8192)

Format inline:

```text
/llama opencode addmodel <provider> <nama> <baseURL> <apiKey|-> <modelID> [context] [maxOutput]
```

Contoh:

```text
/llama opencode addmodel 9router "DeepSeek V4 Flash" https://9router.stenly.id/v1 APIKEY deepseek-v4.1-flash 200000 8192
```

**Mekanisme (tidak mengubah config global OpenCode):**

1. Entry ditulis ke `$HOME/.llamalys-opencode/.opencode/providers.runtime.json`.
2. `OpencodeBootstrap` me-merge overlay ke project config `.opencode/opencode.jsonc`
   (`providers.<id>.models.<modelID>.limit.context` & `.limit.output`).
3. Bot memanggil `POST /api/location/reload` (tanpa restart OpenCode).
4. Bot menunggu model muncul di `/api/model`, lalu menjadikannya model aktif
   (`settings.opencodeModel`) dan mengganti model sesi chat bila ada.

Edit/hapus:

```text
/llama opencode editmodel <provider/model> <baseurl|apikey|name|ctx|max> <nilai>
/llama opencode delmodel <provider/model>
```

> Model gratis `opencode/*` memakai `apiKey: public` sehingga tidak butuh kredensial.

---

## 6. Agent & permission

| Agent | Role bot | Akses |
|---|---|---|
| `wa-owner` | Verified Owner | read/web/skill, MCP `wa_control` & `chrome_devtools`, shell/edit dengan denylist sensitif |
| `wa-delegate` | Group Delegate | read/web/skill + **MCP penuh** (`wa_control/*`, `chrome_devtools/*`); **tanpa** shell/edit; aksi sensitif dibatasi prompt + Control API |
| `wa-user` | Regular User | read workdir/skills + web + **MCP penuh** (`wa_control/*`, `chrome_devtools/*`); shell/edit ditolak; aksi sensitif dibatasi prompt + Control API |

Engine memilih agent per turn berdasarkan `RoleManager` dan melakukan
`POST /api/session/{id}/agent` bila role berubah. `permission.asked` otomatis
dijawab **reject** agar bot tidak menggantung.

Control API `:5685` tetap menegakkan role (`setActiveTurnActor`), sehingga aksi
Owner-only tetap ditolak walau MCP dipanggil.

---

## 7. Command

Global:

```text
/llama on | off | setresponse | status | skills | help
```

Namespace OpenCode (semua fitur bisa juga dipanggil tanpa namespace):

```text
/llama opencode status
/llama opencode models | model [nomor|provider/model#variant]
/llama opencode variant [nama|nomor|default]
/llama opencode agents
/llama opencode sessions
/llama opencode resume [nomor|session_id]
/llama opencode new | reset
/llama opencode kill [all]
/llama opencode mcp | tools
/llama opencode providers
/llama opencode server
/llama opencode addmodel          # wizard 7 langkah
/llama opencode editmodel <provider/model> <baseurl|apikey|name|ctx|max> <nilai>
/llama opencode delmodel <provider/model>
/llama opencode help
```

---

## 8. Troubleshooting

| Gejala | Penyebab / Solusi |
|---|---|
| `Status Server: OFFLINE` | Jalankan `opencode service start`; cek `opencode service status`. |
| `Authentication required` (401) | `service.json` berubah; restart bot / pastikan file terbaca. |
| `wa_control failed: protocol` | Pastikan config `wa_control` memakai `"protocol": "2026-07-28"` (template sudah). |
| MCP `No MCP servers configured` | Config project belum termuat; jalankan `opencode debug config` di workdir, lalu reload. |
| Model baru belum muncul | Registry butuh beberapa detik; `addmodel` sudah polling otomatis. |
| Final kosong / placeholder hilang | Cek `opencode debug config`; pastikan `soul.md` & agents valid. |
| Semua trigger gagal setelah reload plugin (`waitForConnected is not a function`) | Router SSE global lama tertinggal. Versi terbaru otomatis membuat ulang router (versioning) + guard; reload plugin sekali lagi bila masih terjadi. |
| `[LLAMA ERROR] Step interrupted` saat memakai tool | `POST /api/location/reload` mematikan MCP lokasi (mis. `chrome_devtools`) di tengah turn. Versi terbaru menunda reload selama turn aktif; ulangi permintaan. |
| Sesi terus membuat ID baru | Cek `opencode_session_bindings.json` dan `GET /api/session/{id}`. |
| Bot tidak merespons | Pastikan `llama-agent/config/settings.json` → `enabled: true` dan OpenCode service aktif. |

Log:

```bash
journalctl -u llamalys-bot.service -f
opencode service status
opencode debug config     # di /root/.llamalys-opencode
```

---

## 9. Checklist verifikasi

1. `opencode --version` → v2.x.
2. `opencode service status` → URL aktif.
3. `cd /root/.llamalys-opencode && opencode mcp list` → wa_control/chrome connected, rea disabled.
4. `opencode debug agents` → wa-owner/wa-delegate/wa-user.
5. `/llama opencode status` → ONLINE, model default gratis.
7. Kirim pesan biasa → placeholder berubah menjadi jawaban.
8. Kirim perintah yang memicu tool (mis. daftar grup) → tool berjalan & jawaban muncul.
9. `/llama opencode kill` saat turn berjalan → guardrail.

---

## 10. Reset / Uninstall

Config engine OpenCode berada di `$HOME/.llamalys-opencode`. Menghapus folder itu hanya menghapus
project config dan overlay provider milik bot; config global OpenCode tidak berubah.

```bash
rm -rf "$HOME/.llamalys-opencode"
# bot akan membuat ulang config saat pesan berikutnya diproses
```
