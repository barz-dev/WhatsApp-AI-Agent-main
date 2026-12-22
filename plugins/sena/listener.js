// Pastikan cache modul internal llama-agent dibersihkan saat plugin di-reload
for (const k of Object.keys(require.cache)) {
    if (k.includes('/llama-agent/')) {
        delete require.cache[k];
    }
}

const ConfigManager = require('../../llama-agent/config/ConfigManager');
const RoleManager = require('../../llama-agent/permissions/RoleManager');
const OpencodeEngine = require('../../llama-agent/engine/OpencodeEngine');
const OpencodeWizard = require('../../llama-agent/opencode/OpencodeWizard');
const MediaInputHelper = require('../../llama-agent/utils/MediaInputHelper');

const activeChats = new Set();
const processedMessageIds = new Map();
const MAX_PROCESSED_IDS = 2000;
const MEDIA_BUFFER_TTL_MS = 15000;
const ALBUM_COLLECT_MS = 2000;

if (!global.__llamaMediaBuffer) {
    global.__llamaMediaBuffer = new Map();
}
if (!global.__llamaCollectingAlbums) {
    global.__llamaCollectingAlbums = new Set();
}
const mediaBuffer = global.__llamaMediaBuffer;
const collectingAlbums = global.__llamaCollectingAlbums;

function pushMediaBuffer(chatJid, senderJid, msg) {
    const key = `${chatJid}::${senderJid}`;
    const now = Date.now();
    const prev = (mediaBuffer.get(key) || []).filter(entry => now - entry.ts <= MEDIA_BUFFER_TTL_MS);
    const msgId = msg?.key?.id || msg?.id;
    if (!msgId || !prev.some(e => (e.msg?.key?.id || e.msg?.id) === msgId)) {
        prev.push({ msg, ts: now });
    }
    mediaBuffer.set(key, prev.slice(-10));
}

function consumeMediaBuffer(chatJid, senderJid) {
    const key = `${chatJid}::${senderJid}`;
    const now = Date.now();
    const list = (mediaBuffer.get(key) || []).filter(entry => now - entry.ts <= MEDIA_BUFFER_TTL_MS);
    mediaBuffer.delete(key);
    return list.map(entry => entry.msg);
}

