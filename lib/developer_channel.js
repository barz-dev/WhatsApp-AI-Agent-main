const fs = require('fs');
const path = require('path');

const DEFAULT_DEVELOPER_CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb8KMS32phHVPVQEXu1c';
const STATE_FILE = path.join(__dirname, 'database', 'developer_channel_follow.json');
let followAttemptedFor = '';

function extractChannelInviteCode(value) {
    const text = String(value || '').trim();
    const match = text.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i);
    if (match) return match[1];
    return /^[A-Za-z0-9_-]{10,}$/.test(text) ? text : '';
}

function findNewsletterJid(value, depth = 0) {
    if (!value || depth > 8) return '';
    if (typeof value === 'string') {
        return /^\d+@newsletter$/.test(value) ? value : '';
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            const found = findNewsletterJid(item, depth + 1);
            if (found) return found;
        }
        return '';
    }
    if (typeof value === 'object') {
        for (const key of ['id', 'jid', 'newsletterJid', 'newsletter_id']) {
            const found = findNewsletterJid(value[key], depth + 1);
            if (found) return found;
        }
        for (const item of Object.values(value)) {
            const found = findNewsletterJid(item, depth + 1);
            if (found) return found;
        }
    }
    return '';
}

function findChannelName(value, depth = 0) {
    if (!value || depth > 6 || typeof value !== 'object') return '';
    const name = value.name;
    if (typeof name === 'string' && name.trim()) return name.trim();
    if (name && typeof name.text === 'string' && name.text.trim()) return name.text.trim();
    for (const item of Object.values(value)) {
        const found = findChannelName(item, depth + 1);
        if (found) return found;
    }
    return '';
}

function readState() {
    try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
    catch (_) { return {}; }
}

function writeState(state) {
    try {
        fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
        fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    } catch (_) {}
}

async function autoFollowDeveloperChannel(sock, options = {}) {
    if (process.env.MIMO_AUTO_FOLLOW_DEVELOPER_CHANNEL === '0') {
        return { skipped: true, reason: 'disabled' };
    }
    if (!sock || typeof sock.newsletterMetadata !== 'function' || typeof sock.newsletterFollow !== 'function') {
        return { skipped: true, reason: 'newsletter-api-unavailable' };
    }

    const channelUrl = options.channelUrl || process.env.MIMO_DEVELOPER_CHANNEL_URL || DEFAULT_DEVELOPER_CHANNEL_URL;
    const inviteCode = extractChannelInviteCode(channelUrl);
    if (!inviteCode) return { skipped: true, reason: 'invalid-channel-url' };

    const botNumber = String(sock.user?.id || '').split('@')[0].split(':')[0].replace(/\D/g, '');
    const attemptKey = `${botNumber || 'unknown'}:${inviteCode}`;
    if (followAttemptedFor === attemptKey) return { skipped: true, reason: 'already-attempted-this-process' };
    followAttemptedFor = attemptKey;

    const state = readState();
    if (botNumber && state[botNumber]?.inviteCode === inviteCode && state[botNumber]?.channelJid) {
        return { skipped: true, reason: 'already-followed', channelJid: state[botNumber].channelJid };
    }

    const metadata = await sock.newsletterMetadata('invite', inviteCode);
    const channelJid = findNewsletterJid(metadata);
    if (!channelJid) throw new Error('ID channel developer tidak ditemukan dari link invite');

    await sock.newsletterFollow(channelJid);
    const channelName = findChannelName(metadata);
    if (botNumber) {
        state[botNumber] = {
            inviteCode,
            channelJid,
            channelName,
            followedAt: new Date().toISOString()
        };
        writeState(state);
    }
    return { followed: true, inviteCode, channelJid, channelName };
}

module.exports = {
    DEFAULT_DEVELOPER_CHANNEL_URL,
    extractChannelInviteCode,
    findNewsletterJid,
    autoFollowDeveloperChannel
};
