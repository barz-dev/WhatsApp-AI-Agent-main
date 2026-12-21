# 11. DOCKER & PTERODACTYL

Panduan menjalankan LlamalysAgent (OpenCode-only) di container.

---

## 1. Docker (langsung)

File yang tersedia di root repo:

- `Dockerfile` — Node 22, Python 3 + `mcp`/`httpx`, FFmpeg, Chromium, dan OpenCode v2.
- `docker-compose.yml` — mount repo, `node_modules` persisten, dan `./data` sebagai `HOME`.
- `docker/entrypoint.sh` — menyalakan OpenCode service lalu menjalankan bot.

### Build & jalankan

```bash
docker compose up -d --build
docker compose logs -f
```

### Pairing pertama (interaktif)

```bash
PAIRING_NUMBER=628xxxxxxxxxx PAIR_ONLY=1 docker compose run --rm bot
docker compose up -d
```

Masukkan kode 8 digit yang muncul di terminal ke WhatsApp HP nomor bot
(**Perangkat Tertaut → Tautkan Perangkat → Tautkan dengan nomor telepon**).

### Berhenti / reset

```bash
docker compose down
# hapus state sesi (pairing ulang):
rm -rf session data
```

### Catatan Docker

- Bot berjalan sebagai `root` di container agar Chrome dan penulisan file tidak bentrok. Chrome sudah memakai `--no-sandbox` + `--disable-dev-shm-usage`.
- Semua state penting ada di repo host (`session/`, `lib/database/`, `llama-agent/sessions/store/`) dan `./data` (config/service OpenCode).
- Control API `:5685` hanya mendengarkan di dalam container (`127.0.0.1`).
- Image memakai OpenCode **v2.4.4** (bisa diganti saat build: `--build-arg OPENCODE_VERSION=v2.5.1`).

---

## 2. Pterodactyl / Pelican

Pterodactyl **bisa** dipakai dengan egg Node.js. `setup.sh` sekarang **mendukung container**: kalau `systemd` tidak berjalan, bot otomatis dikelola lewat **pm2** (`sena-byte`). Kalau kamu punya root/apt di container (seperti panel BARZ VPS), dependensi OS tetap bisa dipasang otomatis.

### Yang harus disediakan image

Custom egg image harus berisi:

- Node.js ≥ 20.12
- Python 3 + `python3-venv`
- Chromium/Chrome, FFmpeg, git
- Binary **OpenCode v2** di `PATH`

Contoh membangun image dari repo ini lalu push ke registry:

```bash
docker build -t ghcr.io/USERNAME/llamalys-opencode:latest .
docker push ghcr.io/USERNAME/llamalys-opencode:latest
```

### Konfigurasi egg

- **Docker image**: image di atas.
- **Startup command**:
  ```bash
  bash docker/pterodactyl-start.sh
  ```
- **Variables** yang disarankan:
  | Variable | Keterangan |
  |---|---|
  | `OWNER_NUMBER` | Nomor Owner (628xxx). |
  | `PAIRING_NUMBER` | Nomor WhatsApp bot; jika diisi, pairing code langsung dicetak tanpa prompt. |
- **HOME**: `/home/container` (di-set oleh start script bila belum ada).
- **Startup detection / done**: `==> BOT BERHASIL TERHUBUNG KE WHATSAPP! <==`
- **Stop command**: `^C` (default panel).
- **Resource**: minimal 2 GB RAM (disarankan 4 GB), 10 GB disk.

### Alur pertama kali

1. Upload repo ke `/home/container` lewat File Manager panel (atau git clone via startup sekali).
2. Isi `OWNER_NUMBER` dan `PAIRING_NUMBER` di Startup Variables.
3. Start server. Di console akan muncul kode pairing 8 digit.
4. Masukkan kode di WhatsApp HP nomor bot.
5. Setelah `BOT BERHASIL TERHUBUNG KE WHATSAPP`, bot terus berjalan sebagai proses utama panel.

`docker/pterodactyl-start.sh` otomatis:
- memasang `node_modules` (bot + chrome-devtools) jika belum ada;
- membuat `~/venv-bot` + `httpx`/`mcp` jika belum ada;
- menyalakan OpenCode shared service;
- menjalankan `node index.js`.

### Batasan Pterodactyl

- Tergantung egg/container: biasanya **tanpa systemd** (bot jalan lewat pm2), kadang tanpa `sudo`/`apt` juga. `setup.sh` mendeteksi ini otomatis.
- Semua data persisten harus di `/home/container` (volume panel).
- Jika console panel tidak meneruskan stdin ke proses, tetap bisa pairing dengan `PAIRING_NUMBER` karena yang perlu diketik hanya kode di HP, bukan di console.
- Admin grup WhatsApp tetap diperlukan untuk fitur moderasi grup (mute, tagall, foto grup, buka/tutup grup).
