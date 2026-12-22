# Nilai tampilan + daftar cek still

## Nilai yang sudah di template (ubah hanya dengan alasan)
- **Cahaya day**: matahari az 128 / el 42 (dari belakang-samping kamera), lit [1.58,1.5,1.33], shade
  [.30,.29,.36] (bayangan biru-ungu), langit #3373cc atas → #b8d0ec horizon, kabut = warna horizon 70→420 m.
- **Golden**: matahari rendah (el 7–16), kunci oranye, bayangan violet-biru, langit #ffc47c → #8a6f8a, piringan
  matahari + bloom. Untuk wajah, beri az 120–150 lewat `SUN_SHOT` supaya tidak gelap.
- **Albedo**: kayu oranye-cokelat hangat (#b36d38), merah #c4482c, biru #2f4f9a, emas #e8bc4c; dinding krem/oker/
  terakota. Warna netral/kecokelatan pucat berubah ungu di bayangan → pakai yang lebih hangat dan jenuh.
- **Tinta dunia**: #030303, 5,1 px dekat → 3,3 px jauh (di sisi pendek 1080). Kartu tokoh tidak digaris dunia
  (layer NOINK), mereka punya tinta ungu tua sendiri (#241726), lebih tebal di sisi bayangan.
- **Tokoh**: kepala kacang h/w .94, tinggi 3,5 kepala, tungkai garis, tangan titik tinta, tanpa blush, kedip
  0,5–2,3 s, bob jalan 5 %, lean 1–7°, bayangan kontak rapat + ekor ke arah jauh dari matahari (siang).
- **Lensa**: lihat kamera-cerita.md. Bloom hanya untuk emissive (threshold 1.0). Grain mati (memperbesar file).
- **Post**: ink → lens pre → lens main → bloom → NEUTRAL tone map → grade; MSAA 4.

## Daftar cek setiap still
1. Warna benda utama hangat dan terbaca (tidak ungu/lavender). Kalau ungu: matahari di belakang benda → ubah `az`.
2. Tokoh utama terbaca: wajah tidak tertutup, ukuran cukup (MS: kepala ≥ 1/8 tinggi frame), ekspresi sesuai kata.
3. Tidak ada benda tak dikenal di depan lensa (tepi frame), tidak ada kamera di dalam benda.
4. Garis tinta ada di dunia, tidak ada garis di kartu tokoh / langit.
5. Horizon/latar tidak kosong; shot udara tidak terlalu berkabut.
6. Properti terbaca bentuknya (singa harus singa, perahu harus perahu); kalau ragu, perbesar atau ubah sudut.
7. Teks/simbol di properti tidak terbaca sebagai bendera negara lain atau logo nyata.
8. Untuk 9:16: subjek tidak terpotong di sisi kiri-kanan.

## Perangkap keterbacaan yang pernah terjadi
- Figurehead singa yang digambar sederhana terbaca domba jantan → mane berduri, wajah, mulut mengaum, mahkota.
- Layar perahu mainan sebagai bidang yang menghadap samping terlihat seperti garis → bidang layar tegak lurus ke kamera.
- Perahu mainan setengah bola dilihat dari depan = mangkuk → perpanjang lambung, putar 3/4.
- Hakim duduk di belakang meja hanya terlihat kepalanya → naikkan ke tinggi kursi (y + 0,42).
- Asap transparan memperlihatkan moncong meriam di belakangnya seperti "mata" → asap lebih pekat.
