
"""
MCP server: kontrol grup WhatsApp bot (wa_control).

Bukan konek langsung ke WhatsApp — dia memanggil HTTP control API yang hidup di
dalam proses bot (127.0.0.1:5685, wajib token). Jadi tidak ada dua sesi
WhatsApp yang berebut, dan aksi tetap dieksekusi oleh socket yang sudah login.

Env:
  WA_CONTROL_URL    default http://127.0.0.1:5685
  WA_CONTROL_TOKEN  opsional; kalau kosong dibaca dari
                    /LlamaAgentHermes/control/control_token
"""

from __future__ import annotations 

import json 
import os 
import urllib .error 
import urllib .parse 
import urllib .request 
from pathlib import Path 
from typing import Any, Optional 

try:
    from mcp.server.fastmcp import FastMCP as MCPServer
except ImportError:
    from mcp.server.mcpserver import MCPServer

BASE_URL = os.environ.get("WA_CONTROL_URL", "http://127.0.0.1:5685").rstrip("/")
TOKEN_FILE = Path(
    os.environ.get(
        "WA_CONTROL_TOKEN_FILE",
        str(Path(__file__).resolve().parent.parent / "control" / "control_token"),
    )
)
TIMEOUT = float(os.environ.get("WA_CONTROL_TIMEOUT", "90"))

instructions = (
    "Kontrol grup WhatsApp milik bot: buka/tutup grup, kick/add anggota, "
    "promote/demote admin, link undangan, ganti nama grup, foto grup (ambil/pasang/hapus), jadwal harian, join request, "
    "pengecualian anti-forward saluran, metadata & riwayat pesan live, reaksi pesan, library stiker, arsip media "
    "(simpan/cari/tag/kirim ulang dokumen, gambar, video, audio, sticker; transkripsi VN lokal), keluar grup. "
    "Semua aksi tulis (kick, add, promote, demote, close, rename, leave) mengubah "
    "state grup nyata. Cek wa_group_info dulu untuk memastikan bot admin dan target "
    "benar. Aksi yang tidak bisa dibatalkan: wa_group_leave (wajib confirm=true)."
)

try:
    server = MCPServer(
        name="wa_control",
        instructions=instructions,
    )
except TypeError:
    server = MCPServer(name="wa_control")


def _token ()->str :
    token =os .environ .get ("WA_CONTROL_TOKEN","").strip ()
    if token :
        return token 
    try :
        return TOKEN_FILE .read_text (encoding ="utf-8").strip ()
    except OSError :
        return ""


def _call (path :str ,payload :dict [str ,Any ]|None =None ,params :dict [str ,Any ]|None =None )->dict [str ,Any ]:
    url =f"{BASE_URL }{path }"
    if params :
        clean ={k :v for k ,v in params .items ()if v is not None }
        if clean :
            url +="?"+urllib .parse .urlencode (clean )
    data =None 
    headers ={"x-control-token":_token (),"Accept":"application/json"}
    if payload is not None :
        data =json .dumps (payload ).encode ("utf-8")
        headers ["Content-Type"]="application/json"

    req =urllib .request .Request (url ,data =data ,headers =headers ,method ="POST"if data else "GET")
    try :
        with urllib .request .urlopen (req ,timeout =TIMEOUT )as resp :
            return json .loads (resp .read ().decode ("utf-8")or "{}")
    except urllib .error .HTTPError as e :
        body =e .read ().decode ("utf-8","replace")
        try :
            parsed =json .loads (body )
        except json .JSONDecodeError :
            parsed ={"error":body }
        parsed .setdefault ("http_status",e .code )
        return parsed 
    except urllib .error .URLError as e :
        return {
        "success":False ,
        "error":(
        f"Tidak bisa menghubungi control API di {BASE_URL } ({e .reason }). "
        "Pastikan bot jalan dan plugin kontrol sudah memuat socket."
        ),
        }
    except TimeoutError :
        return {"success":False ,"error":f"Timeout {TIMEOUT }s menunggu control API"}


@server .tool (
description ="Cek apakah control API bot hidup dan socket WhatsApp tersambung. Panggil ini dulu kalau tool lain gagal."
)
def wa_control_health ()->dict [str ,Any ]:
    return _call ("/health")


@server .tool (
description ="Daftar semua grup WhatsApp yang diikuti bot: nama, jumlah anggota, status tutup, apakah bot admin."
)
def wa_group_list ()->dict [str ,Any ]:
    return _call ("/groups")


