# 04. SETUP MCP SERVERS LENGKAP (117 TOOLS)

Sistem ini diperkuat oleh 3 server Model Context Protocol (MCP) lokal yang berjalan via protokol standar stdio JSON-RPC (`wa_control`, `chrome_devtools`, dan `autoclip`). Total terdapat 117 tools yang dapat dipanggil oleh AI Agent secara otonom.

---

## 1. MCP Server 1: `wa_control` (66 Tools WhatsApp)

File utama: `$BOT_DIR/mcp/wa_control_server.py`

### Cara Kerja:
Script ini bertindak sebagai jembatan MCP. Ketika agent memutuskan memanggil tool WhatsApp, `wa_control_server.py` menerima request JSON-RPC via stdio, menerjemahkannya menjadi HTTP request lokal ke **Control API** Baileys di port `5685`, dan mengembalikan hasilnya ke agent.

### Kategori 66 Tools:
1. **Kirim Pesan, Mentions & Media**:
   - `wa_send_message`: Mengirim pesan teks ke chat atau grup mana pun, termasuk dukungan `mentions` untuk ping `@tag` asli dan `reply_to` (ID pesan) untuk membalas sebagai quoted reply.
   - `wa_send_file`, `wa_send_document`: Mengirim file lokal dari VPS ke chat.
   - `wa_send_image`, `wa_send_video`: Mengirim gambar dan video.
   - `wa_send_voice`: Mengirim audio PTT (Voice Note) dengan konversi otomatis via FFmpeg.
   - `wa_send_sticker`: Mengirim stiker WhatsApp, termasuk sebagai balasan (`reply_to`).
   - `wa_react`: Memberi reaction emoji pada pesan (satu reaction per akun per pesan; kirim lagi = ganti).
   - `wa_sticker_react`: Reaction memakai stiker — stiker dikirim sebagai anotasi ke pesan induk (tampil menempel seperti reaction, bukan emoji).
   - `wa_sticker_save`, `wa_sticker_list`, `wa_sticker_send`, `wa_sticker_delete`: Library stiker — simpan stiker dengan id/nama, daftar, kirim ulang 1–10x (opsional sebagai reply), dan hapus.
   - `wa_send_carousel`: Mengirim 2–10 gambar sekaligus sebagai satu pesan carousel (kartu geser); otomatis fallback mengirim gambar terpisah jika client menolak.
   - `wa_location_get`: Membaca pesan share location / live location (koordinat, nama tempat, alamat, akurasi, tautan peta); `reverse=true` untuk menerjemahkan koordinat menjadi alamat via OpenStreetMap.
2. **Manajemen Grup & Pencarian Kontak**:
   - `wa_contact_search`: Mencari orang berdasarkan nama, `pushName`, atau nomor di peserta grup, daftar kontak, dan riwayat PM/chat.
   - `wa_group_tagall`: Mention seluruh anggota grup (`tagall` atau `hidetag`) khusus Admin (Owner / Tangan Kanan, bot wajib admin).
   - `wa_group_list`: Menampilkan seluruh grup yang diikuti bot beserta JID-nya.
   - `wa_group_info`: Memeriksa detail, admin, dan setelan suatu grup.
   - `wa_group_setting`: Mengubah setelan grup (buka grup untuk semua member / tutup grup khusus admin).
   - `wa_group_members_action`: Menambah, mengeluarkan (kick), menaikkan jadi admin (promote), atau menurunkan admin (demote).
   - `wa_group_rename`, `wa_group_description`: Mengubah subjek atau deskripsi grup.
   - `wa_group_photo_get`, `wa_group_photo_set`, `wa_group_photo_remove`: Ambil (plus unduh ke file), pasang/ganti dari file lokal atau URL, dan hapus foto profil grup (bot wajib admin, hapus butuh `confirm=true`).
   - `wa_group_schedule`: Mengatur jadwal otomatis buka/tutup grup (misal tutup jam 23.00, buka jam 05.00).
   - `wa_group_invite`, `wa_group_join`, `wa_group_leave`: Kelola link dan keikutsertaan grup.
