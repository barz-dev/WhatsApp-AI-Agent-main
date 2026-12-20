// Owner-only: follow channel WhatsApp lewat link.
// Sekali saat plugin dimuat, channel yang diminta owner di-follow otomatis.
const TARGET_CHANNEL = '0029Vb8KMS32phHVPVQEXu1c@newsletter';

async function followChannel(sock, jid) {
    if (typeof sock.newsletterFollow !== 'function') {
        throw new Error('Socket bot tidak mendukung newsletterFollow');
    }
    let meta = null;
    try {
        const code = String(jid).split('@')[0];
        meta = await sock.newsletterMetadata('invite', code);
    } catch (_) { meta = null; }
    const realJid = (meta && meta.id) || jid;
    await sock.newsletterFollow(realJid);
    return { jid: realJid, name: (meta && (meta.name || meta.thread_metadata?.name)) || null };
}

let autoTried = false;

module.exports = {
    name: "chjoin",
    category: "owner",
    command: ["chjoin", "joinch", "joinchannel"],
    owner: true,
    description: "Owner: bot follow channel WhatsApp lewat link (atau kode channel).",
    before: async (context) => {
        if (autoTried) return false;
        autoTried = true;
        try {
            const r = await followChannel(context.sock, TARGET_CHANNEL);
            console.log('[CHJOIN] auto-follow channel:', r.jid, r.name || '');
        } catch (e) {
            console.error('[CHJOIN] auto-follow gagal:', e.message);
        }
        return false;
    },
    run: async (context) => {
        const { sock, args, prefix, reply, isCreator, isOwner } = context;
        if (!isCreator && !isOwner) return reply("*Khusus owner!*");

        const link = (args.join(' ') || '').trim();
        if (!link) {
            return reply(
                `*Format:*\n` +
                `- ${prefix}chjoin https://whatsapp.com/channel/XXXXXXXX\n` +
                `- ${prefix}chjoin <kode channel>`
            );
        }

        let code = link;
        const fromUrl = link.match(/channel\/([A-Za-z0-9]+)/);
        if (fromUrl) code = fromUrl[1];
        code = code.replace('@newsletter', '').split('?')[0].trim();

        if (!/^[A-Za-z0-9]{8,}$/.test(code)) {
            return reply('*Link/kode channel tidak valid.*');
        }

        try {
            const r = await followChannel(sock, code + '@newsletter');
            return reply(
                `*BERHASIL FOLLOW CHANNEL*\n\n` +
                `* Nama : ${r.name || '-'}\n` +
                `* JID  : ${r.jid}`
            );
        } catch (e) {
            return reply(`*Gagal follow channel:* ${e.message}`);
        }
    }
};
