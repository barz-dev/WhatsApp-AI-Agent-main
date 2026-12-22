# Jebakan yang sudah pernah terjadi (dan solusinya)

## Render
- **Still polos (hanya warna langit), tanpa error.** `@react-three/postprocessing` 3.x tidak menjalankan pass custom
  (InkPass/LensBlur) dengan fiber 9 + Remotion 4.0.539. Solusi sudah di `Film.tsx`: composer manual dari
  `postprocessing` (`EffectComposer` + `RenderPass` + `EffectPass`, half-float, MSAA 4) yang dirender di
  `useFrame(..., 1)`. Uji cepat: `FILM_PROPS='{"post":{"comp":false}}'` mematikan semua post.
- **"height prop must be an integer, but is 1439.964"**: skala 1.3333 tidak cukup presisi. Pakai
  `1.3333333333333333` (render.mjs menerjemahkan "4/3").
- **Disk penuh**: setiap bundle Remotion menyalin `public/` ke folder temp dan tidak dihapus. Arahkan TEMP/TMP ke
  drive besar (`D:/remotion-tmp`, skrip sudah melakukannya) dan bersihkan `remotion-webpack-bundle-*` setelah
  proyek selesai (tanya user dulu).
- Remotion menulis track audio kosong: saat mux selalu `-map 0:v:0 -map 1:a:0`.
- Still ke-1 dalam satu bundle lebih lambat (kompilasi shader + bangun dunia); render video tidak membangun ulang dunia per frame.

## Tampilan
- **Sisi benda yang menghadap kamera ungu**: matahari kamera-relatif di depan (az kecil) → permukaan itu dalam
  bayangan biru-ungu. Pakai az 120–150 (default 128) atau override per shot.
- **Rumah menghalangi kamera**: pembangun set harus menerima `sightLines()` (setSight) supaya rumah di garis pandang
  dibuang. Tambahkan kamera baru → still ulang, rumah lain mungkin ikut hilang/muncul.
- **Kamera di dalam benda bergerak**: kapal yang berangkat melewati kamera kerumunan di detik 40 → frame ungu polos
  (QA "pop"). Hitung jarak kamera ke lintasan benda, geser lintasan atau kamera.
- **Benda berotasi mendadak**: yaw lintasan langsung dipakai saat benda mulai bergerak → buritan masuk ke dermaga.
  Haluskan (`yaw × smooth(u / 0.18)`).
- Kartu tokoh di atas lantai miring: posisi lewat transform benda + `roll`, kalau tidak mereka melayang.
- Kabut terlalu tebal di shot udara (benda 100 m pucat) → fogNear 70.

## Python / alat
- faster-whisper: `decode_audio` gagal dengan PyAV baru → baca audio sendiri (scripts/stt.py). CUDA tanpa
  `cublas64_12.dll` → CPU int8.
- `instruments.pad(trem=...)` harus fungsi, bukan angka.
- Di harness Bash ini, heredoc yang berisi backtick (template literal JS) bisa gagal diparse: tulis skrip Python
  edit ke file dengan alat Write lalu jalankan, jangan heredoc.
- File `.ts` sementara di dalam `out/` ikut di-typecheck: beri ekstensi `.txt`.