@server .tool (
description ="Info satu grup: nama, deskripsi, jumlah anggota/admin, status tutup, apakah bot admin, mode ephemeral. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
def wa_group_info (chat :str ="",fresh :bool =False )->dict [str ,Any ]:
    return _call ("/group/info",params ={"chat":chat ,"fresh":"1"if fresh else None })


@server .tool (
description ="Daftar anggota grup dengan filter admin/member, plus pagination limit & offset. Berguna sebelum kick/promote. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
def wa_group_members (chat :str ="",filter :str ="all",limit :int =50 ,offset :int =0 )->dict [str ,Any ]:
    return _call (
    "/group/members",
    params ={"chat":chat ,"filter":filter ,"limit":limit ,"offset":offset },
    )


@server .tool (
description =(
"Buka atau tutup obrolan grup. mode: open | close | temp_close (butuh duration_minutes) | "
"locked | unlocked. Bot wajib admin. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini. "
"Hasil menyertakan verified=true kalau state server sudah cocok."
)
)
def wa_group_setting (chat :str ="",mode :str ="open",duration_minutes :int =60 )->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"setting",
    "mode":mode ,
    "durationMinutes":duration_minutes ,
    },
    )


@server .tool (
description =(
"Ubah keanggotaan grup. action: kick | add | promote | demote. "
"numbers diisi nomor telepon (08xx / 62xx) atau JID (@lid / @s.whatsapp.net). "
"Catatan: peserta yang hanya punya @lid harus dikirim dalam bentuk JID-nya. "
"Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
)
def wa_group_members_action (chat :str ="",action :str ="",numbers :list [str ]|None =None )->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={"chat":chat ,"action":action ,"numbers":numbers or []},
    )


@server .tool (
description ="Ambil link undangan grup (https://chat.whatsapp.com/...). Set revoke=true untuk membuat link lama tidak berlaku. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
def wa_group_invite (chat :str ="",revoke :bool =False )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"invite","revoke":revoke })


@server .tool (
description =(
"Masuk ke grup lewat link undangan. Kirim URL penuh (https://chat.whatsapp.com/... dengan atau "
"tanpa query) atau kode undangannya saja. Grup terbuka: langsung join dan balikan joined=true. "
"Grup yang memakai persetujuan admin: permintaan join dikirim, balikan pending=true dan "
"approvalRequired=true — jangan laporkan sebagai sudah masuk. Kalau bot sudah jadi anggota, "
"balikan alreadyMember=true. Balikan berisi jid, name, participants."
)
)
def wa_group_join (link :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"action":"join","link":link })


@server .tool (description ="Ganti nama (subject) grup. Bot wajib admin. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini.")
def wa_group_rename (chat :str ="",subject :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"rename","subject":subject })


@server .tool (
description =(
"Ganti deskripsi grup (teks panjang di bawah nama grup, dipakai untuk aturan/deskripsi). "
"Maksimal 2048 karakter. Bot wajib admin. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
)
def wa_group_description (chat :str ="",desc :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"description","desc":desc })


@server .tool (
description =(
"Ambil foto profil (icon) grup WhatsApp. Mengembalikan hasPhoto, url asli, previewUrl, dan "
"(default) mengunduh gambarnya ke file lokal (file_path) supaya bisa dilihat atau dikirim ulang. "
"Jika grup belum punya foto, hasPhoto=false. Jika chat dikosongkan, memakai grup aktif."
)
)
def wa_group_photo_get (chat :str ="",download :bool =True )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"group_photo_get","download":download })


@server .tool (
description =(
"Pasang atau ganti foto profil grup. Sumber gambar: filePath (file lokal di VPS) atau url "
"(http/https). Bot wajib admin grup. WhatsApp otomatis resize ke 720x720 JPEG. "
"Hasil berisi changed/verified dan photoUrl. Jika chat dikosongkan, memakai grup aktif."
)
)
def wa_group_photo_set (chat :str ="",filePath :str ="",url :str ="")->dict [str ,Any ]:
    payload :dict [str ,Any ]={"chat":chat ,"action":"group_photo_set" }
    if filePath :
        payload ["filePath"]=filePath
    if url :
        payload ["url"]=url
    return _call ("/group/action",payload =payload )


@server .tool (
description =(
"Hapus foto profil grup. Bot wajib admin. Wajib confirm=true karena mengubah tampilan grup. "
"Jika chat dikosongkan, memakai grup aktif."
)
)
def wa_group_photo_remove (chat :str ="",confirm :bool =False )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"group_photo_remove","confirm":confirm })


@server .tool (
description =(
"Kelola permintaan bergabung. action: list | approve | reject. "
"Untuk approve/reject isi numbers dengan JID/nomor pemohon. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
)
def wa_group_join_requests (chat :str ="",action :str ="list",numbers :list [str ]|None =None )->dict [str ,Any ]:
    payload :dict [str ,Any ]={"chat":chat ,"action":"join_requests","requestAction":action }
    if numbers :
        payload ["numbers"]=numbers 
    return _call ("/group/action",payload =payload )


@server .tool (
description =(
"Atur jadwal harian otomatis: grup ditutup pukul close_time dan dibuka pukul open_time "
"(format HH:MM 24 jam, WIB). Bot wajib admin. Jadwal disimpan di group_schedules.json "
"dan dijalankan watcher bot, jadi tahan restart. Set enabled=false untuk mematikan jadwal. "
"Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini. "
"Balikan menyertakan verified=true kalau jadwal tersimpan persis seperti yang diminta."
)
)
def wa_group_schedule (
chat :str ="",
close_time :str ="",
open_time :str ="",
enabled :bool =True ,
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"schedule",
    "closeTime":close_time ,
    "openTime":open_time ,
    "enabled":enabled ,
    },
    )