function isDuplicate(msgId) {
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

/**
 * Normalisasi dan verifikasi apakah sebuah JID adalah milik bot (Phone Number atau LID)
 */
function isBotJid(jid, sock, botNumber) {
    if (!jid) return false;
    const cleanDigits = (val) => String(val || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const incomingDigits = cleanDigits(jid);
    if (!incomingDigits) return false;

    const botPnDigits = cleanDigits(botNumber || sock?.user?.id || '');
    if (botPnDigits && incomingDigits === botPnDigits) return true;

    const botLidDigits = cleanDigits(sock?.user?.lid || '');
    if (botLidDigits && incomingDigits === botLidDigits) return true;

    return false;
}

module.exports = {
    name: "llama-listener",
    category: "sena",
    description: "Interceptor dan trigger otomatis AI Agent Sena Byte (Reply, Mention, Nama)",
    before: async (context) => {
        const { m, sock, sender, botNumber } = context;

        // 1. MUTLAK: Jangan proses pesan dari bot sendiri (anti-loop)
        if (m?.key?.fromMe) {
            return false;
        }

        // 1b. Deduplikasi pesan & cegah replay pesan usang (> 60 detik)
        const msgId = m?.key?.id || m?.id;
        if (isDuplicate(msgId)) {
            return false;
        }

        const msgTimestamp = Number(m?.messageTimestamp || 0);
        if (msgTimestamp > 0) {
            const ageSec = Math.floor(Date.now() / 1000) - msgTimestamp;
            if (ageSec > 60) {
                return false;
            }
        }

        const rawBody = String(context.body || context.text || context.budy || '').trim();
        const hasMedia = MediaInputHelper.hasAnyMedia(m);
        const hasLocation = MediaInputHelper.hasAnyLocation(m);
        if (!rawBody && !hasMedia && !hasLocation) {
            return false;
        }

        // 2. Abaikan pesan output internal sistem Sena Byte atau Tool
        if (
            rawBody.startsWith('[SENA') ||
            rawBody.startsWith('[TOOL') ||
            rawBody.includes('[GUARDRAIL]') ||
            rawBody.includes('Sena Byte Sedang Berpikir') ||
            rawBody.includes('Sena Byte was thinking of the best solution') ||
            rawBody.startsWith('*Running ') ||
            rawBody.startsWith('Running ') ||
            rawBody.startsWith('*Success ') ||
            rawBody.startsWith('Success ') ||
            rawBody.startsWith('Menjalankan ') ||
            rawBody.startsWith('Selesai ')
        ) {
            return false;
        }

        // 3. Prioritas: Wizard Add Model OpenCode
        if (OpencodeWizard.hasActiveWizard(sender)) {
            const ocWizardReply = await OpencodeWizard.handleStep(sender, rawBody, OpencodeEngine.client);
            if (ocWizardReply) {
                await context.reply(ocWizardReply);
                return true;
            }
        }

        // 4. Abaikan jika pesan berupa command bot umum (prefix /, ., !, =>, $)
        const prefix = context.prefix || '/';
        if (
            rawBody.startsWith(prefix) ||
            rawBody.startsWith('.') ||
            rawBody.startsWith('!') ||
            rawBody.startsWith('=>') ||
            rawBody.startsWith('$')
        ) {
            return false;
        }

        // 5. Cek apakah AI Agent Sena Byte aktif secara global
        const settings = ConfigManager.getSettings();
        if (!settings.enabled) {
            return false;
        }

        // 5b. Abaikan chat yang masuk daftar ignore (hemat CPU)
        const ignoredChats = Array.isArray(settings.ignoredChats) ? settings.ignoredChats : [];
        if (ignoredChats.includes(m.chat)) {
            return false;
        }

        // 6. Cek mode respon (all vs own)
        const userRole = RoleManager.resolveRole(context);

        // 6a. Mode SELF: hanya Owner yang dilayani AI
        if (sock.public === false && userRole !== 'OWNER') {
            return false;
        }
        if (settings.responseMode === 'own' && userRole !== 'OWNER') {
            return false;
        }

        // 7. Evaluasi Trigger Pemanggilan Sena Byte:
        let isTriggered = false;

        // Trigger 0: pesan Owner selalu ditanggapi (bisa dimatikan via alwaysRespondOwner)
        if (settings.alwaysRespondOwner && userRole === 'OWNER') {
            isTriggered = true;
        }

        // Trigger 1: Me-reply pesan milik bot
        if (m?.quoted) {
            const quotedParticipants = [
                m.quoted.sender,
                m.quoted.key?.participant,
                m.msg?.contextInfo?.participant,
                m.message?.extendedTextMessage?.contextInfo?.participant
            ].filter(Boolean);

            if (m.quoted.key?.fromMe) {
                isTriggered = true;
            } else if (quotedParticipants.some(p => isBotJid(p, sock, botNumber))) {
                isTriggered = true;
            } else if (!context.isGroup) {
                // Di chat pribadi 1-on-1, jika user me-reply pesan lawan bicara (bot)
                const cleanDigits = (val) => String(val || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
                const userDigits = cleanDigits(sender);
                const quotedDigits = cleanDigits(m.quoted.sender || m.msg?.contextInfo?.participant || '');
                if (!quotedDigits || quotedDigits !== userDigits) {
                    isTriggered = true;
                }
            }
        }

        // Trigger 2: Men-tag / mention bot (baik via JID context maupun @nomor di teks)
        if (!isTriggered) {
            const mentioned = [
                ...(Array.isArray(m?.mentionedJid) ? m.mentionedJid : []),
                ...(Array.isArray(m?.msg?.contextInfo?.mentionedJid) ? m.msg.contextInfo.mentionedJid : []),
                ...(Array.isArray(m?.message?.extendedTextMessage?.contextInfo?.mentionedJid) ? m.message.extendedTextMessage.contextInfo.mentionedJid : [])
            ];

            if (mentioned.some(j => isBotJid(j, sock, botNumber))) {
                isTriggered = true;
            } else {
                const textMentions = (rawBody.match(/@(\d{5,20})/g) || []).map(v => v.slice(1));
                if (textMentions.some(digits => isBotJid(digits, sock, botNumber))) {
                    isTriggered = true;
                }
            }
        }

        // Trigger 3: Memanggil kata kunci "llama" (case-insensitive)
        if (!isTriggered) {
            if (/\b(llama|sena)\b/i.test(rawBody)) {
                isTriggered = true;
            }
        }

        // Jika tidak memenuhi trigger apapun, simpan jika berupa media (untuk album multi-gambar) lalu abaikan
        if (!isTriggered) {
            if (hasMedia && !rawBody) {
                pushMediaBuffer(m.chat, sender, m);
            }
            return false;
        }

        // 8. Concurrency Guard: Jika sedang dalam jendela koleksi album (2s), masukkan media ke buffer
        const albumKey = `${m.chat}::${sender}`;
        if (activeChats.has(m.chat)) {
            if (hasMedia && collectingAlbums.has(albumKey)) {
                pushMediaBuffer(m.chat, sender, m);
                return false;
            }
            console.log(`[SENA] Chat ${m.chat} sedang diproses. Mengabaikan pesan bertumpuk.`);
            return false;
        }

        // 9. Jalankan engine OpenCode
        activeChats.add(m.chat);
        try {
            if (hasMedia) {
                collectingAlbums.add(albumKey);
                try {
                    await new Promise(resolve => setTimeout(resolve, ALBUM_COLLECT_MS));
                } finally {
                    collectingAlbums.delete(albumKey);
                }
            }
            const extraMedia = consumeMediaBuffer(m.chat, sender);
            if (extraMedia.length > 0) {
                context.extraMediaMessages = extraMedia;
            }

            await OpencodeEngine.handleMessage(context);
            return true;
        } catch (err) {
            console.error('[SENA LISTENER ERROR]:', err);
            return false;
        } finally {
            activeChats.delete(m.chat);
        }
    }
};
