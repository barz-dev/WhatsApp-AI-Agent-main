// ===================================================
//  .uptime - kartu canvas uptime + resource bot
// ===================================================
const { renderStatusCard, formatUptimeShort } = require('../../lib/status_card');

module.exports = {
    name: 'uptime',
    category: 'owner',
    command: ['uptime'],
    owner: true,
    description: 'Tampilkan uptime bot lengkap (kartu canvas)',
    run: async (context) => {
        const { sock, m, reply, botName = 'Sena Byte', botVersion = '' } = context;
        try {
            const uptimeSec = process.uptime();
            const image = await renderStatusCard({
                mode: 'uptime',
                latencyMs: 0,
                uptimeSec,
                memoryMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
                pid: process.pid,
                nodeVersion: process.version,
                botName,
                botVersion
            });
            return await sock.sendMessage(m.chat, {
                image,
                mimetype: 'image/png',
                caption: `\`「 ${botName} 」\`\n> Uptime: *${formatUptimeShort(uptimeSec)}*\n> Memory: *${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB*`
            }, { quoted: m });
        } catch (err) {
            console.error('[UPTIME]', err);
            return reply(`*Gagal membuat kartu uptime:* ${err.message}`);
        }
    }
};
