# Audio: musik orisinal, SFX, mix

Semua disintesis sendiri dengan numpy/scipy (`dsp.py`, `instruments.py`, `sfx_gen.py`). Contoh lengkap:
`film_audio.py` (Vasa): salin, ganti bagian "picture constants", musik, dan daftar event SFX.

## Instrumen (instruments.py)
`brass(f, dur, vel, r, kind="tuba"|"horn"|"stab"|"soft", fall=...)`, `glock`, `vibes`, `musicbox`, `triangle`,
`fife`, `whistle`, `snare`, `snare_roll(t0, t1, v0, v1, r)` (daftar (t, vel)), `cymbal`, `timpani`, `brush`,
`pluck` (pizzicato), `pad(freqs, dur, vel, r, att, rel, warm, detune, trem=TR(hz))`. `trem` harus fungsi waktu:
pakai helper `TR(hz)` di film_audio.py. Nada: `I.m2f(midi)`.

## SFX (sfx_gen.py)
creak (kayu), clink, rattle, boot (langkah keras), column_stomp, chain_groan, whoosh, timber_tear, wood_crack,
bubbles, splash_big, water_bed (air), vox/oof/whoa/babble/hurrah/applause (suara kerumunan sintetis), bird_chirps,
crickets, breeze, flag_flutter, swing_squeak, push_thump, hammer_hit, stroll_step. Contoh tambahan di film_audio:
`cannon` (dentuman), `thock` (ketukan kayu), `plop`, `crowd(dur)` (gumam banyak orang), `cheer`, `gasp`.

## Musik per cerita
- Satu tema orisinal (8 birama) yang dipakai ulang: pembuka megah, reprise saat harapan, versi hangat di penutup.
- Bagian lain mengikuti emosi: pizzicato bergoyang untuk ketegangan, tremolo pad untuk ancaman, turunan kromatik
  untuk bencana, music-box untuk penjelasan/anak, akord pompous untuk adegan resmi, sting lucu di punchline.
- **Hening adalah alat**: matikan musik 1–1,5 s untuk lelucon datar (gate di bagian MIX).
- Aksen musik (timpani, stab, simbal) di frame yang sama dengan kick kamera/benturan.

## Mix (bagian akhir film_audio.py)
- VO dibaca dari `voice/voice.wav`, di-resample ke 48 kHz, **gain tidak diubah**.
- Musik dinormalisasi ke (LUFS VO − 8), lalu ducking −3 dB pada setiap kata di words.json (+80 ms sebelum,
  +150 ms sesudah, dihaluskan 120 ms).
- SFX bus dinormalisasi ke (LUFS VO − 14).
- Limiter look-ahead −1,2 dBTP, fade-in 20 ms, fade-out 1,2 s. Panjang tepat TOTAL / 30 detik.
- Keluaran: `audio/out/mix.wav` + stem_voice/music/sfx + `cues.md` (daftar event + laporan loudness).
- Hasil Vasa: VO −17,5 LUFS, musik −28,2, mix −17,4 LUFS, LRA 4,3, −1,2 dBTP.

## Film panjang
- Waktu proses naik linear (Vasa 90 s ≈ 4 menit). 10 menit ≈ 30–45 menit: jalankan di background.
- Gumam kerumunan (`crowd`) mahal: batasi jumlah suara (8–14) dan durasi per adegan.
- Simpan stem per bab kalau perlu revisi sebagian.
