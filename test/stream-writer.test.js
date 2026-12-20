const test = require('node:test');
const assert = require('node:assert');
const Writer = require('../llama-agent/streaming/WhatsAppStreamWriter');

test('stream writer sends an encrypted placeholder and secret edit envelope', async () => {
    const calls = [];
    const sock = {
        user: { id: '18733632118:10@s.whatsapp.net' },
        sendPresenceUpdate: async () => {},
        sendMessage: async (chat, payload, options) => {
            calls.push({ chat, payload, options });
            return { key: { id: `MSG${calls.length}`, remoteJid: chat, fromMe: true } };
        }
    };
    const writer = new Writer(sock, { chat: '120363000000000000@g.us', key: { id: 'in' } }, {});
    await writer.init();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].payload.raw, true);
    assert.ok(calls[0].payload.messageContextInfo.messageSecret.length === 32);

    writer.lastEditTime = 0;
    const ok = await writer.performSafeEdit('Halo final');
    assert.equal(ok, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].payload.raw, true);
    assert.equal(calls[1].payload.secretEncryptedMessage.secretEncType, 2);
    assert.equal(calls[1].options.additionalAttributes.edit, '1');
    writer.closeTimers();
});

test('stream writer has no intermediate edit cap', async () => {
    let count = 0;
    const sock = {
        user: { id: '18733632118:10@s.whatsapp.net' },
        sendPresenceUpdate: async () => {},
        sendMessage: async (chat) => {
            count += 1;
            return { key: { id: `MSG${count}`, remoteJid: chat, fromMe: true } };
        }
    };
    const writer = new Writer(sock, { chat: '120363000000000000@g.us', key: { id: 'in' } }, {});
    await writer.init();
    writer.lastEditTime = 0;
    writer.editCount = 100;
    assert.equal(await writer.performSafeEdit('intermediate'), true);
    assert.equal(await writer.performSafeEdit('final', { allowFinalRetry: true }), true);
    writer.closeTimers();
});