@server .tool (
description =(
"Lihat jadwal harian yang aktif pada satu grup, plus status tutup/buka sekarang, "
"temp_close yang sedang berjalan, dan apakah bot admin di grup itu. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
)
def wa_group_schedule_status (chat :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"schedule_status"})


@server .tool (
description =(
"Ambil metadata pesan terakhir di satu chat dari cache bot: waktu (WIB + relatif), "
"pengirim (JID/nomor/nama), jenis pesan, dan detail media (dokumen: nama file + mimetype + ukuran, "
"video/audio/sticker/lokasi/poll). Filter opsional: since_minutes, sender, limit. "
"Jika chat dikosongkan, otomatis menggunakan chat aktif saat ini."
)
)
def wa_message_recent (
chat :str ="",
limit :int =10 ,
since_minutes :int =0 ,
sender :str ="",
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"message_recent",
    "limit":limit ,
    "sinceMinutes":since_minutes or None ,
    "sender":sender or None ,
    },
    )


@server .tool (
description =(
"Ambil pesan terbaru dari grup-grup WhatsApp yang dimasuki bot (khusus Verified Owner, bisa dipanggil dari chat/DM mana pun). "
"Isi group_queries (daftar nama grup atau JID grup, misal ['Llama labs', 'Grup A']) untuk mengambil grup spesifik saja sesuai permintaan; "
"jika dikosongkan, mengambil ringkasan dari seluruh grup aktif di cache."
)
)
def wa_message_recent_groups (
group_queries :Optional [list [str ]]=None ,
limit_per_group :int =5 ,
max_groups :int =15 ,
since_minutes :int =0 ,
chat :str ="",
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"message_recent_groups",
    "groupQueries":group_queries or None ,
    "limitPerGroup":limit_per_group ,
    "maxGroups":max_groups ,
    "sinceMinutes":since_minutes or None ,
    },
    )


@server .tool (
description =(
"Lihat total dan daftar seluruh link undangan grup WhatsApp (https://chat.whatsapp.com/...) yang otomatis terekam "
"dari semua grup yang dimasuki bot (tersimpan di lib/database/collected_group_links.json). Khusus Verified Owner."
)
)
def wa_group_links_list (
limit :int =50 ,
group_query :str ="",
enrich :bool =True ,
chat :str ="",
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"group_links_list",
    "limit":limit ,
    "groupQuery":group_query or None ,
    "enrich":enrich ,
    },
    )


@server .tool (
description =(
"Hapus/reset seluruh arsip link grup WhatsApp yang tercatat di lib/database/collected_group_links.json. Khusus Verified Owner."
)
)
def wa_group_links_clear (chat :str ="" )->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={"chat":chat ,"action":"group_links_clear"},
    )


@server .tool (
description =(
"Ambil satu pesan lengkap dari cache berdasarkan ID pesan (record penuh: metadata, media, "
"pesan yang dibalas, info forward). Jika chat dikosongkan, otomatis menggunakan chat aktif saat ini."
)
)
def wa_message_get (chat :str ="",id :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"message_get","id":id })


@server .tool (
description =(
"Ambil isi pesan share location (shareloc / live location) di WhatsApp: koordinat, nama tempat, "
"alamat, akurasi, status live, dan tautan peta. Isi 'id' jika ingin pesan tertentu; jika kosong, "
"dipakai lokasi terbaru di chat. Set reverse=true untuk menerjemahkan koordinat menjadi alamat "
"(OpenStreetMap Nominatim). Jika user membagikan lokasi lalu bertanya 'ini dimana', panggil tool ini."
)
)
def wa_location_get (chat :str ="",id :str ="",reverse :bool =False )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"location_get","id":id ,"reverse":reverse })


@server .tool (
description =(
"Cari pesan di cache satu chat berdasarkan kata kunci (teks, nama pengirim, nama file, "
"jenis media). Berguna untuk 'siapa yang kirim dokumen tadi'. Jika chat dikosongkan, otomatis menggunakan chat aktif saat ini."
)
)
def wa_message_search (query :str ,chat :str ="",limit :int =20 )->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={"chat":chat ,"action":"message_search","query":query ,"limit":limit },
    )


@server .tool (
description =(
"Telusuri struktur satu pesan: record target, rantai balasan ke atas (quoted of quoted, "
"sampai depth level), pesan sebelum & sesudahnya, plus pesan paling awal di cache chat. "
"Pakai ini kalau perlu tahu konteks lengkap sebuah balasan, bukan cuma satu pesan. "
"Jika chat dikosongkan, otomatis menggunakan chat aktif saat ini."
)
)
def wa_message_thread (
chat :str ="",
id :str ="",
before :int =5 ,
after :int =5 ,
depth :int =4 ,
head :int =3 ,
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"message_thread",
    "id":id ,
    "before":before ,
    "after":after ,
    "depth":depth ,
    "head":head ,
    },
    )


