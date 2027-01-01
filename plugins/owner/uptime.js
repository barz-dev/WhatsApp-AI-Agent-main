// ===================================================
//  .uptime - kartu canvas uptime + resource bot
// ===================================================
// Pastikan helper ter-reload saat plugin di-reload (hindari cache modul lama)
try { delete require.cache[require.resolve('../../lib/status_card')]; } catch (_) {}
const { renderStatusCard, collectSystemStats, formatUptimeShort } = require('../../lib/status_card');

module.exports = {
    name: 'uptime',
    category: 'owner',
    command: ['uptime'],
    owner: true,
    description: 'Tampilkan uptime bot lengkap (kartu canvas)',
    run: async (context) => {
        const { sock, m, reply, botName = 'MiMo Agent', botVersion = '' } = context;
        try {
            const stats = await collectSystemStats();
            const image = await renderStatusCard({
                mode: 'uptime',
                stats,
                botName,
                botVersion
            });
            return await sock.sendMessage(m.chat, {
                image,
                mimetype: 'image/png',
                caption: `\`「 ${botName} 」\`\n> Uptime: *${formatUptimeShort(stats.processUptime)}*\n> Memory: *${Math.round(stats.processRss / 1024 / 1024)} MB*`
            }, { quoted: m });
        } catch (err) {
            console.error('[UPTIME]', err);
            return reply(`*Gagal membuat kartu uptime:* ${err.message}`);
        }
    }
};
