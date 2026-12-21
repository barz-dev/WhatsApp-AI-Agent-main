// Owner-only: kirim album (2 foto + caption) ke channel WhatsApp.
const fs = require('fs');

const CHANNEL = '120363411722510507@newsletter';
const FILES = [
    '/barz/wa-agent/tmp/llama_media_1797811420982_hsv6gr.jpg',
    '/barz/wa-agent/tmp/llama_media_1797811421436_aenylw.jpg'
];
const CAPTION = `*𝗕𝗔𝗥𝗭 𝗩𝗣𝗦 - 𝗩𝗣𝗦 𝗟𝗶𝗻𝘂𝘅 𝗱𝗶 𝗣𝘁𝗲𝗿𝗼𝗱𝗮𝗰𝘁𝘆𝗹*

VPS ringan jalan di panel Pterodactyl. 13 pilihan OS, pilih langsung dari console, file /barz aman pas ganti OS.

*FITUR :*
- 13 OS : Ubuntu, Debian, Rocky, Alma, dll
- Wizard di console, Enter = default
- SSH auto jalan, ganti password kapan aja
- Anti nyangkut + auto repair

*DOWNLOAD :*
https://barz.web.id/vpsviaptero

*REPO :*
https://github.com/barz-dev/vpsviaptero

*𝗖𝗔𝗥𝗔 𝗣𝗔𝗦𝗔𝗡𝗚*
1. Download source di web di atas
2. Upload ke server NodeJS di Ptero
3. Egg : NodeJS 20-24
4. Startup : npm start
5. Start & pilih OS di console

*CONNECT SSH :*
Host : IP panel / node lu
Port : Port allocation
User : root
Pass : barzvps123 (default)

⭐ jangan lupa star repo`;

module.exports = {
    name: 'post-album',
    category: 'owner',
    command: ['postalbum', 'postch'],
    owner: true,
    description: 'Owner: kirim album 2 foto + caption ke channel WhatsApp.',
    run: async (context) => {
        const { sock, isCreator, isOwner, reply } = context;
        if (!isCreator && !isOwner) return reply('*Khusus owner!*');
        try {
            const album = FILES.map((f, i) => {
                const item = { image: fs.readFileSync(f) };
                if (i === 0) item.caption = CAPTION;
                return item;
            });
            await sock.sendMessage(CHANNEL, { album });
            return reply('*Album 2 foto + caption sudah dikirim ke channel.*');
        } catch (e) {
            return reply(`*Gagal kirim album ke channel:* ${e.message}`);
        }
    }
};
