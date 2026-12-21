# 07. MAINTENANCE, LOGS, DAN TROUBLESHOOTING

Dokumen ini berisi panduan pemeliharaan operasional, pemantauan log sistem, perintah administrasi via chat WhatsApp, dan solusi atas kendala umum.

---

## 1. Pemantauan Log Sistem

### A. Memantau Log OpenCode (Backend AI)
```bash
opencode service status
journalctl -u llamalys-bot -f --no-pager
```
Log bot menampilkan inisialisasi engine, pemanggilan MCP tools oleh agent, durasi inferensi, dan error SSE/sesi.

### B. Memantau Log Bot WhatsApp (Frontend Baileys)
Jika menggunakan PM2:
```bash
pm2 logs barz-whatsapp-bot
```
Atau jika dijalankan langsung di background:
```bash
tail -f output.log
```

---

## 2. Perintah Administrasi Llama di Chat WhatsApp

Sebagai Owner (barz), Anda dapat mengirimkan perintah kontrol langsung di WhatsApp (baik di DM maupun di grup):

- `.llama on`: Mengaktifkan respons agent Llama.
- `.llama off`: Menonaktifkan sementara agent Llama (bot Baileys tetap aktif, tetapi Llama tidak merespons chat).
- `.llama status`: Menampilkan status kesehatan engine aktif, model, dan konfigurasi saat ini.
- `.llama skills`: Menampilkan daftar seluruh *skills* independen di folder `skills/` (`skills/skills.md`, berlaku untuk engine OpenCode).
- `.llama kill`: Membatalkan / menghentikan turn streaming yang sedang berjalan di chat saat ini.
- `.llama kill all`: Membatalkan seluruh streaming aktif di semua chat sekaligus.
- `.llama models`: Melihat daftar model OpenCode yang tersedia beserta nomor urut, variant, dan batas konteksnya.
- `.llama model <nomor|provider/model#variant>`: Mengganti model aktif secara instan dan menerapkannya ke sesi chat ini.
- `.llama variant [nama|nomor|default]`: Melihat atau memilih reasoning variant untuk model aktif.
- `.llama addmodel`: Menambah model baru via Wizard 7 langkah atau inline `.llama addmodel <provider> <name> <baseURL> <apiKey> <modelId> [ctx] [max]`.
- `.llama editmodel <provider/model> <field> <nilai>`: Mengubah metadata provider overlay (`name`, `baseurl`, `apikey`, `ctx`, `max`).
- `.llama delmodel <provider/model>`: Menghapus model dari overlay.
- `.llama newsession` / `.llama reset`: Mereset binding sesi OpenCode untuk chat saat ini agar percakapan dimulai dari awal.
- `.llama sessions` / `.llama resume [nomor|session_id]`: Melihat atau memulihkan sesi OpenCode.
- `.llama agents`: Melihat agent `wa-owner`, `wa-delegate`, `wa-user`.
- `.llama providers` / `.llama server`: Melihat provider dan status shared service OpenCode.
- `.llama mcp` / `.llama tools`: Melihat MCP server dan ringkasan config.
- `.llama help`: Daftar lengkap perintah.
- `.ban` / `.unban` / `.listban`: Mem-ban atau membuka ban pengguna dari bot (Owner-only).
- `.mute` / `.unmute` / `.listmute`: Mem-mute anggota di grup agar setiap pesannya otomatis dihapus (wajib bot Admin).

---

## 3. Masalah Umum dan Cara Mengatasinya

### Kendala 1: Status Pesan Berhenti Mengedit atau Tertinggal "Sedang Berpikir"
- **Penyebab**: Batasan frekuensi edit pesan dari server WhatsApp Meta (`rate-overlimit`) atau koneksi soket sempat reconnect.
- **Solusi**: Sistem sudah dilengkapi fallback retry dan jeda aman (debounce 1200ms). Timeout turn sudah ditingkatkan menjadi 8 menit. Jika turn terasa macet, ketik `.llama kill` di chat.

