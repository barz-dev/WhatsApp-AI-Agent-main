// Owner-only: ganti foto profil bot.
const fs = require('fs');
const path = require('path');

const PP_FILE = path.join(__dirname, '../../wa-tmp/pp_barz.jpg');
let autoTried = false;

async function setBotPP(context, source) {
    const { sock, botNumber } = context;
    const jid = botNumber || sock.decodeJid(sock.user.id);
    const buf = fs.readFileSync(source);
    if (!buf || !buf.length) throw new Error('File gambar kosong.');
    await sock.updateProfilePicture(jid, buf);
    return { jid, bytes: buf.length };
}

module.exports = {
    name: "setpp",
    category: "owner",
    command: ["setpp", "gantipp", "setppbot"],
    owner: true,
    description: "Owner: ganti foto profil (PP) bot dari file lokal.",
    before: async (context) => {
        if (autoTried) return false;
        autoTried = true;
        try {
            if (fs.existsSync(PP_FILE)) {
                const r = await setBotPP(context, PP_FILE);
                console.log('[SETPP] PP bot diganti otomatis:', r.jid, r.bytes, 'bytes');
            }
        } catch (e) {
            console.error('[SETPP] auto gagal:', e.message);
        }
        return false;
    },
    run: async (context) => {
        const { args, prefix, reply, isCreator, isOwner } = context;
        if (!isCreator && !isOwner) return reply("*Khusus owner!*");
        const source = (args[0] || PP_FILE).trim();
        try {
            if (!fs.existsSync(source)) return reply(`*File tidak ditemukan:* ${source}`);
            const r = await setBotPP(context, source);
            return reply(`*PP BOT DIGANTI*\n\n* Target : ${r.jid}\n* Ukuran : ${(r.bytes / 1024).toFixed(1)} KB\n\nKirim ${prefix}setpp <path> untuk file lain.`);
        } catch (e) {
            return reply(`*Gagal ganti PP:* ${e.message}`);
        }
    }
};
