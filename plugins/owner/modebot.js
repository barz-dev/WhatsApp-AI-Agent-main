const fs = require('fs');
const path = require('path');
const MODE_FILE = path.join(__dirname, '../../lib/database/bot_mode.json');

function saveMode(publicMode) {
    try {
        fs.mkdirSync(path.dirname(MODE_FILE), { recursive: true });
        fs.writeFileSync(MODE_FILE, JSON.stringify({ public: publicMode }));
    } catch (_) {}
}

module.exports = {
    name: "modebot",
    category: "owner",
    command: ["public", "self"],
    owner: true,
    before: async (context) => {
        // Sinkronkan mode in-memory dengan file (tahan restart / perubahan luar).
        try {
            const saved = JSON.parse(fs.readFileSync(MODE_FILE, 'utf8'));
            const want = saved.public !== false;
            if (context.sock && context.sock.public !== want) context.sock.public = want;
        } catch (_) {}
        return false;
    },
    run: async (context) => {
        const { sock, command, isCreator, reply } = context;

        if (!isCreator) return reply("*Khusus Owner*");

        if (command === "public") {
            sock.public = true;
            saveMode(true);
            return reply("Success To Public Mode");
        }

        if (command === "self") {
            sock.public = false;
            saveMode(false);
            return reply("Success To Self Mode");
        }
    }
};