@server .tool (
description =(
"Minta riwayat pesan lebih lama langsung ke WhatsApp (on-demand history sync), tanpa "
"menyimpan apa pun ke disk. Butuh minimal satu pesan di cache chat sebagai anchor. "
"Jika chat dikosongkan, otomatis menggunakan chat aktif saat ini. "
"Balikan: requested, ingested, totalCached, waitedMs, note (kalau server tidak mengirim riwayat)."
)
)
def wa_message_fetch (chat :str ="",count :int =50 ,wait_ms :int =6000 )->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={"chat":chat ,"action":"message_fetch","count":count ,"waitMs":wait_ms },
    )


@server .tool (
description =(
"Hapus pesan yang dikirim bot sendiri untuk semua orang. Isi chat dengan JID chat dan id "
"pesan dari wa_message_recent/wa_message_thread. Tool menolak pesan orang lain atau ID yang "
"tidak ada di cache; tidak mendukung penghapusan massal. Jika chat dikosongkan, otomatis menggunakan chat aktif saat ini."
)
)
def wa_message_delete_own (chat :str ="",id :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"message_delete_own","id":id })


@server .tool (
description =(
"Statistik cache pesan: berapa chat terekam, berapa pesan, kapan terakhir, plus batas "
"kapasitas (per chat dan jumlah chat)."
)
)
def wa_message_stats ()->dict [str ,Any ]:
    return _call ("/group/action",payload ={"action":"message_stats"})


@server .tool (
description =(
"Lihat status fitur anti-forward saluran WhatsApp: apakah aktif global, aktif di grup tertentu, "
"dan daftar pengecualian (pengirim + saluran) untuk grup itu. Kosongkan chat untuk lihat ringkasan."
)
)
def wa_antiforward_status (chat :str ="")->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"antiforward_status"})


@server .tool (
description =(
"Kelola pengecualian anti-forward. type='sender' (nomor atau JID, mis. 628xx / 123@lid) atau "
"type='channel' (JID berakhiran @newsletter). action='add' atau 'remove'. chat = grup sasaran, "
"kosongkan untuk cakupan global semua grup. Balikan menyertakan verified=true kalau state di file "
"sudah cocok dengan permintaan. Pengecualian berarti pesan forward saluran dari target itu TIDAK dihapus."
)
)
def wa_antiforward_exempt (
chat :str ="",
type :str ="sender",
target :str ="",
action :str ="add",
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"antiforward_exempt",
    "type":type ,
    "target":target ,
    "exemptAction":action ,
    },
    )


@server .tool (
description =(
"Bot keluar dari grup. TIDAK BISA DIBATALKAN — wajib confirm=true. "
"Tanpa confirm, tool cuma mengembalikan penolakan. Jika chat dikosongkan, otomatis menggunakan grup aktif saat ini."
)
)
def wa_group_leave (chat :str ="",confirm :bool =False )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"chat":chat ,"action":"leave","confirm":confirm })




@server .tool (
description =(
"Simpan media dari satu pesan ke arsip: dokumen, gambar, video, audio, voice note, sticker. "
"Butuh chat + id pesan (ambil dari wa_message_recent / wa_message_thread). Media yang dikirim "
"atau dibalas bisa disimpan dengan cara ini. Tag dipisah koma, contoh 'desain, referensi'. "
"Byte media identik tidak disimpan dua kali — tag digabung. Jika chat dikosongkan, otomatis menggunakan chat aktif saat ini."
)
)
def wa_media_save (
chat :str ="",
id :str ="",
tags :str ="",
note :str ="",
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "chat":chat ,
    "action":"media_save",
    "id":id ,
    "tags":tags or None ,
    "note":note or None ,
    },
    )


@server .tool (
description =(
"Daftar isi arsip media, terbaru dulu. Filter: tags (semua tag harus cocok, dipisah koma), "
"kind (image|video|audio|document|sticker), query (cari di nama file, caption, tag, pengirim), "
"plus limit/offset. Balikan tiap item membawa sha256, ref pendek, ukuran, tag, sumber pesan, path."
)
)
def wa_media_list (
tags :str ="",
kind :str ="",
query :str ="",
limit :int =20 ,
offset :int =0 ,
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "action":"media_list",
    "tags":tags or None ,
    "kind":kind or None ,
    "query":query or None ,
    "limit":limit ,
    "offset":offset ,
    },
    )


@server .tool (
description =(
"Detail satu item arsip media (sha penuh, potongan sha minimal 8 karakter, atau nama file). "
"Balikan metadata lengkap + path file di disk."
)
)
def wa_media_get (ref :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"action":"media_get","ref":ref })


