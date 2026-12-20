const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sticker-test-'));
process.env.WA_STICKER_DIR = path.join(TMP, 'stickers');
process.env.WA_STICKER_INDEX = path.join(TMP, 'stickers.json');

const Sticker = require('../lib/sticker_store');
const api = require('../lib/group_control_api');
const Cache = require('../lib/message_cache');

const GROUP = '120363000000000000@g.us';
const BOT = '6285141269376@s.whatsapp.net';
const OTHER = '628111222333@s.whatsapp.net';

function webp(tag) {
    return Buffer.concat([
        Buffer.from('RIFF', 'latin1'),
        Buffer.from([0, 0, 0, 0]),
        Buffer.from('WEBP', 'latin1'),
        Buffer.from('VP8 ', 'latin1'),
        Buffer.from(String(tag))
    ]);
}

function seedMessage(id, { fromMe = false, sender = OTHER, text = 'halo' } = {}) {
    Cache.put({
        id, chat: GROUP, sender, fromMe,
        type: 'conversation', text, ts: Date.now()
    });
}

function makeSock() {
    const calls = [];
    const sock = {
        user: { id: `${BOT.split('@')[0]}:1@s.whatsapp.net`, lid: '205201407516769:1@lid' },
        sendMessage: async (jid, payload, options) => {
            calls.push({ jid, payload, options });
            return { key: { id: `OUT${calls.length}`, remoteJid: jid, fromMe: true } };
        }
    };
    return { sock, calls };
}

test('sticker save dari file, get by id dan name, list, delete', () => {
    const file = path.join(TMP, 'kucing.webp');
    fs.writeFileSync(file, webp('kucing'));

    const saved = Sticker.saveFromFile({ filePath: file, id: 'kucing', name: 'Kucing Oren' });
    assert.equal(saved.id, 'kucing');
    assert.equal(saved.name, 'Kucing Oren');
    assert.ok(fs.existsSync(saved.path));

    assert.equal(Sticker.get('kucing').name, 'Kucing Oren');
    assert.equal(Sticker.get('KUCING OREN').id, 'kucing');
    assert.equal(Sticker.list().length, 1);

    const removed = Sticker.remove('Kucing Oren');
    assert.equal(removed.removed, true);
    assert.equal(Sticker.get('kucing'), null);
    assert.equal(fs.existsSync(saved.path), false);
});

test('sticker save menolak file non-WebP', () => {
    const file = path.join(TMP, 'bukan.webp');
    fs.writeFileSync(file, 'bukan stiker');
    assert.throws(
        () => Sticker.saveFromFile({ filePath: file, id: 'x' }),
        err => err.code === 'NOT_WEBP'
    );
});

test('sticker_send: kirim 3x sebagai reply ke pesan target', async () => {
    const file = path.join(TMP, 'api.webp');
    fs.writeFileSync(file, webp('api'));
    Sticker.saveFromFile({ filePath: file, id: 'api', name: 'API Sticker' });
    seedMessage('TARGET1', { fromMe: false, sender: OTHER });

    const { sock, calls } = makeSock();
    const res = await api.stickerSend(sock, {
        ref: 'API Sticker',
        to: GROUP,
        reply_to: 'TARGET1',
        count: 3
    });

    assert.equal(res.success, true);
    assert.equal(res.count, 3);
    assert.equal(calls.length, 3);
    for (const call of calls) {
        assert.ok(Buffer.isBuffer(call.payload.sticker));
        assert.equal(call.options.quoted.key.id, 'TARGET1');
        assert.equal(call.options.quoted.key.participant, OTHER);
    }
    assert.equal(res.replyToMessageId, 'TARGET1');
    assert.deepEqual(res.messageIds, ['OUT1', 'OUT2', 'OUT3']);
});

test('sticker_send: count dibatasi maksimal 10', async () => {
    const { sock, calls } = makeSock();
    const res = await api.stickerSend(sock, { ref: 'api', to: GROUP, count: 99 });
    assert.equal(res.count, 10);
    assert.equal(calls.length, 10);
});

