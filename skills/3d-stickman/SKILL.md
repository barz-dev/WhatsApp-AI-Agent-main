---
name: 3d-stickman
description: >-
  3D STICKMAN: pembuat video cerita kartun "tokoh stickman 2D berkepala kacang di dunia 3D berwarna" (kartu tokoh
  bergaris tinta ungu tua, dunia 3D bergaris tinta hitam, langit cerah, blur latar, kamera meluncur halus, guncangan
  saat benturan) dengan three.js di dalam Remotion, dari voice-over + naskah. Format 9:16 (default, Shorts/Reels/TikTok)
  atau 16:9 (YouTube), durasi sampai 10 menit, MP4 2K (1440x2560 / 2560x1440) dengan musik orisinal + SFX hasil
  sintesis. Bukti jadi: video Kapal Vasa 1628 (90 detik, VO Indonesia). Gunakan skill ini setiap kali user ingin video
  cerita sejarah/sains/tokoh dengan karakter stickman atau kartun di dunia 3D, menyebut "3d stickman", "video kayak
  Vasa", "gaya kapal Vasa", "kartun 3D stickman", "stickman 3D", atau melampirkan VO untuk dijadikan film kartun 3D,
  meskipun tidak menyebut nama skill ini. Seluruh komunikasi dengan user memakai Bahasa Indonesia.
---

# 3D Stickman — film cerita kartun stickman di dunia 3D (three.js + Remotion)

Contoh terbukti: **Kapal Vasa (1628)**, 90 detik, VO bahasa Indonesia, 21 shot, 16:9 2K, QA 0 masalah.
Template mesin = film Vasa lengkap di `templates/film/` (kapal prosedural, pelabuhan Stockholm, raja, 30 pelaut,
kerumunan, anak dengan perahu mainan, pengadilan, museum). Film baru = salin, lalu ganti cerita, set, dan tokohnya.

## Aturan user (berlaku untuk setiap film)
- **Komunikasi dengan user selalu Bahasa Indonesia.** Bahasa VO mengikuti VO/naskah yang diberikan user.
- **Format:** 9:16 adalah default. Pakai 16:9 hanya kalau user memintanya ("landscape", "YouTube", "16:9").
  Atur di `src/videos/<nama>/format.ts` (`FORMAT = "9:16" as Format` atau `"16:9"`).
- **Durasi maksimal 10 menit** (18.000 frame pada 30 fps). Kalau VO lebih panjang, beri tahu user dan minta VO
  dipotong (atau dibagi jadi beberapa episode). Durasi film = durasi VO + ekor ~0,05 s, bukan ditarik-tarik.
- **Tanpa teks/caption/label di layar** kecuali user meminta. Gambar yang bercerita.
- **Suara VO satu nada, tidak diubah gainnya.** Mix standar: musik +3 dB (≈ 8 LU di bawah VO sebelum ducking
  −3 dB saat bicara), SFX −6 dB (≈ 14 LU di bawah VO), limiter −1,2 dBTP.
- **Lelucon harus fakta nyata yang sudah diriset** (catat sumbernya). Jangan mengarang fakta lucu.
- **Ekspor final 2K:** 9:16 → 1440x2560, 16:9 → 2560x1440, skala tepat 4/3 (`1.3333333333333333`).
- **Simpan setelah setiap langkah** (file proyek + catatan `NOTES.md` di folder proyek).
- **"Langsung kerjakan"** setelah naskah disetujui: jangan bertanya lagi di tiap langkah, laporkan di akhir.
- Cerita, tokoh, dan suara selalu milik user / orisinal. Jangan meniru film, karakter, atau channel tertentu.

## Bahan yang dibutuhkan
- **VO + naskah** (mode utama). Kalau user hanya memberi topik: riset fakta + sumber, tulis naskah (formula di
  `references/kamera-cerita.md`), minta persetujuan, lalu minta user merekam VO (skill ini tidak membuat suara).
- Lingkungan: Node ≥ 22, Python 3 + numpy/scipy + faster-whisper, ffmpeg, GPU WebGL (render memakai ANGLE).
  Remotion 4.0.539, three 0.186, postprocessing 6.39 (versi di `templates/project/package.json` sudah teruji).