@server .tool (
description =(
"Ubah tag satu item arsip. add menambah, remove membuang, replace mengganti seluruh tag. "
"Boleh gabung add + remove. Tag otomatis huruf kecil dan tanpa spasi."
)
)
def wa_media_tag (
ref :str ="",
add :str ="",
remove :str ="",
replace :str ="",
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "action":"media_tag",
    "ref":ref ,
    "add":add or None ,
    "remove":remove or None ,
    "replace":replace or None ,
    },
    )


@server .tool (
description =(
"Kirim ulang item arsip media ke chat (grup, LID, atau nomor). Tanpa to, dikirim balik ke chat "
"asalnya atau chat aktif saat ini. as_document=true memaksa dikirim sebagai dokumen, bukan gambar/video inline."
)
)
def wa_media_send (
ref :str ="",
to :str ="",
caption :str ="",
as_document :bool =False ,
)->dict [str ,Any ]:
    return _call (
    "/group/action",
    payload ={
    "action":"media_send",
    "ref":ref ,
    "to":to or None ,
    "caption":caption or None ,
    "asDocument":as_document ,
    },
    )


@server .tool (
description =(
"Hapus satu item dari arsip media: file di disk + entri indeks. Tidak bisa dibatalkan."
)
)
def wa_media_delete (ref :str ="" )->dict [str ,Any ]:
    return _call ("/group/action",payload ={"action":"media_delete","ref":ref })


@server.tool(
    description=(
        "Statistik arsip media: jumlah item, total byte terpakai, sisa kuota, sebaran per jenis, "
        "dan tag paling sering dipakai."
    )
)
def wa_media_stats() -> dict[str, Any]:
    return _call("/group/action", payload={"action": "media_stats"})


@server.tool(
    name="wa_send_carousel",
    description=(
        "Kirim BEBERAPA gambar sekaligus sebagai satu pesan carousel (kartu geser horizontal, "
        "masing-masing dengan gambar + caption/title/footer). Gunakan ini saat user minta "
        "mengirim banyak gambar dalam satu pesan/galeri (misal 2-10 gambar). "
        "Setiap item 'cards' berisi file_path (file lokal) atau url (http/https), plus caption opsional. "
        "Jika client WhatsApp menolak carousel, server otomatis fallback mengirim gambar terpisah. "
        "Untuk 1 gambar saja pakai wa_send_image; untuk media non-gambar pakai wa_send_file."
    )
)
def wa_send_carousel(
    to: str = "",
    text: str = "",
    footer: str = "",
    cards: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "action": "send_carousel",
        "to": to or None,
        "text": text or None,
        "footer": footer or None,
        "cards": cards or [],
    }
    return _call("/group/action", payload=payload)


@server.tool(
    description=(
        "Kirim pesan teks WhatsApp ke chat atau grup tertentu (atau obrolan aktif saat ini). "
        "Gunakan 'to' untuk menentukan tujuan (JID grup @g.us atau nomor pribadi). "
        "Jika 'to' dikosongkan, otomatis dikirim ke obrolan saat ini. "
        "Isi 'mentions' (daftar nomor, tag @628xxx, atau nama anggota grup) agar WhatsApp benar-benar men-tag/ping orang tersebut. "
        "Isi 'reply_to' dengan ID pesan (dari wa_message_recent/wa_message_search/wa_message_get) untuk membalas pesan itu sebagai quoted reply. "
        "Mendukung format Markdown WhatsApp (bold *teks*, italic _teks_, monospace `teks`)."
    )
)
def wa_send_message(
    text: str = "",
    to: str = "",
    mentions: list[str] | None = None,
    reply_to: str = "",
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "action": "send_message",
        "to": to or None,
        "text": text,
        "mentions": mentions or [],
    }
    if reply_to:
        payload["reply_to"] = reply_to
    return _call("/group/action", payload=payload)


@server.tool(
    description=(
        "Mencari orang/pengguna berdasarkan nama, pushName, atau nomor di peserta grup saat ini, daftar kontak tersimpan, maupun riwayat PM/chat terbaru. "
        "Berguna sebelum mengirim pesan PM atau men-tag orang berdasarkan namanya."
    )
)
def wa_contact_search(
    query: str,
    chat: str = "",
    limit: int = 15,
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "contact_search",
            "query": query,
            "chat": chat or None,
            "limit": limit,
        },
    )


@server.tool(
    description=(
        "Tag / mention semua anggota grup sekaligus (tagall atau hidetag). "
        "KHUSUS ADMIN: Bot wajib menjadi admin grup, dan hanya boleh dipanggil oleh Verified Owner atau Tangan Kanan (Group Delegate). "
        "Set hidetag=true jika ingin mengirim pengumuman bersih tanpa daftar @nomor terlihat di teks (tetap ping semua anggota)."
    )
)
def wa_group_tagall(
    message: str = "Perhatian untuk seluruh anggota grup.",
    chat: str = "",
    hidetag: bool = False,
    exclude_bot: bool = True,
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "group_tagall",
            "message": message,
            "chat": chat or None,
            "hidetag": hidetag,
            "excludeBot": exclude_bot,
        },
    )


