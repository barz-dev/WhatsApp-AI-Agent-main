# WhatsApp Control MCP Server (wa_control)

MCP Server ini menyediakan kontrol penuh ekosistem WhatsApp bot untuk AI Agent:
- Manajemen grup (info, members, open/close, promote, demote, kick, add, rename, description, foto grup, invite, leave, join requests)
- Jadwal harian grup (buka dan tutup otomatis berdasarkan jam WIB)
- Cache pesan live & riwayat percakapan (recent, search, thread/rantai balasan, on-demand fetch dari server WhatsApp)
- Hapus pesan bot sendiri (`message_delete_own`)
- Arsip media (simpan, cari, tag, kirim ulang dokumen/gambar/video/audio/sticker)
- Pengecualian anti-forward saluran (antiforward exempt)
- Transkripsi voice note lokal

## Arsitektur

MCP Server (`wa_control_server.py`) berjalan via protokol stdio dan berkomunikasi secara lokal via HTTP dengan Control API yang terpasang di dalam proses bot WhatsApp (`http://127.0.0.1:5685`).
Dengan arsitektur ini:
- Tidak ada dua sesi Baileys yang berebut koneksi WhatsApp.
- Semua aksi dieksekusi langsung oleh socket WhatsApp yang sedang aktif login.
- Komunikasi diamankan dengan token di `<repo>/control/control_token`.

## Daftar Tools (Total 66 Tools)

### Health & Grup (20)

1. `wa_control_health`: Cek apakah Control API bot hidup dan socket WhatsApp tersambung.
2. `wa_group_list`: Daftar semua grup yang diikuti bot.
3. `wa_group_info`: Info lengkap satu grup (status buka/tutup, jumlah anggota, bot admin atau bukan).
4. `wa_group_members`: Daftar anggota grup dengan filter admin/member dan pagination.
5. `wa_group_setting`: Buka / tutup obrolan grup (`open`, `close`, `temp_close`, `locked`, `unlocked`).
6. `wa_group_members_action`: Ubah keanggotaan grup (`kick`, `add`, `promote`, `demote`).
7. `wa_group_invite`: Ambil atau cabut (revoke) link undangan grup.
8. `wa_group_join`: Masuk grup via link undangan.
9. `wa_group_rename`: Mengubah subjek / nama grup.
10. `wa_group_description`: Mengubah deskripsi grup.
11. `wa_group_photo_get`: Ambil foto profil grup (URL asli + preview) dan unduh ke file lokal.
12. `wa_group_photo_set`: Pasang/ganti foto grup dari file lokal atau URL (bot wajib admin).
13. `wa_group_photo_remove`: Hapus foto grup (bot wajib admin, wajib `confirm=true`).
14. `wa_group_join_requests`: Kelola permintaan gabung (`list`, `approve`, `reject`).
15. `wa_group_schedule`: Set jadwal buka & tutup grup harian otomatis (HH:MM WIB).
16. `wa_group_schedule_status`: Lihat jadwal harian grup yang sedang aktif.
17. `wa_group_tagall`: Mention seluruh anggota (`tagall`/`hidetag`, bot wajib admin).
18. `wa_group_leave`: Bot keluar dari grup (wajib `confirm=true`).
19. `wa_group_links_list`: Arsip link grup WhatsApp yang pernah dikumpulkan bot.
20. `wa_group_links_clear`: Hapus seluruh arsip link grup (khusus Verified Owner).

### Pesan (9)

