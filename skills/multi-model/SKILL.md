---
name: multi-model
description: >-
  Panduan memakai banyak model AI sekaligus (Claude, GPT, Gemini, DeepSeek, Qwen, Llama, dll)
  lewat katalog OpenCode di bot ini: cara lihat daftar model, ganti model per chat,
  pilih variant, dan kapan sebaiknya pakai model yang mana.
  Pakai saat user minta "pakai Claude", "ganti ke GPT", "model mana yang bagus untuk X",
  atau saat butuh model lain untuk tugas tertentu.
---

# Multi-Model: Claude, GPT, Gemini, dll

Bot ini jalan di engine **OpenCode** yang punya katalog model multi-provider. Semua
model yang sudah terpasang bisa dipakai dari chat WhatsApp tanpa ubah kode.

## Perintah Cepat (dari WhatsApp, khusus Owner)

| Perintah | Fungsi |
| :--- | :--- |
| `.mimo opencode models` | Lihat semua model yang terpasang |
| `.mimo opencode models free` | Filter model gratis saja |
| `.mimo opencode model <nomor\|provider/model>` | Ganti model untuk chat ini |
| `.mimo opencode variant <nama\|default>` | Pilih variant (mis. high/low reasoning) |
| `.mimo opencode agents` | Lihat daftar agent yang tersedia |
| `.mimo opencode status` | Cek model & konfigurasi aktif |

Contoh: `.mimo opencode model anthropic/claude-sonnet-4` atau `.mimo opencode model 3`.

## Kapan Pakai Model Apa (rule of thumb)

- **Claude (Anthropic)** - penulisan panjang, refactor kode besar, dokumen & analisis
  teks yang butuh nuansa. Bagus untuk "jelaskan/rencanakan dulu".
- **GPT (OpenAI)** - serba bisa: kode, tool calling, tugas agentik, penalaran umum.
- **Gemini (Google)** - konteks sangat panjang (PDF, transkrip, repo besar) & input gambar.
- **DeepSeek / Qwen / Llama** - alternatif hemat/gratis untuk tugas rutin, parsing,
  ringkasan, atau saat kuota provider lain habis.
- **Model kecil/cepat** - untuk klasifikasi, rename, atau tugas repetitif yang murah.

## Setup Provider Baru (kalau model belum muncul)

1. Di server: `opencode auth login` lalu pilih provider (Anthropic, OpenAI, Google, dll)
   dan tempel API key.
2. Cek lagi `.mimo opencode models` - model baru otomatis terdeteksi.
3. Untuk endpoint custom (OpenAI-compatible), pakai wizard
   `.mimo opencode addmodel` (provider, nama, baseURL, apiKey, modelID, ctx, max).

## Catatan

- Ganti model bersifat **per chat** - chat lain tetap pakai model default.
- API key JANGAN ditaruh di chat atau file repo; hanya lewat `opencode auth login`
  atau `models.json` di server.
- Kalau model error di tengah tugas, kembalikan ke default: `.mimo opencode model default`
  (atau pilih ulang nomornya).
