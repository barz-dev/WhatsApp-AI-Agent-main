

const BannedManager = require('../../lib/banned_manager');

module.exports = {
    name: "ban",
    category: "owner",
    command: ["ban", "unban", "unsuspend", "listban", "banned"],
    owner: true,
    run: async (context) => {
        const { sock, m, command, args, prefix, isCreator, reply, groupMetadata } = context;

        if (!isCreator) return reply("*Khusus Owner bot.*");

        // Command: .ban @user / nomor [alasan]
        if (command === "ban") {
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
                return reply(`*Gunakan format:*\n- ${prefix}ban @tag [alasan]\n- ${prefix}ban 628xxx [alasan]\n- Atau reply chat target dengan ketik ${prefix}ban [alasan]`);
            }

            const res = await BannedManager.banUser({
                target,
                reason,
                bannedBy: 'Stenly Christian (Owner)',
                sock,
                chat: m.chat
            });

            if (!res.success) {
                return reply(`*Gagal:* ${res.error}`);
            }

            return reply(
                `*PENGGUNA BERHASIL DI-BANNED*\n\n` +
                `* Nomor   : +${res.banned.number}\n` +
                `* Nama    : ${res.banned.name}\n` +
                `* Alasan  : ${res.banned.reason}\n` +
                `* Status  : Didiamkan total dari seluruh command dan respon bot (seperti mode self).`
            );
        }

        // Command: .unban @user / nomor / nama
        if (command === "unban" || command === "unsuspend") {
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
                return reply(`*Gunakan format:*\n- ${prefix}unban @tag\n- ${prefix}unban 628xxx\n- ${prefix}unban <nama>\n- Atau reply chat target dengan ketik ${prefix}unban`);
            }

            const res = await BannedManager.unbanUser({
                target,
                sock,
                chat: m.chat
            });

            if (!res.success) {
                return reply(`*Gagal:* ${res.error}`);
            }

            return reply(
                `*PENGGUNA BERHASIL DI-UNBAN*\n\n` +
                `* Nomor   : +${res.unbanned.number || res.unbanned.jid}\n` +
                `* Nama    : ${res.unbanned.name || 'Pengguna'}\n` +
                `* Status  : Blokir dicabut, pengguna dapat kembali berinteraksi dengan bot.`
            );
        }

        // Command: .listban / .banned
        if (command === "listban" || command === "banned") {
            const list = BannedManager.listBanned();
            if (list.length === 0) {
                return reply("*Tidak ada pengguna yang sedang di-banned saat ini.*");
            }

            let text = `*DAFTAR PENGGUNA BANNED (${list.length})*\n\n`;
            list.forEach((u, i) => {
                const num = u.number || u.jid || u;
                const name = u.name ? `(${u.name})` : '';
                const reason = u.reason ? ` - ${u.reason}` : '';
                text += `${i + 1}. +${num} ${name}${reason}\n`;
            });
            text += `\nGunakan ${prefix}unban <nomor/nama> untuk mencabut ban.`;
            return reply(text);
        }
    }
};
