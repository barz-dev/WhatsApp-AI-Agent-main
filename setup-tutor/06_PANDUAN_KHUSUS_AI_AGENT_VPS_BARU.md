# 06. PANDUAN KHUSUS AI AGENT DI VPS BARU (AI RUNBOOK)

Dokumen ini adalah *Standard Operating Procedure* yang bisa dieksekusi mandiri oleh AI Agent saat diminta mengonfigurasi LlamalysAgent di server VPS baru.

---

## 1. Identifikasi Konteks Kerja

LlamalysAgent adalah **WhatsApp AI Agent (Llama)** yang berjalan murni di atas **engine OpenCode**.

Terdiri dari 3 entitas yang harus aktif:
1. **OpenCode Shared Service** (HTTP + SSE, default `127.0.0.1:49374`) — mengelola model LLM, sesi, agent, MCP, dan skills.
2. **Control API Server** di port `5685` — jembatan Baileys ke WhatsApp MCP.
3. **Baileys Bot Process** (`node index.js`).

---

## 2. Checklist Eksekusi Mandiri AI Agent

### Langkah 1: Masuk ke Direktori Bot
```bash
cd /path/ke/LlamalysAgent
pwd
```

### Langkah 2: Jalankan Installer
```bash
bash setup-tutor/setup.sh
# atau tanpa prompt (pairing otomatis):
OWNER_NUMBER=628xxx BOT_NUMBER=628yyy bash setup-tutor/setup.sh
# lewati pairing:
SKIP_PAIRING=1 bash setup-tutor/setup.sh
```
Script ini akan:
- Memasang Node.js 22, Python 3, Google Chrome headless, dan FFmpeg.
- Membuat `~/venv-bot` + dependensi MCP Python.
- Memasang dependensi npm di root dan `mcp/chrome-devtools`.
- Mendeteksi/memasang OpenCode, menyalakan service, dan membuat project config.
- Memasang unit systemd `llamalys-bot.service` - atau otomatis fallback ke **pm2** kalau container tanpa systemd (Pterodactyl/PRoot).

### Langkah 3: Verifikasi OpenCode
```bash
opencode --version
opencode service status
ls -l /root/.llamalys-opencode/.opencode/opencode.jsonc
cd /root/.llamalys-opencode
opencode mcp list        # wa_control & chrome_devtools connected
opencode debug agents    # wa-owner, wa-delegate, wa-user
```
Jika server OpenCode ONLINE dan MCP terhubung, lanjutkan.

### Langkah 4: Smoke Test MCP
```bash
python3 mcp/smoke_test.py
python3 mcp/smoke_test_chrome.py
```
Kedua script harus keluar dengan status `0` (sukses).

### Langkah 5: Sesuaikan Owner di Settings
Buka `control/settings.js` dan sesuaikan:
- `global.owner`: nomor WhatsApp pemilik bot.

### Langkah 6: Pairing Nomor WhatsApp
Jika belum pernah dipairing, jalankan bot interaktif sekali:
```bash
node index.js
```
Ambil kode pairing 8 digit dari log terminal, lalu masukkan di WhatsApp HP: **Perangkat Tertaut → Tautkan Perangkat → Tautkan dengan nomor telepon**.

Setelah log menampilkan `==> BOT BERHASIL TERHUBUNG KE WHATSAPP! <==`, hentikan proses foreground lalu jalankan sebagai service:
```bash
sudo systemctl start llamalys-bot
sudo systemctl status llamalys-bot

# tanpa systemd (container/Pterodactyl):
pm2 start index.js --name sena-byte && pm2 save
pm2 status
```

### Langkah 7: Pengujian Operasional
Kirim pesan WhatsApp:
- Ketik `halo llama` atau tag bot.
- Verifikasi bot menjawab dengan identitas Llama dan streaming berjalan.

---

## 3. Verifikasi OpenCode di WhatsApp (Owner)

```text
/llama opencode status
/llama opencode models
/llama opencode model <nomor|provider/model#variant>
/llama opencode agents
/llama opencode mcp
```

Yang diharapkan: server ONLINE, model default gratis (`opencode/*`), agent `wa-owner` aktif, lalu kirim pesan biasa untuk memastikan placeholder berubah menjadi jawaban. Detail lengkap: [09_SETUP_OPENCODE_ENGINE.md](09_SETUP_OPENCODE_ENGINE.md).

---

## 4. Opsional: AutoClip MCP & Skills

- Skills independen tersimpan di `skills/` (`skills/skills.md`, `skills/autoclip/`, `skills/template-cloner/`, `skills/taste-skill/`) dan dipakai engine OpenCode (cek via `/llama skills`).
- AutoClip (video clipping) memakai `/root/venv-autoclip` + `autoclip-mcp`; entry MCP-nya bisa ditambahkan ke `mcp/servers.json` bila ingin dipakai.
