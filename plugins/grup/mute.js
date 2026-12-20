

const MutedManager = require('../../lib/muted_manager');

module.exports = {
    name: "mute",
    category: "grup",
    command: ["mute", "unmute", "listmute"],
    group: true,
    description: "Mute pengguna di grup sehingga setiap pesan yang dikirim otomatis dihapus oleh bot (wajib bot admin).",
    before: async (context) => {
        const { isGroup, isBotAdmins, m, sock, accessSender } = context;
        if (!isGroup) return false;

        const sender = accessSender || m.key?.participant || m.sender || '';
        if (!sender) return false;

        // Cek apakah pengirim sedang di-mute di grup ini
        if (MutedManager.isMuted(m.chat, sender)) {
            if (isBotAdmins) {
                try {
                    const deleteKey = {
                        remoteJid: m.chat,
                        fromMe: Boolean(m.key?.fromMe),
                        id: m.key?.id,
                        participant: m.key?.participant || sender
                    };
                    await sock.sendMessage(m.chat, { delete: deleteKey });
                    console.log(`[MUTE] Berhasil menghapus pesan dari ${sender} di grup ${m.chat}`);
                } catch (err) {
                    console.error('[MUTE ERROR] Gagal menghapus pesan user muted:', err.message);
                }
                return true; // Cegah pemrosesan lebih lanjut
            } else {
                console.warn('[MUTE WARNING] Bot bukan admin di grup', m.chat, '- tidak dapat menghapus pesan user muted');
            }
        }
        return false;
    },
    run: async (context) => {
        const { sock, m, command, args, prefix, isCreator, isOwner, isGroupAdmins, isBotAdmins, reply } = context;

        if (!isCreator && !isOwner && !isGroupAdmins) {
            return reply("*Khusus Admin grup atau Owner bot.*");
        }

        // Command: .mute @user / nomor / nama [alasan]
        if (command === "mute") {
            if (!isBotAdmins) {
                return reply("*Gagal Mute:* Bot bukan admin di grup ini! Bot wajib dijadikan admin terlebih dahulu agar memiliki izin menghapus pesan anggota.");
            }

            const mentioned = m.mentionedJid || m.msg?.contextInfo?.mentionedJid || [];
            let target = '';
            let reason = '';

            if (mentioned.length > 0) {
                target = mentioned[0];
                reason = args.slice(1).join(' ').trim();
            } else if (args[0]) {
                target = args[0];
                reason = args.slice(1).join(' ').trim();
            } else if (m.quoted) {
                target = m.quoted.sender || m.quoted.key?.participant || '';
                reason = args.join(' ').trim();
            }

            if (!target) {
                return reply(`*Gunakan format:*\n- ${prefix}mute @tag [alasan]\n- ${prefix}mute 628xxx [alasan]\n- ${prefix}mute <nama> [alasan]\n- Atau reply chat target dengan ketik ${prefix}mute [alasan]`);
            }

            const res = await MutedManager.muteUser({
                chat: m.chat,
                target,
                reason,
                mutedBy: isCreator ? 'Owner Bot' : 'Admin Grup',
                sock
            });

            if (!res.success) {
                return reply(`*Gagal:* ${res.error}`);
            }

            return reply(
                `*PENGGUNA BERHASIL DI-MUTE DI GRUP INI*\n\n` +
                `* Nomor   : +${res.muted.number}\n` +
                `* Nama    : ${res.muted.name}\n` +
                `* Alasan  : ${res.muted.reason}\n` +
                `* Aksi    : Setiap pesan yang dikirim oleh pengguna ini di grup ini akan otomatis dihapus oleh bot.`
            );
        }

        // Command: .unmute @user / nomor / nama
        if (command === "unmute") {
            const mentioned = m.mentionedJid || m.msg?.contextInfo?.mentionedJid || [];
            let target = '';

            if (mentioned.length > 0) {
                target = mentioned[0];
            } else if (args[0]) {
                target = args.join(' ').trim();
            } else if (m.quoted) {
                target = m.quoted.sender || m.quoted.key?.participant || '';
            }

            if (!target) {
                return reply(`*Gunakan format:*\n- ${prefix}unmute @tag\n- ${prefix}unmute 628xxx\n- ${prefix}unmute <nama>\n- Atau reply chat target dengan ketik ${prefix}unmute`);
            }

            const res = await MutedManager.unmuteUser({
                chat: m.chat,
                target,
                sock
            });

            if (!res.success) {
                return reply(`*Gagal:* ${res.error}`);
            }

            return reply(
                `*PENGGUNA BERHASIL DI-UNMUTE*\n\n` +
                `* Nomor   : +${res.unmuted.number || res.unmuted.jid}\n` +
                `* Nama    : ${res.unmuted.name || 'Pengguna'}\n` +
                `* Status  : Status mute dicabut, pesan pengguna ini tidak akan lagi dihapus otomatis.`
            );
        }

        // Command: .listmute
        if (command === "listmute") {
            const list = MutedManager.listMuted(m.chat);
            if (list.length === 0) {
                return reply("*Tidak ada pengguna yang sedang di-mute di grup ini.*");
            }

            let text = `*DAFTAR PENGGUNA MUTED DI GRUP INI (${list.length})*\n\n`;
            list.forEach((u, i) => {
                const num = u.number || u.jid || u;
                const name = u.name ? `(${u.name})` : '';
                const reason = u.reason ? ` - ${u.reason}` : '';
                text += `${i + 1}. +${num} ${name}${reason}\n`;
            });
            text += `\nGunakan ${prefix}unmute <nomor/nama> untuk mencabut mute.`;
            return reply(text);
        }
    }
};
