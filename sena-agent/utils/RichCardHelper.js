const { generateWAMessageFromContent } = require('llamabaileys');
const { categorySections } = require('../../lib/menu');

function makeRichCardButtons(prefix, plugins) {
    return [
        {
            buttonId: 'allmenu',
            buttonText: { displayText: 'Pilih Menu' },
            nativeFlowInfo: {
                name: 'single_select',
                paramsJson: JSON.stringify({
                    title: 'Pilih Kategori Menu',
                    sections: categorySections(plugins, prefix)
                })
            },
            type: 1
        },
        {
            buttonId: `${prefix}owner`,
            buttonText: { displayText: 'Owner' },
            type: 1
        }
    ];
}

async function sendRichCard(context, title, lines) {
    const { sock, m, botName, prefix, thumb, plugins } = context;
    const contentText = `\`「 ${botName} 」\``;
    const footerText = `\`「 ${title} 」\`\n${lines.join('\n')}\n\n_*Tekan tombol di bawah untuk melihat semua menu*_`;

    try {
        const menuMessage = generateWAMessageFromContent(m.chat, {
            buttonsMessage: {
                buttons: makeRichCardButtons(prefix, plugins),
                locationMessage: {
                    degreesLatitude: 0,
                    degreesLongitude: 0,
                    name: botName,
                    address: global.namaown || 'WhatsApp Bot',
                    jpegThumbnail: thumb ? thumb.toString('base64') : ''
                },
                contentText,
                footerText,
                headerType: 6
            }
        }, { userJid: m.chat, upload: sock.waUploadToServer });

        await sock.relayMessage(m.chat, menuMessage.message, { messageId: menuMessage.key.id });
        return menuMessage;
    } catch (_) {
        return context.reply(`${contentText}\n\n${footerText}`);
    }
}

module.exports = { sendRichCard };