@server.tool(
    description=(
        "Kirim file atau media lokal dari server (VPS) ke chat WhatsApp (grup @g.us atau nomor pribadi). "
        "Mendukung semua format file: HTML, PDF, TXT, ZIP, JS, PY, DOCX, XLSX, gambar, video, dan audio. "
        "Otomatis mendeteksi tipe file. Jika 'to' dikosongkan, otomatis dikirim ke chat saat ini."
    )
)
def wa_send_file(
    file_path: str,
    to: str = "",
    caption: str = "",
    file_name: str = "",
    media_type: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "send_media",
            "filePath": file_path,
            "to": to or None,
            "caption": caption or None,
            "fileName": file_name or None,
            "type": media_type or None,
        },
    )


@server.tool(
    description=(
        "Kirim dokumen atau file apa pun (HTML, PDF, TXT, ZIP, JS, PY, DOCX, CSV, dll.) dari server "
        "ke chat WhatsApp. Maksimal 100 MB. Jika 'to' dikosongkan, otomatis dikirim ke chat saat ini."
    )
)
def wa_send_document(
    file_path: str,
    to: str = "",
    caption: str = "",
    file_name: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "send_media",
            "type": "document",
            "filePath": file_path,
            "to": to or None,
            "caption": caption or None,
            "fileName": file_name or None,
        },
    )


@server.tool(
    description=(
        "Kirim gambar (JPG, PNG, WebP) dari server ke chat WhatsApp. "
        "Jika 'to' dikosongkan, otomatis dikirim ke chat saat ini."
    )
)
def wa_send_image(
    file_path: str,
    to: str = "",
    caption: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "send_media",
            "type": "image",
            "filePath": file_path,
            "to": to or None,
            "caption": caption or None,
        },
    )


@server.tool(
    description=(
        "Kirim video (MP4, MKV) dari server ke chat WhatsApp. Maksimal 16 MB. "
        "Jika 'to' dikosongkan, otomatis dikirim ke chat saat ini."
    )
)
def wa_send_video(
    file_path: str,
    to: str = "",
    caption: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "send_media",
            "type": "video",
            "filePath": file_path,
            "to": to or None,
            "caption": caption or None,
        },
    )


@server.tool(
    description=(
        "Kirim rekaman suara / voice note (PTT) dari server ke chat WhatsApp (file OGG, MP3, WAV, M4A). "
        "Jika 'to' dikosongkan, otomatis dikirim ke chat saat ini."
    )
)
def wa_send_voice(
    file_path: str,
    to: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "send_media",
            "type": "audio",
            "ptt": True,
            "filePath": file_path,
            "to": to or None,
        },
    )


@server.tool(
    description=(
        "Kirim sticker WhatsApp (file WebP maksimal 2 MB) dari server ke chat WhatsApp. "
        "Jika 'to' dikosongkan, otomatis dikirim ke chat saat ini. "
        "Isi 'reply_to' dengan ID pesan untuk mengirim stiker sebagai balasan (quoted)."
    )
)
def wa_send_sticker(
    file_path: str = "",
    to: str = "",
    reply_to: str = "",
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "action": "send_media",
        "type": "sticker",
        "filePath": file_path,
        "to": to or None,
    }
    if reply_to:
        payload["reply_to"] = reply_to
    return _call("/group/action", payload=payload)


@server.tool(
    description=(
        "Beri reaction (emoji) pada pesan tertentu. WhatsApp hanya menyimpan satu reaction "
        "per akun per pesan; mengirim lagi akan MENGGANTI emoji sebelumnya. "
        "Isi 'chat' dan 'id' pesan target (ID bisa didapat dari wa_message_recent/wa_message_get)."
    )
)
def wa_react(
    chat: str = "",
    id: str = "",
    emoji: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={"action": "react", "chat": chat or None, "id": id, "emoji": emoji},
    )


@server.tool(
    description=(
        "Simpan stiker WhatsApp ke library bot dengan ID dan NAMA agar bisa dikirim ulang. "
        "Sumber: 'message_id' (+ chat) dari stiker yang dikirim/dibalas, atau 'file_path' file WebP lokal. "
        "Jika 'id'/'name' kosong, dipakai nama file atau hash."
    )
)
def wa_sticker_save(
    name: str = "",
    id: str = "",
    chat: str = "",
    message_id: str = "",
    file_path: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "sticker_save",
            "name": name or None,
            "id": id or None,
            "chat": chat or None,
            "messageId": message_id or None,
            "filePath": file_path or None,
        },
    )


@server.tool(
    description="Daftar stiker yang tersimpan di library bot (id, nama, ukuran, waktu simpan)."
)
def wa_sticker_list() -> dict[str, Any]:
    return _call("/group/action", payload={"action": "sticker_list"})


