const groupApi = require('../../lib/group_control_api');

module.exports = {
    name: "join",
    category: "owner",
    command: ["join", "joingroup"],
    owner: true,
    description: "Owner: bot masuk ke grup lewat link undangan. Kalau grup butuh persetujuan admin, permintaan join dikirim.",
    run: async (context) => {
        const { sock, m, args, prefix, reply, isCreator, isOwner } = context;

        if (!isCreator && !isOwner) return reply("*Khusus owner!*");

        let link = (args.join(' ') || '').trim();

        // Kalau owner me-reply pesan yang berisi link/kode undangan
        if (!link && m.quoted) {
            const qtext = m.quoted.text
                || m.quoted.caption
                || m.quoted.msg?.conversation
                || m.msg?.contextInfo?.quotedMessage?.conversation
                || m.msg?.contextInfo?.quotedMessage?.extendedTextMessage?.text
                || '';
            const found = String(qtext).match(/https?:\/\/chat\.whatsapp\.com\/\S+/i)
                || String(qtext).match(/\b[A-Za-z0-9_-]{18,40}\b/);
            if (found) link = found[0];
        }

        if (!link) {
            return reply(
                `*Format:*\n` +
                `- ${prefix}join https://chat.whatsapp.com/XXXXXXXX\n` +
                `- ${prefix}join <kode undangan>\n` +
                `- atau reply pesan berisi link grup dengan ${prefix}join`
            );
        }

        await reply("*Memproses link undangan…*");

        try {
            const res = await groupApi.groupJoin(sock, link);

            if (res.alreadyMember) {
                return reply(
                    `*BOT SUDAH JADI ANGGOTA GRUP ITU*\n\n` +
                    `* Nama    : ${res.name || '-'}\n` +
                    `* Anggota : ${res.participants ?? '-'}`
                );
            }

            if (res.pending) {
                return reply(
                    `*PERMINTAAN JOIN DIKIRIM*\n\n` +
                    `* Grup    : ${res.name || '-'}\n` +
                    `* Anggota : ${res.participants ?? '-'}\n` +
                    `* Status  : grup memakai persetujuan admin.\n\n` +
                    `Bot belum masuk sampai admin grup menyetujui permintaan ini.`
                );
            }

            return reply(
                `*BERHASIL MASUK GRUP*\n\n` +
                `* Nama    : ${res.name || '-'}\n` +
                `* Anggota : ${res.participants ?? '-'}\n` +
                `* JID     : ${res.jid || '-'}`
            );
        } catch (e) {
            return reply(`*Gagal join grup:* ${e.message}`);
        }
    }
};
