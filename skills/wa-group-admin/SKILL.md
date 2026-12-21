---
name: wa-group-admin
description: >-
  Panduan lengkap administrasi grup WhatsApp lewat tool wa_control: info grup, anggota,
  kick/add/promote/demote, buka-tutup grup, jadwal harian, rename/deskripsi/foto grup,
  link undangan, tagall, mute/ban, join request, dan Tangan Kanan (delegate).
  Pakai saat user minta mengatur grup, mengecek anggota, atau memoderasi.
---

# Administrasi Grup WhatsApp

Bot harus **admin** untuk aksi yang mengubah grup. Cek dulu: `wa_group_info` (lihat `botIsAdmin`).
Jika `chat` dikosongkan, tool memakai grup aktif.

## Info & anggota
- `wa_group_info` - nama, deskripsi, jumlah anggota/admin, status tutup, bot admin?
- `wa_group_members(filter=all|admin|member, limit, offset)` - daftar anggota.
- `wa_contact_search(query)` - cari orang berdasarkan nama/nomor sebelum menargetkan aksi.

## Keanggotaan
- `wa_group_members_action(action=kick|add|promote|demote, numbers=[...])`
  - `numbers` boleh nomor (08xx/62xx) atau JID (`...@lid`, `...@s.whatsapp.net`).
  - Peserta yang hanya punya `@lid` harus dikirim sebagai JID-nya.
- `wa_group_join_requests(action=list|approve|reject, numbers=[...])`
- `wa_group_join(link)` - bot masuk ke grup dari link.
- `wa_group_leave(confirm=true)` - **tidak bisa dibatalkan**.

## Pengaturan grup
- `wa_group_setting(mode=open|close|temp_close|locked|unlocked)` - `temp_close` butuh `duration_minutes`.
- `wa_group_schedule(open_time="07:00", close_time="22:00", enabled=true)` + `wa_group_schedule_status`.
- `wa_group_rename(subject)`, `wa_group_description(desc)`
- `wa_group_photo_get` / `wa_group_photo_set(filePath|url)` / `wa_group_photo_remove(confirm=true)`
- `wa_group_invite(revoke=false)` - link undangan; `revoke=true` membuat link lama mati.

## Moderasi
- `wa_mute_user(target)` / `wa_unmute_user(target)` / `wa_muted_list` - pesan user di-mute otomatis dihapus (butuh bot admin).
- `wa_ban_user(target)` / `wa_unban_user(target)` / `wa_banned_list` - banned = didiamkan total di semua chat.
- `wa_group_tagall(message, hidetag=true)` - khusus admin.

## Tangan Kanan (Group Delegate)
- `wa_delegate_grant(target)` / `wa_delegate_revoke(target)` / `wa_delegate_list`
- **Hanya Owner** yang boleh memanggil grant/revoke.

## Alur aman
1. `wa_group_info` → pastikan bot admin dan target benar.
2. Untuk kick/promote: `wa_group_members` → ambil JID yang tepat.
3. Konfirmasi ke user sebelum aksi yang tidak bisa dibatalkan (leave, remove photo).
