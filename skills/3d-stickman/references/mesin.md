# Peta mesin (templates/film/)

Daftar isi: 1. File · 2. Alur satu frame · 3. Tokoh (toon.ts) · 4. Penempatan tokoh (cast.ts) · 5. Dunia (world.ts,
build.ts, paint.ts) · 6. Properti prosedural (ship.ts) · 7. Yang diganti untuk film baru

## 1. File
| File | Umum / khusus cerita | Isi |
|---|---|---|
| `format.ts` | umum | 9:16 / 16:9, W, H, ASPECT. Semua ukuran piksel diskalakan min(w,h)/1080. |
| `Film.tsx` | umum | Komposisi Remotion: ThreeCanvas per lapisan (crossfade), composer manual: render → ink → lens pre → lens main → bloom + tone map NEUTRAL + grade, MSAA 4. Kilat putih `FLASH_AT`. |
| `ink.ts` | umum | Garis tinta dunia (siluet, lompatan kedalaman, lipatan). Layer `NOINK` = tidak digaris (kartu tokoh, langit, efek). |
| `lensblur.ts` | umum | Blur lensa thin-lens (`cInf` px di sisi pendek 1080, fokus per shot) + grain (mati). |
| `grade.ts`, `shade.ts`, `lights.ts` | umum | Grade warna, shading dua nada dunia, preset cahaya `day` / `golden` + warna langit/air/awan (`LOOK`). |
| `cardshade.ts` | umum | Shading kartu tokoh oleh cahaya scene (tanpa emissive), rim emas saat golden. |
| `paint.ts` | umum | Tekstur Canvas2D HD: batu, bata, genteng, fasad rumah, rumput, cobble, papan, air, awan. |
| `build.ts` | umum | `Batch` (gabung per material), `boxGeo`, `quad`, `tri`, `lam` (material dua nada), `house`, `prop` (pohon/semak kartun), `setSight` (buang rumah yang menghalangi kamera), `roofMat`. |
| `toon.ts` | umum | Penggambar tokoh + efek 2D (Pen API, desain 600x1000, telapak di y = 975). |
| `cast.ts` | campuran | Bagian umum: Pool kanvas, `Actor`, `Fx`, `person`, `blob`, `lidAt` (kedip), `cue`, `viewOf`, `light2D`, pakaian. Bagian khusus Vasa: `quayCrowd`, `deckCrew`, `admiralAt`, `voyageFx`, `wreck`, `kid`, `court`, `raise`, `museum`, `kingQuay`, lalu `stage()` memilih per `crowd` shot. |
| `story.ts` | khusus | Waktu, shot, kamera, DOF, kick, fisika benda (contoh: rute & kemiringan kapal). |
| `world.ts` | campuran | Umum: langit, matahari kamera-relatif per shot (`SUN_SHOT` override), kabut, air, awan, loop tokoh/efek. Khusus: tanah dermaga, bak & perahu mainan, meja pengadilan, ponton, dua kapal. |
| `harbour.ts` | khusus (contoh) | Pembangun set kota: baris rumah, istana bermenara, gereja, perabot dermaga, museum, bukit. |
| `ship.ts` | khusus (contoh) | Properti prosedural besar: lambung loft, lubang meriam + tutup engsel, meriam, buritan berukir, tiang, layar mengembung, bendera berkibar, `pose(state)` per frame. |

## 2. Alur satu frame
`Film.tsx` → `layersAt(f)` (1 lapisan, 2 saat crossfade) → `World.update(id, f, cam, scene)`:
kamera dari `camAt(id, f)` → cahaya + langit + kabut per preset → pose benda bergerak → `stage(id, t, cam)` dari
cast.ts menghasilkan `places` (tokoh) dan `fx` (efek) → frustum cull → Pool menggambar kanvas yang baru (kunci
sama = kanvas dipakai ulang) → bind tekstur. Lalu fokus lensa dari `dofAt(f)`, grade dari preset shot.
Semuanya fungsi murni dari (id, f): frame mana pun bisa dirender sendiri (penting untuk still dan render paralel).

## 3. Tokoh (toon.ts)
- `Outfit`: `jacket, pants, boots, hat, cap (warna topi/pita), hatCol, feather, hair, dress, sash, buttons, belt,
  moustache, skin, sword, rifle, build ("adult" | "stout" | "kid")`.
- Topi: `brim` (topi lebar abad 17, `hatCol`, pita `cap`, bulu `feather`), `crown`, `beanie` (kupluk pelaut, warna
  `cap`), `cap` (topi pet), `hair`, `tophat`, `bonnet`, `shako`, `shako_tall`.
