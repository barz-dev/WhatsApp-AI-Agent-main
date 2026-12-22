// ===================================================
//  Secret-encrypted WhatsApp message edits
//  WhatsApp (2026-05+) wraps edits in
//  secretEncryptedMessage/secretEncType=MESSAGE_EDIT.
//  Legacy protocolMessage edits show "pesan di edit"
//  on modern clients and corrupt the stream.
// ===================================================
const crypto = require('crypto');
const { proto, aesEncryptGCM, hmacSign } = require('llamabaileys');

const MESSAGE_EDIT = 2;
const PROTOCOL_MESSAGE_EDIT = 14;

function normalizeJid(value) {
    const raw = String(value || '').split(':')[0];
    const user = raw.split('@')[0].replace(/[^0-9]/g, '');
    return user ? `${user}@s.whatsapp.net` : '';
}

function selfJid(sock) {
    return normalizeJid(sock?.user?.id || sock?.user?.jid || '');
}

function normalizeSecret(value) {
    if (!value) return null;
    if (Buffer.isBuffer(value)) return value;
    if (value.type === 'Buffer' && Array.isArray(value.data)) return Buffer.from(value.data);
    if (typeof value === 'string') return Buffer.from(value, 'base64');
    try { return Buffer.from(value); } catch (_) { return null; }
}

function randomSecret() {
    return crypto.randomBytes(32);
}

function rawTextMessage(text, secret) {
    return {
        raw: true,
        extendedTextMessage: { text: String(text || '') },
        messageContextInfo: { messageSecret: secret }
    };
}

function buildEditContent({ targetKey, secret, text, editorJid }) {
    const messageSecret = normalizeSecret(secret);
    const sender = normalizeJid(editorJid);
    if (!messageSecret || !sender || !targetKey?.id) {
        throw new Error('secret edit: missing messageSecret/self JID/target ID');
    }
    const editTargetKey = { ...targetKey };
    if (editTargetKey.fromMe && !editTargetKey.participant) editTargetKey.participant = sender;
    const targetId = String(editTargetKey.id);
    const sign = Buffer.concat([
        Buffer.from(targetId, 'utf8'),
        Buffer.from(sender, 'utf8'),
        Buffer.from(sender, 'utf8'),
        Buffer.from('Message Edit', 'utf8'),
        Buffer.from([1])
    ]);
    const key0 = hmacSign(messageSecret, Buffer.alloc(32), 'sha256');
    const editKey = hmacSign(sign, key0, 'sha256');
    const iv = crypto.randomBytes(12);
    const plaintext = proto.Message.encode({
        protocolMessage: {
            key: editTargetKey,
            type: PROTOCOL_MESSAGE_EDIT,
            editedMessage: {
                extendedTextMessage: { text: String(text || '') }
            },
            timestampMs: Date.now()
        }
    }).finish();
    const encPayload = aesEncryptGCM(plaintext, editKey, iv, Buffer.alloc(0));
    return {
        secretEncryptedMessage: {
            targetMessageKey: editTargetKey,
            encPayload,
            encIv: iv,
            secretEncType: MESSAGE_EDIT
        }
    };
}

module.exports = {
    MESSAGE_EDIT,
    PROTOCOL_MESSAGE_EDIT,
    normalizeJid,
    selfJid,
    normalizeSecret,
    randomSecret,
    rawTextMessage,
    buildEditContent
};