21. `wa_message_recent`: Ambil pesan-pesan terbaru dari cache in-memory bot.
22. `wa_message_recent_groups`: Ringkasan aktivitas grup terbaru.
23. `wa_message_get`: Ambil detail satu pesan lengkap berdasarkan ID pesan.
24. `wa_location_get`: Baca share location / live location (koordinat, nama, alamat, akurasi, tautan peta); `reverse=true` untuk reverse geocode via OpenStreetMap.
25. `wa_message_fetch`: Tarik riwayat pesan lebih lama langsung ke server WhatsApp.
26. `wa_message_search`: Cari pesan di cache berdasarkan teks atau metadata.
27. `wa_message_thread`: Telusuri rantai balasan (quoted of quoted) dan percakapan sebelum/sesudah.
28. `wa_message_stats`: Statistik kapasitas cache pesan bot.
29. `wa_message_delete_own`: Hapus pesan bot sendiri untuk semua orang.
30. `wa_react`: Beri reaction emoji ke pesan (satu reaction per akun per pesan; kirim lagi = ganti).

### Kirim (8)

31. `wa_send_message`: Kirim pesan teks, termasuk quoted reply via `reply_to` (ID pesan).
32. `wa_send_carousel`: Kirim 2–10 gambar sekaligus sebagai satu pesan carousel (otomatis fallback ke gambar terpisah bila client menolak).
33. `wa_send_file`: Kirim file apa pun dari path lokal.
34. `wa_send_image`: Kirim gambar (dengan caption opsional).
35. `wa_send_video`: Kirim video (dengan caption opsional).
36. `wa_send_voice`: Kirim voice note (PTT).
37. `wa_send_document`: Kirim dokumen sebagai attachment.
38. `wa_send_sticker`: Kirim sticker.

### Stiker (5)

39. `wa_sticker_save`: Simpan stiker dari pesan/file dengan id & nama.
40. `wa_sticker_list`: Daftar stiker tersimpan.
41. `wa_sticker_send`: Kirim stiker (1-10x) dari library, opsional sebagai reply.
42. `wa_sticker_delete`: Hapus stiker dari library.
43. `wa_sticker_react`: Reaction memakai stiker (anotasi ke pesan induk, associationType STICKER_ANNOTATION).
### Arsip Media (7)

44. `wa_media_save`: Simpan media dari pesan ke arsip lokal dengan tag dan catatan.
45. `wa_media_list`: Daftar seluruh media yang tersimpan di arsip.
46. `wa_media_get`: Ambil detail item media (metadata + path file di disk).
47. `wa_media_send`: Kirim ulang media dari arsip ke chat / grup tujuan.
48. `wa_media_tag`: Tambah, hapus, atau ganti tag media arsip.
49. `wa_media_delete`: Hapus item media dari arsip dan disk.
50. `wa_media_stats`: Statistik penggunaan penyimpanan arsip media.

### Moderasi (6)

51. `wa_ban_user`: Ban user dari penggunaan bot di chat/grup.
52. `wa_unban_user`: Cabut ban user.
53. `wa_banned_list`: Daftar user yang dibanned.
54. `wa_mute_user`: Mute user agar pesannya diabaikan bot.
55. `wa_unmute_user`: Cabut mute user.
56. `wa_muted_list`: Daftar user yang dimute.

### Antiforward (2)

57. `wa_antiforward_status`: Cek status anti-forward saluran di grup.
58. `wa_antiforward_exempt`: Tambah atau hapus pengecualian anti-forward (sender/channel).

### Group Delegate "Tangan Kanan" (3)

59. `wa_delegate_grant`: Angkat Tangan Kanan per grup (khusus Owner).
60. `wa_delegate_revoke`: Cabut Tangan Kanan (khusus Owner).
61. `wa_delegate_list`: Daftar Tangan Kanan yang aktif.

### Autonomous Task Scheduler (4)

62. `wa_task_schedule`: Jadwalkan tugas otonom (`remind`, `group_close`, `group_open`, `agent_task`).
63. `wa_task_list`: Daftar tugas terjadwal.
64. `wa_task_run_now`: Jalankan tugas sekarang (khusus Owner).
65. `wa_task_cancel`: Batalkan tugas terjadwal.

### Kontak (1)

66. `wa_contact_search`: Cari orang berdasarkan nama, `pushName`, atau nomor di peserta grup, kontak, dan riwayat chat.
