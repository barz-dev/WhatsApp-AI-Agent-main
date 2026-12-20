const test = require('node:test');
const assert = require('node:assert');

const api = require('../lib/group_control_api');
const Cache = require('../lib/message_cache');

const GROUP = '120363000000000000@g.us';
const BOT = '18733632118@s.whatsapp.net';
const OTHER = '628111222333@s.whatsapp.net';

function seedMessage(id, { fromMe = false, sender = OTHER, text = 'halo', pushName = 'Budi' } = {}) {
    Cache.put({
        id,
        chat: GROUP,
        sender,
        pushName,
        fromMe,
        type: 'conversation',
        text,
        ts: Date.now()
    });
}

function makeSock() {
    const calls = [];
    const sock = {
        user: { id: BOT },
        sendMessage: async (jid, payload, options) => {
            calls.push({ jid, payload, options });
            return { key: { id: `OUT${calls.length}`, remoteJid: jid, fromMe: true } };
        }
    };
    return { sock, calls };
}

test('sendText tanpa reply: tidak ada opsi quoted', async () => {
    const { sock, calls } = makeSock();
    const res = await api.sendText(sock, GROUP, 'pesan biasa');
    assert.equal(res.success, true);
    assert.equal(res.replyToMessageId, null);
    assert.equal(calls[0].options, undefined);
});

test('sendText dengan replyTo: mengirim quoted reply ke pesan orang lain', async () => {
    seedMessage('QUOTED1', { fromMe: false, sender: OTHER, text: 'pesan asli budi' });
    const { sock, calls } = makeSock();
    const res = await api.sendText(sock, GROUP, 'ini balasannya', { replyTo: 'QUOTED1' });
    assert.equal(res.success, true);
    assert.equal(res.replyToMessageId, 'QUOTED1');
    assert.ok(calls[0].options && calls[0].options.quoted);
    assert.equal(calls[0].options.quoted.key.id, 'QUOTED1');
    assert.equal(calls[0].options.quoted.key.participant, OTHER);
    assert.equal(calls[0].options.quoted.key.fromMe, false);
    assert.equal(calls[0].options.quoted.message.conversation, 'pesan asli budi');
});

test('sendText reply ke pesan bot sendiri: fromMe true, tanpa participant', async () => {
    seedMessage('QUOTED2', { fromMe: true, sender: BOT, text: 'jawaban bot' });
    const { sock, calls } = makeSock();
    const res = await api.sendText(sock, GROUP, 'balas bot', { replyTo: 'QUOTED2' });
    assert.equal(res.replyToMessageId, 'QUOTED2');
    assert.equal(calls[0].options.quoted.key.fromMe, true);
    assert.equal(calls[0].options.quoted.key.participant, undefined);
});

test('sendText dengan replyTo tidak dikenal: error NOT_FOUND, tidak mengirim', async () => {
    const { sock, calls } = makeSock();
    await assert.rejects(
        () => api.sendText(sock, GROUP, 'x', { replyTo: 'TIDAKADA' }),
        err => err.code === 'NOT_FOUND'
    );
    assert.equal(calls.length, 0);
});

test('sendText tetap bisa mentions + reply sekaligus', async () => {
    seedMessage('QUOTED3', { text: 'target tag' });
    const { sock, calls } = makeSock();
    const res = await api.sendText(sock, GROUP, 'hai @628111222333', {
        replyTo: 'QUOTED3',
        mentions: ['628111222333']
    });
    assert.equal(res.success, true);
    assert.ok(calls[0].options.quoted);
    assert.ok(Array.isArray(calls[0].payload.mentions) && calls[0].payload.mentions.length === 1);
});

test('buildQuotedFromCache: id kosong / chat invalid -> null', () => {
    const { sock } = makeSock();
    assert.equal(api._internal.buildQuotedFromCache(sock, GROUP, ''), null);
    assert.equal(api._internal.buildQuotedFromCache(sock, '', 'X'), null);
});
