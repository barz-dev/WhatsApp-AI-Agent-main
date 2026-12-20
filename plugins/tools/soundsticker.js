

const { generateWAMessageFromContent, downloadContentFromMessage } = require("llamabaileys");
const { categorySections } = require("../../lib/menu");
const { ffmpeg } = require("../../lib/converter");

const MAX_DURATION = 30;

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks);
}

function inputExtension(mimetype = '') {
    if (/mpeg|mp3/i.test(mimetype)) return 'mp3';
    if (/mp4|m4a|aac/i.test(mimetype)) return 'm4a';
    if (/ogg|opus/i.test(mimetype)) return 'ogg';
    if (/amr/i.test(mimetype)) return 'amr';
    if (/wav/i.test(mimetype)) return 'wav';
    return 'mp3';
}

async function sendMenuStyle(sock, m, ctx, title, lines) {
    const { botName, prefix, thumb, plugins } = ctx;
    const message = generateWAMessageFromContent(m.chat, {
        buttonsMessage: {
            buttons: [
                {
                    buttonId: "allmenu",
                    buttonText: { displayText: "Pilih Menu" },
                    nativeFlowInfo: {
                        name: "single_select",
                        paramsJson: JSON.stringify({
                            title: "Pilih Kategori Menu",
                            sections: categorySections(plugins, prefix)
                        })
                    },
                    type: 1
                },
                { buttonId: `${prefix}owner`, buttonText: { displayText: "Owner" }, type: 1 }
            ],
            locationMessage: {
                degreesLatitude: 0,
                degreesLongitude: 0,
                name: botName,
                address: global.namaown || "WhatsApp Bot",
                jpegThumbnail: thumb ? thumb.toString("base64") : ''
            },
            contentText: `\`「 ${botName} 」\``,
            footerText: `\`「 ${title} 」\`\n${lines.join('\n')}\n\n_*Tekan tombol di bawah untuk melihat semua menu*_`,
            headerType: 6
        }
    }, { userJid: m.chat, quoted: m, upload: sock.waUploadToServer });
    return sock.relayMessage(m.chat, message.message, { messageId: message.key.id });
}

module.exports = {
    name: "soundsticker",
    category: "tools",
    command: ["soundsticker", "ssticker", "stikersuara"],
    description: "Ubah audio reply menjadi sound sticker (Ogg Opus, maks 30 detik)",
    run: async (context) => {
        const { sock, m, args, prefix, mime, qmsg, reply } = context;

        const isHelp = args.some(arg => /^(help|bantuan|\?)$/i.test(arg));
        const rawQuoted = m.quoted?.message || m.msg?.contextInfo?.quotedMessage;
        const quotedAudio = m.quoted?.mtype === 'audioMessage' || Boolean(rawQuoted?.audioMessage);
        const directAudio = m.mtype === 'audioMessage' && Boolean(m.msg);
        const audioPayload = directAudio ? m.msg : (quotedAudio ? (m.quoted?.msg || rawQuoted?.audioMessage) : null);

        if (!audioPayload || isHelp) {
            return sendMenuStyle(sock, m, context, "Sound Sticker", [
                `> Cara pakai : *${prefix}soundsticker*`,
                `> Reply audio dengan *${prefix}soundsticker*`,
                `> Atau kirim audio langsung + *${prefix}soundsticker*`,
                `> Format : *Ogg Opus • maks ${MAX_DURATION} detik*`,
                `> Contoh : *${prefix}ssticker* (reply voice note)`
            ]);
        }

        const mimetype = audioPayload.mimetype || (directAudio ? mime : '') || '';
        const sourceLabel = directAudio ? 'Audio langsung' : 'Audio di-reply';

        try {
            await sendMenuStyle(sock, m, context, "Sound Sticker", [
                `> Status : *Memproses audio...*`,
                `> Sumber : *${sourceLabel}*`,
                `> Format : *Ogg Opus • maks ${MAX_DURATION} detik*`
            ]);

            const stream = await downloadContentFromMessage(audioPayload, 'audio');
            const inputBuffer = await streamToBuffer(stream);
            if (!inputBuffer.length) throw new Error('media WhatsApp kosong');

            const outputBuffer = await ffmpeg(inputBuffer, [
                '-vn',
                '-c:a', 'libopus',
                '-b:a', '64k',
                '-ar', '48000',
                '-t', String(MAX_DURATION)
            ], inputExtension(mimetype), 'ogg');

            await sock.sendMessage(m.chat, {
                audio: outputBuffer,
                mimetype: 'audio/ogg; codecs=opus',
                ptt: false,
                fileName: 'sound-sticker.ogg'
            }, { quoted: m });
        } catch (e) {
            console.error('[SOUND STICKER]', e);
            const detail = typeof e === 'number' ? `ffmpeg gagal (code ${e})` : (e?.message || String(e));
            return sendMenuStyle(sock, m, context, "Sound Sticker", [
                `> Status : *Gagal*`,
                `> Detail : *${detail}*`,
                `> Cara pakai : *${prefix}soundsticker* (reply audio)`
            ]);
        }
    }
};
