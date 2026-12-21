# 05. SETUP WHATSAPP BOT DAN PAIRING NOMOR

Dokumen ini menjelaskan konfigurasi bot WhatsApp LlamalysAgent, nomor Owner, dan pairing nomor bot ke WhatsApp Multi-Device.

---

## 1. Instalasi Dependensi Node.js

```bash
cd /path/ke/LlamalysAgent
npm ci        # atau: npm install
```

---

## 2. Konfigurasi Nomor Owner

Edit `control/settings.js`:

```javascript
global.owner = ["628xxxxxxxxxx"]   // nomor Owner, tanpa + atau spasi
global.prefix = "/"
global.botname = "Llama ly's Support"
```

Atau biarkan `setup.sh` yang mengisi otomatis:

```bash
OWNER_NUMBER=628xxxxxxxxxx bash setup-tutor/setup.sh
```

---

## 3. Pairing Nomor Bot (8 Digit, Disarankan untuk VPS)

1. Jalankan bot di terminal:
   ```bash
   node index.js
   ```
   Atau langsung dengan nomor bot:
   ```bash
   PAIRING_NUMBER=628xxxxxxxxxx node index.js
   ```
2. Terminal menampilkan kode 8 digit (contoh: `ABCD-1234`).
3. Di WhatsApp HP nomor bot:
   - **Perangkat Tertaut** → **Tautkan Perangkat**.
   - Pilih **Tautkan dengan nomor telepon saja**.
   - Masukkan kode 8 digit.
4. Tunggu hingga muncul:
   ```text
   ==> BOT BERHASIL TERHUBUNG KE WHATSAPP! <==
   [CONTROL API] listening on http://127.0.0.1:5685
   ```

`setup.sh` bisa melakukan langkah ini otomatis (interaktif):

```bash
bash setup-tutor/setup.sh
# atau
BOT_NUMBER=628xxxxxxxxxx bash setup-tutor/setup.sh
# lewati pairing:
SKIP_PAIRING=1 bash setup-tutor/setup.sh
```

Sesi WhatsApp disimpan di folder `session/`. Jika sesi dicabut (401), folder dipindah ke `session_loggedout_*` dan pairing ulang diperlukan.

---

## 4. Menjalankan Bot Sebagai Daemon

### systemd (kalau tersedia):
```bash
sudo systemctl start llamalys-bot
sudo systemctl status llamalys-bot
journalctl -u llamalys-bot -f
```

### PM2 (fallback otomatis di container/Pterodactyl tanpa systemd):
```bash
sudo npm install -g pm2      # kalau belum ada
pm2 start index.js --name sena-byte
pm2 save
pm2 status
pm2 logs sena-byte
```
Catatan: `pm2 startup` butuh systemd - di container biarkan saja, cukup `pm2 save` (panel akan restore prosesnya saat restart).
