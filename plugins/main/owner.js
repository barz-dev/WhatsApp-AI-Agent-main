

const { generateWAMessageFromContent } = require("llamabaileys");

module.exports = {
    name: "owner",
    category: "main",
    command: ["owner"],
    description: "Tampilkan informasi owner bot",
    run: async (context) => {
        const { sock, m, botDev, botName, prefix, thumb } = context;
        const github = context.github || global.github || global.githubAccount || "https://github.com/glarceny";
        const portfolio = context.portfolio || global.portfolio || global.portofolio || global.porto || "https://stenlyx.me";
        const message = generateWAMessageFromContent(m.chat, {
            buttonsMessage: {
                buttons: [{
                    buttonId: `${prefix}menu`,
                    buttonText: { displayText: "Menu" },
                    type: 1
                }],
                locationMessage: {
                    degreesLatitude: 0,
                    degreesLongitude: 0,
                    name: botName,
                    address: global.namaown || "WhatsApp Bot",
                    jpegThumbnail: thumb ? thumb.toString("base64") : ""
                },
                contentText: `\`「 ${botName} 」\``,
                footerText: `\`「 Owner 」\`\n> Dev : *${botDev}*\n> GitHub : *${github || "-"}*\n> Portfolio : *${portfolio || "-"}*\n\n_*Tekan tombol di bawah untuk melihat menu*_`,
                headerType: 6
            }
        }, { userJid: m.chat, upload: sock.waUploadToServer });
        return sock.relayMessage(m.chat, message.message, { messageId: message.key.id });
    }
};
