# Cerita, kamera, dan shot

## Formula naskah (untuk video 1–2 menit; ulangi per babak untuk video panjang)
1. **Hook**: fakta absurd dalam satu kalimat. Kilat putih tepat setelahnya.
2. **Latar**: tahun, tempat, rasa bangga.
3. **Eskalasi**: 3–4 beat, masing-masing sedikit lebih besar.
4. **Momen gagal/patah**.
5. **Lelucon datar ganda** ("Untungnya … / Sayangnya …") atau ironi fakta.
6. **Penjelasan**: satu ide fisika/sebab lewat analogi sehari-hari yang digambar (contoh Vasa: anak dengan dua
   perahu mainan, batu di dasar vs batu di puncak tiang).
7. **Akibat**: aturan/perubahan yang lahir dari kejadian itu.
8. **Penutup**: callback/twist.
Kecepatan VO ~2,5–3,7 kata/detik. Jangan menggambarkan di VO apa yang sudah terlihat di gambar.

**Video panjang (3–10 menit):** 3–6 babak dengan formula mini masing-masing (hook kecil di awal babak, penutup
yang mengait ke babak berikut). Ganti suasana cahaya (day ↔ golden) dan set antar-babak supaya tidak monoton.
Gunakan ulang set dan tokoh, ubah sudut kamera.

## Tata bahasa kamera
- Potong keras (cut) untuk perubahan besar (> setengah lebar frame atau zoom > 40 %). Selain itu glide
  smootherstep 18–40 frame (`{f, dur}`), puncak ≤ 25 px/frame pada 720p.
- **Setiap hold harus pelan maju** (`pushK(f, f0, 0.0015–0.0035)`); di kata penting dorong 0,6 %/frame selama
  ~30 frame (`pushK(f, f0, rate, 0.006, 30)`). Hold datar ≥ 12 frame terbaca beku di QA.
- Roll 4–5° (`roll: ±0.035–0.045`) di beat penekanan; bergantian kiri/kanan antar-key.
- Guncangan benturan: `KICKS` [[detik, kekuatan]], tanda bolak-balik tiap frame, habis dalam 7 frame. Tidak ada
  goyang handheld.
- Potongan kamera dan perubahan ekspresi jatuh 0–3 frame **sebelum** kata.
- DOF: close-up 12–16 px, medium 10–12, wide/aerial 0 (tajam). Fokus di mata baris depan (`focus: () => [x,y,z]`).
- Foreground framing di ~1/3 shot (benda harus terbaca; bola hijau terpotong = jelek).
- Kamera yang ikut benda bergerak: hitung dari state benda di frame itu (`shipMid(id, f)` / `onShipLevel`).

## Framing per format
- Kamera memakai **fov vertikal**. 16:9: fov 30–44. 9:16: sisi kiri-kanan jauh lebih sempit; susun subjek
  bertumpuk vertikal (tokoh + benda di atas/bawah), close-up lebih ketat, wide pakai fov 50–60 atau kamera lebih
  jauh/tinggi. Jangan memakai ulang kamera 16:9 apa adanya di 9:16 (perahu mainan Vasa terpotong di 9:16).
- Cek 1 still per shot di format final sebelum render.

## Menulis shot (story.ts)
```ts
{ id: 5, a: 320, b: 499, light: "day", crowd: "king", tau: (t) => t },
CAMS[5] = [
  { f: 320, s: (f) => dolly(posA, lookA, pushK(f, 320, 0.0022), { fov: 32 }) },           // key awal
  { f: 390, dur: 26, s: (f) => dolly(posB, lookB, pushK(f, 390, 0.002), { fov: 32, roll: 0.03 }) }, // glide
  { f: 438, cut: true, s: (f) => dolly(posC, lookC, pushK(f, 438, 0.002, 0.006, 32), { fov: 30 }) }, // cut + punch
];
```
- `a/b` frame shot; key kamera boleh mulai beberapa frame sebelum `a` (untuk crossfade).
- `XFADE[id] = 10–12` saat pindah tempat/waktu. `FLASH_AT` = frame kilat setelah hook.
- Benda/tokoh yang dekat lensa (< 2 m) jadi gumpalan besar di tepi frame: periksa setiap kali kamera dipindah.
- Saat benda besar bergerak (kapal, kereta), cek kamera di sepanjang lintasannya: kamera bisa berada di dalam benda
  (terlihat sebagai frame warna polos; QA melaporkan "pop").

## Film panjang: struktur
- Pecah `SHOTS`/`CAMS`/`DOF`/`KICKS` per bab (`bab1.ts` …) dengan frame absolut, gabungkan di story.ts.
- `id` shot tetap urut 1..N (cast/world memakai `SHOTS[id - 1]`).
- Satu set dunia dipakai banyak shot; pindah set lewat `crowd`/flag shot, bukan dunia baru.
- Render per potongan 1 menit (`scripts/render.mjs`) — aman dari crash dan bisa dilanjutkan.