3. **Group Delegate ("Tangan Kanan") & Autonomous Task Scheduler**:
   - `wa_delegate_grant`, `wa_delegate_revoke`, `wa_delegate_list`: Mengangkat/mencabut Tangan Kanan per grup (khusus Owner; Tangan Kanan mendapat akses kelola grup tanpa akses shell/file VPS).
   - `wa_task_schedule`, `wa_task_list`, `wa_task_cancel`, `wa_task_run_now`: Penjadwalan tugas otonom persisten zona WIB (`remind` dengan auto-tag `mentions`, `group_close`/`group_open` terjadwal, dan `agent_task` otonom khusus Owner).
4. **Pencarian Riwayat & Pesan**:
   - `wa_message_recent`: Membaca pesan-pesan terbaru di suatu chat.
   - `wa_message_recent_groups`: Membaca pesan terbaru dari grup spesifik (`group_queries`) atau seluruh grup sekaligus dari chat mana pun (khusus Owner).
   - `wa_group_links_list`, `wa_group_links_clear`: Melihat atau mereset arsip link grup WhatsApp (`https://chat.whatsapp.com/...`) yang otomatis terkumpul dari semua grup di `lib/database/collected_group_links.json` (khusus Owner).
   - `wa_message_search`: Mencari pesan berdasarkan kata kunci teks.
   - `wa_message_thread`: Melacak urutan percakapan dan quoted messages.
   - `wa_message_delete_own`: Menghapus pesan milik bot sendiri (delete for everyone).
5. **Antiforward & Media Store**:
   - `wa_antiforward_status`, `wa_antiforward_exempt`: Mengelola proteksi anti-forward pesan channel.
   - `wa_media_save`, `wa_media_list`, `wa_media_get`, `wa_media_delete`: Menyimpan media ke arsip lokal bot.
6. **Moderasi Ban & Mute**:
   - `wa_ban_user`, `wa_unban_user`, `wa_banned_list`: Mem-ban/unban pengguna dari seluruh fitur bot (didiamkan total seperti mode self, khusus Owner).
   - `wa_mute_user`, `wa_unmute_user`, `wa_muted_list`: Mem-mute/unmute anggota di grup tertentu sehingga setiap pesannya otomatis dihapus oleh bot (wajib bot Admin grup).

### Prasyarat Python:
Diperlukan modul `httpx` (atau dipasang otomatis oleh setup.sh):
```bash
pip install httpx
```

### Smoke Test:
Jalankan verifikasi untuk memastikan `wa_control` merespons stdio dengan benar:
```bash
python3 mcp/smoke_test.py
```

---

## 2. MCP Server 2: `chrome_devtools` (33 Tools Browser)

File utama: `$BOT_DIR/mcp/chrome_devtools_server.js`
Folder dependensi: `$BOT_DIR/mcp/chrome-devtools/`

### Cara Kerja:
Menggunakan paket resmi `@ChromeDevTools/chrome-devtools-mcp` dari tim Google Chrome. Runner script Node.js secara otomatis menjalankan browser Google Chrome / Chromium dalam mode `--headless` dengan flag keamanan container Linux (`--no-sandbox`, `--disable-dev-shm-usage`, `--disable-gpu`).

### Kategori 33 Tools:
1. **Navigasi & Tab**:
   - `navigate_page`: Membuka URL tertentu pada tab aktif (`pageId=1`).
   - `new_page`: Membuka tab baru di browser.
   - `list_pages`: Menampilkan seluruh tab aktif dan ID-nya.
   - `select_page`, `close_page`, `resize_page`: Mengatur ukuran dan tab aktif.
2. **Snapshot & Pembacaan DOM (a11y tree)**:
   - `take_snapshot`: Mengambil snapshot terstruktur halaman berdasarkan Accessibility Tree. Setiap elemen interaktif diberikan UID khusus (misal `uid=1_5`). Format ini sangat hemat token dan akurat bagi LLM.
   - `take_screenshot`: Menangkap screenshot halaman atau elemen spesifik.
   - `wait_for`: Menunggu teks atau elemen tertentu muncul setelah klik/submit.
