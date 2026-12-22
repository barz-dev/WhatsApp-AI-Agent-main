
require('./control/settings');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeInMemoryStore,
    jidDecode,
    makeCacheableSignalKeyStore
} = require("llamabaileys");
const pino = require('pino');
const Identity = require('./lib/identity');
const readline = require("readline");
const chalk = require("chalk");
const fs = require('fs');
const path = require('path');
const { smsg } = require('./lib/myfunc');

// Upstream Baileys memanggil MessageRetryManager.flushAll(), but the class only has clear().
// Without this patch, every socket teardown logs "flushAll is not a function" and
// can leave cleanup/reconnect in a half-dead state.
try {
    const { MessageRetryManager } = require('llamabaileys/lib/Utils/message-retry-manager.js');
    if (MessageRetryManager && typeof MessageRetryManager.prototype.flushAll !== 'function') {
        MessageRetryManager.prototype.flushAll = function flushAll() { this.clear(); };
        console.log('[BAILEYS PATCH] MessageRetryManager.flushAll -> clear()');
    }
} catch (err) {
    console.warn('[BAILEYS PATCH] gagal patch MessageRetryManager:', err?.message || err);
}

const usePairingCode = true;

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const question = (text) => new Promise(resolve => rl.question(text, resolve));

const baileysLogger = pino({ level: process.env.BAILEYS_LOG_LEVEL || 'warn' });
const store = makeInMemoryStore({ logger: pino({ level: 'silent' }) });

const processedMessageIds = new Map();
const MAX_PROCESSED_IDS = 3000;

function isDuplicateMessage(msgId) {
    if (!msgId) return false;
    const now = Date.now();
    if (processedMessageIds.size > MAX_PROCESSED_IDS) {
        for (const [id, ts] of processedMessageIds) {
            if (now - ts > 600000) processedMessageIds.delete(id);
        }
    }
    if (processedMessageIds.has(msgId)) {
        return true;
    }
    processedMessageIds.set(msgId, now);
    return false;
}

let activeSock = null;
let isConnecting = false;
let isShuttingDown = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let connectionOpen = false;
let lastConnectionStateAt = Date.now();
let watchdogTimer = null;

function quarantineSession(tag = 'loggedout') {
    const source = path.join(__dirname, 'session');
    if (!fs.existsSync(source)) return null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(__dirname, `session_${tag}_${stamp}`);
    try {
        fs.renameSync(source, target);
        console.error(chalk.yellow(`[SESSION] Sesi lama dipindah ke ${path.basename(target)}`));
        return target;
    } catch (err) {
        console.error(chalk.red(`[SESSION] Gagal memindahkan sesi: ${err.message}`));
        return null;
    }
}

function startConnectionWatchdog() {
    if (watchdogTimer) return;
    watchdogTimer = setInterval(() => {
        if (isShuttingDown || connectionOpen) return;
        const staleMs = Date.now() - lastConnectionStateAt;
        if (staleMs > 120000) {
            console.error(chalk.red(`[WATCHDOG] Koneksi WhatsApp mati >${Math.round(staleMs / 1000)}s. Restart proses agar systemd reconnect.`));
            process.exit(1);
        }
    }, 30000);
    watchdogTimer.unref?.();
}

function cleanupSocket(sock) {
    if (!sock) return;
    try {
        sock.ev?.removeAllListeners('connection.update');
        sock.ev?.removeAllListeners('creds.update');
        sock.ev?.removeAllListeners('messages.upsert');
    } catch (_) {}
    try {
        sock.ws?.removeAllListeners?.();
        if (sock.ws && !sock.ws.isClosed && !sock.ws.isClosing) sock.ws.close();
    } catch (_) {}
    try {
        sock.end(undefined);
    } catch (_) {}
}

function scheduleReconnect(delayMs) {
    if (isShuttingDown || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectToWhatsApp();
    }, delayMs);
}