@server.tool(
    description=(
        "Kirim stiker dari library berdasarkan 'ref' (id atau nama). Bisa 1-10 kali lewat 'count' "
        "(tiap stiker adalah pesan terpisah). Isi 'reply_to' untuk menjadikannya balasan (quoted) ke pesan tertentu. "
        "Jika 'to' kosong, dikirim ke chat saat ini."
    )
)
def wa_sticker_send(
    ref: str = "",
    to: str = "",
    reply_to: str = "",
    count: int = 1,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "action": "sticker_send",
        "ref": ref,
        "to": to or None,
        "count": count,
    }
    if reply_to:
        payload["reply_to"] = reply_to
    return _call("/group/action", payload=payload)


@server.tool(
    description="Hapus stiker dari library berdasarkan 'ref' (id atau nama)."
)
def wa_sticker_delete(ref: str = "") -> dict[str, Any]:
    return _call("/group/action", payload={"action": "sticker_delete", "ref": ref})

@server.tool(
    description=(
        "Reaction memakai STIKER: kirim stiker dari library sebagai anotasi ke pesan tertentu "
        "(associationType STICKER_ANNOTATION; tampil menempel seperti reaction, bukan emoji). "
        "Isi 'ref' (id/nama stiker), 'chat' dan 'id' pesan target. 'to' opsional jika chat berbeda."
    )
)
def wa_sticker_react(
    ref: str = "",
    chat: str = "",
    id: str = "",
    to: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "sticker_react",
            "ref": ref,
            "chat": chat or None,
            "parent_id": id,
            "to": to or None,
        },
    )


@server.tool(
    description=(
        "Banned / blokir pengguna dari bot agar tidak bisa menggunakan bot sama sekali. "
        "Jika di-ban, pengguna akan didiamkan total (pesan atau command mereka diabaikan seperti mode self). "
        "Target bisa berupa nomor WhatsApp (contoh: '628123456789'), tag/mention '@628xxx', atau nama anggota di grup. "
        "Jika chat dikosongkan, otomatis menggunakan chat saat ini untuk mencari nama/tag anggota."
    )
)
def wa_ban_user(
    target: str,
    reason: str = "",
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "ban_user",
            "target": target,
            "reason": reason or None,
            "chat": chat or None,
        },
    )


@server.tool(
    description=(
        "Buka banned / unban / unsuspend pengguna yang sebelumnya di-banned dari bot. "
        "Target bisa berupa nomor WhatsApp (contoh: '628123456789'), tag/mention, atau nama pengguna di daftar banned. "
        "Jika chat dikosongkan, otomatis menggunakan chat saat ini."
    )
)
def wa_unban_user(
    target: str,
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "unban_user",
            "target": target,
            "chat": chat or None,
        },
    )


@server.tool(
    description=(
        "Melihat daftar seluruh pengguna yang sedang di-banned dari bot (nomor, nama, alasan, tanggal banned, dan siapa yang membanned)."
    )
)
def wa_banned_list() -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "banned_list",
        },
    )


@server.tool(
    description=(
        "Mute pengguna di grup WhatsApp. Jika pengguna di-mute, bot akan OTOMATIS MENGHAPUS setiap pesan yang dikirim oleh pengguna tersebut di grup tersebut. "
        "PERINGATAN MUTLAK: Bot WAJIB menjadi ADMIN di grup target agar memiliki izin menghapus pesan anggota lain. Jika bot bukan admin, aksi ini akan gagal. "
        "Target bisa berupa nomor WhatsApp (contoh: '628123456789'), tag/mention '@628xxx', atau nama anggota di grup. "
        "Jika 'chat' dikosongkan, otomatis menggunakan grup WhatsApp saat ini."
    )
)
def wa_mute_user(
    target: str,
    chat: str = "",
    reason: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "mute_user",
            "target": target,
            "chat": chat or None,
            "reason": reason or None,
        },
    )


@server.tool(
    description=(
        "Unmute pengguna di grup WhatsApp agar pesan yang dikirimnya tidak lagi dihapus otomatis oleh bot. "
        "Target bisa berupa nomor WhatsApp (contoh: '628123456789'), tag/mention, atau nama anggota. "
        "Jika 'chat' dikosongkan, otomatis menggunakan grup WhatsApp saat ini."
    )
)
def wa_unmute_user(
    target: str,
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "unmute_user",
            "target": target,
            "chat": chat or None,
        },
    )


@server.tool(
    description=(
        "Melihat daftar seluruh pengguna yang sedang di-mute di grup WhatsApp tertentu (pesan mereka otomatis dihapus oleh bot jika bot admin). "
        "Jika 'chat' dikosongkan, otomatis menggunakan grup WhatsApp saat ini."
    )
)
def wa_muted_list(
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "muted_list",
            "chat": chat or None,
        },
    )


