// ===================================================
//  Auto Sticker-React untuk pesan Owner
//  Setiap pesan Owner di chat manapun (grup / private)
//  di-reaction stiker hingga batas maksimal WhatsApp:
//  20 sticker annotation per pesan.
// ===================================================
const Control = require('./group_control_api');
const Sticker = require('./sticker_store');

const MAX_PER_MESSAGE = 20;
const STAGGER_MS = 150;
const seen = new Set(); // id pesan yang sudah diproses

function stickerPool() {
    try {
        // hanya stiker utuh (bukan hasil potongan -a / -b)
        return Sticker.list().map((s) => s.id || s.name).filter((id) => id && !/-[ab]$/.test(id));
    } catch (_) {
        return [];
    }
}

async function react(sock, m) {
    const id = m?.key?.id;
    const chat = m?.chat;
    if (!id || !chat || seen.has(id)) return;
    if (String(chat).endsWith('@broadcast')) return;
    seen.add(id);
    if (seen.size > 1000) seen.clear();

    const pool = stickerPool();
    if (!pool.length) return;

    for (let i = 0; i < MAX_PER_MESSAGE; i++) {
        try {
            await Control.stickerAnnotate(sock, {
                chat,
                parent_id: id,
                ref: pool[i % pool.length],
                fromMe: Boolean(m.key.fromMe),
                participant: m.key.participant || undefined,
            });
        } catch (e) {
            console.error('[AUTOREACT]', e.code || '', e.message || e);
            break;
        }
        await new Promise((r) => setTimeout(r, STAGGER_MS));
    }
}

module.exports = { react, MAX_PER_MESSAGE };