async function connectToWhatsApp() {
    if (isConnecting || isShuttingDown) return;
    isConnecting = true;

    try {
        if (activeSock) {
            cleanupSocket(activeSock);
            activeSock = null;
        }

        const { state, saveCreds } = await useMultiFileAuthState("./session");
        let version;
        try {
            ({ version } = await fetchLatestBaileysVersion());
        } catch (err) {
            console.warn(chalk.yellow("Gagal fetch versi WA terbaru, memakai default Baileys:"), err?.message || err);
        }

        const sock = makeWASocket({
            ...(version ? { version } : {}),
            printQRInTerminal: !usePairingCode,
            browser: ["Ubuntu", "Chrome", "20.0.04"],
            logger: baileysLogger,
            connectTimeoutMs: 30000,
            keepAliveIntervalMs: 25000,
            defaultQueryTimeoutMs: 60000,
            markOnlineOnConnect: true,
            syncFullHistory: false,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, baileysLogger)
            },
            getMessage: async (key) => {
                try {
                    const msg = await store.loadMessage(key.remoteJid, key.id);
                    return msg?.message || undefined;
                } catch (_) {
                    return undefined;
                }
            }
        });

        activeSock = sock;
        global.__waControlSock = sock;
        globalThis.__waStore = store;

        sock.decodeJid = (jid) => {
            if (!jid) return jid;
            if (/:\d+@/gi.test(jid)) {
                const decode = jidDecode(jid) || {};
                return decode.user && decode.server ? decode.user + '@' + decode.server : jid;
            }
            return jid;
        };

        store.bind(sock.ev);

        if (usePairingCode && !sock.authState.creds.registered) {
            setTimeout(async () => {
                if (isShuttingDown || activeSock !== sock) return;
                try {
                    const rawNumber = process.env.PAIRING_NUMBER || process.argv[2] || await question(`\nSilahkan masukkan nomor (628xxx):\n`);
                    const phoneNumber = String(rawNumber).replace(/[^0-9]/g, '');
                    if (!phoneNumber) {
                        console.log(chalk.red("Nomor WhatsApp tidak ditemukan untuk pairing code!"));
                        return;
                    }
                    console.log(chalk.yellow(`Meminta pairing code untuk nomor: ${phoneNumber}...`));
                    let code = await sock.requestPairingCode(phoneNumber);
                    code = code?.match(/.{1,4}/g)?.join("-") || code;
                    console.log(chalk.bold.green("\n================================="));
                    console.log(chalk.bold.blue("PAIRING CODE: ") + chalk.bold.white.bgBlue(` ${code} `));
                    console.log(chalk.bold.green("=================================\n"));
                } catch (err) {
                    console.error(chalk.red("Gagal meminta pairing code:"), err);
                }
            }, 4000);
        }

        sock.ev.on('messages.upsert', async ({ messages, type }) => {
            try {
                if (type && type !== 'notify') return;
                if (!Array.isArray(messages) || messages.length === 0) return;

                for (const mek of messages) {
                    if (!mek || !mek.message) continue;
                    if (mek.key?.remoteJid === 'status@broadcast') continue;

                    const msgId = mek.key?.id;
                    if (isDuplicateMessage(msgId)) continue;

                    const msgTimestamp = Number(mek.messageTimestamp || 0);
                    if (msgTimestamp > 0) {
                        const ageSec = Math.floor(Date.now() / 1000) - msgTimestamp;
                        if (ageSec > 60) continue;
                    }

                    const m = smsg(sock, mek, store);
                    if (!m) continue;

                    const isCreator = Boolean(mek.key?.fromMe || Identity.isCreatorSender({
                        sender: m.sender,
                        sock,
                        ownerList: global.owner || []
                    }));

                    if (!sock.public && !mek.key.fromMe && !isCreator) continue;
                    if (msgId && msgId.startsWith('BAE5') && msgId.length === 16) continue;
                    if (msgId && msgId.startsWith('Stenly')) continue;

                    require("./sena")(sock, m, { messages, type }, store);
                }
            } catch (e) {
                console.error("[UPSERT ERROR]:", e);
            }
        });

        try {
            const savedMode = JSON.parse(require('fs').readFileSync('./lib/database/bot_mode.json', 'utf8'));
            sock.public = savedMode.public !== false;
        } catch (_) {
            sock.public = true;
        }

        sock.ev.on('connection.update', async ({ connection, lastDisconnect }) => {
            if (activeSock !== sock) return;

            if (connection === 'open') {
                connectionOpen = true;
                lastConnectionStateAt = Date.now();
                reconnectAttempts = 0;
                if (reconnectTimer) {
                    clearTimeout(reconnectTimer);
                    reconnectTimer = null;
                }
                console.log(chalk.green("==> BOT BERHASIL TERHUBUNG KE WHATSAPP! <=="));
                try {
                    require('./sena');
                } catch (e) {
                    console.error("Gagal load sena:", e);
                }
                try {
                    const { startScheduleWatcher } = require('./lib/group_manager');
                    startScheduleWatcher(sock);
                } catch (_) {}
                if (process.env.PAIR_ONLY === '1') {
                    setTimeout(() => {
                        console.log(chalk.green('Pairing selesai. Sesi tersimpan; keluar dari mode pairing.'));
                        try { sock.end(undefined); } catch (_) {}
                        process.exit(0);
                    }, 2000);
                }
            }

            if (connection === 'close') {
                connectionOpen = false;
                lastConnectionStateAt = Date.now();
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const reasonMsg = lastDisconnect?.error?.message || lastDisconnect?.error || 'unknown';
                console.log(chalk.yellow(`Koneksi terputus (code: ${statusCode ?? 'n/a'}):`), reasonMsg);

                if (statusCode === DisconnectReason.loggedOut) {
                    console.error(chalk.red("Sesi logged out (401). Sesi dipindah ke backup; proses keluar agar pairing ulang otomatis diminta saat start."));
                    try { sock.ev.removeAllListeners('creds.update'); } catch (_) {}
                    cleanupSocket(sock);
                    if (activeSock === sock) activeSock = null;
                    quarantineSession('loggedout');
                    setTimeout(() => process.exit(1), 300);
                    return;
                }

                if (statusCode === DisconnectReason.connectionReplaced) {
                    console.error(chalk.red("Koneksi digantikan sesi lain (440). Menghentikan proses untuk mencegah konflik."));
                    process.exit(1);
                }

                const delayMs = statusCode === DisconnectReason.restartRequired
                    ? 1000
                    : Math.min(3000 * Math.pow(1.5, reconnectAttempts), 30000);
                reconnectAttempts += 1;
                scheduleReconnect(delayMs);
            }
        });

        sock.ev.on('creds.update', saveCreds);
    } catch (err) {
        console.error(chalk.red("Error di connectToWhatsApp:"), err);
        const delayMs = Math.min(3000 * Math.pow(1.5, reconnectAttempts), 30000);
        reconnectAttempts += 1;
        scheduleReconnect(delayMs);
    } finally {
        isConnecting = false;
    }
}

function gracefulShutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(chalk.yellow(`\nMenerima ${signal}, menutup koneksi WhatsApp dengan bersih...`));
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
    cleanupSocket(activeSock);
    try {
        global.__waControlServer?.close();
    } catch (_) {}
    try {
        rl.close();
    } catch (_) {}
    process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

startConnectionWatchdog();
connectToWhatsApp();
