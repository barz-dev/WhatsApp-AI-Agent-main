
const fs = require('fs');
const path = require('path');
const { generateWAMessageFromContent } = require('llamabaileys');

const DATABASE = path.join(process.cwd(), 'lib/database/antiforward.json');
const NEWSLETTER_FIELD = 'forwardedNewsletterMessageInfo';

function findNewsletterMetadata(value, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 20) return false;
    if (Object.prototype.hasOwnProperty.call(value, NEWSLETTER_FIELD) && value[NEWSLETTER_FIELD]) return true;
    return Object.values(value).some(child => findNewsletterMetadata(child, depth + 1));
}

function findNewsletterInfo(value, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 20) return null;
    if (value[NEWSLETTER_FIELD] && typeof value[NEWSLETTER_FIELD] === 'object') return value[NEWSLETTER_FIELD];
    for (const child of Object.values(value)) {
        const hit = findNewsletterInfo(child, depth + 1);
        if (hit) return hit;
    }
    return null;
}

function isNewsletterForward(message) {
    return findNewsletterMetadata(message);
}

function extractNewsletterJid(message) {
    const info = findNewsletterInfo(message);
    return (info && typeof info.newsletterJid === 'string') ? info.newsletterJid : '';
}

const TEXT_FIELDS = ['conversation', 'caption', 'text', 'description', 'title', 'fileName', 'selectedDisplayText', 'selectedId', 'selectedButtonId'];

function extractMessageText(message, depth = 0) {
    const parts = [];
    const seen = new Set();
    const walk = (value, d) => {
        if (!value || typeof value !== 'object' || d > 12 || seen.has(value)) return;
        seen.add(value);
        for (const [key, val] of Object.entries(value)) {
            if (key === 'quotedMessage') continue;
            if (key === NEWSLETTER_FIELD && val && typeof val === 'object') {
                if (typeof val.newsletterName === 'string') parts.push(val.newsletterName);
                if (typeof val.name === 'string') parts.push(val.name);
                continue;
            }
            if (typeof val === 'string') {
                if (TEXT_FIELDS.includes(key) && val.trim()) parts.push(val);
            } else if (val && typeof val === 'object') {
                walk(val, d + 1);
            }
        }
    };
    walk(message, depth);
    return parts.join('\n');
}

// Detektor promosi jualan untuk mode salesGuard (`/antiforward jualan on`).
// Pendekatan kategori: satu kata/kategori saja (mis. berita menyebut "harga")
// tidak cukup untuk menghapus; yang dihapus adalah forward yang memuat
// kombinasi sinyal jualan (harga + CTA, harga + promo, CTA + kata menjual,
// atau >= 3 kategori sekaligus).
const PROMO_PATTERNS = {
    price: /(rp\.?\s*[-–—]?\s*\d|idr\s*\d|harga\b|\bprice\b|mulai\s+(dari|rp|idr)|[$€]\s*\d)/i,
    cta: /(minat\??|chat\s+admin|hubungi\s+admin|order\s+(sekarang|disini|di\s*sini|via)|pesan\s+sekarang|beli\s+sekarang|klik\s+(link|bio)|checkout|gas\s+order|open\s+(pre[-\s]?)?order|fast\s*respon)/i,
    promo: /(\bpromo\b|diskon|discount|flash\s*sale|\bsale\b|cashback|gratis\s+ongkir|buy\s*1\s*get\s*1|potongan\s*harga)/i,
    selling: /(jualan|\bjual\b|dijual|menjual|\bsell\b|for\s+sale|ready\s+stok|stok\s+(ready|terbatas)|open\s+reseller|\breseller\b)/i,
    commerce: /(wa\.me\/|api\.whatsapp\.com\/send|t\.me\/|linktr\.ee|shopee\.|tokopedia|bukalapak|blibli|tele\s*:|\bwa\s*:|\+?62\s*8\d{2}[\s-]*\d{3,4}[\s-]*\d{3,4}|08\d{7,12})/i
};