## Alur kerja
Simpan semua di satu folder proyek, misalnya `C:\Users\<user>\Music\<nama-film>\` (di dalam folder sesi supaya
user bisa membuka file). Variabel `$S` = folder skill ini.

### 1. Fakta dan naskah
Tulis `SCRIPT.md`: tabel fakta + sumber di atas, lalu naskah per beat. Untuk VO yang sudah jadi, cukup salin
naskah user dan tandai beat-nya (hook, latar, eskalasi, momen gagal, lelucon, penjelasan, akibat, penutup).

### 2. Proyek
```bash
mkdir -p <proyek>/{src/videos/<nama>,voice,audio/out,scripts,public,out}
cp -r $S/templates/project/* <proyek>/          # package.json, tsconfig, remotion.config.ts, src/index.ts, src/Root.tsx
cp $S/templates/film/* <proyek>/src/videos/<nama>/
cp $S/templates/audio/* <proyek>/audio/
cp $S/scripts/* <proyek>/scripts/
cd <proyek> && npm install
```
Di `src/Root.tsx` ganti `./videos/film/Film` menjadi `./videos/<nama>/Film`. Atur `format.ts`.
Uji dulu template Vasa apa adanya: `npx tsc --noEmit` lalu `node scripts/stills.mjs out/uji/v_ 380,1430 0.5`.
Kalau still keluar polos (hanya warna langit), baca `references/jebakan.md` bagian composer.

### 3. Suara dan timing per kata
Salin VO ke `voice/voice.wav`, lalu `python scripts/stt.py voice/voice.wav voice/words.json id "<nama sulit>"`.
Cocokkan words.json dengan naskah dan perbaiki dengan tangan. **Semua gerakan, potongan kamera, ekspresi, dan SFX
ditempel ke waktu kata**: reaksi visual jatuh 0–3 frame sebelum katanya (frame = detik × 30).

### 4. Rencana shot (`story.ts`)
Baca `references/kamera-cerita.md`. Isi:
- `TOTAL` (frame), `SHOTS` (id, a/b frame, light day/golden, crowd = siapa yang tampil), `XFADE` (crossfade saat
  pindah tempat/waktu), `FLASH_AT` (kilat putih setelah hook).
- `CAMS` per shot: key `{f, dur?, cut?, s: f => {pos, look, fov, roll}}`; `dolly`/`zoom`/`pushK` untuk push-in.
- `KICKS` (guncangan benturan), `DOF` (blur lensa per beat), status benda bergerak (contoh: `shipAt`).
- Untuk film panjang (> 2 menit) pecah per bab: `bab1.ts`, `bab2.ts`, ... yang masing-masing mengekspor potongan
  `SHOTS`/`CAMS`/`DOF`, lalu `story.ts` menggabungkannya. Satu shot rata-rata 3–6 detik → ~100–150 shot untuk
  10 menit; gunakan ulang set dan sudut kamera, jangan membangun dunia baru per shot.

### 5. Dunia (`world.ts` + pembangun set)
Baca `references/mesin.md`. Pertahankan bagian umum (langit, air, cahaya kamera-relatif, update cast/efek), ganti
bagian khusus cerita: `harbour.ts` (contoh pembangun set/kota), `ship.ts` (contoh properti prosedural besar yang
dianimasikan). Bangun benda dari geometri + tekstur Canvas2D yang dilukis (tanpa aset luar). Rumah, pohon, kota
siap pakai ada di `build.ts` (`house`, `prop` pohon kartun, `Batch`, `boxGeo`, `quad`, `setSight`).

### 6. Tokoh (`cast.ts` + `toon.ts`)
Kartu billboard 2D yang dilukis per frame: kepala kacang, badan bean, tungkai garis, tangan titik tinta,
14 ekspresi, gestur tangan (`up`, `cheer`, `point`, `shrug`, `fist`, `hold`), topi (`brim` + bulu, `crown`,
`beanie`, `cap`, `tophat`, `bonnet`, `shako`, rambut), gaun, tubuh `adult`/`stout`/`kid`. Ekspresi diganti per
kata dengan `cue(t, [[detik, ekspresi], ...])`. Tokoh di atas benda yang miring/bergerak memakai `onShip()`-style
transform + `roll`. Detail di `references/mesin.md`.

### 7. Cek tampilan (still) — ulangi sampai rapi
`node scripts/stills.mjs out/r1/v_ <frame,...> 0.5` → buka `out/r1/v_sheet.jpg`. Ambil 1 frame per shot (lebih
untuk shot penting). Periksa daftar di `references/tampilan.md` (warna, tinta, tokoh terbaca, tidak ada benda di
depan lensa, horizon, framing format). Perbaiki, render ulang still yang bermasalah saja. Biasanya 3–4 ronde.

### 8. Audio
Salin dan sesuaikan `audio/film_audio.py` (contoh Vasa): konstanta waktu dari story.ts, musik per bagian cerita,
event SFX, mix. Jalankan dari folder `audio/` (`python film_audio.py`, beberapa menit). Detail di `references/audio.md`.
**Kunci dulu semua waktu gambar** sebelum audio; perubahan waktu sesudahnya = jalankan audio lagi.

### 9. Preview penuh + QA
`node scripts/render.mjs out/preview.mp4 0.5` (cepat), lalu `python -I scripts/qa.py out/preview.mp4 out/qa_preview`.
Tulis dulu `out/shots.json` dari story.ts (`{"cuts": [frame key ber-cut], "xfade": {"frame": lebar},
"flash": [FLASH_AT], "shots": [frame awal tiap shot]}`) dan berikan sebagai argumen ketiga, supaya cut yang
direncanakan tidak dilaporkan sebagai "pop".
QA melaporkan frame hitam/putih/beku/pop + loudness dan membuat lembar kontak per shot. Lihat semua lembar
kontak: masalah gerak (kamera masuk ke dalam benda, benda menutupi lensa) hanya terlihat di sini.

### 10. Final 2K
`node scripts/render.mjs out/<Nama>_2K.mp4 4/3` (render per potongan 1 menit, bisa dilanjutkan, otomatis mux
dengan `audio/out/mix.wav`). QA lagi pada file final. Perkiraan waktu dengan GTX 1050 Ti: 1080p ≈ 0,3 s/frame,
2K ≈ 0,5 s/frame → 90 s ≈ 20 menit, 10 menit ≈ 2,5 jam (jalankan di background).

### 11. Serahkan
Beri link file final, ringkas isi per shot, hasil QA, dan apa yang belum dikerjakan. Perbarui `NOTES.md` dan
memori. Tawarkan membersihkan folder temp bundle (`D:/remotion-tmp/remotion-webpack-bundle-*`) setelah user
selesai merevisi (tanya dulu sebelum menghapus).

## Referensi
- `references/mesin.md` — peta file mesin, API tokoh/efek/dunia, apa yang diganti untuk film baru.
- `references/kamera-cerita.md` — formula naskah, tata bahasa kamera, cara menulis shot, film panjang.
- `references/tampilan.md` — nilai tampilan (warna, tinta, lensa, tokoh) + daftar cek still.
- `references/audio.md` — musik, SFX, mix, loudness.
- `references/jebakan.md` — masalah yang sudah pernah terjadi dan solusinya (baca sebelum debug).
