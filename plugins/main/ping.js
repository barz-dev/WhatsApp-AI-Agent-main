// ===================================================
//  .ping - latensi + status sistem dalam kartu canvas
// ===================================================
const { renderStatusCard, collectSystemStats, formatUptimeShort } = require('../../lib/status_card');

function latencyFromMessage(m) {
    const raw = m?.messageTimestamp;
    const seconds = typeof raw === 'number'
        ? raw
        : (raw && typeof raw.toNumber === 'function' ? raw.toNumber() : Number(raw));
    if (!seconds || Number.isNaN(seconds)) return 0;
    return Math.max(0, Date.now() - seconds * 1000);
}

module.exports = {
    name: 'ping',
    category: 'main',
    command: ['ping'],
    description: 'Cek latensi & status sistem bot (kartu canvas)',
    run: async (context) => {
        const { sock, m, reply, botName = 'Sena Byte', botVersion = '' } = context;
        try {
            const latencyMs = latencyFromMessage(m);
            const stats = await collectSystemStats();
            const image = await renderStatusCard({
                mode: 'ping',
                latencyMs,
                stats,
                botName,
                botVersion
            });
            return await sock.sendMessage(m.chat, {
                image,
                mimetype: 'image/png',
                caption: `\`「 ${botName} 」\`\n> *Pong!* ${latencyMs} ms\n> Uptime: *${formatUptimeShort(stats.processUptime)}*`
            }, { quoted: m });
        } catch (err) {
            console.error('[PING]', err);
            return reply(`*Gagal membuat kartu status:* ${err.message}`);
        }
    }
};