@server.tool(
    description=(
        "Mengangkat anggota grup menjadi Tangan Kanan (Group Delegate / De Facto Moderator) di grup WhatsApp saat ini. "
        "KHUSUS VERIFIED OWNER: Hanya boleh dipanggil atas perintah langsung dari Verified Owner (Stenly Christian). "
        "Setelah diangkat, anggota tersebut memperoleh header Access: Group Delegate dan boleh menyuruh bot mengelola grup (buka/tutup grup, kick/add/promote/demote, mute/unmute, ban/unban, antiforward, jadwal grup), "
        "tetapi TETAP DILARANG mengakses shell/file sensitif VPS atau menargetkan Owner/Bot. "
        "Target bisa berupa nomor WhatsApp, tag/mention '@628xxx', atau nama anggota di grup."
    )
)
def wa_delegate_grant(
    target: str,
    chat: str = "",
    role_label: str = "Tangan Kanan",
    name: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "delegate_grant",
            "target": target,
            "chat": chat or None,
            "roleLabel": role_label or "Tangan Kanan",
            "name": name or None,
        },
    )


@server.tool(
    description=(
        "Mencabut akses Tangan Kanan (Group Delegate) dari anggota di grup WhatsApp saat ini. "
        "KHUSUS VERIFIED OWNER: Hanya boleh dipanggil atas perintah langsung dari Verified Owner (Stenly Christian)."
    )
)
def wa_delegate_revoke(
    target: str,
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "delegate_revoke",
            "target": target,
            "chat": chat or None,
        },
    )


@server.tool(
    description=(
        "Melihat daftar seluruh Tangan Kanan (Group Delegate) yang aktif di grup WhatsApp saat ini."
    )
)
def wa_delegate_list(
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "delegate_list",
            "chat": chat or None,
        },
    )


@server.tool(
    description=(
        "Menjadwalkan aksi otomatis atau pengingat proaktif di masa depan (persisten di scheduled_tasks.json, tahan restart, zona waktu WIB/+07:00). "
        "Bot bisa memanggil/men-tag anggota duluan, mengingatkan, membuka/menutup grup, atau menjalankan tugas otonom agent di waktu yang ditentukan. "
        "Parameter task_type: "
        "'remind' / 'message' (kirim pesan proaktif + auto-tag mentions), "
        "'group_close' (tutup grup otomatis + opsional pesan pengumuman/tag), "
        "'group_open' (buka grup otomatis + opsional pesan pengumuman/tag), "
        "'agent_task' (KHUSUS OWNER: jalankan instruksi prompt penuh secara otonom oleh Llama Agent saat jatuh tempo, bisa pakai tool/MCP). "
        "Waktu eksekusi (pilih salah satu): delay_minutes, delay_seconds, run_at ('YYYY-MM-DD HH:MM' atau 'HH:MM' WIB), atau cron_expr (5 kolom WIB). "
        "repeat: 'once' (default), 'hourly', 'daily', 'weekly', 'interval_minutes' (butuh interval_minutes), atau 'cron'. "
        "mentions: daftar nomor/tag/nama anggota yang ingin di-tag duluan oleh bot saat pesan/aksi terkirim."
    )
)
def wa_task_schedule(
    task_type: str = "remind",
    message: str = "",
    prompt: str = "",
    chat: str = "",
    mentions: list[str] | None = None,
    delay_minutes: float = 0,
    delay_seconds: float = 0,
    run_at: str = "",
    repeat: str = "once",
    interval_minutes: int = 0,
    cron_expr: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "task_create",
            "taskType": task_type,
            "message": message or None,
            "prompt": prompt or None,
            "chat": chat or None,
            "mentions": mentions or [],
            "delayMinutes": delay_minutes or None,
            "delaySeconds": delay_seconds or None,
            "runAt": run_at or None,
            "repeat": repeat or "once",
            "intervalMinutes": interval_minutes or None,
            "cronExpr": cron_expr or None,
        },
    )


@server.tool(
    description=(
        "Melihat daftar jadwal pengingat, jadwal buka/tutup grup, dan rencana tugas otonom agent yang tersimpan. "
        "Set all_chats=true untuk melihat semua jadwal di seluruh chat."
    )
)
def wa_task_list(
    chat: str = "",
    include_completed: bool = False,
    all_chats: bool = False,
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "task_list",
            "chat": chat or None,
            "includeCompleted": include_completed,
            "allChats": all_chats,
        },
    )


@server.tool(
    description=(
        "Membatalkan dan menghapus jadwal tugas/pengingat berdasarkan task_id (misal 'tsk_a1b2c3d4')."
    )
)
def wa_task_cancel(
    task_id: str,
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "task_cancel",
            "taskId": task_id,
            "chat": chat or None,
        },
    )


@server.tool(
    description=(
        "KHUSUS OWNER: Menjalankan langsung satu jadwal berdasarkan task_id saat ini juga tanpa menunggu waktu jatuh tempo."
    )
)
def wa_task_run_now(
    task_id: str,
    chat: str = "",
) -> dict[str, Any]:
    return _call(
        "/group/action",
        payload={
            "action": "task_run_now",
            "taskId": task_id,
            "chat": chat or None,
        },
    )


if __name__ =="__main__":
    server .run ("stdio")
