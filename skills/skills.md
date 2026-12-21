# LlamalysAgent Independent Skills Registry

Direktori `skills/` adalah repositori *skills* independen milik bot Llama yang berlaku untuk **engine OpenCode**.

## Aturan Penggunaan untuk Agent (OpenCode)
1. Sebelum mengerjakan tugas spesialisasi (video clipping, cloning template, desain UI/web, atau domain khusus lainnya), periksa daftar *skills* di bawah ini.
2. Buka dan baca file `SKILL.md` dari skill yang relevan (beserta `references/` atau `scripts/` di dalam foldernya jika diperlukan) sebelum mulai mengeksekusi tugas.
3. Seluruh path di bawah relatif terhadap root repo (`/root/LlamalysAgent/`).

---

## Daftar Skills Terpasang

| Nama Skill | Path Folder & Entry Point | Fungsi Utama | Kapan Dipakai |
| :--- | :--- | :--- | :--- |
| `autoclip` | `skills/autoclip/SKILL.md` | Mengubah link YouTube/Bilibili atau video lokal panjang menjadi klip pendek siap upload (Shorts, TikTok, Reels, Douyin) lengkap dengan subtitle, cover, copywriting, dan ZIP kit via MCP `autoclip` (termasuk Zero API Key Mode). | Saat user meminta potong video/link menjadi klip pendek, bikin cover/caption klip, atau export paket video. |
| `template-cloner` | `skills/template-cloner/SKILL.md` | Mengekstrak referensi video viral (`.mp4`/`.mov`) atau screenshot menjadi template `TemplateSpec v2` AutoClip, melakukan validasi & install lokal, serta menyertakan helper `skills/template-cloner/scripts/`. | Saat user meminta meniru/mengkloning gaya visual & subtitle dari video referensi menjadi template AutoClip baru. |
| `taste-skill` (`design-taste-frontend`) | `skills/taste-skill/SKILL.md` | *tasteskill 2.5.1* — anti-slop frontend skill untuk membangun website profesional, landing page, SaaS, AI, developer-tool, atau restyle UI modern (lengkap dengan `assets/`, `library/`, `references/`, dan `scripts/`). | Saat user meminta membuat, mendesain, merombak, atau mereview website, landing page, UI/UX, atau halaman HTML/React/Next.js/Tailwind agar tidak generik/"AI-made". |
| `multi-model` | `skills/multi-model/SKILL.md` | Panduan multi-model AI (Claude, GPT, Gemini, DeepSeek, Qwen, Llama) via katalog OpenCode: ganti model per chat, variant, kapan pakai model mana. | Saat user minta "pakai Claude/GPT", ganti model, atau bingung memilih model untuk sebuah tugas. |
| `wa-media-archive` | `skills/wa-media-archive/SKILL.md` | Kelola arsip media WhatsApp (save/list/get/tag/send/delete/stats) + library sticker (save/send/react). | Saat user minta simpan, cari, kirim ulang, atau hapus media/sticker. |
| `wa-group-admin` | `skills/wa-group-admin/SKILL.md` | Panduan administrasi grup WhatsApp: anggota, kick/promote, buka-tutup, jadwal, foto/nama/deskripsi, invite, mute/ban, delegate. | Saat user minta mengatur grup, memoderasi anggota, atau cek info grup. |

---

## Cara Menambahkan Skill Baru (untuk Developer / Owner)
1. Buat subfolder baru di `skills/<nama-skill>/` (contoh: `skills/design-taste/`).
2. Letakkan `SKILL.md` (dengan YAML frontmatter `name:` dan `description:`) beserta folder pendukung (`references/`, `scripts/`, `assets/`) di dalamnya.
3. Tambahkan satu baris ringkasan pada tabel di atas (`skills/skills.md`).
4. Cek melalui command WhatsApp `/llama skills` — `SkillManager.js` otomatis mendeteksi setiap folder yang memiliki `SKILL.md`.

---

## Skills Eksternal (via `skills.sh`)

Diinstal dengan `npx skills add <repo>` (mode copy, scope project) dari 18 sumber:

`Hmzbo/animation-skills`, `heygen-com/hyperframes`, `remotion-dev/skills`,
`ww-w-ai/super-video-agent`, `greensock/gsap-skills`, `anthropics/skills`,
`google/skills`, `openai/skills`, `vercel-labs/agent-skills`, `obra/superpowers`,
`mattpocock/skills`, `addyosmani/agent-skills`, `nextlevelbuilder/ui-ux-pro-max-skill`,
`Leonxlnx/taste-skill`, `pbakaus/impeccable`, `cloudflare/security-audit-skill`,
`VoltAgent/awesome-agent-skills`

Total ±456 skill (animasi/video, GSAP, Remotion, HyperFrames, Claude/GPT/Gemini API,
Figma, PDF/DOCX/PPTX/XLSX, security audit, code review, TDD, deployment, dll).
Daftar lengkap beserta commit sumber tercatat di `skills/skills-lock.json`.
