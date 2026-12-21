---
name: wa-media-archive
description: >-
  Cara mengelola arsip media WhatsApp lewat tool wa_media_*: menyimpan media dari pesan
  (dokumen, gambar, video, audio, VN, sticker), mencari & memfilter, menandai tag,
  mengirim ulang, dan menghapus. Juga library sticker (wa_sticker_*).
  Pakai saat user minta "simpan file ini", "cariin dokumen tadi", "kirim ulang gambar itu",
  atau mengelola sticker.
---

# Arsip Media & Sticker Library

## Menyimpan media dari pesan

`wa_media_save` - butuh `chat` + `id` pesan (ambil dari `wa_message_recent` / `wa_message_thread`).
Jika user membalas media lalu minta disimpan, pesan yang dibalas itulah targetnya.

Contoh alur:
1. `wa_message_recent(chat, limit=10)` → temukan pesan media (dokumen: nama file + mimetype + ukuran).
2. `wa_media_save(chat, id, tags="desain,referensi", note="logo baru")`.
3. Byte yang identik tidak disimpan dua kali - tag digabung.

## Mencari & mengelola

| Tool | Fungsi |
| :--- | :--- |
| `wa_media_list` | Daftar arsip; filter `tags` (semua tag harus cocok), `kind` (image/video/audio/document/sticker), `query`, limit/offset |
| `wa_media_get` | Detail satu item (ref = sha minimal 8 char / nama file) + path disk |
| `wa_media_tag` | Tambah/buang/ganti tag (`add`, `remove`, `replace`) |
| `wa_media_send` | Kirim ulang ke chat (`ref`, `to`, `caption`, `as_document`) |
| `wa_media_delete` | Hapus permanen (file + index) |
| `wa_media_stats` | Statistik: jumlah item, byte terpakai, sisa kuota, sebaran jenis |

## Sticker library

- `wa_sticker_save(message_id=...)` - simpan sticker dari pesan (atau `file_path` WebP).
- `wa_sticker_list` / `wa_sticker_delete(ref)`.
- `wa_sticker_send(ref, count=1-10)` - kirim sticker.
- `wa_sticker_react(ref, chat, id)` - sticker sebagai reaction/annotation.
- `wa_react(chat, id, emoji)` - reaction emoji biasa (1 reaction per akun per pesan; kirim lagi = ganti).

## Tips
- Untuk sticker: file harus WebP (maks 2 MB). Kalau user kirim PNG/JPG, konversi dulu dengan ffmpeg/sharp.
- `wa_media_send` tanpa `to` mengirim balik ke chat asal item.