- `bodyFront(p, o, FrontOpts)`: `mode` march / stroll / stand / sit / fall, `phase` langkah 0..1, `expr`, `look`
  (−1..1 arah mata), `blink` 0..1, `arms` up / cheer / point / shrug / fist / hold, `wave` (−1..1 goyang lengan),
  `prop` icecream / shako / ["hammer", k], `tilt`, `headTilt`, `facing`.
- `bodySide(p, o, SideOpts)`: tampak samping untuk jalan/lari lateral (`stride`, `stomp`), swing, push.
- Ekspresi (14): neutral, stern, grin, laugh, whistle, nervous, shock, relief, relief_open, dazed, pained, smile,
  smile_closed, lick.
- Efek siap pakai: `fxBurst`, `fxSplash`, `fxPuff`, `fxStars` (pusing), `fxCreak`, `fxRing` (riak air), `fxNote`,
  `fxCloud`, `fxContact`/`fxShadow` (bayangan). Di cast.ts ada contoh efek baru: `fxSmoke` (asap meriam), `fxWind`
  (garis angin), `fxHat`, `fxCap`, `fxStone`, `fxPour` (air masuk), `fxBubbles`. Efek baru = fungsi Pen pada
  kanvas kecil, kunci kanvas memuat waktu yang dikuantisasi (`q(u, 30)`) supaya cache bekerja.
- Gestur/topi baru: tambahkan cabang di `bodyFront` (bagian `else if (gesture)`) dan `hatOn`. Periksa juga
  daftar `brim` di `faceFront` (topi tanpa pinggiran tidak menurunkan alis).

## 4. Penempatan tokoh (cast.ts)
- `person(cam, {i, o, okey}, x, y, z, view, FrontOpts, SideOpts, scale, roll)` → satu kartu. `i` = benih (kedip,
  bentuk kepala), `okey` = kunci pakaian untuk cache. `view` = `front` atau `viewOf(cam, x, z, dx, dz)` (samping
  kalau gerak menyamping terhadap kamera, mirror otomatis).
- Ukuran kanvas otomatis menurut jarak (`tier`): dekat 1800x3000, jauh 150x250.
- `blob(out, x, y, z, skala)` = bayangan kontak (+ ekor bayangan siang hari). Wajib untuk setiap yang berdiri.
- `cue(t, [[detik, nilai], ...])` = nilai yang berlaku pada waktu t (ganti 2 frame sebelum kata).
- `lidAt(t, i)` = kedip alami 0,5–2,3 s.
- Tokoh di atas benda yang bergerak/miring: hitung posisi dunia dengan transform benda (contoh `onShip(state, local)`)
  dan beri `roll = kemiringan × tanda(arah kamera)` supaya kartu ikut miring.
- Kerumunan: daftar posisi tetap + suasana per shot (`quayMood`), ekspresi dan lompatan sorak per waktu.

## 5. Dunia
- Air: shader dengan warna dekat/tengah/jauh per sudut pandang + tanda riak (`LOOK.water`). Permukaan y = 0.
- Matahari kamera-relatif dan beku per shot: `az` derajat dari arah depan kamera (0 = dari depan/backlight,
  90 = kanan layar, 180 = dari belakang kamera), `el` elevasi. Default day az 128 (dari belakang-samping supaya
  permukaan yang menghadap kamera terang). Override per shot di `SUN_SHOT`.
- `buildHarbour(root, kit, sightLines())`: semua rumah yang menghalangi garis pandang kamera mana pun dibuang.
  Pola sama untuk set lain (desa, hutan, kota, interior terbuka).
- Tekstur besar (lambung 3600x1760) aman; cache per kunci di `ctex`.

## 6. Properti prosedural (pola ship.ts)
Geometri statis dibangun sekali (Batch per material), bagian bergerak sebagai mesh/InstancedMesh terpisah, satu
fungsi `pose(state)` per frame. State dihitung di story.ts (fungsi murni waktu). Contoh lain yang cocok dengan pola
ini: jembatan, menara, kereta, pesawat, bendungan, roket, mesin.

## 7. Yang diganti untuk film baru
1. `story.ts`: seluruh isi (waktu, shot, kamera, DOF, kick, status benda) — pertahankan helper (`glide`, `pushK`,
   `dolly`, `zoom`, `run`, `kickAt`, `camAt`, `dofAt`, `layersAt`).
2. `cast.ts`: fungsi-fungsi adegan + `stage()`; pakaian baru. Pertahankan bagian umum di atas.
3. `world.ts`: bagian konstruktor yang membangun set + pose benda di `update`; hapus Vasa (kapal, bak, ponton).
4. `harbour.ts` / `ship.ts`: ganti dengan pembangun set dan properti cerita baru (atau hapus).
5. `format.ts`: 9:16 atau 16:9. `lights.ts`: hanya kalau suasana butuh (malam belum ada; golden untuk senja).