test('sticker_send: stiker tidak dikenal -> STICKER_NOT_FOUND', async () => {
    const { sock } = makeSock();
    await assert.rejects(
        () => api.stickerSend(sock, { ref: 'tidak-ada', to: GROUP }),
        err => err.code === 'STICKER_NOT_FOUND'
    );
});

test('reactToMessage: reaction ke pesan orang lain di grup', async () => {
    seedMessage('REACT1', { fromMe: false, sender: OTHER });
    const { sock, calls } = makeSock();
    const res = await api.reactToMessage(sock, GROUP, { id: 'REACT1', emoji: '🔥' });

    assert.equal(res.success, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].payload.react.text, '🔥');
    assert.equal(calls[0].payload.react.key.id, 'REACT1');
    assert.equal(calls[0].payload.react.key.fromMe, false);
    assert.equal(calls[0].payload.react.key.participant, OTHER);
});

test('reactToMessage: emoji kosong ditolak', async () => {
    const { sock } = makeSock();
    await assert.rejects(
        () => api.reactToMessage(sock, GROUP, { id: 'X', emoji: '  ' }),
        err => err.code === 'INVALID_EMOJI'
    );
});

test('sendMedia mendukung reply_to', async () => {
    seedMessage('MEDIAREPLY', { fromMe: false, sender: OTHER });
    const img = path.join(TMP, 'foto.png');
    fs.writeFileSync(img, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));

    const { sock, calls } = makeSock();
    const res = await api.sendMedia(sock, GROUP, img, { replyTo: 'MEDIAREPLY', caption: 'tes' });
    assert.equal(res.success, true);
    assert.equal(res.replyToMessageId, 'MEDIAREPLY');
    assert.equal(calls[0].options.quoted.key.id, 'MEDIAREPLY');
});

test('stickerAnnotate: stiker sebagai reaction (associationType 11)', async () => {
    const file = path.join(TMP, 'annot.webp');
    fs.writeFileSync(file, webp('annot'));
    Sticker.saveFromFile({ filePath: file, id: 'annot', name: 'Annot Sticker' });
    seedMessage('ANNOT1', { fromMe: false, sender: OTHER });

    const relayed = [];
    const sock = {
        user: { id: `${BOT.split('@')[0]}:1@s.whatsapp.net`, lid: '205201407516769:1@lid' },
        waUploadToServer: async () => ({ mediaUrl: 'https://mmg.example/x', directPath: '/v/t62/x' }),
        relayMessage: async (jid, message, options) => { relayed.push({ jid, message, options }); }
    };

    const res = await api.stickerAnnotate(sock, {
        ref: 'annot', to: GROUP, reply_to: 'ANNOT1'
    });

    assert.equal(res.success, true);
    assert.equal(res.associationType, 11);
    assert.equal(res.parentId, 'ANNOT1');
    assert.equal(relayed.length, 1);
    const message = relayed[0].message;
    assert.ok(message.stickerMessage);
    assert.equal(message.messageContextInfo.messageAssociation.associationType, 11);
    assert.equal(message.messageContextInfo.messageAssociation.parentMessageKey.id, 'ANNOT1');
    assert.equal(message.messageContextInfo.messageAssociation.parentMessageKey.participant, OTHER);
});

test('stickerAnnotate: parent tidak ada di cache -> NOT_FOUND', async () => {
    const sock = {
        user: { id: BOT },
        waUploadToServer: async () => ({ mediaUrl: 'https://mmg.example/x', directPath: '/v/t62/x' }),
        relayMessage: async () => {}
    };
    await assert.rejects(
        () => api.stickerAnnotate(sock, { ref: 'annot', to: GROUP, reply_to: 'TIDAK-ADA' }),
        err => err.code === 'NOT_FOUND'
    );
});
