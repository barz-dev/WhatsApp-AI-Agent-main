const fs = require('fs');
const path = require('path');
const MediaInputHelper = require('./MediaInputHelper');
const LocationHelper = require('./LocationHelper');

function cleanDigits(v) {
    return String(v || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
}

function getBotIds(botNumber, sock) {
    let botDigits = cleanDigits(botNumber || sock?.user?.id || '');
    let botLidDigits = cleanDigits(sock?.user?.lid || '');

    if (!botDigits || !botLidDigits) {
        try {
            const creds = JSON.parse(fs.readFileSync(path.join(__dirname, '../../session/creds.json'), 'utf8'));
            if (!botDigits && creds?.me?.id) botDigits = cleanDigits(creds.me.id);
            if (!botLidDigits && creds?.me?.lid) botLidDigits = cleanDigits(creds.me.lid);
        } catch (_) {}
    }

    return { botDigits, botLidDigits };
}

function cleanUserQuery(text, botNumber, sock) {
    let q = String(text || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
    const { botDigits, botLidDigits } = getBotIds(botNumber, sock);

    if (botDigits) {
        q = q.replace(new RegExp(`@${botDigits}\\b`, 'g'), '');
    }
    if (botLidDigits) {
        q = q.replace(new RegExp(`@${botLidDigits}\\b`, 'g'), '');
    }

    q = q.replace(/@llama\s*ly['’]s\s*\|\s*assistant/gi, '');
    q = q.replace(/@(llama|noppo)\b/gi, '');
    q = q.replace(/\b(noppo|llama)\b/gi, '');
    q = q.replace(/\s+/g, ' ').trim();
    return q || 'Halo!';
}

async function resolveMentionedDetails(context) {
    const { m, sock, botNumber } = context;
    const { botDigits, botLidDigits } = getBotIds(botNumber, sock);

    const rawMentioned = [
        ...(Array.isArray(m?.mentionedJid) ? m.mentionedJid : []),
        ...(Array.isArray(m?.msg?.contextInfo?.mentionedJid) ? m.msg.contextInfo.mentionedJid : []),
        ...(Array.isArray(m?.message?.extendedTextMessage?.contextInfo?.mentionedJid) ? m.message.extendedTextMessage.contextInfo.mentionedJid : [])
    ];

    const filtered = rawMentioned.filter(j => {
        const d = cleanDigits(j);
        return d && d !== botDigits && d !== botLidDigits;
    });

    const results = [];
    let groupMeta = context.groupMetadata || null;
    if (!groupMeta && context.isGroup && sock && m?.chat) {
        try {
            groupMeta = await sock.groupMetadata(m.chat).catch(() => null);
        } catch (_) {}
    }

    for (const jid of filtered) {
        let userJid = jid;
        let phoneDigits = cleanDigits(jid);
        let name = '';

        if (jid.endsWith('@lid') && sock?.signalRepository?.lidMapping?.getPNForLID) {
            try {
                const mapped = await sock.signalRepository.lidMapping.getPNForLID(jid);
                if (mapped) {
                    userJid = mapped;
                    phoneDigits = cleanDigits(mapped);
                }
            } catch (_) {}
        }

        if (groupMeta?.participants) {
            const p = groupMeta.participants.find(item =>
                (phoneDigits && cleanDigits(item.phoneNumber || item.id) === phoneDigits) ||
                item.id === jid
            );
            if (p) {
                name = p.name || p.notify || '';
                if (!phoneDigits && p.phoneNumber) phoneDigits = cleanDigits(p.phoneNumber);
            }
        }

        if (!name && context.store?.contacts) {
            const c = context.store.contacts[userJid] || context.store.contacts[jid];
            name = c?.name || c?.notify || c?.verifiedName || '';
        }

        results.push({
            jid: userJid,
            phoneDigits: phoneDigits || cleanDigits(userJid),
            name: name || 'Pengguna WhatsApp'
        });
    }

    const rawText = String(context.body || context.budy || context.text || context.m?.text || '')
        .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
    const textMentions = Array.from(rawText.matchAll(/@([^\s,]+)/g), match => match[1]);

    if (textMentions.length > 0 && groupMeta?.participants) {
        for (const tm of textMentions) {
            const cleanHandle = tm.replace(/^[@~]+/, '').toLowerCase();
            if (!cleanHandle || cleanHandle === 'llama' || cleanHandle === 'noppo') continue;
            if (cleanDigits(cleanHandle) === botDigits || cleanDigits(cleanHandle) === botLidDigits) continue;

            const alreadyFound = results.some(r =>
                cleanDigits(r.phoneDigits) === cleanDigits(cleanHandle) ||
                (r.name && r.name.toLowerCase() === cleanHandle)
            );
            if (alreadyFound) continue;

            const p = groupMeta.participants.find(item => {
                const pName = String(item.name || item.notify || '').toLowerCase();
                const pDigits = cleanDigits(item.phoneNumber || item.id);
                return pName === cleanHandle || pDigits === cleanDigits(cleanHandle);
            });

            if (p) {
                const pDigits = cleanDigits(p.phoneNumber || p.id);
                const pJid = p.id?.includes('@') ? p.id : `${pDigits}@s.whatsapp.net`;
                results.push({
                    jid: pJid,
                    phoneDigits: pDigits,
                    name: p.name || p.notify || 'Pengguna WhatsApp'
                });
            }
        }
    }

    return results;
}

function extractQuotedText(quoted) {
    if (!quoted) return '';
    if (typeof quoted === 'string') return quoted.trim();

    if (typeof quoted.text === 'string' && quoted.text.trim()) return quoted.text.trim();
    if (typeof quoted.caption === 'string' && quoted.caption.trim()) return quoted.caption.trim();
    if (typeof quoted.conversation === 'string' && quoted.conversation.trim()) return quoted.conversation.trim();

    const message = quoted.message || quoted.msg || quoted;
    if (typeof message === 'string') return message.trim();

    const content = message?.ephemeralMessage?.message
        || message?.viewOnceMessage?.message
        || message?.viewOnceMessageV2?.message
        || message?.documentWithCaptionMessage?.message
        || message;
    if (typeof content === 'string') return content.trim();

    const text = content?.conversation
        || content?.extendedTextMessage?.text
        || content?.imageMessage?.caption
        || content?.videoMessage?.caption
        || content?.documentMessage?.caption
        || content?.message?.conversation
        || content?.message?.extendedTextMessage?.text
        || content?.message?.imageMessage?.caption
        || content?.message?.videoMessage?.caption
        || content?.message?.documentMessage?.caption
        || '';
    return typeof text === 'string' ? text.trim() : '';
}

async function resolveQuotedDetails(context) {
    const { m, sock, botNumber } = context;
    const contextInfo = m?.msg?.contextInfo
        || m?.message?.extendedTextMessage?.contextInfo
        || m?.message?.contextInfo
        || {};

    const hasQuoted = Boolean(m?.quoted || contextInfo.quotedMessage);
    if (!hasQuoted) return null;

    const quotedMsg = m.quoted || {};
    const rawQuotedMessage = contextInfo.quotedMessage;

    let quotedText = extractQuotedText(quotedMsg);
    if (!quotedText && rawQuotedMessage) {
        quotedText = extractQuotedText(rawQuotedMessage);
    }

    if (!quotedText && context.store && contextInfo.stanzaId) {
        try {
            const storedMsg = await context.store.loadMessage(m.chat, contextInfo.stanzaId);
            if (storedMsg) {
                quotedText = extractQuotedText(storedMsg.message || storedMsg);
            }
        } catch (_) {}
    }

    if (!quotedText) {
        const quotedMedia = MediaInputHelper.detectMediaNode(rawQuotedMessage || quotedMsg);
        if (quotedMedia) quotedText = `[media ${quotedMedia.type} tanpa caption]`;
    }
    if (!quotedText) return null;

    let senderJid = quotedMsg.sender
        || quotedMsg.key?.participant
        || contextInfo.participant
        || (!context.isGroup ? m.chat : '')
        || '';

    const { botDigits, botLidDigits } = getBotIds(botNumber, sock);

    let phoneDigits = '';
    let senderName = '';

    const isSenderBot = Boolean(
        quotedMsg.key?.fromMe ||
        (botDigits && cleanDigits(senderJid) === botDigits) ||
        (botLidDigits && cleanDigits(senderJid) === botLidDigits)
    );

    if (isSenderBot) {
        senderName = 'Sena Byte (Bot)';
        phoneDigits = botDigits || '6285804261368';
    } else {
        if (senderJid && senderJid.endsWith('@lid')) {
            const lidDigits = cleanDigits(senderJid);
            try {
                const revFile = `./session/lid-mapping-${lidDigits}_reverse.json`;
                if (fs.existsSync(revFile)) {
                    const pn = JSON.parse(fs.readFileSync(revFile, 'utf8'));
                    if (pn) senderJid = `${pn}@s.whatsapp.net`;
                } else if (sock?.signalRepository?.lidMapping?.getPNForLID) {
                    const mappedPn = await sock.signalRepository.lidMapping.getPNForLID(senderJid);
                    if (mappedPn) senderJid = mappedPn;
                }
            } catch (_) {}
        }

        phoneDigits = cleanDigits(senderJid);

        const isOwnerSender = phoneDigits === '6285199430173'
            || (Array.isArray(global.owner) && global.owner.some(o => cleanDigits(o) === phoneDigits));

        if (isOwnerSender) {
            senderName = 'barz (Owner)';
        } else {
            let foundName = '';

            if (context.isGroup) {
                try {
                    const groupMeta = context.groupMetadata || (sock ? await sock.groupMetadata(m.chat).catch(() => null) : null);
                    if (groupMeta?.participants) {
                        const p = groupMeta.participants.find(item =>
                            (phoneDigits && cleanDigits(item.id) === phoneDigits) ||
                            (phoneDigits && cleanDigits(item.phoneNumber) === phoneDigits) ||
                            item.id === senderJid
                        );
                        if (p) {
                            foundName = p.name || p.notify || '';
                            if (!phoneDigits && p.phoneNumber) phoneDigits = cleanDigits(p.phoneNumber);
                        }
                    }
                } catch (_) {}
            }

            if (!foundName && context.store?.contacts) {
                const c = context.store.contacts[senderJid] || (phoneDigits && context.store.contacts[`${phoneDigits}@s.whatsapp.net`]);
                foundName = c?.name || c?.notify || c?.verifiedName || '';
            }

            senderName = foundName || (phoneDigits ? `Pengguna (+${phoneDigits})` : 'Pengguna WhatsApp');
        }
    }

    const phoneNumber = phoneDigits ? `+${phoneDigits}` : 'Nomor tidak diketahui';

    return {
        senderJid,
        senderName,
        phoneNumber,
        text: quotedText
    };
}

async function buildEnrichedPrompt(context, userRole) {
    const { m } = context;
    const rawQuery = context.body || context.budy || context.text || context.m?.text || '';
    const allItems = await MediaInputHelper.extractFromContext(context);
    const locationItems = allItems.filter(item => item.type === 'location');
    const mediaItems = allItems.filter(item => item.type !== 'location');

    let userQuery = '';
    if (String(rawQuery).trim()) {
        userQuery = cleanUserQuery(rawQuery, context.botNumber, context.sock);
    } else if (locationItems.length > 0) {
        userQuery = 'User membagikan lokasi. Jelaskan tempat ini (nama dan alamat bila tersedia), berikan koordinat serta tautan peta, lalu tanyakan apakah perlu bantuan lain terkait lokasi tersebut.';
    } else if (mediaItems.length > 0) {
        const firstType = mediaItems[0].type;
        if (firstType === 'image') userQuery = 'Tolong lihat, baca (OCR jika ada teks), dan jelaskan gambar terlampir ini.';
        else if (firstType === 'audio') userQuery = 'Tolong tanggapi isi voice note / audio terlampir ini.';
        else userQuery = 'Tolong baca dan jelaskan isi dokumen terlampir ini.';
    }
    if (!userQuery) return null;

    const pushName = m.pushName || context.pushname || (userRole === 'OWNER' ? 'barz' : 'Pengguna');

    const mentionedUsers = await resolveMentionedDetails(context);
    let mentionedBlock = '';
    if (mentionedUsers.length > 0) {
        mentionedBlock = `[Target Pengguna yang Di-tag / Di-mention di Pesan Ini]\n` +
            mentionedUsers.map(u => `- Target: ${u.name} (Nomor: ${u.phoneDigits}, JID: ${u.jid})`).join('\n') + '\n\n';
    }

    let mediaBlock = '';
    if (mediaItems.length > 0) {
        const mediaLines = mediaItems.map((item, idx) => {
            if (item.error) {
                return `- Lampiran #${idx + 1} (${item.source}, ${item.type}): Gagal diproses (${item.error})`;
            }
            const parts = [
                `- Lampiran #${idx + 1} (Sumber: ${item.source}, Tipe: ${item.type}, MIME: ${item.mimetype})`,
                `  Path Lokal: ${item.localPath}`
            ];
            if (item.fileName) parts.push(`  Nama File: ${item.fileName}`);
            if (item.type === 'image') {
                parts.push('  Catatan: Gunakan vision/OCR (atau tool view_file pada Path Lokal) untuk membaca isi gambar ini.');
            } else if (item.type === 'audio') {
                if (item.transcript) {
                    parts.push(`  Transkrip Audio (STT Lokal): "${item.transcript}"`);
                } else if (item.transcriptError) {
                    parts.push(`  Transkrip Gagal: ${item.transcriptError}`);
                }
            } else if (item.type === 'document') {
                if (item.textPreview) {
                    parts.push(`  Isi Dokumen:\n\`\`\`\n${item.textPreview}\n\`\`\``);
                } else {
                    parts.push('  Catatan: Baca dokumen ini menggunakan tool file/view_file pada Path Lokal.');
                }
            }
            return parts.join('\n');
        });
        mediaBlock = `[Lampiran Media]\n${mediaLines.join('\n')}\n\n`;
    }

    let locationBlock = '';
    if (locationItems.length > 0) {
        const blocks = locationItems.map((item, idx) => {
            const head = `Lokasi #${idx + 1} (Sumber: ${item.source})`;
            return `${head}\n${LocationHelper.formatLocationBlock(item)}`;
        });
        locationBlock = `[Lokasi Dibagikan]\n${blocks.join('\n\n')}\n\n`;
    }

    const quotedDetails = await resolveQuotedDetails(context);
    let promptQuery = userQuery;
    if (quotedDetails && quotedDetails.text) {
        promptQuery = `[Konteks Pesan yang Dibalas/Di-reply oleh ${pushName}]
- Pengirim Pesan Asli: ${quotedDetails.senderName} (${quotedDetails.phoneNumber})
- Isi Pesan yang Di-reply: "${quotedDetails.text}"

[Pesan / Pertanyaan dari ${pushName}]
${userQuery}`;
    }

    if (mediaBlock) {
        promptQuery = mediaBlock + promptQuery;
    }
    if (mentionedBlock) {
        promptQuery = mentionedBlock + promptQuery;
    }
    if (locationBlock) {
        promptQuery = locationBlock + promptQuery;
    }

    const chatJid = m.chat || context.from || '';
    const isGroup = chatJid.endsWith('@g.us');
    const chatLabel = isGroup ? `Group: ${context.groupName || m.groupName || 'WhatsApp Group'}` : 'Direct Message';

    const runtimeContext = userRole === 'OWNER'
        ? `[Sender: barz | Access: Verified Owner | Current Chat: ${chatJid} (${chatLabel})]`
        : userRole === 'DELEGATE'
            ? `[Sender: ${pushName} | Access: Group Delegate (Tangan Kanan by Owner) | Current Chat: ${chatJid} (${chatLabel})]`
            : `[Sender: ${pushName} | Access: Regular User | Current Chat: ${chatJid} (${chatLabel})]`;

    return {
        userQuery,
        pushName,
        promptQuery,
        runtimeContext,
        fullPrompt: `${runtimeContext}\n${promptQuery}`,
        mediaItems,
        locationItems
    };
}

module.exports = {
    cleanDigits,
    getBotIds,
    cleanUserQuery,
    resolveMentionedDetails,
    extractQuotedText,
    resolveQuotedDetails,
    buildEnrichedPrompt
};