### Kendala 2: Error "OpenCode service tidak terhubung"
- **Penyebab**: Shared service OpenCode mati atau sedang restart.
- **Solusi**:
  ```bash
  opencode service status
  opencode service start
  ```
  Lihat juga [Troubleshooting Engine OpenCode](#troubleshooting-engine-opencode) di bawah.

### Kendala 3: Error "Could not find Google Chrome executable" pada MCP DevTools
- **Penyebab**: Google Chrome belum terpasang atau path binary berbeda.
- **Solusi**:
  Pastikan symlink diarahkan ke binary chrome yang valid:
  ```bash
  which google-chrome || which chromium
  sudo mkdir -p /opt/google/chrome
  sudo ln -sf $(which google-chrome) /opt/google/chrome/chrome
  ```

### Kendala 4: Koneksi WhatsApp Terputus ("Stream Errored" / "Connection Closed")
- **Penyebab**: IP VPS berganti, kuota server terputus, atau session WhatsApp kedaluwarsa.
- **Solusi**: Baileys secara otomatis mencoba reconnect. Jika session benar-benar invalid, hapus folder `session/` lalu jalankan `node index.js` untuk melakukan pairing ulang.

---

## Troubleshooting Engine OpenCode

### Kendala 1: `/llama opencode status` → OFFLINE
- **Penyebab**: Shared service OpenCode tidak berjalan / URL berubah.
- **Solusi**:
  ```bash
  opencode service status
  opencode service start
  ```
  Bot menemukan URL dinamis via `opencode service status`.

### Kendala 2: `Authentication required` (401)
- **Penyebab**: Password di `~/.config/opencode/service.json` berubah / tidak terbaca.
- **Solusi**: Pastikan file ada dan service aktif. Jangan menyalin/menampilkan password ke log:
  ```bash
  ls -l ~/.config/opencode/service.json
  node -e "JSON.parse(require('fs').readFileSync(process.env.HOME+'/.config/opencode/service.json','utf8')).password && console.log('password present')"
  ```

### Kendala 3: MCP `wa_control` failed — "initialize handshake is not accepted"
- **Penyebab**: Protokol FastMCP baru (`2026-07-28`) belum diset pada config project.
- **Solusi**: Template repo sudah memuat `"protocol": "2026-07-28"`. Pastikan config terbaru:
  ```bash
  cd /root/.llamalys-opencode
  grep -n 'protocol' .opencode/opencode.jsonc
  opencode mcp list
  ```

### Kendala 4: MCP `No MCP servers configured`
- **Penyebab**: Config project belum termuat / dibaca dari lokasi lain.
- **Solusi**:
  ```bash
  cd /root/.llamalys-opencode
  opencode debug config | head -40
  opencode mcp list
  ```
  Pastikan path `.opencode/opencode.jsonc` benar dan `rea` hanya `disabled` di lokasi bot.

### Kendala 5: Model kustom belum muncul setelah `addmodel`
- **Penyebab**: Registry model butuh beberapa detik untuk refresh.
- **Solusi**: Command sudah polling otomatis. Jika masih belum, cek:
  ```bash
  cd /root/.llamalys-opencode
  cat .opencode/providers.runtime.json
  grep -n testdummy .opencode/opencode.jsonc
  ```
  Lalu jalankan `/llama opencode providers`.

### Kendala 6: Sesi OpenCode terus membuat ID baru
- **Penyebab**: Binding hilang/terhapus atau sesi server 404.
- **Solusi**: Cek `llama-agent/sessions/store/opencode_session_bindings.json`; gunakan `/llama opencode sessions` dan `/llama opencode reset` bila perlu.

### Kendala 7: Placeholder hilang tanpa jawaban
- **Penyebab**: Turn memang tidak menghasilkan teks (mis. hanya tool tanpa balasan) atau config project invalid.
- **Solusi**: Cek `opencode debug config`, pastikan `soul.md`/agents valid; lihat log `journalctl -u llamalys-bot.service -f`.

---

## Troubleshooting Koneksi Baileys (Service Aktif tapi Tidak Merespon)

### Koneksi 1: Service `active` tetapi bot diam
- **Penyebab**: socket WhatsApp putus (408/428) dan proses lama tetap hidup tanpa koneksi. Bisa juga 401 (sesi dicabut).
- **Perbaikan terbaru**:
  - patch `MessageRetryManager.flushAll -> clear()` agar socket teardown tidak error;
  - watchdog 120 detik: jika koneksi tidak kembali, proses keluar dan systemd restart;
  - 401: sesi dipindah ke `session_loggedout_<timestamp>` lalu proses keluar, sehingga start berikutnya meminta pairing.
- **Cek**:
  ```bash
  systemctl is-active llamalys-bot
  journalctl -u llamalys-bot -n 120 --no-pager | grep -E 'BERHASIL TERHUBUNG|Koneksi terputus|WATCHDOG|BAILEYS PATCH|logged out'
  ```
- Jika muncul `PAIRING CODE`, masukkan kode di WhatsApp nomor bot. Jika tidak, restart service:
  ```bash
  systemctl restart llamalys-bot
  # atau pm2 (container):
  pm2 restart sena-byte
  ```

### Koneksi 2: Pesan “Anda mengirim/menerima pesan di edit” berulang
- **Penyebab**: `WhatsAppStreamWriter` mengirim edit legacy (`protocolMessage`) padahal client WhatsApp modern memakai envelope `secretEncryptedMessage`/`MESSAGE_EDIT`.
- **Perbaikan**:
  - `llama-agent/streaming/SecretEdit.js` mengenkripsi edit dengan `messageSecret` asli (HKDF + AES-GCM);
  - placeholder dikirim raw dengan `messageContextInfo.messageSecret`;
  - tanpa cap edit / throttle global; cadence asli 1,5 dtk minimum dan flush 2,2 dtk;
  - jika secret edit gagal, circuit breaker mematikan edit dan final dikirim sebagai pesan baru;
  - timeout turn default `0` = tanpa batas (OpenCode).
- **Cek log**:
  ```bash
  journalctl -u llamalys-bot -n 200 --no-pager | grep -E 'STREAM WRITER|failed to decrypt secretEncryptedMessage'
  ```
  `failed to decrypt ... MESSAGE_EDIT` dari edit bot sendiri seharusnya tidak muncul lagi setelah patch ini.

### Koneksi 3: Bot online tetapi tidak membalas sama sekali
- **Cek mode**: bot bisa berada di **self mode** jika Owner pernah mengirim `.self` / `/self`. Di mode ini hanya creator/owner yang dilayani.
- **Penyebab yang pernah terjadi**: pesan Owner datang sebagai LID (`...@lid`), sedangkan filter self mode lama membandingkan langsung dengan nomor PN Owner. Akibatnya semua pesan dibuang dan bot tampak diam.
- **Perbaikan**: `lib/identity.js` me-resolve `session/lid-mapping-<lid>_reverse.json` sebelum menentukan creator; `index.js` memakainya.
- **Cek cepat**:
  ```bash
  journalctl -u llamalys-bot -n 200 --no-pager | grep -aE "BERHASIL TERHUBUNG|PLUGIN AUTO-LOAD|Error"
  ```
  Jika tidak ada error dan pesan masuk ke cache (`wa_message_recent`) tetapi tidak ada balasan, periksa mode bot.
- **Solusi**: kirim `.public` dari nomor Owner, atau restart service (mode kembali public).