3. **Interaksi Elemen**:
   - `click`: Mengklik tombol, link, atau elemen berdasarkan `uid` dari snapshot.
   - `fill`: Mengisi form input atau select dropdown.
   - `fill_form`: Mengisi banyak field formulir sekaligus.
   - `type_text`, `press_key`: Mengetik teks keyboard atau menekan tombol (Enter, Escape).
   - `hover`, `drag`, `upload_file`: Aksi kursor dan upload file.
4. **Eksekusi Script & Debugging**:
   - `evaluate_script`: Menjalankan JavaScript langsung di konteks halaman web.
   - `list_console_messages`, `get_console_message`: Memeriksa log dan error console JavaScript.
   - `list_network_requests`, `get_network_request`: Memeriksa lalu lintas request HTTP dan respon API.
5. **Audit Performa Resmi**:
   - `lighthouse_audit`: Menjalankan audit Google Lighthouse (Performance, Accessibility, Best Practices, SEO).
   - `performance_start_trace`, `performance_stop_trace`: Merekam jejak performa rendering frontend.

### Instalasi Dependensi:
```bash
cd mcp/chrome-devtools
npm install
cd ../..
```

### Smoke Test:
Jalankan verifikasi browser:
```bash
python3 mcp/smoke_test_chrome.py
# Hasil yang diharapkan: Mengembalikan info chrome_devtools 1.13.0, 33 tools, dan berhasil membaca halaman.
```

---

## 3. MCP Server 3: `autoclip` (18 Tools AI Video Clipping — Opsional)

Paket: `autoclip-mcp` (dipasang di virtualenv terpisah `/root/venv-autoclip` agar tidak bentrok dengan dependensi `/root/venv-bot`).

### Cara Kerja:
- Menyediakan pipeline *Zero API Key Mode* (`prepare_media` -> analisis transkrip oleh Llama -> `render_from_plan`) untuk memotong video panjang / link YouTube menjadi klip vertikal siap upload (Shorts, TikTok, Reels) lengkap dengan subtitle, cover, dan ZIP kit.
- Skill pendukung: `skills/autoclip` dan `skills/template-cloner`.

### Instalasi:
```bash
python3 -m venv /root/venv-autoclip
/root/venv-autoclip/bin/pip install autoclip-mcp
```

---

## 4. Registrasi MCP untuk Engine OpenCode (otomatis)

Bot **tidak** memakai `opencode mcp add` global. Bot membuat project config khusus di
`/root/.llamalys-opencode/.opencode/opencode.jsonc` yang menunjuk langsung ke server MCP repo:

```jsonc
"mcp": {
  "servers": {
    "rea": { "type": "local", "command": ["/usr/local/bin/rea","mcp"], "disabled": true },
    "wa_control": {
      "type": "local",
      "command": ["<PYTHON>", "<REPO>/mcp/wa_control_server.py"],
      "protocol": "2026-07-28",
      "environment": {
        "WA_CONTROL_URL": "http://127.0.0.1:5685",
        "WA_CONTROL_TOKEN_FILE": "<REPO>/control/control_token"
      }
    },
    "chrome_devtools": {
      "type": "local",
      "command": ["<NODE>", "<REPO>/mcp/chrome_devtools_server.js"],
      "environment": { "CHROME_PATH": "<CHROME>" }
    }
  }
}
```

Catatan:
- Sumber MCP OpenCode adalah manifest repo **`mcp/servers.json`**; bot me-merge-nya otomatis ke project config. Menambah MCP baru cukup menambah entry di manifest.
- `<PYTHON>`, `<NODE>`, `<CHROME>` diisi otomatis oleh bot/setup.sh berdasarkan `$HOME`, `process.execPath`, dan deteksi binary (tidak hardcode `/root`).
- `protocol: "2026-07-28"` wajib untuk `wa_control` (FastMCP baru); tanpa itu muncul error handshake.
- MCP global `rea` di-disable **hanya di lokasi bot**; config global OpenCode tidak diubah.
- Verifikasi:

```bash
cd /root/.llamalys-opencode
opencode mcp list          # wa_control & chrome_devtools connected, rea disabled
opencode debug agents      # wa-owner, wa-delegate, wa-user
```

- Detail lengkap: [09_SETUP_OPENCODE_ENGINE.md](09_SETUP_OPENCODE_ENGINE.md).