function detectSalesPromo(text) {
    const t = String(text || '');
    if (!t.trim()) return { isPromo: false, categories: [], multiplePrices: false };
    const categories = Object.entries(PROMO_PATTERNS)
        .filter(([, re]) => re.test(t))
        .map(([key]) => key);
    const hasPrice = categories.includes('price');
    const hasCta = categories.includes('cta');
    const hasPromo = categories.includes('promo');
    const hasSelling = categories.includes('selling');
    const multiplePrices = (t.match(/rp\.?\s*[-–—]?\s*\d/gi) || []).length >= 2;
    const isPromo = (hasPrice && hasCta) || (hasPrice && hasPromo) || (hasCta && hasSelling) || categories.length >= 3 || (multiplePrices && hasCta);
    return { isPromo, categories, multiplePrices };
}

function readState() {
    try {
        const data = JSON.parse(fs.readFileSync(DATABASE, 'utf8'));
        return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch (_) {
        return {};
    }
}

function writeState(state) {
    fs.mkdirSync(path.dirname(DATABASE), { recursive: true });
    fs.writeFileSync(DATABASE, JSON.stringify(state, null, 2));
}

function isFullEnabled(state, chat) {
    return state?.[chat]?.enabled === true || state?.groups?.[chat]?.enabled === true;
}

function isSalesGuardOn(state, chat) {
    return state?.[chat]?.salesGuard === true || state?.groups?.[chat]?.salesGuard === true;
}

// Gabung patch ke entry grup tanpa menghapus field lain (salesGuard/enabled),
// lalu cerminkan juga ke state.groups[chat] agar terbaca store schema-3.
function saveGroupState(state, chat, patch) {
    const prevGroups = (state.groups && typeof state.groups === 'object' && state.groups[chat] && typeof state.groups[chat] === 'object')
        ? state.groups[chat] : {};
    const prevLegacy = (state[chat] && typeof state[chat] === 'object') ? state[chat] : {};
    const next = { ...prevGroups, ...prevLegacy, ...patch, updatedAt: new Date().toISOString() };
    state[chat] = next;
    if (!state.groups || typeof state.groups !== 'object' || Array.isArray(state.groups)) state.groups = {};
    state.groups[chat] = { ...next };
    writeState(state);
    return next;
}

function isExempt(m) {
    try {
        const Store = require('../../lib/antiforward_store');
        const state = Store.readState();
        const result = Store.checkExempt(state, m.chat, {
            senderJid: m.sender || m.key?.participant || '',
            senderLid: m.senderLid || m.key?.participantAlt || '',
            newsletterJid: extractNewsletterJid(m.message)
        });
        return result.exempt === true;
    } catch (_) {
        return false;
    }
}

async function menuReply(context, title, lines) {
    const { sock, m, botName, thumb } = context;
    const prefix = context.prefix || '/';
    const message = generateWAMessageFromContent(m.chat, {
        buttonsMessage: {
            buttons: [
                { buttonId: `${prefix}antiforward on`, buttonText: { displayText: 'On' }, type: 1 },
                { buttonId: `${prefix}antiforward off`, buttonText: { displayText: 'Off' }, type: 1 }
            ],
            locationMessage: {
                degreesLatitude: 0,
                degreesLongitude: 0,
                name: botName || 'WhatsApp Bot',
                address: global.namaown || 'WhatsApp Bot',
                jpegThumbnail: thumb ? thumb.toString('base64') : ''
            },
            contentText: `「 ${botName || 'WhatsApp Bot'} 」`,
            footerText: `「 ${title} 」\n${lines.join('\n')}\n\n_*Tekan tombol di bawah untuk mengatur fitur*_`,
            headerType: 6
        }
    }, { userJid: m.chat, upload: sock.waUploadToServer });
    return sock.relayMessage(m.chat, message.message, { messageId: message.key.id });
}

module.exports = {
    name: 'antiforward',
    category: 'grup',
    command: ['antiforward'],
    owner: true,
    group: true,
    description: 'Hapus otomatis pesan forward dari Saluran WhatsApp (mode full, atau mode jualan: hanya forward berisi promosi jualan)',
    isNewsletterForward,
    detectSalesPromo,
    extractMessageText,
    PROMO_PATTERNS,
    before: async context => {
        const { isGroup, isBotAdmins, m } = context;
        if (!isGroup || !isBotAdmins || !isNewsletterForward(m.message)) return false;

        const state = readState();
        const fullEnabled = isFullEnabled(state, m.chat);
        const salesGuardOn = isSalesGuardOn(state, m.chat);
        if (!fullEnabled && !salesGuardOn) return false;
        if (isExempt(m)) return false;

        let shouldDelete = fullEnabled;
        if (!fullEnabled && salesGuardOn) {
            shouldDelete = detectSalesPromo(extractMessageText(m.message)).isPromo;
        }
        if (!shouldDelete) return false;

        try {
            await context.sock.sendMessage(m.chat, { delete: m.key });
        } catch (error) {
            console.error(`[ANTIFORWARD] Gagal menghapus pesan: ${error.message}`);
        }
        return true;
    },
    run: async context => {
        const { args, isGroup, isBotAdmins, m, prefix } = context;
        if (!isGroup) return menuReply(context, 'Anti-forward Saluran', ['> Status : *Command ini hanya bisa dipakai di grup*']);

        const action = String(args[0] || '').toLowerCase();

        if (action === 'jualan') {
            const sub = String(args[1] || '').toLowerCase();
            const salesOn = isSalesGuardOn(readState(), m.chat);
            if (!['on', 'off'].includes(sub)) {
                return menuReply(context, 'Anti-forward Jualan', [
                    `> Mode jualan : *${salesOn ? 'Aktif' : 'Nonaktif'}*`,
                    '> Forward dari Saluran yang terdeteksi promosi jualan (harga, CTA order/chat admin, diskon, link jualan) akan dihapus',
                    '> Forward sharing biasa tetap dibiarkan',
                    `> Contoh : *${prefix}antiforward jualan on*`,
                    `> Contoh : *${prefix}antiforward jualan off*`
                ]);
            }
            if (sub === 'on' && !isBotAdmins) {
                return menuReply(context, 'Anti-forward Jualan', [
                    '> Status : *Gagal diaktifkan*',
                    '> Bot bukan admin di grup ini',
                    '> Jadikan bot admin terlebih dahulu'
                ]);
            }
            saveGroupState(readState(), m.chat, { salesGuard: sub === 'on' });
            return menuReply(context, 'Anti-forward Jualan', [
                `> Grup : *${context.groupName || m.chat}*`,
                `> Mode jualan : *${sub === 'on' ? 'Aktif' : 'Nonaktif'}*`,
                sub === 'on'
                    ? '> Forward Saluran berisi kata promosi jualan akan dihapus otomatis'
                    : '> Forward Saluran promosi jualan akan dibiarkan',
                '> Forward sharing biasa tetap diizinkan',
                `> Mode full antiforward : *${isFullEnabled(readState(), m.chat) ? 'Aktif' : 'Nonaktif'}*`
            ]);
        }

        if (!['on', 'off'].includes(action)) {
            const state = readState();
            const enabled = isFullEnabled(state, m.chat);
            const salesOn = isSalesGuardOn(state, m.chat);
            return menuReply(context, 'Anti-forward Saluran', [
                `> Status full : *${enabled ? 'Aktif' : 'Nonaktif'}*`,
                `> Status jualan : *${salesOn ? 'Aktif' : 'Nonaktif'}*`,
                `> Contoh : *${prefix}antiforward on*`,
                `> Contoh : *${prefix}antiforward off*`,
                `> Contoh : *${prefix}antiforward jualan on*`,
                `> Contoh : *${prefix}antiforward jualan off*`
            ]);
        }
        if (action === 'on' && !isBotAdmins) {
            return menuReply(context, 'Anti-forward Saluran', [
                '> Status : *Gagal diaktifkan*',
                '> Bot bukan admin di grup ini',
                '> Jadikan bot admin terlebih dahulu'
            ]);
        }

        saveGroupState(readState(), m.chat, { enabled: action === 'on' });
        return menuReply(context, 'Anti-forward Saluran', [
            `> Grup : *${context.groupName || m.chat}*`,
            `> Status full : *${action === 'on' ? 'Aktif' : 'Nonaktif'}*`,
            `> Forward dari Saluran akan ${action === 'on' ? 'dihapus otomatis' : 'dibiarkan'}`,
            `> Mode jualan : *${isSalesGuardOn(readState(), m.chat) ? 'Aktif' : 'Nonaktif'}*`,
            '> Forward biasa tetap diizinkan'
        ]);
    }
};
